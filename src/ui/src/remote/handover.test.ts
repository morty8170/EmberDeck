// The remote access on the phone page: the PC's signed "vpn" frame (only with the session key's MAC; the app keeps the
// address, a browser offers the handover), the one-tap handover (a nonce over the signed-in session, the token of this
// page's key, #handover= on the VPN address) and its redemption there (the PC's answer unwrapped with the token, then a
// sign-in with that credential). Invented values only: 100.101.102.103 and pc.example-tailnet.ts.net stand for the PC in
// a tailnet, 192.0.2.10 for its Wi-Fi address.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vector from "./protocol-vector-v1.json";
import { loadCredentials, saveCredentials } from "./credentials";
import type { FetchLike } from "./httpTransport";
import { appVpnUrl, handoverTarget, handoverUrl, offersHandover, takeHandover, vpnOrigin, vpnRoute } from "./handover";
import { createSocketLink } from "./remoteLink";
import { b64u, fromB64u, handoverToken, hmacParts, readyMac, sessionKey, vpnMac } from "./protocol";
import type { SocketLike } from "./socketTransport";

const VPN = "http://100.101.102.103:47823";
const NAMED = "http://pc.example-tailnet.ts.net:47823";

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  static key = vector.deviceKey;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: Record<string, unknown>[] = [];
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(data: string) { this.sent.push(JSON.parse(data)); }
  close() { /* the server side decides */ }
  serverSend(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  serverClose(code: number) { this.onclose?.({ code }); }
  /** Challenge, then the ready frame signed with the key the page signed in with; answers its session key. */
  signIn(): Uint8Array {
    this.serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const auth = this.sent.find((f) => f.t === "auth")!;
    const K = fromB64u(FakeSocket.key);
    this.serverSend({ t: "ready", tier: "view", scopes: "System", secure: false, layout: null, appVersion: "9.9.9", mac: readyMac(K, vector.nonceS, auth.nonceC as string) });
    return sessionKey(K, vector.nonceS, auth.nonceC as string);
  }
}
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const last = () => FakeSocket.all.at(-1)!;
const noHttp: FetchLike = () => Promise.reject(new TypeError("Failed to fetch"));
const options = { url: "ws://192.0.2.10:47823/ws", form: "phone" as const, WebSocketImpl: FakeSocket, fetchImpl: noHttp, backoff: () => 1000, pageVersion: "9.9.9", now: () => 1_000 };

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

describe("the PC's vpn frame", () => {
  it("counts only with the session key's MAC, and its end too", async () => {
    saveCredentials({ device: "dev-AAAAAAAA", key: vector.deviceKey });
    const link = createSocketLink(options);
    await settle();
    const Ks = last().signIn();
    // Anything without the MAC (or with another one) leaves the route alone.
    last().serverSend({ t: "vpn", origin: VPN, named: null, mac: vpnMac(Ks, NAMED, null) });
    last().serverSend({ t: "vpn", origin: VPN, named: null });
    expect(link.get().vpn ?? null).toBeNull();
    last().serverSend({ t: "vpn", origin: VPN, named: NAMED, mac: vpnMac(Ks, VPN, NAMED) });
    expect(link.get().vpn).toEqual({ origin: VPN, named: NAMED });
    // A route to anything but a VPN host is no route.
    last().serverSend({ t: "vpn", origin: "http://192.0.2.99:47823", named: null, mac: vpnMac(Ks, "http://192.0.2.99:47823", null) });
    expect(link.get().vpn).toBeNull();
    last().serverSend({ t: "vpn", origin: VPN, named: null, mac: vpnMac(Ks, VPN, null) });
    last().serverSend({ t: "vpn", origin: null, named: null, mac: vpnMac(Ks, null, null) });
    expect(link.get().vpn).toBeNull();
  });

  it("is never taken before the sign-in", async () => {
    saveCredentials({ device: "dev-AAAAAAAA", key: vector.deviceKey });
    const link = createSocketLink(options);
    await settle();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const auth = last().sent.find((f) => f.t === "auth")!;
    const Ks = sessionKey(fromB64u(vector.deviceKey), vector.nonceS, auth.nonceC as string);
    last().serverSend({ t: "vpn", origin: VPN, named: null, mac: vpnMac(Ks, VPN, null) });
    expect(link.get().vpn ?? null).toBeNull();
  });

  it("gives the Android app its address for on the road, and takes it back", async () => {
    const app = {
      stored: JSON.stringify({ device: "dev-AAAAAAAA", key: vector.deviceKey }),
      info: () => JSON.stringify({ api: 1, version: "1.1.0", code: 3, webview: "124", via: "wifi" }),
      loadKey: vi.fn(() => app.stored), saveKey: vi.fn(() => true), clearKey: vi.fn(),
      setVpn: vi.fn(() => true),
    };
    vi.stubGlobal("EmberDeckApp", app);
    const link = createSocketLink(options);
    await settle();
    const Ks = last().signIn();
    last().serverSend({ t: "vpn", origin: VPN, named: NAMED, mac: vpnMac(Ks, VPN, NAMED) });
    expect(app.setVpn).toHaveBeenLastCalledWith(VPN + "/");
    last().serverSend({ t: "vpn", origin: null, named: null, mac: vpnMac(Ks, null, null) });
    expect(app.setVpn).toHaveBeenLastCalledWith("");
    // The app never hands over: it keeps one key for every way.
    expect(await link.handover!()).toBeNull();
  });
});

describe("Auch unterwegs nutzen", () => {
  it("asks the PC for a nonce over the signed-in session and opens the VPN address with the token of this page's key", async () => {
    saveCredentials({ device: "dev-AAAAAAAA", key: vector.deviceKey });
    const link = createSocketLink(options);
    await settle();
    const Ks = last().signIn();
    // No route yet: nothing to hand over to.
    expect(await link.handover!()).toBeNull();
    last().serverSend({ t: "vpn", origin: VPN, named: null, mac: vpnMac(Ks, VPN, null) });
    const asked = link.handover!();
    await settle();
    const command = last().sent.find((f) => f.method === "handover.start")!;
    // A signed command like every other (its MAC over seq, method and arguments).
    expect(command.mac).toBe(b64u(hmacParts(Ks, command.seq as number, "handover.start", "{}")));
    last().serverSend({ id: command.id, result: { nonce: vector.handoverNonce, seconds: 60 }, error: null });
    const url = await asked;
    expect(url).toBe(`${VPN}/#handover=dev-AAAAAAAA.${vector.handoverNonce}.${vector.handoverToken}`);
    // The key itself never goes into the address.
    expect(url).not.toContain(vector.deviceKey);
  });

  it("gets nothing when the PC refuses or does not answer", async () => {
    saveCredentials({ device: "dev-AAAAAAAA", key: vector.deviceKey });
    const link = createSocketLink(options);
    await settle();
    const Ks = last().signIn();
    last().serverSend({ t: "vpn", origin: null, named: NAMED, mac: vpnMac(Ks, null, NAMED) });
    const refused = link.handover!();
    await settle();
    const command = last().sent.find((f) => f.method === "handover.start")!;
    last().serverSend({ id: command.id, result: null, error: "Für dieses Gerät nicht freigegeben." });
    expect(await refused).toBeNull();
    const silent = link.handover!();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await silent).toBeNull();
  });
});

describe("the page on the VPN address", () => {
  const page = (hash: string, hostname = "100.101.102.103") => {
    const replaced: string[] = [];
    return { replaced, page: { location: { hash, pathname: "/", search: "", hostname }, history: { replaceState: (_: unknown, __: string, url: string) => { replaced.push(url); } } } };
  };

  it("takes the handover out of the address at once, only on a VPN address", () => {
    const fragment = `#handover=dev-AAAAAAAA.${vector.handoverNonce}.${vector.handoverToken}`;
    const good = page(fragment);
    expect(takeHandover(good.page)).toEqual({ handover: { device: "dev-AAAAAAAA", nonce: vector.handoverNonce, token: vector.handoverToken } });
    expect(good.replaced).toEqual(["/"]);
    const onLan = page(fragment, "192.0.2.10");
    expect(takeHandover(onLan.page)).toBeNull();
    expect(onLan.replaced).toEqual(["/"]);
    const broken = page("#handover=dev-AAAAAAAA.short.token");
    expect(takeHandover(broken.page)).toBeNull();
    expect(broken.replaced).toEqual(["/"]);
    expect(takeHandover(page("#pair=ABC").page)).toBeNull();
  });

  it("redeems it with a proof, keeps the credential the PC wrapped for it and signs in with it", async () => {
    vi.stubGlobal("location", { origin: VPN });
    const handover = { handover: { device: "dev-AAAAAAAA", nonce: vector.handoverNonce, token: vector.handoverToken } };
    const link = createSocketLink({ ...options, url: "ws://100.101.102.103:47823/ws", handover });
    expect(link.get()).toMatchObject({ paired: true, state: "connecting" });
    await settle();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    const frame = last().sent.find((f) => f.t === "handover")!;
    expect(frame).toMatchObject({ device: "dev-AAAAAAAA", nonce: vector.handoverNonce });
    // The token stays on the phone: only the proof bound to this connection goes out.
    expect(JSON.stringify(last().sent)).not.toContain(vector.handoverToken);
    const token = fromB64u(vector.handoverToken);
    expect(frame.proof).toBe(b64u(hmacParts(token, "redeem", vector.nonceS, frame.nonceC as string)));
    // The PC wraps the device's VPN key for this connection.
    const vpnKey = fromB64u(vector.vpnKey);
    const wrap = hmacParts(token, "wrap", vector.nonceS, frame.nonceC as string);
    last().serverSend({ t: "handedOver", device: "dev-AAAAAAAA", key: b64u(vpnKey.map((b, i) => b ^ wrap[i])),
      mac: b64u(hmacParts(vpnKey, "handedOver", vector.nonceS, frame.nonceC as string)) });
    expect(loadCredentials()).toEqual({ device: "dev-AAAAAAAA", key: vector.vpnKey });
    expect(link.get()).toMatchObject({ paired: true, handedOver: true, problem: null });
    // The close 4000 signs in again, now with that credential.
    last().serverClose(4000);
    await vi.advanceTimersByTimeAsync(10);
    FakeSocket.key = vector.vpnKey;
    last().signIn();
    expect(link.get().state).toBe("open");
  });

  it("asks for pairing with the reason when the PC refuses the handover, and a stored key always wins", async () => {
    vi.stubGlobal("location", { origin: VPN });
    const handover = { handover: { device: "dev-AAAAAAAA", nonce: vector.handoverNonce, token: vector.handoverToken } };
    const link = createSocketLink({ ...options, url: "ws://100.101.102.103:47823/ws", handover });
    await settle();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverClose(4401);
    expect(link.get()).toMatchObject({ paired: false, problem: "refused", pairReason: "handover" });
    expect(loadCredentials()).toBeNull();
    // A wrong answer (another key, a forged MAC) is no handover either.
    FakeSocket.all = [];
    const forged = createSocketLink({ ...options, url: "ws://100.101.102.103:47823/ws", handover });
    await settle();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    last().serverSend({ t: "handedOver", device: "dev-AAAAAAAA", key: vector.vpnKey, mac: vector.handedOverMac });
    expect(loadCredentials()).toBeNull();
    expect(forged.get().paired).toBe(false);
    // With a key of its own for this address the fragment is ignored.
    FakeSocket.all = [];
    saveCredentials({ device: "dev-AAAAAAAA", key: vector.vpnKey });
    createSocketLink({ ...options, url: "ws://100.101.102.103:47823/ws", handover });
    await settle();
    last().serverSend({ t: "challenge", v: 1, nonceS: vector.nonceS });
    expect(last().sent.some((f) => f.t === "handover")).toBe(false);
    expect(last().sent.some((f) => f.t === "auth")).toBe(true);
  });
});

describe("helpers", () => {
  it("take only http origins of a VPN host and choose the way", () => {
    expect(vpnOrigin(VPN)).toBe(VPN);
    expect(vpnOrigin(NAMED)).toBe(NAMED);
    for (const bad of ["https://100.101.102.103:47823", "http://192.0.2.10:47823", "http://100.101.102.103", "http://u:p@100.101.102.103:47823", "http://100.101.102.103:47823/x", "javascript:alert(1)", 5, null])
      expect(vpnOrigin(bad), String(bad)).toBeNull();
    expect(vpnRoute({ origin: VPN, named: "http://evil.example:1" })).toEqual({ origin: VPN, named: null });
    expect(vpnRoute({ origin: null, named: null })).toBeNull();
    expect(handoverTarget({ origin: VPN, named: NAMED })).toBe(NAMED);
    expect(handoverTarget({ origin: VPN, named: null })).toBe(VPN);
    expect(appVpnUrl({ origin: VPN, named: NAMED })).toBe(VPN + "/");
    expect(appVpnUrl({ origin: "http://[fd7a:115c:a1e0::5]:47823", named: NAMED })).toBe(NAMED + "/");
    expect(appVpnUrl(null)).toBe("");
    expect(handoverUrl(VPN, "dev-AAAAAAAA", vector.handoverNonce, vector.deviceKey)).toBe(`${VPN}/#handover=dev-AAAAAAAA.${vector.handoverNonce}.${b64u(handoverToken(fromB64u(vector.deviceKey), vector.handoverNonce))}`);
    expect(handoverUrl("http://192.0.2.10:47823", "dev-AAAAAAAA", vector.handoverNonce, vector.deviceKey)).toBeNull();
    expect(offersHandover({ origin: VPN, named: null }, false, false)).toBe(true);
    expect(offersHandover({ origin: VPN, named: null }, true, false)).toBe(false);
    expect(offersHandover({ origin: VPN, named: null }, false, true)).toBe(false);
    expect(offersHandover(null, false, false)).toBe(false);
  });
});
