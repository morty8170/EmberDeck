// One rule for every device (KeepAwakeHelp.tsx): the screen stays on while the link to the PC is open, and for three minutes after it
// was lost; then the phone may lock by itself. Tested through the browser's wake lock and through the Android app's bridge, with
// the page itself around it (pairing, screen saver at night, the PC's preview). The browser and the link are stand-ins.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };
import { setTransport } from "../transport";
import { cleanup, click, getByRole, render } from "../test/dom";
import { GONE_AFTER_MS, KeepAwakeHelp, useWakeLock } from "./KeepAwakeHelp";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteApp } from "./RemoteApp";

const minute = 60_000;
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** The page goes behind the lock screen (the browser lets go of its locks by itself) or comes back. */
const visible = (state: "visible" | "hidden") => act(async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  if (state === "hidden") for (const lock of locks) if (!lock.released) lock.end();
  document.dispatchEvent(new Event("visibilitychange"));
});

/** The device is turned: another size of the window, nothing else. */
const turn = (width: number, height: number) => act(async () => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  window.dispatchEvent(new Event("resize"));
  window.dispatchEvent(new Event("orientationchange"));
});

interface Lock { released: boolean; end: () => void }
let locks: Lock[] = [];
let answer: (() => void) | null = null;
/** Safari's and Chrome's wake lock; `slow`: it answers only when the test says so. */
function browserLock(slow = false) {
  const request = vi.fn(() => new Promise((resolve) => {
    const heard: (() => void)[] = [];
    const lock = { released: false, end: () => { lock.released = true; heard.forEach((fn) => fn()); }, release: async () => { if (!lock.released) lock.end(); },
      addEventListener: (_: string, fn: () => void) => { heard.push(fn); } };
    const give = () => { locks.push(lock); resolve(lock); };
    if (slow) answer = give; else give();
  }));
  vi.stubGlobal("isSecureContext", true);
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
  return request;
}
const on = () => locks.filter((lock) => !lock.released).length;
/** The Android app: what it was told last. */
function app() {
  const setKeepAwake = vi.fn<(on: boolean) => void>();
  vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 2, version: "1.2.0", code: 4, webview: "130", via: "wifi" }), setKeepAwake, setBrightness: () => undefined });
  return () => setKeepAwake.mock.lastCall?.[0];
}

function Probe({ open, phone = true }: { open: boolean; phone?: boolean }) {
  const wake = useWakeLock(open, phone);
  return <KeepAwakeHelp platform="iphone" wake={wake} />;
}
/** The page, and what its link does then. */
async function page(first: boolean) {
  let set: (open: boolean) => void = () => undefined;
  function Page() { const [open, setOpen] = useState(first); set = setOpen; return <Probe open={open} />; }
  // Not strict: the tests count what the browser is asked.
  const host = await render(<Page />, { strict: false });
  return { show: (open: boolean) => act(async () => { set(open); }), text: () => host.textContent ?? "" };
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 31, 23, 30)); locks = []; answer = null; });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (navigator as { wakeLock?: unknown }).wakeLock;
  Reflect.deleteProperty(document, "visibilityState");
});

describe("the rule, with the browser's wake lock", () => {
  it("holds the screen while the PC is there, lets go three minutes after it is gone, and holds it again when it is back", async () => {
    browserLock();
    const { show } = await page(true);
    await later(8 * 60 * minute);
    expect(on()).toBe(1);
    await show(false);
    await later(GONE_AFTER_MS - 1000);
    expect(on()).toBe(1);
    await later(1000);
    expect(on()).toBe(0);
    await later(8 * 60 * minute);
    expect(on()).toBe(0);
    await show(true);
    await later(0);
    expect(on()).toBe(1);
  });

  it("does not count short breaks together, and asks the browser nothing meanwhile", async () => {
    const request = browserLock();
    const { show } = await page(true);
    for (let i = 0; i < 6; i++) { await show(false); await later(2 * minute); await show(true); await later(1000); }
    expect(on()).toBe(1);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("opened while the PC is off, the page waits as long and then lets the phone lock", async () => {
    browserLock();
    await page(false);
    await later(0);
    expect(on()).toBe(1);
    await later(GONE_AFTER_MS);
    expect(on()).toBe(0);
  });

  it("back from the lock screen it holds the screen again, but not for a PC that has been gone all along", async () => {
    browserLock();
    const { show } = await page(true);
    await visible("hidden");
    expect(on()).toBe(0);
    await visible("visible");
    expect(on()).toBe(1);
    // The PC goes off, the phone is locked by hand; iOS stops the page and its timers there.
    await show(false);
    await visible("hidden");
    vi.setSystemTime(Date.now() + 60 * minute);
    await visible("visible");
    expect(on()).toBe(0);
    await show(true);
    await later(0);
    expect(on()).toBe(1);
  });

  // WebKit gives the lock only to a page that was touched since it was loaded (WakeLock.cpp, transient activation).
  it("refused before the first touch, it asks again with every tap until it has the lock", async () => {
    const request = browserLock(), give = request.getMockImplementation()!;
    let touched = false;
    request.mockImplementation(() => (touched ? give() : Promise.reject(new DOMException("Permission was denied", "NotAllowedError"))));
    const { show } = await page(true);
    await later(0);
    const tap = () => act(async () => { document.body.click(); });
    await tap();
    expect([request.mock.calls.length, on()]).toEqual([2, 0]);
    touched = true;
    await tap();
    expect([request.mock.calls.length, on()]).toEqual([3, 1]);
    // It has it: taps on the dashboard ask for nothing.
    await tap();
    expect(request).toHaveBeenCalledTimes(3);
    // The PC is gone: a tap that wakes nothing must not light the screen again for good.
    await show(false);
    await later(GONE_AFTER_MS);
    await tap();
    expect([request.mock.calls.length, on()]).toEqual([3, 0]);
  });

  it("a turn of the device keeps the lock, and gets a new one should the browser drop it with the turn", async () => {
    const request = browserLock();
    const { show } = await page(true);
    await turn(844, 390);
    await turn(390, 844);
    expect([request.mock.calls.length, on()]).toEqual([1, 1]);
    await act(async () => { locks[0].end(); });
    await turn(844, 390);
    expect([request.mock.calls.length, on()]).toEqual([2, 1]);
    // Turned while the PC is gone: the time goes on, and the phone may lock held either way.
    await show(false);
    await later(GONE_AFTER_MS - 1000);
    await turn(390, 844);
    expect(on()).toBe(1);
    await later(1000);
    await turn(844, 390);
    expect(on()).toBe(0);
  });

  it("a lock that comes after the PC is gone for good is given back at once", async () => {
    browserLock(true);
    await page(false);
    await later(GONE_AFTER_MS);
    await act(async () => { answer!(); });
    expect(locks).toHaveLength(1);
    expect(on()).toBe(0);
  });

  it("the button in the device's menu ends it until it is pressed again, also over a break in the link", async () => {
    browserLock();
    const { show } = await page(true);
    await later(0);
    await click(getByRole("button", "Wach halten beenden"));
    expect(on()).toBe(0);
    await show(false); await later(1000); await show(true); await later(0);
    expect(on()).toBe(0);
    await click(getByRole("button", "Bildschirm wach halten"));
    expect(on()).toBe(1);
  });

  it("the menu says the rule, and offers no button that could do nothing while the PC is gone", async () => {
    browserLock();
    const { show, text } = await page(true);
    await later(0);
    expect(text()).toContain("Der Bildschirm bleibt an, solange der PC verbunden ist. Ist der PC länger als drei Minuten weg, darf sich das Gerät sperren.");
    await show(false);
    await later(GONE_AFTER_MS);
    expect(document.querySelector("button")).toBeNull();
    expect(text()).toContain("Der Bildschirm bleibt an, solange");
  });

  it("asks for nothing without a secure address, and nothing in the PC's preview (it would keep the PC's monitor on)", async () => {
    const request = browserLock();
    await render(<Probe open phone={false} />);
    vi.stubGlobal("isSecureContext", false);
    await render(<Probe open />);
    await visible("visible");
    expect(request).not.toHaveBeenCalled();
  });
});

describe("the rule, on the page itself", () => {
  let state: LinkState;
  const heard = new Set<() => void>();
  const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: (fn) => { heard.add(fn); return () => { heard.delete(fn); }; }, pair: () => undefined, forget: () => undefined };
  const now = (patch: Partial<LinkState>) => act(async () => { state = { ...state, ...patch }; for (const fn of [...heard]) fn(); });
  const device = { platform: "iphone" as const, form: "phone" as const, standalone: true };
  const start = (patch: Partial<LinkState>) => {
    state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: null, secure: false, lastConnected: null,
      everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, ...patch } as LinkState;
    return render(<RemoteApp link={link} pairSecret={null} device={device} />);
  };
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("emberdeck-language", "de");
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, "remote");
  });

  it("in a browser over the cable: on with the link, off three minutes after it, on again with it", async () => {
    browserLock();
    await start({ secure: true });
    await later(0);
    expect(on()).toBe(1);
    await now({ state: "closed", awaySince: Date.now() });
    await later(GONE_AFTER_MS);
    expect(on()).toBe(0);
    await now({ state: "connecting" });
    expect(on()).toBe(0);
    await now({ state: "open", awaySince: null });
    await later(0);
    expect(on()).toBe(1);
  });

  it("in the Android app over Wi-Fi: the page shown, the link lost, the same three minutes", async () => {
    const told = app();
    await start({});
    expect(told()).toBe(true);
    await now({ state: "closed", awaySince: Date.now() });
    await later(GONE_AFTER_MS - 1000);
    expect(told()).toBe(true);
    await later(1000);
    expect(told()).toBe(false);
    await now({ state: "open", awaySince: null });
    expect(told()).toBe(true);
  });

  it("in the Android app turning the phone changes nothing, connected or not", async () => {
    const told = app();
    await start({});
    for (const [width, height] of [[844, 390], [390, 844], [844, 390]]) { await turn(width, height); expect(told()).toBe(true); }
    await now({ state: "closed", awaySince: Date.now() });
    await later(GONE_AFTER_MS);
    expect(told()).toBe(false);
    await turn(390, 844);
    expect(told()).toBe(false);
    await now({ state: "open", awaySince: null });
    await turn(844, 390);
    expect(told()).toBe(true);
  });

  // The app lights the screen for every page that loads (MainActivity.java onPageFinished); only the page can let it go again.
  it("in the Android app a page that is not paired, or was removed at the PC, does not stay lit for good", async () => {
    const told = app();
    await start({ state: "unpaired", paired: false, everOpen: false });
    expect(told()).toBe(true);
    await later(GONE_AFTER_MS);
    expect(told()).toBe(false);
    cleanup();
    await start({});
    expect(told()).toBe(true);
    await now({ state: "unpaired", paired: false, problem: "removed" });
    await later(GONE_AFTER_MS);
    expect(told()).toBe(false);
  });

  it("the screen saver and the night change nothing about it", async () => {
    localStorage.setItem(`emberdeck.remote.standby.${location.origin}`, JSON.stringify({ dimNight: true, saver: "black", saverMinutes: 1, shift: true }));
    const told = app();
    await start({});
    await later(60 * minute);
    expect(document.querySelector(".remote-saver")).not.toBeNull();
    expect(told()).toBe(true);
    await now({ state: "closed", awaySince: Date.now() });
    await later(GONE_AFTER_MS);
    expect(document.querySelector(".remote-saver")).not.toBeNull();
    expect(told()).toBe(false);
  });

  it("the PC's preview of the page never holds a screen", async () => {
    const request = browserLock();
    await start({ role: "preview" });
    await later(minute);
    expect(request).not.toHaveBeenCalled();
  });
});
