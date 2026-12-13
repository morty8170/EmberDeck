// The HTTP fallback of the phone page: sign-in, the event stream, commands one at a time, the host's close codes, a
// lost stream, and the switch from a stuck WebSocket (and back on the next return to the front).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authMac, commandMac, fromB64u, sessionKey } from "./protocol";
import vector from "./protocol-vector-v1.json";
import type { TransportState } from "../transportTypes";
import type { SocketLike } from "./socketTransport";
import { createDeviceTransport, httpBase, httpTransport, type ReaderLike, type ResponseLike } from "./httpTransport";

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
  auth: (body: Record<string, unknown>) => { status: number; body: unknown } = () => ({ status: 200, body: this.ready() });
  /** Status of /api/stream (default 200 with a new stream). */
  streamStatus = 200;
  /** Held /api/cmd answers (resolve with a status). */
  holdCommands = false;
  held: ((status: number) => void)[] = [];
  appVersion = "9.9.9";
  sessions = 0;

  ready() { this.sessions++; return { t: "ready", tier: "view", scopes: [], cap: "c", secure: false, layout: null, appVersion: this.appVersion, session: "S" + this.sessions }; }
  paths() { return this.seen.map((s) => s.path); }
  commands() { return this.seen.filter((s) => s.path === "/api/cmd" && !("t" in s.body)); }
  lastStream() { return this.streams.at(-1)!; }

  fetch = (url: string, init: RequestInit): Promise<ResponseLike> => {
    expect(url.startsWith(BASE + "/api/")).toBe(true);
    const path = url.slice(BASE.length);
    const headers = init.headers as Record<string, string>;
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    this.seen.push({ path, headers, body, init });
    const json = (status: number, value: unknown): ResponseLike => ({ status, text: async () => JSON.stringify(value), body: null });
    const empty = (status: number): ResponseLike => ({ status, text: async () => "", body: null });
    switch (path) {
      case "/api/session": return Promise.resolve(json(200, { t: "challenge", v: 1, nonceS: vector.nonceS, session: "pending-" + this.seen.length }));
      case "/api/auth": { const a = this.auth(body); return Promise.resolve(json(a.status, a.body)); }
      case "/api/stream": {
        if (this.streamStatus !== 200) return Promise.resolve(empty(this.streamStatus));
        const stream = new FakeStream();
        this.streams.push(stream);
        init.signal?.addEventListener("abort", () => { stream.aborted = true; stream.end(); });
        return Promise.resolve({ status: 200, text: async () => "", body: stream });
      }
      case "/api/cmd":
        if (this.holdCommands) return new Promise((resolve) => this.held.push((status) => resolve(empty(status))));
        return Promise.resolve(empty(202));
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
    expect(t.kind).toBe("http");
    t.close();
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
  serverSend(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) }); }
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

  it("falls back after two failed connects in a row", async () => {
    const host = new FakeHost();
    const t = start(host);
    await settle();
    FakeSocket.all[0].serverClose(1006);
    vi.advanceTimersByTime(1000);
    await settle();
    expect(FakeSocket.all).toHaveLength(2);
    expect(host.seen).toHaveLength(0);
    FakeSocket.all[1].serverClose(1006);
    await settle();
    expect(t.kind).toBe("http");
    expect(host.paths()[0]).toBe("/api/session");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(2); // no socket retries while on HTTP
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

  it("tries the WebSocket again on the next return to the front", async () => {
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
    expect(host.lastStream().aborted).toBe(true);
    expect(t.kind).toBe("socket");
    expect(states.slice(-2)).toEqual(["closed", "connecting"]); // the page asks init again once open
    signInSocket(FakeSocket.all[1]);
    expect(states.at(-1)).toBe("open");
    vi.advanceTimersByTime(10_000);
    expect(t.kind).toBe("socket");

    // Stuck again: back to HTTP after 4 s.
    show("hidden"); show("visible");
    FakeSocket.all[1].serverClose(1006);
    vi.advanceTimersByTime(1000);
    await settle();
    vi.advanceTimersByTime(4000);
    await settle();
    expect(t.kind).toBe("http");
    t.close();
    expect(page.listeners.size).toBe(0);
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
