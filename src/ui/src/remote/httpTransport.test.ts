// The HTTP fallback of the phone page: sign-in, the event stream, commands one at a time, the host's close codes, a
// lost stream, and the switch from a stuck WebSocket (and back on the next return to the front).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authMac, closeMac, commandMac, fromB64u, readyMac, sessionKey } from "./protocol";
import vector from "./protocol-vector-v1.json";
import type { TransportState } from "../transportTypes";
import type { SocketLike } from "./socketTransport";
import { createDeviceTransport, httpBase, httpTransport, MAX_QUEUED, RETURN_AFTER_MS, RETURN_HTTP_MS, SHORT_SESSION_MS, type ReaderLike, type ResponseLike } from "./httpTransport";

const K = fromB64u(vector.deviceKey);
const creds = { device: "dev-1", key: vector.deviceKey };
const BASE = "http://192.0.2.5:47823";
const WS = "ws://192.0.2.5:47823/ws";
/** Lets every pending promise step run (fetch answers, the stream reader). */
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const fixed = (n: number) => Math.min(1000 * 2 ** n, 15_000);

/** An event stream the test writes into. */
class FakeStream {
  private chunks: Uint8Array[] = [];
  private waiting: ((r: { done: boolean; value?: Uint8Array }) => void) | null = null;
  private ended = false;
  /** The transport aborted the request (its signal). */
  aborted = false;
  push(text: string) {
    const value = new TextEncoder().encode(text);
    if (this.waiting) { const w = this.waiting; this.waiting = null; w({ done: false, value }); } else this.chunks.push(value);
  }
  end() {
    this.ended = true;
    if (this.waiting) { const w = this.waiting; this.waiting = null; w({ done: true }); }
  }
  getReader(): ReaderLike {
    return {
      read: () => {
        const next = this.chunks.shift();
        if (next) return Promise.resolve({ done: false, value: next });
        if (this.ended) return Promise.resolve({ done: true });
        return new Promise((resolve) => { this.waiting = resolve; });
      },
      cancel: async () => { this.end(); },
    };
  }
}

interface Seen { path: string; headers: Record<string, string>; body: Record<string, unknown>; init: RequestInit }

/** The PC's side of the HTTP endpoints, as far as the tests need it. */
class FakeHost {
  seen: Seen[] = [];
  streams: FakeStream[] = [];
  /** Answers of /api/auth (default: ready). */
  auth: (body: Record<string, unknown>) => { status: number; body: unknown } = (body) => ({ status: 200, body: this.ready(body) });
  /** Status of /api/stream (default 200 with a new stream). */
  streamStatus = 200;
  /** Held /api/cmd answers (resolve with a status). */
  holdCommands = false;
  held: ((status: number) => void)[] = [];
  /** Status of a command frame (default 202: taken). */
  commandStatus: (body: Record<string, unknown>) => number = () => 202;
  /** Held /api/auth answers (call to send the answer). */
  holdAuth = false;
  heldAuth: (() => void)[] = [];
  appVersion = "9.9.9";
  sessions = 0;
  /** false: the PC cannot be reached over HTTP either (fetch fails like on a dead network). */
  reachable = true;
  /** Sessions the PC has ended: their stream and command requests get 401. */
  endedSessions = new Set<string>();

  /** The PC's ready answer to an auth `body`, signed like the host (RemoteAuth: Hmac(K, "ready", nonceS, nonceC)). */
  ready(body?: Record<string, unknown>) {
    this.sessions++;
    const mac = body && typeof body.nonceC === "string" ? readyMac(K, vector.nonceS, body.nonceC) : undefined;
    return { t: "ready", tier: "view", scopes: [], cap: "c", secure: false, layout: null, appVersion: this.appVersion, session: "S" + this.sessions, mac };
  }
  paths() { return this.seen.map((s) => s.path); }
  commands() { return this.seen.filter((s) => s.path === "/api/cmd" && !("t" in s.body)); }
  /** Sessions this device left with a bye. */
  byes() { return this.seen.filter((s) => s.path === "/api/cmd" && s.body.t === "bye").map((s) => s.headers["X-ED-Session"]); }
  signIns() { return this.paths().filter((p) => p === "/api/auth").length; }
  lastStream() { return this.streams.at(-1)!; }

  /** Every request, also those that found no PC. */
  tries = 0;

  fetch = (url: string, init: RequestInit): Promise<ResponseLike> => {
    this.tries++;
    if (!this.reachable) return Promise.reject(new TypeError("Failed to fetch"));
    expect(url.startsWith(BASE + "/api/")).toBe(true);
    const path = url.slice(BASE.length);
    const headers = init.headers as Record<string, string>;
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    this.seen.push({ path, headers, body, init });
    const json = (status: number, value: unknown): ResponseLike => ({ status, text: async () => JSON.stringify(value), body: null });
    const empty = (status: number): ResponseLike => ({ status, text: async () => "", body: null });
    switch (path) {
      case "/api/session": return Promise.resolve(json(200, { t: "challenge", v: 1, nonceS: vector.nonceS, session: "pending-" + this.seen.length }));
      case "/api/auth": {
        const a = this.auth(body);
        if (this.holdAuth) return new Promise((resolve) => this.heldAuth.push(() => resolve(json(a.status, a.body))));
        return Promise.resolve(json(a.status, a.body));
      }
      case "/api/stream": {
        if (this.endedSessions.has(headers["X-ED-Session"])) return Promise.resolve(empty(401));
        if (this.streamStatus !== 200) return Promise.resolve(empty(this.streamStatus));
        const stream = new FakeStream();
        this.streams.push(stream);
        init.signal?.addEventListener("abort", () => { stream.aborted = true; stream.end(); });
        return Promise.resolve({ status: 200, text: async () => "", body: stream });
      }
      case "/api/cmd":
        if (this.endedSessions.has(headers["X-ED-Session"])) return Promise.resolve(empty(401));
        if (body.t === "ping") this.streams.at(-1)?.push(frame({ t: "pong" }));
        if (this.holdCommands) return new Promise((resolve) => this.held.push((status) => resolve(empty(status))));
        return Promise.resolve(empty("t" in body ? 202 : this.commandStatus(body)));
      default: return Promise.resolve(empty(404));
    }
  };
}

const frame = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("http transport", () => {
  const start = (host: FakeHost, extra = {}) =>
    httpTransport(BASE, creds, { fetchImpl: host.fetch, pageVersion: "9.9.9", backoff: fixed, watchVisibility: false, ...extra });

  it("helloCarriesClientInfo: HTTP fallback keeps the preview platform, client info only in the app", async () => {
    vi.stubGlobal("navigator", { userAgent: "Macintosh", maxTouchPoints: 5, standalone: true });
    const plain = new FakeHost();
    start(plain);
    await settle();
    expect(plain.seen[0].body).not.toHaveProperty("client");
    expect(plain.seen[0].body).toMatchObject({ platform: "ios" });
    const info = { api: 1, version: "1.0.0", code: 1, webview: "124", via: "cable" };
    vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify(info) });
    const host = new FakeHost();
    start(host);
    await settle();
    expect(host.seen[0].body).toMatchObject({ t: "hello", platform: "android", client: { app: 1, version: "1.0.0", webview: "124" } });
  });

  it("signs in like the socket and sends only what a script of this page can send", async () => {
    const host = new FakeHost();
    const ready: unknown[] = [];
    const t = start(host, { onReady: (info: unknown) => ready.push(info) });
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    expect(host.paths()).toEqual(["/api/session", "/api/auth", "/api/stream", "/api/cmd"]);
    const [session, auth, stream, vis] = host.seen;
    expect(session.body).toMatchObject({ t: "hello", form: "phone" });
    expect(session.headers["X-ED-Session"]).toBeUndefined();
    expect(auth.headers["X-ED-Session"]).toBe("pending-1");
    expect(auth.body).toMatchObject({ t: "auth", device: "dev-1" });
    expect(auth.body.mac).toBe(authMac(K, vector.nonceS, auth.body.nonceC as string));
    expect(stream.headers["X-ED-Session"]).toBe("S1");
    expect(vis.body).toMatchObject({ t: "vis" });
    for (const s of host.seen) {
      expect(s.init).toMatchObject({ method: "POST", credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "origin" });
      expect(s.headers["Content-Type"]).toBe("application/json");
    }
    expect(states).toEqual(["connecting", "open"]);
    expect(ready).toHaveLength(1);
    // The session id stays inside the transport.
    expect(ready[0]).toMatchObject({ t: "ready", tier: "view", appVersion: "9.9.9" });
    expect(ready[0]).not.toHaveProperty("session");
    expect(t.kind).toBe("http");
    // Closing leaves the session on the PC at once.
    t.close();
    expect(host.byes()).toEqual(["S1"]);
  });

  it("reads frames split anywhere, skips comments and sends commands one at a time in seq order", async () => {
    const host = new FakeHost();
    const t = start(host);
    const messages: unknown[] = [];
    t.onMessage((m) => messages.push(m));
    await settle();
    const auth = host.seen.find((s) => s.path === "/api/auth")!;
    const Ks = sessionKey(K, vector.nonceS, auth.body.nonceC as string);

    const s = host.lastStream();
    const text = ":" + " ".repeat(20) + "\n\n" + frame({ id: "x", result: [1] }) + ":\n\n" + frame({ event: "delta", data: { a: "ü" } });
    s.push(text.slice(0, 7)); s.push(text.slice(7, 31)); s.push(text.slice(31));
    await settle();
    expect(messages).toEqual([{ id: "x", result: [1] }, { event: "delta", data: { a: "ü" } }]);

    host.holdCommands = true;
    t.send({ id: "a", method: "ha.events", args: { days: 7 } });
    t.send({ id: "b", method: "media.apps", args: {} });
    await settle();
    expect(host.commands()).toHaveLength(1); // the second waits for the first's answer
    host.held.shift()!(202);
    await settle();
    const [a, b] = host.commands();
    expect(a.body).toMatchObject({ id: "a", seq: 1, method: "ha.events", a: JSON.stringify({ days: 7 }) });
    expect(a.body.mac).toBe(commandMac(Ks, 1, "ha.events", a.body.a as string));
    expect(b.body).toMatchObject({ id: "b", seq: 2, method: "media.apps" });
    expect(b.body.mac).toBe(commandMac(Ks, 2, "media.apps", "{}"));
    expect(a.headers["X-ED-Session"]).toBe("S1");
    host.held.shift()!(409); // a dropped command changes nothing else
    await settle();
    expect(t.kind).toBe("http");
    t.close();
  });

  it("queues calls made while connecting and drops them when the link goes down first", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    t.send({ id: "early", method: "init", args: {} });
    await settle();
    expect(host.commands().map((c) => c.body.id)).toEqual(["early"]);
    host.lastStream().end();
    await settle();
    host.streamStatus = 500;
    vi.advanceTimersByTime(1000);
    expect(states.at(-1)).toBe("connecting");
    t.send({ id: "late", method: "init", args: {} });
    await settle(); // the stream is refused: the link is down before the call went out
    expect(states.at(-1)).toBe("closed");
    host.streamStatus = 200;
    vi.advanceTimersByTime(2000);
    await settle();
    expect(states.at(-1)).toBe("open");
    expect(host.commands().map((c) => c.body.id)).toEqual(["early"]);
    t.close();
  });

  it("attaches a lost stream again with the same session, and signs in anew when the session ended", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    t.send({ id: "a", method: "init", args: {} });
    await settle();
    host.lastStream().end();
    await settle();
    expect(states.at(-1)).toBe("closed");
    vi.advanceTimersByTime(1000);
    await settle();
    expect(states.at(-1)).toBe("open");
    expect(host.paths().filter((p) => p === "/api/auth")).toHaveLength(1);
    expect(host.seen.filter((s) => s.path === "/api/stream").map((s) => s.headers["X-ED-Session"])).toEqual(["S1", "S1"]);
    t.send({ id: "b", method: "init", args: {} });
    await settle();
    expect(host.commands().map((c) => c.body.seq)).toEqual([1, 2]); // the session's seq goes on

    // The PC ended the session meanwhile: 401 on the stream signs in again at once.
    host.lastStream().end();
    host.streamStatus = 401;
    await settle();
    vi.advanceTimersByTime(1000);
    await settle();
    host.streamStatus = 200;
    await settle();
    expect(host.paths().filter((p) => p === "/api/auth")).toHaveLength(2);
    expect(host.seen.filter((s) => s.path === "/api/stream").at(-1)!.headers["X-ED-Session"]).toBe("S2");
    t.close();
  });

  it("treats a stream without data or heartbeat for 25 s as lost", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    vi.advanceTimersByTime(20_000);
    host.lastStream().push(":\n\n");
    await settle();
    vi.advanceTimersByTime(20_000);
    expect(states.at(-1)).toBe("open");
    vi.advanceTimersByTime(5_000);
    expect(states.at(-1)).toBe("closed");
    expect(host.lastStream().aborted).toBe(true);
    t.close();
  });

  it("acts on the host's close codes: removed is unpaired, a stop signs in anew", async () => {
    const host = new FakeHost();
    const gone: string[] = [];
    const controls: unknown[] = [];
    const t = start(host, { onUnpaired: () => gone.push("x"), onControl: (f: unknown) => controls.push(f) });
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    host.lastStream().push(frame({ t: "bye", reason: "update" }) + frame({ t: "close", code: 4503 }));
    await settle();
    expect(controls).toEqual([{ t: "bye", reason: "update" }]);
    expect(states.at(-1)).toBe("closed");
    vi.advanceTimersByTime(1000);
    await settle();
    expect(host.paths().filter((p) => p === "/api/auth")).toHaveLength(2); // a new session, not the ended one
    host.lastStream().push(frame({ t: "identify", name: "Testgerät" }) + frame({ t: "bye", reason: "revoked" }) + frame({ t: "close", code: 4403 }));
    await settle();
    expect(states.at(-1)).toBe("unpaired");
    expect(gone).toEqual(["x"]);
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(host.paths().filter((p) => p === "/api/session")).toHaveLength(2);
  });

  it("trusts a ready answer only with the PC's MAC; a close code forgets the key only in a proven session (integration B13)", async () => {
    const host = new FakeHost();
    // Something answers /api/auth without the MAC (or with another key's): no stream, no session, tried again later.
    host.auth = (body) => ({ status: 200, body: { ...host.ready(body), mac: readyMac(fromB64u("B".repeat(43)), vector.nonceS, String(body.nonceC)) } });
    const gone: [number | undefined, boolean | undefined][] = [];
    const ready: unknown[] = [];
    const t = start(host, { onUnpaired: (code?: number, forget?: boolean) => gone.push([code, forget]), onReady: (info: unknown) => ready.push(info) });
    const states: TransportState[] = [];
    t.onState((x) => states.push(x));
    await settle();
    expect(host.paths()).not.toContain("/api/stream");
    expect(ready).toEqual([]);
    expect(host.byes()).toEqual(["S1"]);
    // A refused sign-in with 4401 at /api/auth: no proven host, so the key stays.
    host.auth = () => ({ status: 401, body: { t: "close", code: 4401 } });
    vi.advanceTimersByTime(1000);
    await settle();
    expect(states.at(-1)).toBe("unpaired");
    expect(gone).toEqual([[4401, false]]);

    // The real PC: the session opens; its stream's 4403 lets the key go only when signed with the session key (review
    // M-1) – a close frame put into the stream unsigned, or signed for another code, ends the session but keeps the key.
    const sessionOf = (h: FakeHost) => sessionKey(K, vector.nonceS, [...h.seen].reverse().find((x) => x.path === "/api/auth")!.body.nonceC as string);
    for (const [close, forget] of [
      [(_h: FakeHost) => ({ t: "close", code: 4403 }), false],
      [(h: FakeHost) => ({ t: "close", code: 4403, mac: closeMac(sessionOf(h), 4401) }), false],
      [(h: FakeHost) => ({ t: "close", code: 4403, mac: closeMac(sessionOf(h), 4403) }), true],
    ] as const) {
      const real = new FakeHost();
      const forgot: [number | undefined, boolean | undefined][] = [];
      start(real, { onUnpaired: (code?: number, f?: boolean) => forgot.push([code, f]) });
      await settle();
      expect(real.paths()).toContain("/api/stream");
      real.lastStream().push(frame(close(real)));
      await settle();
      expect(forgot).toEqual([[4403, forget]]);
    }
  });

  it("an EmberDeck from before the MAC is outdated over HTTP too, nothing trusted (review M-3)", async () => {
    const host = new FakeHost();
    host.auth = (body) => ({ status: 200, body: { ...host.ready(body), mac: undefined, appVersion: "9.8.0" } });
    const ready: unknown[] = [];
    const t = start(host, { onReady: (info: unknown) => ready.push(info) });
    const states: TransportState[] = [];
    t.onState((x) => states.push(x));
    await settle();
    expect(states.at(-1)).toBe("outdated");
    expect(ready).toEqual([]);
    expect(host.paths()).not.toContain("/api/stream");
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(host.signIns()).toBe(1);
  });

  it("a refused sign-in carries the close code: 4401 is unpaired, 4408 tries again", async () => {
    const host = new FakeHost();
    host.auth = () => ({ status: 401, body: { t: "close", code: 4408 } });
    const gone: string[] = [];
    const t = start(host, { onUnpaired: () => gone.push("x") });
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    expect(states.at(-1)).toBe("closed");
    host.auth = () => ({ status: 401, body: { t: "close", code: 4401 } });
    vi.advanceTimersByTime(1000);
    await settle();
    expect(states.at(-1)).toBe("unpaired");
    expect(gone).toEqual(["x"]);
    expect(host.paths().filter((p) => p === "/api/stream")).toHaveLength(0);
  });

  it("is outdated when the PC runs another version, and unpaired with an unusable key", async () => {
    const host = new FakeHost();
    host.appVersion = "0.0.1";
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    expect(states.at(-1)).toBe("outdated");
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(host.paths().filter((p) => p === "/api/session")).toHaveLength(1);

    const other = new FakeHost();
    const gone: string[] = [];
    const bad = httpTransport(BASE, { device: "d", key: "!!not base64!!" }, { fetchImpl: other.fetch, pageVersion: "9.9.9", onUnpaired: () => gone.push("key") });
    await settle();
    expect(gone).toEqual(["key"]);
    expect(other.paths()).toEqual(["/api/session"]);
    bad.close();
  });

  it("leaves a session at once that a given-up sign-in still got", async () => {
    const host = new FakeHost();
    host.holdAuth = true;
    const t = start(host);
    await settle();
    expect(host.heldAuth).toHaveLength(1);
    t.close(); // given up while /api/auth was still on the way
    host.heldAuth.shift()!();
    await settle();
    expect(host.byes()).toEqual(["S1"]);
    expect(host.paths()).not.toContain("/api/stream");
  });

  it("derives the page origin from the socket address", () => {
    expect(httpBase(WS)).toBe(BASE);
    expect(httpBase("wss://emberdeck.example:8443/ws")).toBe("https://emberdeck.example:8443");
  });
});

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: Record<string, unknown>[] = [];
  closed = false;
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(data: string) { this.sent.push(JSON.parse(data)); }
  close() { this.closed = true; }
  serverSend(frame: unknown) {
    const f = frame as Record<string, unknown>;
    if (f && f.t === "ready" && !("mac" in f)) {
      const auth = [...this.sent].reverse().find((x) => x.t === "auth");
      if (auth) frame = { ...f, mac: readyMac(fromB64u(vector.deviceKey), vector.nonceS, auth.nonceC as string) };
    }
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  serverClose(code: number) { this.onclose?.({ code }); }
}

function signInSocket(socket: FakeSocket) {
  socket.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
  socket.serverSend({ t: "ready", tier: "view", scopes: [], cap: "c", secure: false, layout: null, appVersion: "9.9.9" });
}

describe("device transport: WebSocket with HTTP fallback", () => {
  // A document with several listeners, dispatched like the DOM does (a listener removed meanwhile is skipped).
  const page = { visibilityState: "visible", listeners: new Set<() => void>() };
  const show = (state: "visible" | "hidden") => {
    page.visibilityState = state;
    for (const fn of [...page.listeners]) if (page.listeners.has(fn)) fn();
  };
  beforeEach(() => {
    FakeSocket.all = [];
    page.visibilityState = "visible";
    page.listeners.clear();
    vi.stubGlobal("document", {
      get visibilityState() { return page.visibilityState; },
      addEventListener: (n: string, h: () => void) => { if (n === "visibilitychange") page.listeners.add(h); },
      removeEventListener: (n: string, h: () => void) => { if (n === "visibilitychange") page.listeners.delete(h); },
    });
  });
  const start = (host: FakeHost, c: Parameters<typeof createDeviceTransport>[1] = creds, extra = {}) =>
    createDeviceTransport(WS, c, { WebSocketImpl: FakeSocket, fetchImpl: host.fetch, pageVersion: "9.9.9", backoff: fixed, ...extra });
  /** Lets time pass on an open HTTP link with the host's heartbeat comment every 10 s. */
  const keepAlive = async (host: FakeHost, ms: number) => {
    for (let passed = 0; passed < ms; passed += 10_000) {
      host.lastStream().push(":\n\n");
      await settle();
      vi.advanceTimersByTime(Math.min(10_000, ms - passed));
    }
    await settle();
  };

  it("falls back after 4 s connecting", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    expect(FakeSocket.all).toHaveLength(1);
    expect(t.kind).toBe("socket");
    vi.advanceTimersByTime(3999);
    await settle();
    expect(host.seen).toHaveLength(0);
    vi.advanceTimersByTime(1);
    await settle();
    expect(FakeSocket.all[0].closed).toBe(true);
    expect(t.kind).toBe("http");
    expect(host.paths().slice(0, 3)).toEqual(["/api/session", "/api/auth", "/api/stream"]);
    // The page saw "connecting" until the HTTP link was open, never a drop in between.
    expect(states).toEqual(["connecting", "open"]);
    // Commands and answers now go over HTTP.
    const messages: unknown[] = [];
    t.onMessage((m) => messages.push(m));
    t.send({ id: "q", method: "init", args: {} });
    await settle();
    expect(host.commands().map((c) => c.body.method)).toEqual(["init"]);
    host.lastStream().push(frame({ id: "q", result: 1 }));
    await settle();
    expect(messages).toEqual([{ id: "q", result: 1 }]);
    // A late frame of the abandoned socket reaches nobody.
    FakeSocket.all[0].serverSend({ id: "late", result: 2 });
    expect(messages).toHaveLength(1);
    t.close();
  });

  it("falls back after two failed connects in a row, once HTTP reaches the PC", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    FakeSocket.all[0].serverClose(1006);
    vi.advanceTimersByTime(1000);
    await settle();
    expect(FakeSocket.all).toHaveLength(2);
    expect(host.tries).toBe(0);
    FakeSocket.all[1].serverClose(1006);
    await settle();
    expect(t.kind).toBe("http");
    expect(host.paths().slice(0, 3)).toEqual(["/api/session", "/api/auth", "/api/stream"]);
    t.close();
  });

  it("stays on the WebSocket when HTTP does not reach the PC either (the PC is away)", async () => {
    const host = new FakeHost();
    host.reachable = false;
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    FakeSocket.all[0].serverClose(1006);
    vi.advanceTimersByTime(1000);
    await settle();
    FakeSocket.all[1].serverClose(1006); // two failed connects: HTTP is tried beside the socket ...
    await settle();
    expect(host.tries).toBe(1);
    expect(t.kind).toBe("socket"); // ... finds no PC, so nothing switches
    expect(states.at(-1)).toBe("closed");
    vi.advanceTimersByTime(4000); // the socket's own backoff goes on
    await settle();
    expect(FakeSocket.all).toHaveLength(3);
    // This socket hangs: HTTP is tried again, each time later (8 s, then 16 s) while the PC stays away.
    vi.advanceTimersByTime(8000);
    await settle();
    expect(host.tries).toBe(2);
    vi.advanceTimersByTime(15_999);
    await settle();
    expect(host.tries).toBe(2);
    // The PC is back, but the socket still hangs (Safari): now HTTP takes over.
    host.reachable = true;
    vi.advanceTimersByTime(1);
    await settle();
    expect(t.kind).toBe("http");
    expect(states.at(-1)).toBe("open");
    t.close();
  });

  it("a call made while CONNECTING goes out over HTTP after the switch and resolves", async () => {
    vi.resetModules();
    const transportModule = await import("../transport");
    const bridge = await import("../bridge");
    const fresh = await import("./httpTransport");
    const host = new FakeHost();
    const t = fresh.createDeviceTransport(WS, creds, { WebSocketImpl: FakeSocket, fetchImpl: host.fetch, pageVersion: "9.9.9", backoff: fixed });
    transportModule.setTransport(t, "remote");
    await settle();
    // The page's start: init while the socket hangs.
    const init = bridge.call("init");
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    const sent = host.commands().find((c) => c.body.method === "init")!;
    expect(sent.body.seq).toBe(1);
    host.lastStream().push(frame({ id: sent.body.id, result: { marker: 1 } }));
    await expect(init).resolves.toEqual({ marker: 1 });
    t.close();
  });

  it("goes back to the WebSocket 60 s after the switch without dropping HTTP first", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    const messages: unknown[] = [];
    t.onState((s) => states.push(s));
    t.onMessage((m) => messages.push(m));
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    const stream = host.lastStream();
    t.send({ id: "slow", method: "feeds.read", args: {} }); // still running on the PC when the socket takes over
    await settle();
    await keepAlive(host, 59_999);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    await settle();
    expect(FakeSocket.all).toHaveLength(2); // beside the open HTTP link
    expect(t.kind).toBe("http");
    expect(stream.aborted).toBe(false);
    signInSocket(FakeSocket.all[1]);
    expect(t.kind).toBe("socket");
    expect(states).toEqual(["connecting", "open"]); // no drop for the page
    // New calls go over the socket; the slow one is still answered over HTTP, whose events no longer count.
    t.send({ id: "fast", method: "media.apps", args: {} });
    expect(FakeSocket.all[1].sent.find((f) => f.method)).toMatchObject({ id: "fast", seq: 1 });
    stream.push(frame({ event: "delta", data: { old: true } }) + frame({ id: "slow", result: 7 }));
    await settle();
    expect(messages).toEqual([{ id: "slow", result: 7 }]);
    // Then the HTTP link ends, and its session on the PC with it (not after the grace).
    expect(stream.aborted).toBe(true);
    expect(host.byes()).toEqual(["S1"]);
    t.close();
  });

  it("a call the replaced link can no longer answer fails at once", async () => {
    const host = new FakeHost();
    const t = start(host);
    const messages: unknown[] = [];
    t.onMessage((m) => messages.push(m));
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    t.send({ id: "slow", method: "feeds.read", args: {} });
    await settle();
    await keepAlive(host, 60_000);
    signInSocket(FakeSocket.all[1]);
    expect(t.kind).toBe("socket");
    host.lastStream().end(); // the old HTTP link breaks before it answered
    await settle();
    expect(messages).toEqual([{ id: "slow", result: null, error: "Verbindung zum PC getrennt." }]);
    t.close();
  });

  it("drops a socket that hangs beside HTTP and tries no more until the next return to the front", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    await keepAlive(host, 60_000);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(4000); // still CONNECTING: the Safari symptom
    await settle();
    expect(FakeSocket.all[1].closed).toBe(true);
    expect(t.kind).toBe("http");
    await vi.advanceTimersByTimeAsync(10 * 60_000); // no pendulum (the HTTP link may come and go meanwhile)
    expect(FakeSocket.all).toHaveLength(2);
    show("hidden");
    show("visible");
    await settle();
    expect(FakeSocket.all).toHaveLength(3);
    t.close();
  });

  it("keeps its one HTTP session while the socket is tried again and again", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    for (let round = 0; round < 2; round++) {
      show("hidden");
      await settle();
      show("visible"); // the socket gets a chance beside HTTP; HTTP checks its own link with a ping
      await settle();
      expect(states.at(-1)).toBe("open");
      vi.advanceTimersByTime(4000); // the socket hangs again
      await settle();
      expect(t.kind).toBe("http");
    }
    // Within the PC's 30 s grace: still the first session, never a second one that would fill the device's places.
    expect(host.signIns()).toBe(1);
    expect(host.byes()).toEqual([]);
    expect(host.seen.filter((s) => s.path === "/api/stream").map((s) => s.headers["X-ED-Session"])).toEqual(["S1"]);
    // When the socket finally works, the HTTP session is left at once.
    show("hidden");
    show("visible");
    await settle();
    signInSocket(FakeSocket.all.at(-1)!);
    await settle();
    expect(t.kind).toBe("socket");
    expect(host.byes()).toEqual(["S1"]);
    t.close();
  });

  it("keeps a working WebSocket, and a dropped open link is no failed connect", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    signInSocket(FakeSocket.all[0]);
    vi.advanceTimersByTime(10_000);
    expect(t.kind).toBe("socket");
    FakeSocket.all[0].serverClose(1006); // was open
    vi.advanceTimersByTime(1000);
    await settle();
    FakeSocket.all[1].serverClose(1006); // one failed connect
    vi.advanceTimersByTime(2000);
    await settle();
    expect(t.kind).toBe("socket");
    signInSocket(FakeSocket.all[2]);
    expect(host.seen).toHaveLength(0);
    t.close();
  });

  it("tries HTTP beside a socket whose sessions end soon after they open, twice in a row", async () => {
    // The socket opens and drops again about a second later, again and again: each open used to reset the
    // count, so HTTP was never tried. A session shorter than SHORT_SESSION_MS counts like a failed connect.
    const host = new FakeHost();
    const t = start(host);
    await settle();
    signInSocket(FakeSocket.all[0]);
    vi.advanceTimersByTime(1000);
    FakeSocket.all[0].serverClose(1006);
    vi.advanceTimersByTime(1000);
    await settle();
    expect(host.tries).toBe(0);
    signInSocket(FakeSocket.all[1]);
    vi.advanceTimersByTime(SHORT_SESSION_MS - 1);
    FakeSocket.all[1].serverClose(1006);
    await settle();
    expect(t.kind).toBe("http");
    expect(host.paths().slice(0, 3)).toEqual(["/api/session", "/api/auth", "/api/stream"]);
    t.close();
  });

  it("drops what the bridge gave up on from the queue and never queues more than MAX_QUEUED calls", async () => {
    // Calls made while no link is open wait, but not forever and not without end.
    const host = new FakeHost();
    host.reachable = false; // the socket stays in charge
    const t = start(host);
    await settle();
    t.send({ id: "old", method: "media.state", args: {} });
    vi.advanceTimersByTime(60_000); // the bridge gave up on it long ago (its timeout)
    for (let i = 0; i < MAX_QUEUED + 6; i++) t.send({ id: `q${i}`, method: "media.state", args: {} });
    signInSocket(FakeSocket.all.at(-1)!);
    await settle();
    const sent = FakeSocket.all.at(-1)!.sent.filter((f) => typeof f.method === "string").map((f) => f.id);
    expect(sent).toHaveLength(MAX_QUEUED);
    expect(sent).not.toContain("old");
    expect(sent[0]).toBe("q6");
    expect(sent.at(-1)).toBe(`q${MAX_QUEUED + 5}`);
    t.close();
  });

  it("never leaves the WebSocket while pairing", async () => {
    const host = new FakeHost();
    const waits: string[] = [];
    const t = start(host, { pairSecret: vector.secretS, name: vector.name }, { onPairWait: (c: string) => waits.push(c) });
    await settle();
    FakeSocket.all[0].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    vi.advanceTimersByTime(60_000); // the person at the PC takes their time
    await settle();
    expect(t.kind).toBe("socket");
    expect(host.seen).toHaveLength(0);
    FakeSocket.all[0].serverClose(1006);
    vi.advanceTimersByTime(1000);
    FakeSocket.all[1].serverClose(1006);
    await settle();
    expect(t.kind).toBe("socket");
    t.close();
  });

  it("tries the WebSocket again on the next return to the front, and HTTP again when it hangs", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(states.at(-1)).toBe("open");
    expect(t.kind).toBe("http");

    show("hidden"); // the PC learns that the page is in the back
    await settle();
    expect(host.seen.at(-1)!.body).toMatchObject({ t: "vis", visible: false });
    expect(FakeSocket.all).toHaveLength(1);

    show("visible");
    await settle();
    expect(FakeSocket.all).toHaveLength(2);
    expect(host.lastStream().aborted).toBe(false); // HTTP stays until the socket is open
    signInSocket(FakeSocket.all[1]);
    expect(t.kind).toBe("socket");
    expect(states).not.toContain("closed");
    vi.advanceTimersByTime(10_000);
    expect(t.kind).toBe("socket");

    // Stuck again: back to HTTP after 4 s (a new session: the old one was left with bye).
    FakeSocket.all[1].serverClose(1006);
    vi.advanceTimersByTime(1000);
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    expect(host.signIns()).toBe(2);
    t.close();
    expect(page.listeners.size).toBe(0);
  });

  /** The page lies in the background for `ms` with its timers asleep, as on a locked iPhone, and comes back. */
  const away = (ms: number) => { show("hidden"); vi.setSystemTime(Date.now() + ms); show("visible"); };

  it("back after a while in the background: HTTP is tried beside the socket's check, and is there long before the socket is given up", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    signInSocket(FakeSocket.all[0]);
    away(RETURN_AFTER_MS + 1000);
    await settle();
    expect(states.at(-1)).toBe("connecting"); // the old data is marked at once
    vi.advanceTimersByTime(RETURN_HTTP_MS - 1);
    await settle();
    expect(host.tries).toBe(0);
    vi.advanceTimersByTime(1);
    await settle();
    expect(t.kind).toBe("http");
    expect(states.at(-1)).toBe("open");
    expect(states).not.toContain("closed");
    // One session on the PC beside the dead socket, and the socket gets its chance again later.
    expect(host.signIns()).toBe(1);
    await keepAlive(host, 60_000);
    expect(FakeSocket.all).toHaveLength(2);
    t.close();
  });

  it("a socket that answers in time stays, and a short look away starts nothing", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    signInSocket(FakeSocket.all[0]);
    away(RETURN_AFTER_MS + 1000);
    vi.advanceTimersByTime(200);
    FakeSocket.all[0].serverSend({ t: "pong" });
    vi.advanceTimersByTime(5_000);
    await settle();
    expect([t.kind, host.tries]).toEqual(["socket", 0]);
    away(RETURN_AFTER_MS - 1000);
    vi.advanceTimersByTime(RETURN_HTTP_MS + 100);
    await settle();
    expect(host.tries).toBe(0);
    t.close();
  });

  it("a new socket that hangs after the return does not cost seconds either", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    // The link was gone before the page went away: the socket connects anew on the return and hangs (the Safari symptom).
    FakeSocket.all[0].serverClose(1006);
    away(RETURN_AFTER_MS + 1000);
    vi.advanceTimersByTime(RETURN_HTTP_MS);
    await settle();
    expect(t.kind).toBe("http");
    t.close();
  });

  it("gone again at once, still pairing, or closed: no attempt", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    signInSocket(FakeSocket.all[0]);
    away(RETURN_AFTER_MS + 1000);
    show("hidden");
    vi.advanceTimersByTime(RETURN_HTTP_MS + 10);
    await settle();
    expect(host.tries).toBe(0);
    away(RETURN_AFTER_MS + 1000);
    t.close();
    vi.advanceTimersByTime(RETURN_HTTP_MS + 10);
    await settle();
    const pairing = start(host, { pairSecret: vector.secretS, name: vector.name });
    await settle();
    away(RETURN_AFTER_MS + 1000);
    vi.advanceTimersByTime(RETURN_HTTP_MS + 10);
    await settle();
    expect(host.tries).toBe(0);
    pairing.close();
  });

  it("removed on the PC, or a page from before an update: back in front it signs in nowhere with the old key", async () => {
    for (const [ended, end] of [["unpaired", (socket: FakeSocket) => socket.serverClose(4403)],
      ["outdated", (socket: FakeSocket) => socket.serverSend({ t: "ready", tier: "view", scopes: [], cap: "c", secure: false, layout: null, appVersion: "9.9.10" })]] as const) {
      FakeSocket.all = [];
      const host = new FakeHost();
      const t = start(host);
      const states: TransportState[] = [];
      t.onState((s) => states.push(s));
      await settle();
      if (ended === "unpaired") signInSocket(FakeSocket.all[0]); else FakeSocket.all[0].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
      end(FakeSocket.all[0]);
      await settle();
      expect(states.at(-1)).toBe(ended);
      const sockets = FakeSocket.all.length;
      away(RETURN_AFTER_MS + 1000);
      vi.advanceTimersByTime(RETURN_HTTP_MS + 10);
      await settle();
      expect([ended, host.tries, FakeSocket.all.length, t.kind, states.at(-1)]).toEqual([ended, 0, sockets, "socket", ended]);
      t.close();
    }
  });

  it("notices a return that no visibility change announced: the clock jumped, or the page came back from the browser's history", async () => {
    const others = new Map<string, (event: { persisted?: boolean }) => void>();
    vi.stubGlobal("addEventListener", (name: string, fn: (event: { persisted?: boolean }) => void) => { others.set(name, fn); });
    vi.stubGlobal("removeEventListener", (name: string) => { others.delete(name); });
    for (const back of ["clock", "pageshow"]) {
      FakeSocket.all = [];
      const host = new FakeHost();
      const t = start(host);
      const states: TransportState[] = [];
      t.onState((s) => states.push(s));
      await settle();
      signInSocket(FakeSocket.all[0]);
      vi.advanceTimersByTime(6_000);
      expect(states.at(-1)).toBe("open");
      vi.setSystemTime(Date.now() + 60_000);
      if (back === "clock") vi.advanceTimersByTime(5_000); else { others.get("pageshow")!({ persisted: false }); expect(states.at(-1)).toBe("open"); others.get("pageshow")!({ persisted: true }); }
      expect([back, states.at(-1)]).toEqual([back, "connecting"]);
      vi.advanceTimersByTime(RETURN_HTTP_MS);
      await settle();
      expect([back, t.kind]).toEqual([back, "http"]);
      t.close();
      expect(others.has("pageshow")).toBe(false);
    }
  });

  it("after promote, init is asked again and the new image base is used", async () => {
    vi.resetModules();
    const transportModule = await import("../transport");
    const bridge = await import("../bridge");
    const fresh = await import("./httpTransport");
    const host = new FakeHost();
    const t = fresh.createDeviceTransport(WS, creds, { WebSocketImpl: FakeSocket, fetchImpl: host.fetch, pageVersion: "9.9.9", backoff: fixed });
    transportModule.setTransport(t, "remote");
    const states: TransportState[] = [];
    const inits: unknown[] = [];
    let ready = 0;
    t.onState((s) => states.push(s));
    bridge.onReconnectInit((init) => inits.push(init));
    bridge.onLinkReady(() => { ready++; });
    await settle();
    vi.advanceTimersByTime(4000); // HTTP opens: the page's first open, nothing to ask again
    await settle();
    expect(t.kind).toBe("http");
    expect(host.commands()).toHaveLength(0);
    expect(ready).toBe(1);
    await keepAlive(host, 60_000);
    signInSocket(FakeSocket.all[1]); // a new session on the PC, the page never saw the link drop
    expect(t.kind).toBe("socket");
    expect(states).toEqual(["connecting", "open"]);
    const init = FakeSocket.all[1].sent.find((f) => f.method === "init")!;
    expect(init).toBeDefined();
    const media = { type: "image", url: "/m/NEWCAP/media/Strand.png", name: "Strand.png" };
    FakeSocket.all[1].serverSend({ id: init.id, result: { profile: { settings: { backgroundMedia: media } } } });
    await settle();
    expect(inits).toEqual([{ profile: { settings: { backgroundMedia: media } } }]);
    expect(ready).toBe(2); // the Home Assistant interest is renewed on the new session
    t.close();
  });

  /** The device transport behind the real bridge, as on the phone page. */
  async function withBridge(host: FakeHost) {
    vi.resetModules();
    const transportModule = await import("../transport");
    const bridge = await import("../bridge");
    const fresh = await import("./httpTransport");
    const t = fresh.createDeviceTransport(WS, creds, { WebSocketImpl: FakeSocket, fetchImpl: host.fetch, pageVersion: "9.9.9", backoff: fixed });
    transportModule.setTransport(t, "remote");
    const inits: unknown[] = [];
    const seen = { ready: 0 };
    bridge.onReconnectInit((init) => inits.push(init));
    bridge.onLinkReady(() => { seen.ready++; });
    return { t, bridge, inits, seen };
  }
  const initsOver = (host: FakeHost) => host.commands().filter((c) => c.body.method === "init");

  it("401 → new sign-in on the same slot → init asked again, once", async () => {
    const host = new FakeHost();
    const { t, bridge, inits, seen } = await withBridge(host);
    await settle();
    vi.advanceTimersByTime(4000); // HTTP opens with S1
    await settle();
    expect(seen.ready).toBe(1);
    host.endedSessions.add("S1"); // the PC ended S1 meanwhile (grace, restart of the server)
    const pending = bridge.call("ha.events", { days: 1 }).catch((e: Error) => e.message);
    await settle();
    expect(await pending).toBe("Verbindung zum PC getrennt.");
    vi.advanceTimersByTime(1000); // the same HTTP transport signs in again
    await settle();
    expect(t.kind).toBe("http");
    expect(host.signIns()).toBe(2);
    const asked = initsOver(host);
    expect(asked.map((c) => c.headers["X-ED-Session"])).toEqual(["S2"]); // once, on the new session
    host.lastStream().push(frame({ id: asked[0].body.id, result: { cap: "S2" } }));
    await settle();
    expect(inits).toEqual([{ cap: "S2" }]);
    expect(seen.ready).toBe(2);
    t.close();
  });

  it("a stream attached again to an ended session signs in anew and asks init again, once", async () => {
    const host = new FakeHost();
    const { t, inits } = await withBridge(host);
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    host.endedSessions.add("S1");
    host.lastStream().end(); // the link breaks; attaching again finds S1 ended (401)
    await settle();
    vi.advanceTimersByTime(1000);
    await settle();
    expect(host.seen.filter((s) => s.path === "/api/stream").map((s) => s.headers["X-ED-Session"])).toEqual(["S1", "S1", "S2"]);
    const asked = initsOver(host);
    expect(asked.map((c) => c.headers["X-ED-Session"])).toEqual(["S2"]);
    host.lastStream().push(frame({ id: asked[0].body.id, result: { cap: "S2" } }));
    await settle();
    expect(inits).toEqual([{ cap: "S2" }]);
    t.close();
  });

  it("any new session on an open link asks init again once, whatever made it", async () => {
    const host = new FakeHost();
    const { t, inits, seen } = await withBridge(host);
    await settle();
    const socket = FakeSocket.all[0];
    signInSocket(socket); // first session: the page's own start asks for everything
    expect(socket.sent.some((f) => f.method === "init")).toBe(false);
    signInSocket(socket); // a new session on the very same link, no drop in between
    const asked = socket.sent.filter((f) => f.method === "init");
    expect(asked).toHaveLength(1);
    socket.serverSend({ id: asked[0].id, result: { cap: "second" } });
    await settle();
    expect(inits).toEqual([{ cap: "second" }]);
    expect(seen.ready).toBe(2);
    expect(t.kind).toBe("socket");
    t.close();
  });

  it("a replaced link ends as soon as no call it carried still waits for an answer", async () => {
    const host = new FakeHost();
    host.commandStatus = (body) => (body.id === "refused" ? 409 : 202);
    const t = start(host);
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    t.send({ id: "forgotten", method: "media.apps", args: {} }); // the bridge gives up on it after 90 s
    await settle();
    await keepAlive(host, 50_000);
    t.send({ id: "refused", method: "media.apps", args: {} }); // the PC drops it: no answer will come
    await settle();
    await keepAlive(host, 50_000); // meanwhile the socket try 60 s after the switch hung and was dropped
    expect(FakeSocket.all).toHaveLength(2);
    show("hidden");
    show("visible");
    await settle();
    signInSocket(FakeSocket.all[2]);
    expect(t.kind).toBe("socket");
    await settle();
    // Nothing left to wait for: the HTTP session is left at once, not after 20 s.
    expect(host.byes()).toEqual(["S1"]);
    t.close();
  });

  it("never sends a call late that the bridge has already given up on", async () => {
    const host = new FakeHost();
    host.reachable = false;
    const t = start(host);
    await settle();
    t.send({ id: "toggle", method: "ha.toggle", args: { entity: "light.desk" } }); // the socket hangs, the PC is away
    await vi.advanceTimersByTimeAsync(91_000); // the page has shown the toggle as failed by now
    t.send({ id: "fresh", method: "media.apps", args: {} });
    host.reachable = true;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.kind).toBe("http");
    expect(host.commands().map((c) => c.body.id)).toEqual(["fresh"]);
    t.close();
  });

  it("plans no socket try once the PC no longer knows the device", async () => {
    const host = new FakeHost();
    const gone: string[] = [];
    const t = start(host, creds, { onUnpaired: () => gone.push("x") });
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    host.lastStream().push(frame({ t: "bye", reason: "revoked" }) + frame({ t: "close", code: 4403 }));
    await settle();
    expect(states.at(-1)).toBe("unpaired");
    expect(gone).toEqual(["x"]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(FakeSocket.all).toHaveLength(1);
    t.close();
  });

  it("setCredentials starts over on the WebSocket through closed", async () => {
    const host = new FakeHost();
    const t = start(host);
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    t.setCredentials({ device: "dev-2", key: vector.deviceKey });
    expect(states.slice(-2)).toEqual(["closed", "connecting"]);
    expect(t.kind).toBe("socket");
    await settle();
    FakeSocket.all.at(-1)!.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(FakeSocket.all.at(-1)!.sent.find((f) => f.t === "auth")?.device).toBe("dev-2");
    t.setCredentials(null);
    expect(states.at(-1)).toBe("unpaired");
    expect(t.ready()).toBe(false);
    t.close();
  });
});
