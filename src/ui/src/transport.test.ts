// The transport behind the bridge: ids without crypto.randomUUID, pending calls on a lost link, init after a
// reconnect, and the same commands over the WebView2 and the socket transport.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authMac, b64u, commandMac, compareCode, fromB64u, readyMac, sessionKey } from "./remote/protocol";
import vector from "./remote/protocol-vector-v1.json";
import type { HostRequest, HostTransport, TransportState } from "./transportTypes";
import type { SocketLike } from "./remote/socketTransport";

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

const K = fromB64u(vector.deviceKey);
const creds = { device: "dev-1", key: vector.deviceKey };
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

/** Plays the host's side of the sign-in on a fresh socket. */
function signIn(socket: FakeSocket, appVersion = "9.9.9") {
  socket.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
  const auth = socket.sent.find((f) => f.t === "auth")!;
  expect(auth.mac).toBe(authMac(K, vector.nonceS, auth.nonceC as string));
  socket.serverSend({ t: "ready", tier: "view", scopes: {}, cap: {}, secure: false, layout: null, appVersion });
  return auth;
}

async function freshBridge() {
  vi.resetModules();
  const transport = await import("./transport");
  const bridge = await import("./bridge");
  const sockets = await import("./remote/socketTransport");
  return { transport, bridge, sockets };
}

beforeEach(() => { FakeSocket.all = []; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("newId", () => {
  it("newId works without crypto.randomUUID", async () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
    const { newId } = await import("./ids");
    const ids = new Set(Array.from({ length: 50 }, newId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("bridge over a transport", () => {
  function fakeTransport() {
    const sent: HostRequest[] = [];
    let deliver: (d: unknown) => void = () => undefined;
    const listeners = new Set<(s: TransportState) => void>();
    const sessions = new Set<() => void>();
    const t: HostTransport & { emit(s: TransportState): void; newSession(): void } = {
      kind: "socket",
      send: (m) => { sent.push(m); },
      onMessage: (h) => { deliver = h; },
      ready: () => true,
      onState: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
      onSession: (fn) => { sessions.add(fn); return () => sessions.delete(fn); },
      emit: (s) => { for (const fn of [...listeners]) fn(s); },
      newSession: () => { for (const fn of [...sessions]) fn(); },
    };
    return { t, sent, deliver: (d: unknown) => deliver(d) };
  }

  it("asks init again when the link moves to a new session without a drop, and says the link is ready", async () => {
    const { transport, bridge } = await freshBridge();
    const f = fakeTransport();
    transport.setTransport(f.t, "remote");
    const results: unknown[] = [];
    let ready = 0;
    bridge.onReconnectInit((r) => results.push(r));
    bridge.onLinkReady(() => { ready++; });
    f.t.newSession(); // before the page ever had the link: its own start asks for everything
    expect(f.sent).toHaveLength(0);
    expect(ready).toBe(0);
    f.t.emit("open");
    expect(f.sent).toHaveLength(0);
    expect(ready).toBe(1);
    const pending = bridge.call("ha.events", { days: 1 });
    f.t.newSession(); // the switch between socket and HTTP: a new session, the link never went down
    expect(f.sent.map((m) => m.method)).toEqual(["ha.events", "init"]);
    expect(ready).toBe(2);
    f.deliver({ id: f.sent[1].id, result: { marker: 2 } });
    f.deliver({ id: f.sent[0].id, result: [] });
    await flush();
    expect(results).toEqual([{ marker: 2 }]);
    await expect(pending).resolves.toEqual([]); // calls of the old session are not rejected
    // A normal reconnect asks once, as before.
    f.t.emit("closed");
    f.t.emit("open");
    expect(f.sent.map((m) => m.method)).toEqual(["ha.events", "init", "init"]);
    expect(ready).toBe(3);
  });

  it("rejects pending calls when closed", async () => {
    const { transport, bridge } = await freshBridge();
    const f = fakeTransport();
    transport.setTransport(f.t, "remote");
    f.t.emit("open");
    const p = bridge.call("ha.events", { days: 7 });
    const caught = p.catch((e: Error) => e.message);
    f.t.emit("closed");
    expect(await caught).toBe("Verbindung zum PC getrennt.");
    // and while the link is down, new calls fail at once
    await expect(bridge.call("ha.events", { days: 1 })).rejects.toThrow("Verbindung zum PC getrennt.");
    expect(f.sent).toHaveLength(1);
  });

  it("asks init again once the link is back, not on the first open", async () => {
    const { transport, bridge } = await freshBridge();
    const f = fakeTransport();
    transport.setTransport(f.t, "remote");
    const results: unknown[] = [];
    bridge.onReconnectInit((r) => results.push(r));
    f.t.emit("open");
    expect(f.sent).toHaveLength(0);
    f.t.emit("closed");
    f.t.emit("connecting");
    f.t.emit("open");
    expect(f.sent.map((m) => m.method)).toEqual(["init"]);
    f.deliver({ id: f.sent[0].id, result: { marker: 1 } });
    await flush();
    expect(results).toEqual([{ marker: 1 }]);
  });

  it("defaults to the panel role and the WebView2 transport", async () => {
    const posted: unknown[] = [];
    vi.stubGlobal("window", { chrome: { webview: { postMessage: (m: unknown) => posted.push(m), addEventListener: () => undefined } } });
    const { transport, bridge } = await freshBridge();
    expect(transport.hostRole()).toBe("panel");
    expect(transport.getTransport().kind).toBe("webview");
    expect(bridge.nativeAvailable()).toBe(true);
    void bridge.call("init");
    expect(posted).toHaveLength(1);
  });
});

describe("socket transport", () => {
  // Exact delays (1 s, 2 s, 4 s ...) instead of the jittered default.
  const opts = (extra = {}) => ({ WebSocketImpl: FakeSocket, pageVersion: "9.9.9", backoff: (n: number) => Math.min(1000 * 2 ** n, 15_000), ...extra });
  const hidden = { visibilityState: "visible" as string, listeners: new Map<string, () => void>() };
  const stubDocument = () => {
    hidden.visibilityState = "visible"; hidden.listeners.clear();
    vi.stubGlobal("document", {
      get visibilityState() { return hidden.visibilityState; },
      addEventListener: (n: string, h: () => void) => { hidden.listeners.set(n, h); },
      removeEventListener: (n: string) => { hidden.listeners.delete(n); },
    });
  };
  const comeBack = () => { hidden.visibilityState = "visible"; hidden.listeners.get("visibilitychange")?.(); };

  it("helloCarriesClientInfo: the socket identifies the preview platform, client info only in the app", async () => {
    const { sockets } = await freshBridge();
    vi.stubGlobal("navigator", { userAgent: "iPhone", standalone: true });
    const first = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    await flush();
    FakeSocket.all[0].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(FakeSocket.all[0].sent.find((f) => f.t === "hello")).not.toHaveProperty("client");
    expect(FakeSocket.all[0].sent.find((f) => f.t === "hello")).toMatchObject({ platform: "ios" });
    first.close();
    vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 1, version: "1.0.0", code: 1, webview: "124", via: "wifi" }) });
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    await flush();
    FakeSocket.all.at(-1)!.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(FakeSocket.all.at(-1)!.sent.find((f) => f.t === "hello")).toMatchObject({ platform: "android", client: { app: 1, version: "1.0.0", webview: "124" } });
    t.close();
  });

  it("delivers a call made right after the transport was created", async () => {
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    t.send({ id: "early", method: "init", args: {} });
    await flush();
    const s = FakeSocket.all[0];
    expect(s.sent.some((f) => f.method)).toBe(false);
    signIn(s);
    expect(s.sent.find((f) => f.method)).toMatchObject({ id: "early", method: "init", seq: 1 });
    t.close();
  });

  it("drops a silent link at once: state closed, new socket after the backoff", async () => {
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    const s = FakeSocket.all[0];
    signIn(s);
    vi.advanceTimersByTime(15_000);
    vi.advanceTimersByTime(10_000);
    expect(s.closed).toBe(true);
    expect(states.at(-1)).toBe("closed"); // not waiting for an onclose that may never come
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    t.close();
  });

  it("reconnects at once when the page comes back while the link is closed", async () => {
    stubDocument();
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    await flush();
    for (let i = 0; i < 3; i++) { FakeSocket.all.at(-1)!.serverClose(1006); vi.advanceTimersByTime(20_000); }
    FakeSocket.all.at(-1)!.serverClose(1006); // waiting for a long backoff now
    const before = FakeSocket.all.length;
    hidden.visibilityState = "hidden"; hidden.listeners.get("visibilitychange")!();
    expect(FakeSocket.all).toHaveLength(before);
    comeBack();
    expect(FakeSocket.all).toHaveLength(before + 1);
    // the backoff starts from the beginning again
    FakeSocket.all.at(-1)!.serverClose(1006);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(before + 2);
    t.close();
    expect(hidden.listeners.size).toBe(0);
  });

  it("checks an open link with a ping when the page comes back and drops it after 3 s of silence", async () => {
    stubDocument();
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    const s = FakeSocket.all[0];
    signIn(s);
    comeBack();
    expect(s.sent.filter((f) => f.t === "ping")).toHaveLength(1);
    // Until the PC answers the link counts as "connecting": the page marks its data as old at once.
    expect(states.at(-1)).toBe("connecting");
    s.serverSend({ t: "pong" });
    expect(states.at(-1)).toBe("open");
    vi.advanceTimersByTime(3000);
    expect(s.closed).toBe(false);
    comeBack();
    vi.advanceTimersByTime(2999);
    expect(s.closed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(s.closed).toBe(true);
    expect(states).toContain("closed");
    // A dead link after the lock screen is replaced at once, not after the backoff (1 s here).
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);
    t.close();
  });

  it("jitters the default backoff by at most 20 %", async () => {
    const { sockets } = await freshBridge();
    expect(sockets.backoffMs(0, () => 0)).toBe(800);
    expect(sockets.backoffMs(0, () => 1)).toBeCloseTo(1200, 6);
    expect(sockets.backoffMs(10, () => 0.5)).toBe(15_000);
    expect(sockets.backoffMs(10, () => 1)).toBeCloseTo(18_000, 6);
  });

  it("reconnects at once after close 4000 only once per paired frame", async () => {
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", { pairSecret: vector.secretS, name: vector.name }, opts());
    await flush();
    FakeSocket.all[0].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    FakeSocket.all[0].serverSend({ t: "paired", device: "dev-9" });
    FakeSocket.all[0].serverClose(4000);
    vi.advanceTimersByTime(0);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1].serverClose(4000); // no paired frame this time: ordinary backoff
    vi.advanceTimersByTime(0);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(3);
    t.close();
  });

  it("is unpaired when the key or secret is malformed", async () => {
    const { sockets } = await freshBridge();
    const gone: string[] = [];
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", { device: "d", key: "!!not base64!!" }, opts({ onUnpaired: () => gone.push("key") }));
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    FakeSocket.all[0].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(states.at(-1)).toBe("unpaired");
    expect(gone).toEqual(["key"]);
    expect(FakeSocket.all[0].sent.some((f) => f.t === "auth")).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);

    const p = sockets.socketTransport("ws://192.0.2.5:47823/ws", { pairSecret: "%%%", name: "x" }, opts({ onUnpaired: () => gone.push("secret") }));
    await flush();
    FakeSocket.all[1].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(gone).toEqual(["key", "secret"]);
    expect(p.ready()).toBe(true);
  });

  it("refuses a pairWait whose code differs from the one computed here", async () => {
    const { sockets } = await freshBridge();
    const waits: string[] = [];
    const gone: string[] = [];
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", { pairSecret: vector.secretS, name: vector.name },
      opts({ onPairWait: (c: string) => waits.push(c), onUnpaired: () => gone.push("x") }));
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    FakeSocket.all[0].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    FakeSocket.all[0].serverSend({ t: "pairWait", compare: "000000" });
    expect(waits).toEqual([]);
    expect(gone).toEqual(["x"]);
    expect(states.at(-1)).toBe("unpaired");
  });

  it("is outdated when the host speaks another protocol version", async () => {
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    FakeSocket.all[0].serverSend({ t: "challenge", v: 2, nonceS: vector.nonceS });
    expect(states.at(-1)).toBe("outdated");
    expect(FakeSocket.all[0].sent.some((f) => f.t === "auth")).toBe(false);
  });

  it("hands identify and bye frames to onControl", async () => {
    const { sockets } = await freshBridge();
    const seen: unknown[] = [];
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts({ onControl: (f: unknown) => seen.push(f) }));
    await flush();
    const s = FakeSocket.all[0];
    signIn(s);
    s.serverSend({ t: "identify", name: "Testgerät" });
    s.serverSend({ t: "bye", reason: "update" });
    expect(seen).toEqual([{ t: "identify", name: "Testgerät" }, { t: "bye", reason: "update" }]);
    t.close();
  });

  it("setCredentials goes through closed before connecting, and the outbox is dropped when the link goes down", async () => {
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    const first = FakeSocket.all[0];
    signIn(first);
    t.setCredentials(creds);
    expect(states.slice(-3)).toEqual(["open", "closed", "connecting"]);
    expect(first.closed).toBe(true);
    t.send({ id: "q", method: "init", args: {} });
    FakeSocket.all[1].serverClose(1006); // down before sign-in: the queued call is not sent later
    vi.advanceTimersByTime(1000);
    signIn(FakeSocket.all[2]);
    expect(FakeSocket.all[2].sent.some((f) => f.method)).toBe(false);
    t.close();
  });

  it("signs in, signs commands and carries the answers", async () => {
    const { transport, bridge, sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    transport.setTransport(t, "remote");
    await flush();
    const s = FakeSocket.all[0];
    const auth = signIn(s);
    const Ks = sessionKey(K, vector.nonceS, auth.nonceC as string);
    const p = bridge.call("ha.events", { days: 7 });
    const cmd = s.sent.find((f) => f.method === "ha.events")!;
    expect(cmd.seq).toBe(1);
    expect(cmd.a).toBe(JSON.stringify({ days: 7 }));
    expect(cmd.mac).toBe(commandMac(Ks, 1, "ha.events", cmd.a as string));
    s.serverSend({ id: cmd.id, result: [1] });
    await expect(p).resolves.toEqual([1]);
    bridge.call("ha.events", { days: 2 }).catch(() => undefined);
    expect(s.sent.filter((f) => f.method).map((f) => f.seq)).toEqual([1, 2]);
    t.close();
  });

  it("queues calls made while connecting and sends them after sign-in", async () => {
    const { transport, bridge, sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    transport.setTransport(t, "remote");
    await flush();
    bridge.call("init").catch(() => undefined);
    const s = FakeSocket.all[0];
    expect(s.sent.some((f) => f.method)).toBe(false);
    signIn(s);
    expect(s.sent.filter((f) => f.method).map((f) => f.method)).toEqual(["init"]);
    t.close();
  });

  it("reconnects with backoff and calls init again", async () => {
    const { transport, bridge, sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    transport.setTransport(t, "remote");
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    signIn(FakeSocket.all[0]);
    expect(states).toContain("open");
    const first = bridge.call("ha.events", { days: 7 }).catch((e: Error) => e.message);
    FakeSocket.all[0].serverClose(1006);
    expect(await first).toBe("Verbindung zum PC getrennt.");
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(999);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2); // after 1 s
    FakeSocket.all[1].serverClose(1006);
    vi.advanceTimersByTime(1999);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(3); // after 2 s: the delay doubles
    signIn(FakeSocket.all[2]);
    expect(FakeSocket.all[2].sent.filter((f) => f.method).map((f) => f.method)).toEqual(["init"]);
    expect(FakeSocket.all[2].sent.find((f) => f.method)!.seq).toBe(1);
    // a successful sign-in resets the backoff
    FakeSocket.all[2].serverClose(1006);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(4);
    t.close();
  });

  it("outdated state when appVersion differs", async () => {
    const { transport, sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    transport.setTransport(t, "remote");
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    const s = FakeSocket.all[0];
    signIn(s, "0.0.1");
    expect(states.at(-1)).toBe("outdated");
    expect(states).not.toContain("open");
    expect(s.closed).toBe(true);
    s.serverClose(1000);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1); // a reload is needed, no retry loop
  });

  it("is unpaired without credentials and after a refused sign-in or revoked device", async () => {
    const { sockets } = await freshBridge();
    const none = sockets.socketTransport("ws://192.0.2.5:47823/ws", null, opts());
    const noneStates: TransportState[] = [];
    none.onState((s) => noneStates.push(s));
    await flush();
    expect(noneStates).toEqual(["unpaired"]);
    expect(none.ready()).toBe(false);
    expect(FakeSocket.all).toHaveLength(0);

    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await flush();
    FakeSocket.all[0].serverClose(4403);
    expect(states.at(-1)).toBe("unpaired");
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("pairs: sends proof, reports the compare code, keeps the new key and signs in after close 4000", async () => {
    const { sockets } = await freshBridge();
    const waits: string[] = [];
    const paired: { device: string; key: string }[] = [];
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", { pairSecret: vector.secretS, name: vector.name },
      opts({ onPairWait: (c: string) => waits.push(c), onPaired: (c: { device: string; key: string }) => paired.push(c) }));
    await flush();
    const s = FakeSocket.all[0];
    s.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const pair = s.sent.find((f) => f.t === "pair")!;
    expect(pair.name).toBe(vector.name);
    const expected = compareCode(fromB64u(vector.secretS), vector.nonceS, pair.nonceC as string);
    s.serverSend({ t: "pairWait", compare: expected });
    expect(waits).toEqual([expected]);
    s.serverSend({ t: "paired", device: "dev-9" });
    expect(paired).toHaveLength(1);
    expect(paired[0].device).toBe("dev-9");
    expect(b64u(fromB64u(paired[0].key))).toBe(paired[0].key);
    s.serverClose(4000);
    vi.advanceTimersByTime(0);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1].serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(FakeSocket.all[1].sent.find((f) => f.t === "auth")?.device).toBe("dev-9");
    t.close();
  });

  it("pings every 15 s and reconnects when no pong comes", async () => {
    const { sockets } = await freshBridge();
    const t = sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, opts());
    await flush();
    const s = FakeSocket.all[0];
    signIn(s);
    vi.advanceTimersByTime(15_000);
    expect(s.sent.filter((f) => f.t === "ping")).toHaveLength(1);
    s.serverSend({ t: "pong" });
    vi.advanceTimersByTime(10_000);
    expect(s.closed).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(s.sent.filter((f) => f.t === "ping")).toHaveLength(2);
    vi.advanceTimersByTime(10_000);
    expect(s.closed).toBe(true);
    t.close();
  });
});

describe("the same command over both transports", () => {
  it("sends method and arguments and resolves with the answer", async () => {
    // WebView2
    const posted: Array<{ id: string; method: string; args: unknown }> = [];
    let deliver: (d: { data: unknown }) => void = () => undefined;
    vi.stubGlobal("window", { chrome: { webview: { postMessage: (m: never) => posted.push(m), addEventListener: (_: string, h: never) => { deliver = h; } } } });
    let { bridge } = await freshBridge();
    let p = bridge.call("ha.events", { days: 7 });
    expect(posted[0]).toMatchObject({ method: "ha.events", args: { days: 7 } });
    deliver({ data: { id: posted[0].id, result: [7] } });
    await expect(p).resolves.toEqual([7]);
    vi.unstubAllGlobals();

    // socket
    const fresh = await freshBridge();
    bridge = fresh.bridge;
    const t = fresh.sockets.socketTransport("ws://192.0.2.5:47823/ws", creds, { WebSocketImpl: FakeSocket, pageVersion: "9.9.9" });
    fresh.transport.setTransport(t, "remote");
    await flush();
    const s = FakeSocket.all[0];
    signIn(s);
    p = bridge.call("ha.events", { days: 7 });
    const cmd = s.sent.find((f) => f.method === "ha.events")!;
    expect(JSON.parse(cmd.a as string)).toEqual({ days: 7 });
    s.serverSend({ id: cmd.id, result: [7] });
    await expect(p).resolves.toEqual([7]);
    t.close();
  });
});
