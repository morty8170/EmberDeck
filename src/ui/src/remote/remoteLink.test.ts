// The phone page's link state around the socket: pairing keeps the key, a device the PC no longer knows says so, the
// data areas and the unencrypted link come from `ready`, and the preview takes its data areas from the panel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vector from "./protocol-vector-v1.json";
import { loadCredentials, saveCredentials } from "./credentials";
import type { FetchLike, ResponseLike } from "./httpTransport";
import { createPreviewLink, createSocketLink, remoteBackoff } from "./remoteLink";
import { b64u, deviceKey, fromB64u, readyMac } from "./protocol";
import type { SocketLike } from "./socketTransport";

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
  /** The device key the fake PC signs its ready frame with. */
  static key = vector.deviceKey;
  serverSend(frame: unknown) {
    const f = frame as Record<string, unknown>;
    if (f && f.t === "ready" && !("mac" in f)) {
      const auth = [...this.sent].reverse().find((x) => x.t === "auth");
      if (auth) frame = { ...f, mac: readyMac(fromB64u(FakeSocket.key), vector.nonceS, auth.nonceC as string) };
    }
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  serverClose(code: number) { this.onclose?.({ code }); }
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const last = () => FakeSocket.all.at(-1)!;
/** The HTTP fallback finds no PC in these tests unless one says otherwise (no real request ever leaves). */
const noHttp: FetchLike = () => Promise.reject(new TypeError("Failed to fetch"));
const options = { url: "ws://192.0.2.10:47823/ws", form: "phone" as const, WebSocketImpl: FakeSocket, fetchImpl: noHttp, backoff: () => 1000, pageVersion: "9.9.9", now: () => 1_000 };

/** The PC over HTTP: challenge, ready, an open event stream, commands taken. */
function httpHost(): { fetch: FetchLike; paths: string[] } {
  const paths: string[] = [];
  const json = (value: unknown): ResponseLike => ({ status: 200, text: async () => JSON.stringify(value), body: null });
  const fetch: FetchLike = (url, init) => {
    const path = new URL(url).pathname;
    paths.push(path);
    if (path === "/api/session") return Promise.resolve(json({ t: "challenge", v: 1, nonceS: vector.nonceS, session: "p1" }));
    if (path === "/api/auth") {
      const nonceC = (JSON.parse(String(init?.body ?? "{}")) as { nonceC?: string }).nonceC ?? "";
      return Promise.resolve(json({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9", session: "S1",
        mac: readyMac(fromB64u(vector.deviceKey), vector.nonceS, nonceC) }));
    }
    if (path === "/api/stream") return Promise.resolve({ status: 200, text: async () => "", body: { getReader: () => ({ read: () => new Promise<never>(() => undefined), cancel: async () => undefined }) } });
    return Promise.resolve({ status: 202, text: async () => "", body: null });
  };
  return { fetch, paths };
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); }, clear: () => data.clear(), key: () => null, get length() { return data.size; } };
}

beforeEach(() => {
  FakeSocket.all = [];
  FakeSocket.key = vector.deviceKey;
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("location", { origin: "http://192.0.2.10:47823" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("socket link", () => {
  it("pairs, keeps the key on this device and shows the compare code meanwhile", async () => {
    const link = createSocketLink(options);
    expect(link.get()).toMatchObject({ state: "unpaired", paired: false });
    link.pair(vector.secretS, "Testgerät");
    expect(link.get().pairing).toBe(true);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const pair = last().sent.find((f) => f.t === "pair")!;
    expect(pair.name).toBe("Testgerät");
    // The host's compare code equals the one computed here (both from the secret and the nonces).
    const { compareCode, fromB64u } = await import("./protocol");
    const compare = compareCode(fromB64u(vector.secretS), vector.nonceS, pair.nonceC as string);
    last().serverSend({ t: "pairWait", compare });
    expect(link.get().compare).toBe(compare);
    last().serverSend({ t: "paired", device: "dev-1" });
    expect(link.get()).toMatchObject({ paired: true, pairing: false, compare: null });
    expect(loadCredentials()?.device).toBe("dev-1");
  });

  it("offers photos and files a way of their own: the commands over this link, the pieces to the page's own address", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const files = createSocketLink(options).files!;
    expect(files.base).toBe("http://192.0.2.10:47823");
    const changes = vi.fn(() => { heard.push(files.open()); }), heard: boolean[] = [];
    const stop = files.onChange(changes);
    // Listening alone is no change.
    expect(changes).not.toHaveBeenCalled();
    expect([files.open(), files.onRoad(), files.session()]).toEqual([false, false, null]);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "launch", scopes: [], files: true, appVersion: "9.9.9" });
    // Whoever hears of the change finds things as they are now.
    expect(heard.at(-1)).toBe(true);
    expect(files.session()).not.toBeNull();
    const asked = files.ask("files.status", { upload: "QEFCQ0RFRkdISUpLTE1OTw" });
    expect(last().sent.at(-1)).toMatchObject({ method: "files.status" });
    last().serverClose(1006);
    expect(await asked).toEqual({ outcome: "lost" });
    expect(heard.at(-1)).toBe(false);
    const until = changes.mock.calls.length;
    stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(changes).toHaveBeenCalledTimes(until);
  });

  it("tells photos and files of a new session, also when the page has seen no drop in between", async () => {
    // (The switch from one way to the other: the link stays "open" all the time, but another key signs from now on.)
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options), files = link.files!, stops = [vi.fn(), vi.fn()];
    const heard: (() => void)[] = [];
    vi.spyOn(link.transport, "onSession").mockImplementation((fn) => { heard.push(fn); return stops[0]; });
    const changes = vi.fn(), stop = files.onChange(changes);
    expect(heard).toHaveLength(1);
    heard[0]();
    expect(changes).toHaveBeenCalledOnce();
    stop();
    expect(stops[0]).toHaveBeenCalledOnce();
  });

  it("tells photos and files when this device is not paired any more, and who ended it", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options), ends: [boolean, boolean][] = [];
    const stop = link.files!.onForgotten((byPerson) => { ends.push([byPerson, link.files!.open()]); });
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "launch", scopes: [], files: true, appVersion: "9.9.9" });
    // While the link still stands: the PC can hear that nothing more comes.
    link.forget();
    expect(ends).toEqual([[true, true]]);
    stop();
    link.forget();
    expect(ends).toHaveLength(1);

    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const other = createSocketLink(options), byPc = vi.fn();
    other.files!.onForgotten(byPc);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "launch", scopes: [], files: true, appVersion: "9.9.9" });
    last().serverClose(4403);
    expect(other.get().paired).toBe(false);
    expect(byPc).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("in the app keeps a key the app did not take for this page load and saves it again at the next sign-in (integration B7)", async () => {
    // The app refuses a key access while the cable is not proven (appBridge.ts); the page never falls back to its own
    // storage, so it holds the new key in memory and saves it once more when the PC lets it in again.
    const app = {
      stored: "", accept: false,
      info: () => JSON.stringify({ api: 1, version: "1.0.0", code: 1, webview: "124", via: "cable" }),
      loadKey: vi.fn(() => app.stored),
      saveKey: vi.fn((json: string) => { if (!app.accept) return false; app.stored = json; return true; }),
      clearKey: vi.fn(() => { app.stored = ""; }),
    };
    vi.stubGlobal("EmberDeckApp", app);
    const link = createSocketLink(options);
    expect(app.loadKey).toHaveBeenCalledTimes(1);
    link.pair(vector.secretS, "Testgerät");
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    // The fake PC signs the next ready frames with the key derived in this pairing.
    FakeSocket.key = b64u(deviceKey(fromB64u(vector.secretS), vector.nonceS, last().sent.find((f) => f.t === "pair")!.nonceC as string));
    last().serverSend({ t: "paired", device: "dev-1" });
    expect(link.get()).toMatchObject({ paired: true, pairing: false });
    expect(app.saveKey).toHaveBeenCalledTimes(1);
    expect(app.stored).toBe("");
    expect(localStorage.getItem("emberdeck.remote.http://192.0.2.10:47823")).toBeNull();
    // The cable is proven again; the next sign-in saves it.
    app.accept = true;
    last().serverClose(4001);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    expect(JSON.parse(app.stored).device).toBe("dev-1");
    const saves = app.saveKey.mock.calls.length;
    // Saved once is enough: later sign-ins do not write it again, and the page read the key only once.
    last().serverClose(1006);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    expect(app.saveKey).toHaveBeenCalledTimes(saves);
    expect(app.loadKey).toHaveBeenCalledTimes(1);
  });

  it("in the app waits for a key the app holds but cannot hand over yet, never offering a new pairing (review RA M-4)", async () => {
    // The app answers "pending" while its cable proof for this page is under way or failed: a pairing screen there would
    // leave a second device on the PC whose key the app refuses. The page waits and asks again until the key comes.
    const key = JSON.stringify({ device: "dev-1", key: vector.deviceKey });
    const app = {
      answer: "pending",
      info: () => JSON.stringify({ api: 1, version: "1.0.0", code: 1, webview: "124", via: "cable" }),
      loadKey: vi.fn(() => app.answer),
      saveKey: vi.fn(() => false),
      clearKey: vi.fn(),
    };
    vi.stubGlobal("EmberDeckApp", app);
    const link = createSocketLink(options);
    expect(link.get()).toMatchObject({ state: "connecting", paired: true });
    const sockets = FakeSocket.all.length;
    vi.advanceTimersByTime(5000);
    await flush();
    expect(link.get()).toMatchObject({ state: "connecting", paired: true });
    expect(FakeSocket.all.length).toBe(sockets);
    // The key is there now: the link signs in with it.
    app.answer = key;
    vi.advanceTimersByTime(5000);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(last().sent.some((f) => f.t === "auth" && f.device === "dev-1")).toBe(true);
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    expect(link.get()).toMatchObject({ state: "open", paired: true });
    const reads = app.loadKey.mock.calls.length;
    vi.advanceTimersByTime(30_000);
    expect(app.loadKey).toHaveBeenCalledTimes(reads);
  });

  it("in the app shows the pairing screen once the app says it holds no key after all (review RA M-4)", () => {
    const app = {
      answer: "pending",
      info: () => JSON.stringify({ api: 1, version: "1.0.0", code: 1, webview: "124", via: "wifi" }),
      loadKey: vi.fn(() => app.answer),
      saveKey: vi.fn(() => false),
      clearKey: vi.fn(),
    };
    vi.stubGlobal("EmberDeckApp", app);
    const link = createSocketLink(options);
    expect(link.get()).toMatchObject({ state: "connecting", paired: true });
    app.answer = "";
    vi.advanceTimersByTime(5000);
    expect(link.get()).toMatchObject({ state: "unpaired", paired: false });
  });

  it("says the device was removed when the PC no longer knows it, and keeps the key while the PC did not prove itself (integration B13)", async () => {
    // A bare close code proves nothing: anything that answers on the cable's port or in the network can send 4403. The
    // page says "removed" and stops, but the key stays for the next load (a new pairing replaces it).
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    expect(link.get()).toMatchObject({ state: "connecting", paired: true });
    await flush();
    last().serverClose(4403);
    expect(link.get()).toMatchObject({ state: "unpaired", paired: false, problem: "removed" });
    expect(loadCredentials()).toEqual({ device: "dev-1", key: vector.deviceKey });
  });

  it("forgets the key when the PC that proved itself with it removes the device (integration B13)", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    expect(link.get().state).toBe("open");
    last().serverClose(4403);
    expect(link.get()).toMatchObject({ state: "unpaired", paired: false, problem: "removed" });
    expect(loadCredentials()).toBeNull();
  });

  it("goes to the outdated reload for an EmberDeck from before the MAC, never trusting it (review M-3)", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    // An older PC: no MAC and another version than this page.
    last().serverSend({ t: "ready", tier: "launch", scopes: "System", secure: false, layout: null, appVersion: "9.8.0", mac: undefined });
    expect(link.get()).toMatchObject({ state: "outdated", tier: null, everOpen: false });
    const sockets = FakeSocket.all.length;
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all.length).toBe(sockets);
    expect(loadCredentials()).toEqual({ device: "dev-1", key: vector.deviceKey });
  });

  it("never trusts a ready frame without the PC's MAC: no open link, no rights, tried again (integration B13)", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    const first = last();
    first.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    // Something on the cable's port answers the sign-in itself: without a MAC, then with one of another key.
    first.serverSend({ t: "ready", tier: "launch", scopes: "System", secure: true, layout: null, appVersion: "9.9.9", mac: undefined });
    expect(link.get()).toMatchObject({ state: "closed", tier: null, everOpen: false });
    vi.advanceTimersByTime(1000);
    const second = last();
    expect(second).not.toBe(first);
    second.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const nonceC = second.sent.find((f) => f.t === "auth")!.nonceC as string;
    second.serverSend({ t: "ready", tier: "launch", scopes: "System", secure: true, layout: null, appVersion: "9.9.9", mac: readyMac(fromB64u("B".repeat(43)), vector.nonceS, nonceC) });
    expect(link.get()).toMatchObject({ tier: null, everOpen: false });
    expect(link.get().state).not.toBe("open");
    // A close code after such a frame proves nothing either: the key stays.
    vi.advanceTimersByTime(2000);
    last().serverClose(4401);
    expect(loadCredentials()).toEqual({ device: "dev-1", key: vector.deviceKey });
  });

  it("takes data areas, the unencrypted link and the time from ready, and names the device on identify", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System, Media", secure: false, layout: null, appVersion: "9.9.9" });
    expect(link.get()).toMatchObject({ state: "open", scopes: ["system", "media"], secure: false, everOpen: true, lastConnected: 1_000 });
    last().serverSend({ t: "identify", name: "Testgerät" });
    expect(link.get().identify).toEqual({ name: "Testgerät", at: 1_000 });
    last().serverClose(1006);
    expect(link.get()).toMatchObject({ state: "closed", attemptsFailed: 0 });
    // Remembered for the next visit ("zuletzt verbunden").
    expect(localStorage.getItem("emberdeck.remote.seen.http://192.0.2.10:47823")).toBe("1000");
    // The first attempt after the loss fails: now it counts (the page then says the PC sleeps).
    vi.advanceTimersByTime(1000);
    expect(link.get().state).toBe("connecting");
    last().serverClose(1006);
    expect(link.get()).toMatchObject({ state: "closed", attemptsFailed: 1 });
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    expect(link.get()).toMatchObject({ state: "open", attemptsFailed: 0 });
  });

  it("knows that the link ended for an EmberDeck update, until it is there again", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    const signIn = () => {
      last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
      last().serverSend({ t: "ready", tier: "control", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    };
    signIn();
    last().serverSend({ t: "bye", reason: "update" });
    last().serverClose(4503);
    expect(link.get()).toMatchObject({ state: "closed", updating: true });
    vi.advanceTimersByTime(1000);
    last().serverClose(1006); // EmberDeck is still being replaced
    expect(link.get()).toMatchObject({ state: "closed", updating: true });
    vi.advanceTimersByTime(1000);
    signIn();
    expect(link.get()).toMatchObject({ state: "open", updating: false });
    // Any other end is none.
    last().serverSend({ t: "bye", reason: "stopped" });
    last().serverClose(4503);
    expect(link.get()).toMatchObject({ state: "closed", updating: false });
    vi.advanceTimersByTime(1000);
    signIn();
    // Unless this device confirmed one: the installer may have closed EmberDeck before it could say more.
    link.setUpdating!(true);
    last().serverSend({ t: "bye", reason: "stopped" });
    last().serverClose(4503);
    expect(link.get()).toMatchObject({ state: "closed", updating: true });
  });

  it("does not count the check after the lock screen as a failed attempt, and knows since when the link is away", async () => {
    // Back in front, the transport checks the open link ("connecting"); a check that fails used to count as
    // a failed attempt, so "PC schläft oder ist aus" came after every unlock.
    const listeners = new Set<() => void>();
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: (name: string, fn: () => void) => { if (name === "visibilitychange") listeners.add(fn); },
      removeEventListener: (_name: string, fn: () => void) => { listeners.delete(fn); },
    });
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    let time = 1_000;
    const link = createSocketLink({ ...options, now: () => time });
    expect(link.get().awaySince).toBe(1_000);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    expect(link.get()).toMatchObject({ state: "open", awaySince: null });
    time = 5_000;
    for (const fn of [...listeners]) fn(); // the phone is unlocked: the open link is checked
    expect(link.get()).toMatchObject({ state: "connecting", awaySince: 5_000 });
    vi.advanceTimersByTime(3000); // no answer: the check fails and the link is built again at once
    expect(link.get()).toMatchObject({ state: "closed", attemptsFailed: 0, awaySince: 5_000 });
    vi.advanceTimersByTime(1);
    expect(link.get().state).toBe("connecting");
    last().serverClose(1006); // a real attempt that fails counts
    expect(link.get()).toMatchObject({ state: "closed", attemptsFailed: 1, awaySince: 5_000 });
  });

  it("takes the tier and the secure link (USB) from ready, nothing it does not know", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    expect(link.get().tier).toBeNull();
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "launch", scopes: "System", secure: true, layout: null, appVersion: "9.9.9" });
    expect(link.get()).toMatchObject({ tier: "launch", secure: true });
    last().serverClose(1006);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "admin", scopes: "System", layout: null, appVersion: "9.9.9" });
    expect(link.get()).toMatchObject({ tier: null, secure: null });
  });

  it("takes the app version the PC ships from ready (appShipped), only as a whole number above zero", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", layout: null, appVersion: "9.9.9", appShipped: 3, appAutoUpdate: false });
    expect(link.get().appShipped).toBe(3);
    expect(link.get().appAutoUpdate).toBe(false);
    last().serverClose(1006);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", layout: null, appVersion: "9.9.9", appShipped: "3" });
    expect(link.get().appShipped).toBeNull();
    expect(link.get().appAutoUpdate).toBeNull();
  });

  it("takes its stored name and own grants from ready, for the way to a refused right (R43)", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    expect(link.get()).toMatchObject({ name: null, haScripts: null, pcActions: null });
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "control", scopes: ["system"], secure: false, layout: null, appVersion: "9.9.9", name: "Testgerät", haScripts: false, pcActions: true });
    expect(link.get()).toMatchObject({ tier: "control", name: "Testgerät", haScripts: false, pcActions: true });
    // Signed in again with other rights (the PC changed them): the new ones; anything of the wrong type is not known.
    last().serverClose(1006);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "control", scopes: ["system"], layout: null, appVersion: "9.9.9", name: "", haScripts: "true", pcActions: 1 });
    expect(link.get()).toMatchObject({ name: null, haScripts: null, pcActions: null });
  });

  it("takes the rights of its own of E10 from ready, and drops them when the PC revokes them", async () => {
    // "PC-Steuerung", "Discord bedienen", "KI-Freigaben": the device learns them like "PC-Aktionen"; after the PC
    // revoked one, the next sign-in's ready says so (the host closed the old session: RemoteServer, SameRights).
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "control", scopes: ["system"], layout: null, appVersion: "9.9.9", name: "Demo-Pixel", pcControl: true, discordControl: true, agentApprovals: true, files: true });
    expect(link.get()).toMatchObject({ pcControl: true, discordControl: true, agentApprovals: true, files: true });
    last().serverClose(1006);
    vi.advanceTimersByTime(1000);
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "control", scopes: ["system"], layout: null, appVersion: "9.9.9", name: "Demo-Pixel", pcControl: false, discordControl: "yes", agentApprovals: 1, files: "true" });
    expect(link.get()).toMatchObject({ pcControl: false, discordControl: null, agentApprovals: null, files: null });
  });

  it("runs over HTTP when Safari's socket hangs, with the same link state", async () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const host = httpHost();
    const link = createSocketLink({ ...options, fetchImpl: host.fetch });
    await flush();
    expect(link.get().state).toBe("connecting");
    vi.advanceTimersByTime(4000); // the socket never got past CONNECTING
    await settle();
    expect(host.paths).toEqual(["/api/session", "/api/auth", "/api/stream", "/api/cmd"]);
    expect(link.transport.kind).toBe("http");
    expect(link.get()).toMatchObject({ state: "open", scopes: ["system"], secure: false, everOpen: true, paired: true, attemptsFailed: 0 });
  });

  it("forgets the PC on request", () => {
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    const link = createSocketLink(options);
    link.forget();
    expect(loadCredentials()).toBeNull();
    expect(link.get()).toMatchObject({ paired: false, state: "unpaired" });
  });

  it("waits 5 s, 10 s, 20 s and then 30 s between attempts while the PC sleeps", () => {
    const exact = (n: number) => remoteBackoff(n, () => 0.5);
    expect([0, 1, 2, 3, 8].map(exact)).toEqual([5000, 10_000, 20_000, 30_000, 30_000]);
  });
});

describe("preview link", () => {
  it("takes the data areas from the panel's scopes frame", () => {
    const handlers: ((e: MessageEvent) => void)[] = [];
    const parent = { postMessage: vi.fn() };
    const page = { parent, location: { origin: "https://emberdeck.local" }, addEventListener: (_: string, h: (e: MessageEvent) => void) => handlers.push(h), localStorage: undefined };
    const link = createPreviewLink(page as unknown as Window);
    expect(link.get()).toMatchObject({ role: "preview", state: "open", paired: true });
    for (const h of handlers) h({ origin: "https://emberdeck.local", source: parent, data: { t: "scopes", scopes: ["weather"] } } as unknown as MessageEvent);
    expect(link.get().scopes).toEqual(["weather"]);
    // From anywhere else: ignored.
    for (const h of handlers) h({ origin: "https://example.com", source: parent, data: { t: "scopes", scopes: [] } } as unknown as MessageEvent);
    expect(link.get().scopes).toEqual(["weather"]);
  });

  it("takes the device's tier from the scopes frame; never a secure link, the tier alone decides launch (review U3, I3; R44)", () => {
    const handlers: ((e: MessageEvent) => void)[] = [];
    const parent = { postMessage: vi.fn() };
    const page = { parent, location: { origin: "https://emberdeck.local" }, addEventListener: (_: string, h: (e: MessageEvent) => void) => handlers.push(h), localStorage: undefined };
    const link = createPreviewLink(page as unknown as Window);
    const frame = (data: unknown) => { for (const h of handlers) h({ origin: "https://emberdeck.local", source: parent, data } as unknown as MessageEvent); };
    frame({ t: "scopes", scopes: ["media"], tier: "view" });
    expect(link.get()).toMatchObject({ tier: "view", secure: null });
    frame({ t: "scopes", scopes: ["media"], tier: "control" });
    expect(link.get()).toMatchObject({ tier: "control", secure: null });
    // Launch tiles follow the tier over USB and Wi-Fi alike (R44): a preview is never a secure link.
    frame({ t: "scopes", scopes: ["media"], tier: "launch", secure: true });
    expect(link.get()).toMatchObject({ tier: "launch", secure: null });
    frame({ t: "scopes", scopes: ["media"], tier: "launch" });
    expect(link.get()).toMatchObject({ tier: "launch", secure: null });
    // Nothing it does not know, and no tier at all (the setup's preview).
    frame({ t: "scopes", scopes: ["media"], tier: "admin", secure: true });
    expect(link.get()).toMatchObject({ tier: null, secure: null });
    frame({ t: "scopes", scopes: ["media"] });
    expect(link.get()).toMatchObject({ tier: null, secure: null });
  });

  it("takes the drawn frame's safe area from the panel onto the page's root", () => {
    const handlers: ((e: MessageEvent) => void)[] = [];
    const parent = { postMessage: vi.fn() };
    const root = fakeRoot();
    const page = { parent, location: { origin: "https://emberdeck.local" }, addEventListener: (_: string, h: (e: MessageEvent) => void) => handlers.push(h),
      localStorage: undefined, document: { documentElement: root } };
    createPreviewLink(page as unknown as Window);
    const insets = { top: 59, right: 0, bottom: 34, left: 0 };
    // From anywhere else: ignored.
    for (const h of handlers) h({ origin: "https://example.com", source: parent, data: { t: "insets", insets } } as unknown as MessageEvent);
    for (const h of handlers) h({ origin: "https://emberdeck.local", source: {}, data: { t: "insets", insets } } as unknown as MessageEvent);
    expect([root.props, root.attrs]).toEqual([{}, {}]);
    for (const h of handlers) h({ origin: "https://emberdeck.local", source: parent, data: { t: "insets", insets } } as unknown as MessageEvent);
    expect(root.props).toEqual({ "--preview-safe-top": "59px", "--preview-safe-right": "0px", "--preview-safe-bottom": "34px", "--preview-safe-left": "0px" });
    // These edges are an iPhone's Home Screen app (previewInsets.ts).
    expect(root.attrs).toEqual({ "data-preview-safe": "", "data-home-app": "iphone" });
  });
});

function fakeRoot() {
  const props: Record<string, string> = {}, attrs: Record<string, string> = {};
  return { props, attrs, style: { setProperty: (name: string, value: string) => { props[name] = value; } }, setAttribute: (name: string, value: string) => { attrs[name] = value; }, removeAttribute: (name: string) => { delete attrs[name]; } };
}

describe("safe area on a phone or tablet", () => {
  it("never takes one from the PC: a device keeps its own (env)", async () => {
    const root = fakeRoot();
    vi.stubGlobal("document", { documentElement: root });
    saveCredentials({ device: "dev-1", key: vector.deviceKey });
    createSocketLink(options);
    await flush();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9" });
    last().serverSend({ t: "insets", insets: { top: 59, right: 0, bottom: 34, left: 0 } });
    expect([root.props, root.attrs]).toEqual([{}, {}]);
  });
});
