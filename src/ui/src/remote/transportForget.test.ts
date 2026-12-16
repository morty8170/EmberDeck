// Review M-6: a transport lets the device forget its key only when the STORED key itself cannot be decoded. A challenge
// the device cannot use (here the derivation of the session key throws, as anything the host's nonce could break would)
// is a failed attempt that is tried again, never a reason to forget. Invented values only (the shared test vector).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./protocol", async (original) => ({
  ...(await original<typeof import("./protocol")>()),
  sessionKey: () => { throw new Error("challenge not usable"); },
}));
import vector from "./protocol-vector-v1.json";
import { httpTransport, type FetchLike, type ResponseLike } from "./httpTransport";
import { socketTransport, type SocketLike } from "./socketTransport";

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: Record<string, unknown>[] = [];
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(data: string) { this.sent.push(JSON.parse(data)); }
  close() { /* the server side decides */ }
  serverSend(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
}
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const creds = { device: "dev-1", key: vector.deviceKey };

beforeEach(() => { FakeSocket.all = []; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("forgetting the key (review M-6)", () => {
  it("socket: a challenge that cannot be used drops the link and tries again; only an undecodable stored key is forgotten", async () => {
    const forgot: [number | undefined, boolean | undefined][] = [];
    const t = socketTransport("ws://192.0.2.10:47823/ws", creds, { WebSocketImpl: FakeSocket, backoff: () => 1000, pageVersion: "9.9.9", onUnpaired: (code, forget) => forgot.push([code, forget]) });
    const states: string[] = [];
    t.onState((s) => states.push(s));
    await settle();
    FakeSocket.all.at(-1)!.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(forgot).toEqual([]);
    expect(states.at(-1)).toBe("closed");
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    t.close();

    const bad = socketTransport("ws://192.0.2.10:47823/ws", { device: "dev-1", key: "!!not base64!!" }, { WebSocketImpl: FakeSocket, backoff: () => 1000, onUnpaired: (code, forget) => forgot.push([code, forget]) });
    await settle();
    FakeSocket.all.at(-1)!.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(forgot).toEqual([[undefined, true]]);
    bad.close();
  });

  it("HTTP: a challenge that cannot be used is a failed attempt, never a reason to forget", async () => {
    const paths: string[] = [];
    const json = (value: unknown): ResponseLike => ({ status: 200, text: async () => JSON.stringify(value), body: null });
    const fetchImpl: FetchLike = (url) => {
      const path = new URL(url).pathname;
      paths.push(path);
      if (path === "/api/session") return Promise.resolve(json({ t: "challenge", v: 1, nonceS: vector.nonceS, session: "p" + paths.length }));
      return Promise.resolve({ status: 202, text: async () => "", body: null });
    };
    const forgot: [number | undefined, boolean | undefined][] = [];
    const t = httpTransport("http://192.0.2.10:47823", creds, { fetchImpl, backoff: () => 1000, pageVersion: "9.9.9", watchVisibility: false, onUnpaired: (code, forget) => forgot.push([code, forget]) });
    await settle();
    expect(forgot).toEqual([]);
    expect(paths).not.toContain("/api/auth");
    vi.advanceTimersByTime(1000);
    await settle();
    expect(paths.filter((p) => p === "/api/session").length).toBeGreaterThanOrEqual(2);
    expect(forgot).toEqual([]);
    t.close();
  });
});
