// A page at home on the road (httpTransport.ts createDeviceTransport with `road`): the page keeps its address and only the
// link moves to the PC's VPN address and back, without a question; only the PC that shows this device's key counts there.
// Invented values only: 192.0.2.10 stands for the PC at home, 100.101.102.103 and pc.example-tailnet.ts.net for the PC in a
// tailnet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeviceTransport, HEAD_START_MS, HOME_EVERY_MS, OTHER_EVERY_MS, OTHER_LIMIT_MS, OTHER_WAY_MS, type DeviceTransport, type DeviceTransportOptions, type FetchLike } from "./httpTransport";
import vector from "./protocol-vector-v1.json";
import { b64u, fromB64u, readyMac } from "./protocol";
import type { SocketLike } from "./socketTransport";
import type { TransportState } from "../transportTypes";

const HOME = "ws://192.0.2.10:47823/ws";
const ROAD = "ws://100.101.102.103:47823/ws";
const NAMED = "ws://pc.example-tailnet.ts.net:47823/ws";
const CAP = "AAECAwQFBgcICQoLDA0ODw";

/** The most sockets that were in use at once. */
let most = 0;
class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: Record<string, unknown>[] = [];
  gone = false;
  /** Signed in: the PC answers the page's pings. */
  up = false;
  constructor(public url: string) { FakeSocket.all.push(this); most = Math.max(most, FakeSocket.all.filter((s) => !s.gone).length); }
  send(data: string) {
    const frame = JSON.parse(data) as Record<string, unknown>;
    this.sent.push(frame);
    if (this.up && frame.t === "ping") queueMicrotask(() => this.serverSend({ t: "pong" }));
  }
  close() { this.gone = true; }
  serverSend(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  serverClose(code = 1006) { this.gone = true; this.onclose?.({ code }); }
  /** The PC takes the sign-in: the challenge, then ready with the MAC of `key`. */
  signIn(key = vector.deviceKey, more: Record<string, unknown> = {}) {
    this.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const auth = this.sent.find((f) => f.t === "auth")!;
    this.serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9", cap: CAP, mac: readyMac(fromB64u(key), vector.nonceS, auth.nonceC as string), ...more });
    this.up = true;
  }
}
/** The sockets that are still in use, by address. */
const live = (url: string) => FakeSocket.all.filter((s) => s.url === url && !s.gone);
const made = (url: string) => FakeSocket.all.filter((s) => s.url === url).length;
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Waits for the next attempt at the VPN address. */
async function nextOnRoad() {
  for (let i = 0; i < 200 && !live(ROAD).length; i++) await later(500);
  return live(ROAD)[0];
}
const noHttp: FetchLike = () => Promise.reject(new TypeError("Failed to fetch"));

let visibility: "visible" | "hidden";
let shown: Set<() => void>;
function turn(to: "visible" | "hidden") { visibility = to; for (const fn of [...shown]) fn(); }

let transport: DeviceTransport;
let states: TransportState[];
function start(options: Partial<DeviceTransportOptions> = {}) {
  states = [];
  transport = createDeviceTransport(HOME, { device: "dev-AAAAAAAA", key: vector.deviceKey }, {
    WebSocketImpl: FakeSocket, fetchImpl: noHttp, backoff: () => 1000, pageVersion: "9.9.9", form: "phone", road: () => [ROAD], ...options,
  });
  transport.onState((s) => states.push(s));
  return transport;
}

beforeEach(() => {
  FakeSocket.all = [];
  most = 0;
  visibility = "visible";
  shown = new Set();
  vi.useFakeTimers();
  vi.stubGlobal("document", { get visibilityState() { return visibility; }, addEventListener: (_: string, fn: () => void) => { shown.add(fn); }, removeEventListener: (_: string, fn: () => void) => { shown.delete(fn); } });
});
afterEach(() => { transport.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("a page at home", () => {
  it("never looks elsewhere while the PC answers at home", async () => {
    start();
    await later(0);
    live(HOME)[0].signIn();
    await later(60_000);
    expect(transport.onRoad).toBe(false);
    expect(made(ROAD)).toBe(0);
  });

  it("finds the PC on the road by itself, with its own key, and keeps its calls", async () => {
    const ready = vi.fn();
    start({ onReady: ready });
    const messages: unknown[] = [];
    transport.onMessage((m) => messages.push(m));
    transport.send({ id: "c1", method: "init", args: {} });
    await later(0);
    // The address of home is dead there: nothing ever answers.
    await later(OTHER_WAY_MS - 10);
    expect(made(ROAD)).toBe(0);
    await later(10);
    const road = live(ROAD)[0];
    road.signIn();
    expect(states.at(-1)).toBe("open");
    expect(transport.onRoad).toBe(true);
    expect(ready).toHaveBeenCalledOnce();
    // It signed in as itself, over the address the page never had.
    expect(road.sent.find((f) => f.t === "auth")).toMatchObject({ device: "dev-AAAAAAAA" });
    expect(road.sent.find((f) => f.id === "c1")).toMatchObject({ method: "init" });
    // The attempts at home end with it.
    expect(live(HOME)).toHaveLength(0);
    // The PC's pictures come from where the PC is; every other text stays as it is.
    road.serverSend({ id: "c1", result: { cover: `/m/${CAP}/cover/abc`, note: "/m/ is a folder", other: `see /m/${CAP}/cover/abc` }, error: null });
    expect(messages).toEqual([{ id: "c1", result: { cover: `http://100.101.102.103:47823/m/${CAP}/cover/abc`, note: "/m/ is a folder", other: `see /m/${CAP}/cover/abc` }, error: null }]);
  });

  it("leaves the pictures of home alone", async () => {
    start();
    const messages: unknown[] = [];
    transport.onMessage((m) => messages.push(m));
    await later(0);
    live(HOME)[0].signIn();
    live(HOME)[0].serverSend({ event: "media", data: { cover: `/m/${CAP}/cover/abc` } });
    expect(messages).toEqual([{ event: "media", data: { cover: `/m/${CAP}/cover/abc` } }]);
  });

  it("takes whichever of the PC's addresses answers first", async () => {
    start({ road: () => [NAMED, ROAD] });
    await later(OTHER_WAY_MS);
    live(ROAD)[0].signIn();
    expect(transport.onRoad).toBe(true);
    expect(live(NAMED)).toHaveLength(0);
    expect(live(ROAD)).toHaveLength(1);
  });

  it("asks again with growing pauses while the PC is nowhere, and stops once it is back at home", async () => {
    start();
    await later(OTHER_WAY_MS);
    live(ROAD)[0].serverClose();
    await later(OTHER_EVERY_MS - 10);
    expect(made(ROAD)).toBe(1);
    await later(10);
    expect(made(ROAD)).toBe(2);
    // No answer at all is given up after a while.
    await later(OTHER_LIMIT_MS);
    expect(live(ROAD)).toHaveLength(0);
    await later(OTHER_EVERY_MS * 2 - 10);
    expect(made(ROAD)).toBe(2);
    await later(10);
    expect(made(ROAD)).toBe(3);
    live(HOME).at(-1)!.signIn();
    expect(transport.onRoad).toBe(false);
    expect(live(ROAD)).toHaveLength(0);
    await later(120_000);
    expect(made(ROAD)).toBe(3);
  });

  it("tries the road again soon although the address of home only hangs", async () => {
    start();
    await later(OTHER_WAY_MS);
    // The VPN on the phone is still waking up: refused at once, twice.
    live(ROAD)[0].serverClose();
    await later(OTHER_EVERY_MS);
    live(ROAD)[0].serverClose();
    await later(OTHER_EVERY_MS * 2);
    live(ROAD)[0].signIn();
    expect(transport.onRoad).toBe(true);
  });

  it("stays at home after a short interruption there, although the PC answers on both ways", async () => {
    start();
    await later(0);
    live(HOME)[0].signIn();
    // The PC ended the session, as after a change of the device's rights.
    live(HOME)[0].serverClose(1000);
    await later(OTHER_WAY_MS - HEAD_START_MS);
    live(HOME)[0].signIn();
    expect(states.at(-1)).toBe("open");
    await later(HOME_EVERY_MS * 2);
    expect(transport.onRoad).toBe(false);
    expect(made(ROAD)).toBe(0);
  });

  it("stays at home when the page comes back to the front with a dead link", async () => {
    start();
    await later(0);
    live(HOME)[0].signIn();
    turn("hidden");
    // The lock screen killed the socket without a word.
    live(HOME)[0].up = false;
    turn("visible");
    await later(OTHER_WAY_MS - HEAD_START_MS);
    expect(live(HOME)).toHaveLength(2);
    live(HOME)[1].signIn();
    expect(states.at(-1)).toBe("open");
    expect(transport.onRoad).toBe(false);
    await later(HOME_EVERY_MS);
    expect(made(ROAD)).toBe(0);
    expect(live(HOME)).toHaveLength(1);
  });

  it("goes back home when the PC returns to both ways at once, as after its restart", async () => {
    start({ backoff: () => 60_000 });
    await later(0);
    live(HOME)[0].signIn();
    live(HOME)[0].serverClose(1001);
    // The PC is gone everywhere: refused at once, round after round.
    for (let round = 0; round < 3; round++) { const road = await nextOnRoad(); for (const s of live(HOME)) s.serverClose(); road.serverClose(); }
    // Now it is back: home is asked first and answers before the VPN address is even tried.
    const tries = made(ROAD);
    for (let i = 0; i < 200 && !live(HOME).length; i++) await later(100);
    live(HOME)[0].signIn();
    await later(60_000);
    expect(transport.onRoad).toBe(false);
    expect(made(ROAD)).toBe(tries);
  });

  it("trusts nobody at the VPN address who does not show this device's key, and never loses its pairing there", async () => {
    const unpaired = vi.fn();
    start({ onUnpaired: unpaired });
    await later(OTHER_WAY_MS);
    // Another server that happens to have the address: a wrong proof, a refusal, a foreign frame.
    live(ROAD)[0].signIn(b64u(new Uint8Array(32)));
    expect(transport.onRoad).toBe(false);
    for (const code of [4401, 4403, 4400]) (await nextOnRoad()).serverClose(code);
    expect(unpaired).not.toHaveBeenCalled();
    expect(states).not.toContain("open");
    expect(states).not.toContain("unpaired");
    // The PC itself gets the link as soon as it answers.
    (await nextOnRoad()).signIn();
    expect(transport.onRoad).toBe(true);
  });

  it("does not let such a server end the pairing or show anything once the way was in use either", async () => {
    const unpaired = vi.fn(), control = vi.fn();
    start({ onUnpaired: unpaired, onControl: control });
    await later(OTHER_WAY_MS);
    live(ROAD)[0].signIn();
    live(ROAD)[0].serverClose();
    // The VPN on the phone is off, and in this network somebody else has the address.
    for (const frame of [{ t: "pairWait", compare: "123456" }, { t: "handedOver", device: "dev-AAAAAAAA", key: "x", mac: "y" }]) {
      const other = await nextOnRoad();
      other.serverSend({ t: "identify", name: "Hello" });
      other.serverSend(frame);
      expect(other.gone).toBe(true);
    }
    expect(unpaired).not.toHaveBeenCalled();
    expect(control).not.toHaveBeenCalled();
    expect(states).not.toContain("unpaired");
    (await nextOnRoad()).signIn();
    expect(states.at(-1)).toBe("open");
    // The PC itself may say it.
    live(ROAD)[0].serverSend({ t: "identify", name: "Phone" });
    expect(control).toHaveBeenCalledExactlyOnceWith({ t: "identify", name: "Phone" });
  });

  it("does without it where the way is not known", async () => {
    start({ road: () => [] });
    await later(60_000);
    expect(FakeSocket.all.every((s) => s.url === HOME)).toBe(true);
    transport.close();
    start({ road: undefined });
    await later(60_000);
    expect(FakeSocket.all.every((s) => s.url === HOME)).toBe(true);
  });
});

describe("on the road", () => {
  async function onTheRoad(options: Partial<DeviceTransportOptions> = {}) {
    start(options);
    await later(OTHER_WAY_MS);
    live(ROAD)[0].signIn();
    states.length = 0;
  }

  it("looks for the PC at home again when the way through the VPN ends", async () => {
    await onTheRoad();
    const tries = made(HOME);
    live(ROAD)[0].serverClose();
    expect(states).toEqual(["closed"]);
    await later(OTHER_WAY_MS);
    expect(made(HOME)).toBe(tries + 1);
    live(HOME)[0].signIn();
    expect(transport.onRoad).toBe(false);
    expect(states.at(-1)).toBe("open");
    expect(live(ROAD)).toHaveLength(0);
  });

  it("goes home when the page comes back to the front there, and the page hears of the new session", async () => {
    await onTheRoad();
    const session = vi.fn();
    transport.onSession!(session);
    turn("hidden");
    turn("visible");
    await later(0);
    const road = live(ROAD)[0];
    // The link through the VPN still works, so nothing is lost meanwhile …
    expect(road.gone).toBe(false);
    expect(states.at(-1)).toBe("open");
    // … and home takes over as soon as it answers.
    live(HOME)[0].signIn();
    expect(transport.onRoad).toBe(false);
    expect(session).toHaveBeenCalledOnce();
    expect(live(ROAD)).toHaveLength(0);
    expect(states).toEqual(["connecting", "open"]);
  });

  it("stays on the road when nobody answers at home, and asks there only now and then", async () => {
    await onTheRoad();
    turn("hidden");
    turn("visible");
    await later(OTHER_LIMIT_MS);
    expect(transport.onRoad).toBe(true);
    expect(live(HOME)).toHaveLength(0);
    const tries = made(HOME);
    await later(HOME_EVERY_MS - 10);
    expect(made(HOME)).toBe(tries);
    await later(10);
    expect(made(HOME)).toBe(tries + 1);
    await later(OTHER_LIMIT_MS + HOME_EVERY_MS);
    expect(made(HOME)).toBe(tries + 2);
    // Nothing while nobody looks at it.
    turn("hidden");
    await later(HOME_EVERY_MS * 5);
    expect(made(HOME)).toBe(tries + 2);
    // (The check of the link when the page came back; the looks at home change nothing.)
    expect(states).toEqual(["connecting", "open"]);
  });

  it("goes home by itself on a page that stays in front, as on a tablet on the wall", async () => {
    await onTheRoad();
    const session = vi.fn();
    transport.onSession!(session);
    await later(HOME_EVERY_MS);
    live(HOME)[0].signIn();
    expect(transport.onRoad).toBe(false);
    expect(session).toHaveBeenCalledOnce();
    expect(live(ROAD)).toHaveLength(0);
    const tries = made(HOME);
    await later(HOME_EVERY_MS * 3);
    expect(made(HOME)).toBe(tries);
    expect(made(ROAD)).toBe(1);
  });

  it("does not wait for a socket that hangs after the lock screen: a fresh one on the same way takes over", async () => {
    await onTheRoad();
    turn("hidden");
    live(ROAD)[0].up = false;
    turn("visible");
    // The link is dead, and the attempts that Safari starts now stay in CONNECTING: here the first two on the road.
    await later(OTHER_WAY_MS);
    await later(3_000);
    const hanging = live(ROAD);
    expect(states.at(-1)).toBe("connecting");
    await later(OTHER_LIMIT_MS + OTHER_EVERY_MS);
    const fresh = live(ROAD).find((s) => !hanging.includes(s))!;
    fresh.signIn();
    expect(states.at(-1)).toBe("open");
    expect(transport.onRoad).toBe(true);
    expect(live(ROAD)).toEqual([fresh]);
    expect(live(HOME)).toHaveLength(0);
    // Never more sockets at once than the PC lets a device have sessions (RemoteServer.MaxSessionsPerDevice).
    expect(most).toBeLessThanOrEqual(4);
  });

  it("tries nothing while the page is hidden", async () => {
    start();
    await later(0);
    live(HOME)[0].signIn();
    turn("hidden");
    live(HOME)[0].serverClose();
    await later(120_000);
    expect(made(ROAD)).toBe(0);
    turn("visible");
    await later(OTHER_WAY_MS);
    expect(made(ROAD)).toBe(1);
  });

  it("tries every other address of the PC when the one in charge goes silent, but never leaves an open one for another there", async () => {
    await onTheRoad({ road: () => [ROAD, NAMED] });
    live(ROAD)[0].serverClose();
    await later(OTHER_WAY_MS);
    expect(live(HOME)).toHaveLength(1);
    live(NAMED).at(-1)!.signIn();
    expect(transport.onRoad).toBe(true);
    expect(live(HOME)).toHaveLength(0);
    expect(live(ROAD)).toHaveLength(0);
    // Back in front only home is asked beside the open link.
    const tries = made(ROAD);
    turn("hidden");
    turn("visible");
    await later(OTHER_LIMIT_MS);
    expect(made(ROAD)).toBe(tries);
    expect(live(NAMED)).toHaveLength(1);
  });

  it("asks home no more once its own link there is back", async () => {
    await onTheRoad();
    live(ROAD)[0].serverClose();
    await later(1000);
    live(HOME).at(-1)!.serverClose();
    live(ROAD).at(-1)!.signIn();
    expect(states.at(-1)).toBe("open");
    const tries = made(HOME);
    await later(HOME_EVERY_MS - 10);
    expect(made(HOME)).toBe(tries);
  });

  it("keeps its pairing when something else has the address after the PC, and ends it when the PC itself says so", async () => {
    const unpaired = vi.fn();
    await onTheRoad({ onUnpaired: unpaired });
    live(ROAD)[0].serverClose();
    for (const code of [4401, 4403]) {
      await later(1000);
      live(ROAD).at(-1)!.serverClose(code);
    }
    await later(1000);
    live(ROAD).at(-1)!.serverSend({ t: "challenge", v: 99, nonceS: vector.nonceS });
    await later(1000);
    live(ROAD).at(-1)!.signIn(vector.deviceKey, { appVersion: "10.0.0", mac: undefined });
    expect(unpaired).not.toHaveBeenCalled();
    expect(states).not.toContain("unpaired");
    expect(states).not.toContain("outdated");
    await later(1000);
    live(ROAD).at(-1)!.signIn();
    expect(states.at(-1)).toBe("open");
    // Signed in, the PC says that the device was removed: the page hears it, and that the PC proved itself.
    live(ROAD)[0].serverClose(4403);
    expect(unpaired).toHaveBeenCalledExactlyOnceWith(4403, true);
    expect(states.at(-1)).toBe("unpaired");
  });

  it("says that the PC there runs another version, once it proved itself", async () => {
    const outdated = vi.fn();
    start({ onRoadOutdated: outdated });
    await later(OTHER_WAY_MS);
    live(ROAD)[0].signIn(vector.deviceKey, { appVersion: "10.0.0" });
    expect(outdated).toHaveBeenCalledExactlyOnceWith(ROAD);
    expect(transport.onRoad).toBe(false);
    // An answer without the proof says nothing about the PC.
    (await nextOnRoad()).signIn(vector.deviceKey, { appVersion: "10.0.0", mac: undefined });
    expect(outdated).toHaveBeenCalledOnce();
  });

  it("says so as well when the PC was updated while the page was on the road", async () => {
    const outdated = vi.fn();
    await onTheRoad({ onRoadOutdated: outdated });
    live(ROAD)[0].serverClose(1001);
    await later(1000);
    live(ROAD).at(-1)!.signIn(vector.deviceKey, { appVersion: "10.0.0" });
    expect(outdated).toHaveBeenCalledExactlyOnceWith(ROAD);
  });
});
