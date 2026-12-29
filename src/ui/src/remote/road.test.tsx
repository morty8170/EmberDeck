// What a page at home needs to work on the road without a question: the route it keeps, a policy that lets it reach the VPN
// address, its parts fetched while the PC is near, and the page that fits after an update on the PC. How the link itself
// moves: otherWay.test.ts. Invented values only: 100.101.102.103 and pc.example-tailnet.ts.net stand for the PC in a tailnet.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import type { LinkState, RemoteLink } from "./remoteLink";
import { keepRoute, keptRoute, pageAtHome, policyAllows, PRELOAD_AFTER_MS, refreshStart, renewal, roadSockets, START_FILES, useRoadReady } from "./road";
import { setSendLine } from "./send/sendLine";
import type { SocketLike } from "./socketTransport";
import { RemoteLinkContext } from "./useLink";

const VPN = "http://100.101.102.103:47823";
const NAMED = "http://pc.example-tailnet.ts.net:47823";
const SOCKET = "ws://100.101.102.103:47823/ws";

const place = vi.hoisted(() => ({ vpn: false, cable: false }));
vi.mock("./route", async (original) => ({ ...(await original<object>()), onVpnRoute: () => place.vpn }));
vi.mock("./pairing", async (original) => ({ ...(await original<object>()), cablePage: () => place.cable }));

const app = () => vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 1, version: "1.1.0", code: 3, webview: "124", via: "wifi" }), loadKey: () => null, saveKey: () => true, clearKey: () => undefined });
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

let state: LinkState;
let listeners: Set<() => void>;
const link = (more: Partial<RemoteLink> = {}): RemoteLink => ({
  transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  pair: () => undefined, forget: () => undefined, ...more,
});
const set = (patch: Partial<LinkState>) => act(async () => { state = { ...state, ...patch }; for (const fn of listeners) fn(); });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  listeners = new Set();
  state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: null, secure: false, lastConnected: null,
    everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, vpn: { origin: VPN, named: null }, vpnOpen: true } as LinkState;
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); Object.assign(place, { vpn: false, cable: false }); });

describe("the route a page at home keeps", () => {
  it("comes back checked, and goes when the PC takes it back", () => {
    expect(keptRoute()).toBeNull();
    keepRoute({ origin: VPN, named: NAMED });
    expect(keptRoute()).toEqual({ origin: VPN, named: NAMED });
    keepRoute(null);
    expect(keptRoute()).toBeNull();
    localStorage.setItem("emberdeck.remote.road", JSON.stringify({ origin: "https://evil.example", named: NAMED }));
    expect(keptRoute()).toEqual({ origin: null, named: NAMED });
  });

  it("names the PC's sockets, its name first", () => {
    expect(roadSockets({ origin: VPN, named: NAMED })).toEqual(["ws://pc.example-tailnet.ts.net:47823/ws", SOCKET]);
    expect(roadSockets({ origin: VPN, named: null })).toEqual([SOCKET]);
    expect(roadSockets(null)).toEqual([]);
  });

  it("belongs to the page at home only", () => {
    expect(pageAtHome()).toBe(true);
    place.vpn = true;
    expect(pageAtHome()).toBe(false);
    Object.assign(place, { vpn: false, cable: true });
    expect(pageAtHome()).toBe(false);
    place.cable = false;
    app();
    expect(pageAtHome()).toBe(false);
  });
});

describe("the policy of the page", () => {
  class FakeSocket implements SocketLike {
    static all: FakeSocket[] = [];
    onopen: SocketLike["onopen"] = null;
    onmessage: SocketLike["onmessage"] = null;
    onclose: SocketLike["onclose"] = null;
    onerror: SocketLike["onerror"] = null;
    closed = false;
    constructor(public url: string) { FakeSocket.all.push(this); }
    send() { throw new Error("nothing is sent"); }
    close() { this.closed = true; }
  }
  const violation = (directive: string) => Object.assign(new Event("securitypolicyviolation"), { effectiveDirective: directive, violatedDirective: directive });

  it("is told apart by the browser's refusal, and the try is given up at once", async () => {
    const refused = policyAllows(SOCKET, FakeSocket);
    document.dispatchEvent(violation("connect-src"));
    expect(await refused).toBe(false);
    // Refused something else, or the PC does not answer: that is no matter of this policy.
    const allowed = policyAllows(SOCKET, FakeSocket);
    document.dispatchEvent(violation("img-src"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await allowed).toBe(true);
    expect(FakeSocket.all.map((s) => [s.url, s.closed])).toEqual([[SOCKET, true], [SOCKET, true]]);
  });

  it("counts a browser that throws instead", async () => {
    expect(await policyAllows(SOCKET, class { constructor() { throw new DOMException("refused", "SecurityError"); } } as unknown as new (url: string) => SocketLike)).toBe(false);
  });
});

describe("while the PC is near", () => {
  const allows = vi.fn(async (_url: string) => true), reload = vi.fn(), preload = vi.fn(async () => undefined);
  function Page() { useRoadReady({ allows, reload, preload }); return null; }
  const show = () => render(<RemoteLinkContext.Provider value={link()}><Page /></RemoteLinkContext.Provider>, { strict: false });
  beforeEach(() => { allows.mockReset().mockResolvedValue(true); reload.mockReset(); preload.mockReset().mockResolvedValue(undefined); });

  it("fetches every part of the interface once, out of the start's way", async () => {
    await show();
    await later(PRELOAD_AFTER_MS - 10);
    expect(preload).not.toHaveBeenCalled();
    await later(20);
    expect(preload).toHaveBeenCalledOnce();
    expect(allows).toHaveBeenCalledExactlyOnceWith(SOCKET);
    expect(reload).not.toHaveBeenCalled();
  });

  it("loads the page once anew when its policy does not know the VPN address yet, never in a loop", async () => {
    allows.mockResolvedValue(false);
    await show();
    expect(reload).toHaveBeenCalledOnce();
    cleanup();
    await show();
    expect(reload).toHaveBeenCalledOnce();
    // Another address of the PC is worth another try.
    await set({ vpn: { origin: VPN, named: NAMED } });
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does not load the page anew while files for the PC are waiting: they would be lost; it does at the next chance", async () => {
    allows.mockResolvedValue(false);
    setSendLine("1 von 3 gesendet", true);
    await show();
    expect(reload).not.toHaveBeenCalled();
    setSendLine(null, false);
    await set({ state: "closed" });
    await set({ state: "open" });
    expect(reload).toHaveBeenCalledOnce();
  });

  it("asks once per route, about each of its addresses", async () => {
    state = { ...state, vpn: { origin: VPN, named: NAMED } };
    await show();
    await set({ state: "closed" });
    await set({ state: "open" });
    expect(allows.mock.calls).toEqual([["ws://pc.example-tailnet.ts.net:47823/ws"], [SOCKET]]);
    expect(reload).not.toHaveBeenCalled();
    // Only the second one is missing in the policy: the page loads anew for it as well.
    cleanup();
    allows.mockReset().mockResolvedValueOnce(true).mockResolvedValue(false);
    await show();
    await later(0);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("renews what the browser keeps without the remote access, too: the icon has to open while the PC sleeps", async () => {
    state = { ...state, vpn: null, vpnOpen: false };
    await show();
    await later(PRELOAD_AFTER_MS + 10);
    expect(preload).toHaveBeenCalledOnce();
    // No other address to ask the policy about.
    expect(allows).not.toHaveBeenCalled();
    // Again with the next connection, so a page that stays open for weeks keeps up with the PC.
    await set({ state: "closed" });
    await set({ state: "open" });
    await later(PRELOAD_AFTER_MS + 10);
    expect(preload).toHaveBeenCalledTimes(2);
  });

  it("does nothing while the remote access is away for a moment, away from home, on the road itself, in the preview and in the app", async () => {
    // ("vpnOpen": the PC keeps the way, but its remote access is away for a moment. Fetched now, its start page would take the
    // place of the good one in the browser.)
    for (const patch of [{ vpnOpen: false }, { state: "connecting" }, { road: true }, { paired: false }, { role: "preview" }] as Partial<LinkState>[]) {
      const before = state;
      state = { ...state, ...patch };
      await show();
      await later(PRELOAD_AFTER_MS + 10);
      cleanup();
      state = before;
    }
    app();
    await show();
    await later(PRELOAD_AFTER_MS + 10);
    expect(allows).not.toHaveBeenCalled();
    expect(preload).not.toHaveBeenCalled();
  });
});

describe("the page that fits the PC after an update", () => {
  const page = { assign: vi.fn(), reload: vi.fn() };
  const fetched = vi.fn((_path: string, _init?: RequestInit) => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }));
  beforeEach(() => { page.assign.mockReset(); page.reload.mockReset(); fetched.mockClear(); vi.stubGlobal("fetch", fetched); });

  it("is a reload of a start asked for anew, also without the remote access, on the VPN address and in the app", async () => {
    const atHome = vi.fn(async () => true);
    state = { ...state, vpn: null };
    (await renewal(link(), atHome, page))!();
    state = { ...state, vpn: { origin: VPN, named: null } };
    place.vpn = true;
    (await renewal(link(), atHome, page))!();
    place.vpn = false;
    app();
    (await renewal(link(), atHome, page))!();
    await vi.advanceTimersByTimeAsync(0);
    expect(page.reload).toHaveBeenCalledTimes(3);
    expect(atHome).not.toHaveBeenCalled();
    // The browser may keep a start from the time the remote access ran: its script would not fit the new page.
    expect(fetched.mock.calls.map(([path]) => path)).toEqual([...START_FILES, ...START_FILES, ...START_FILES]);
  });

  it("renews the address the icon opens, when that is where the page runs, and no other", async () => {
    const happy = (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM, before = location.href;
    try {
      happy.setURL("http://192.0.2.10:47823/?home");
      await refreshStart();
      expect(fetched.mock.calls.map(([path]) => path)).toEqual([...START_FILES, "/?home"]);
      fetched.mockClear();
      happy.setURL("http://192.0.2.10:47823/?something=else");
      await refreshStart();
      expect(fetched.mock.calls.map(([path]) => path)).toEqual(START_FILES);
    } finally { happy.setURL(before); }
  });

  it("comes from home as the PC has it now, when the PC answers there", async () => {
    const open = await renewal(link({ handover: () => { throw new Error("not needed"); } }), async () => true, page);
    expect(page.reload).not.toHaveBeenCalled();
    open!();
    await vi.advanceTimersByTimeAsync(0);
    // ("reload" would let Chromium drop the kept start at once, also when the Wi-Fi is gone a moment later.)
    expect(fetched.mock.calls).toEqual(["/", "/assets/boot.js", "/manifest.webmanifest"].map((path) => [path, { cache: "no-cache", credentials: "omit" }]));
    expect(page.reload).toHaveBeenCalledOnce();
    expect(page.assign).not.toHaveBeenCalled();
  });

  it("opens at the VPN address on the road, and waits when the PC answers nowhere", async () => {
    const handover = vi.fn<NonNullable<RemoteLink["handover"]>>().mockResolvedValueOnce(null).mockResolvedValue(`${VPN}/#handover=x`);
    expect(await renewal(link({ handover }), async () => false, page)).toBeNull();
    (await renewal(link({ handover }), async () => false, page))!();
    expect(page.assign).toHaveBeenCalledExactlyOnceWith(`${VPN}/#handover=x`);
    // Never a reload there: this page would be gone, its address does not answer.
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("does not wait for a file that hangs, and says whether the PC gave the page", async () => {
    const asks = async (answer: (path: string) => Promise<unknown>) => {
      vi.stubGlobal("fetch", vi.fn(answer));
      const done = vi.fn();
      void refreshStart().then(done);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(done).toHaveBeenCalledOnce();
      return done.mock.calls[0][0];
    };
    const file = { arrayBuffer: async () => new ArrayBuffer(0) }, never = new Promise(() => undefined);
    expect(await asks(() => never)).toBe(false);
    expect(await asks(async () => { throw new TypeError("offline"); })).toBe(false);
    expect(await asks((path) => (path === "/" ? Promise.resolve(file) : never))).toBe(true);
    expect(await asks(async () => file)).toBe(true);
  });
});
