// The size a phone or tablet reports to the PC (its preview in the device centre follows it): once per turn, after the
// page has settled, and always the size the turn ended with. Over the WebSocket and over HTTP.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { httpTransport, type ResponseLike } from "./httpTransport";
import { fromB64u, readyMac } from "./protocol";
import vector from "./protocol-vector-v1.json";
import { SIZE_SETTLE_MS } from "./screenReport";
import { socketTransport, type SocketLike } from "./socketTransport";

const creds = { device: "dev-1", key: vector.deviceKey };
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const readyFrame = (nonceC: string) => ({ t: "ready", tier: "view", scopes: [], cap: "c", secure: false, layout: null, appVersion: "9.9.9", session: "S1",
  mac: readyMac(fromB64u(vector.deviceKey), vector.nonceS, nonceC) });

const listeners = new Map<string, Set<() => void>>();
const fire = (name: string) => { for (const listener of [...listeners.get(name) ?? []]) listener(); };
const resize = (w: number, h: number, event = "resize") => { vi.stubGlobal("innerWidth", w); vi.stubGlobal("innerHeight", h); fire(event); };

/** A signed-in transport and the "vis" frames the PC got from it. */
async function socket() {
  const sent: Record<string, unknown>[] = [];
  let ws!: SocketLike;
  class Socket implements SocketLike {
    onopen: SocketLike["onopen"] = null; onmessage: SocketLike["onmessage"] = null; onclose: SocketLike["onclose"] = null; onerror: SocketLike["onerror"] = null;
    constructor() { ws = this; }
    send(data: string) { sent.push(JSON.parse(data) as Record<string, unknown>); }
    close() { /* the test decides */ }
  }
  const transport = socketTransport("ws://192.0.2.5:47823/ws", creds, { WebSocketImpl: Socket, pageVersion: "9.9.9" });
  await settle();
  const receive = (frame: unknown) => ws.onmessage?.({ data: JSON.stringify(frame) });
  receive({ t: "challenge", v: 1, nonceS: vector.nonceS });
  receive(readyFrame(sent.find((f) => f.t === "auth")!.nonceC as string));
  return { transport, hello: () => sent.find((f) => f.t === "hello")!, screens: () => sent.filter((f) => f.t === "vis").map((f) => f.screen), sizes: () => sent.filter((f) => f.t === "vis").map((f) => [f.w, f.h, f.visible]) };
}
async function http() {
  const sent: Record<string, unknown>[] = [], hellos: Record<string, unknown>[] = [];
  const answer = (value: unknown): ResponseLike => ({ status: 200, text: async () => JSON.stringify(value), body: null });
  const transport = httpTransport("http://192.0.2.5:47823", creds, { pageVersion: "9.9.9", watchVisibility: true, fetchImpl: (url, init) => {
    const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
    if (url.endsWith("/api/session")) hellos.push(body);
    if (url.endsWith("/api/session")) return Promise.resolve(answer({ t: "challenge", v: 1, nonceS: vector.nonceS, session: "p1" }));
    if (url.endsWith("/api/auth")) return Promise.resolve(answer(readyFrame(body.nonceC as string)));
    if (url.endsWith("/api/stream")) return Promise.resolve({ status: 200, text: async () => "", body: { getReader: () => ({ read: () => new Promise<never>(() => undefined), cancel: async () => undefined }) } });
    sent.push(body);
    return Promise.resolve({ status: 202, text: async () => "", body: null });
  } });
  await settle();
  return { transport, hello: () => hellos[0], screens: () => sent.filter((f) => f.t === "vis").map((f) => f.screen), sizes: () => sent.filter((f) => f.t === "vis").map((f) => [f.w, f.h, f.visible]) };
}

beforeEach(() => {
  vi.useFakeTimers();
  listeners.clear();
  vi.stubGlobal("addEventListener", (name: string, listener: () => void) => { listeners.set(name, (listeners.get(name) ?? new Set()).add(listener)); });
  vi.stubGlobal("removeEventListener", (name: string, listener: () => void) => { listeners.get(name)?.delete(listener); });
  const page = { visibilityState: "visible", addEventListener: globalThis.addEventListener, removeEventListener: globalThis.removeEventListener };
  vi.stubGlobal("document", page);
  resize(390, 844);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe.each([["WebSocket", socket], ["HTTP", http]] as const)("the size over %s", (_, connect) => {
  it("is sent once at the end of a turn, with the last size", async () => {
    const { transport, sizes } = await connect();
    expect(sizes()).toEqual([[390, 844, true]]);
    // A turn: the old size once more, one in between, the new one, the browser's bar folding away.
    for (const [w, h] of [[390, 844], [600, 600], [844, 340], [844, 390]]) { resize(w, h); vi.advanceTimersByTime(SIZE_SETTLE_MS - 1); await settle(); }
    expect(sizes()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    await settle();
    expect(sizes().slice(1)).toEqual([[844, 390, true]]);
    transport.close();
  });

  it("also arrives when the device says the turn only by its orientation, before the new size is there", async () => {
    const { transport, sizes } = await connect();
    fire("orientationchange");
    vi.stubGlobal("innerWidth", 844); vi.stubGlobal("innerHeight", 390);
    vi.advanceTimersByTime(SIZE_SETTLE_MS);
    await settle();
    expect(sizes().at(-1)).toEqual([844, 390, true]);
    transport.close();
  });

  it("goes to the back at once with the size it has then, and nothing is sent after closing", async () => {
    const { transport, sizes } = await connect();
    resize(844, 390);
    (document as unknown as { visibilityState: string }).visibilityState = "hidden";
    fire("visibilitychange");
    await settle();
    expect(sizes().at(-1)).toEqual([844, 390, false]);
    const count = sizes().length;
    resize(390, 844);
    transport.close();
    vi.advanceTimersByTime(10_000);
    await settle();
    expect(sizes().length).toBe(count);
    expect([...listeners.values()].every((set) => set.size === 0)).toBe(true);
  });

  it("comes with the whole screen, from the sign-in on and for each way the device is held", async () => {
    vi.stubGlobal("screen", { width: 390, height: 844 });
    const { transport, hello, screens } = await connect();
    const bars = { top: 0, right: 0, bottom: 0, left: 0, bars: true };
    expect(hello()).toMatchObject({ t: "hello", w: 390, h: 844, screen: { w: 390, h: 844, ...bars } });
    expect(screens()).toEqual([{ w: 390, h: 844, ...bars }]);
    // Turned; then two apps side by side: the size goes on, but it is no screen of the device.
    for (const [w, h] of [[844, 340], [410, 340]]) { resize(w, h); vi.advanceTimersByTime(SIZE_SETTLE_MS); await settle(); }
    expect(screens().slice(1)).toEqual([{ w: 390, h: 844, ...bars }, undefined]);
    transport.close();
  });
});
