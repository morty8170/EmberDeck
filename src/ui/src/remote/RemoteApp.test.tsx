// The phone page around the dashboard: standby runs from the start, also while the PC is away; the night dimming lies
// under the connection card (readable at night), the screen saver over it (an OLED phone must not keep a card on screen
// all night); the card takes part in the burn-in shift. The device sheet can be reached without a long press (keyboard, screen reader). Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };
import { setTransport } from "../transport";
import { setLanguage } from "../i18n";
import { partsLoading } from "../lazyPart";
import { defaultProfile } from "../profile";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { setSendLine } from "./send/sendLine";
import type { LinkState, RemoteLink } from "./remoteLink";
import { connectAgain, RemoteApp, startRemote } from "./RemoteApp";
import { SECOND_LOOK_MS } from "./screenReport";

function fakeLink(patch: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "closed", paired: true, pairing: false, compare: null, problem: null, scopes: null, secure: false,
    lastConnected: null, everOpen: false, attemptsFailed: 2, awaySince: null, identify: null, ...patch } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: vi.fn() };
}
const device = { platform: "iphone" as const, form: "phone" as const, standalone: true };
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const css = readFileSync(join(__dirname, "remote.css"), "utf8");
const rule = (selector: string) => new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 13, 23, 30));
  localStorage.clear();
  // Language before the profile is there: the one this device used last.
  localStorage.setItem("emberdeck-language", "de");
  // The check whether the PC answers at all (ConnectionState): it does not, the PC sleeps.
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  // The PC never answers: the dashboard is not ready.
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, "remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("phone page around the dashboard", () => {
  it("covers the PC-is-away card with standby at night, before the PC ever answered", async () => {
    // The layout's standby settings from an earlier visit.
    localStorage.setItem(`emberdeck.remote.standby.${location.origin}`, JSON.stringify({ dimNight: true, saver: "black", saverMinutes: 1, shift: true }));
    await render(<RemoteApp link={fakeLink({})} pairSecret={null} device={device} />);
    expect(document.querySelector(".remote-overlay")?.textContent).toContain("PC schläft oder ist aus");
    expect(document.querySelector(".remote-dim")).not.toBeNull();
    await later(60_000);
    expect(document.querySelector(".remote-saver")?.getAttribute("data-saver")).toBe("black");
    // Changed on purpose (showcase review 2026-12-14): the dimming used to lie over the card too, which made the error
    // and connection cards hard to read at night. Now the dimming covers the dashboard, the card (on its own near-black
    // backdrop) lies above it, and the screen saver still covers everything after the layout's minutes (OLED); dimming
    // and saver stay pure black in every theme.
    expect(rule(".remote-dim")).toMatch(/z-index: calc\(var\(--z-system\) \+ 1\).*keep-color/);
    expect(rule(".remote-overlay")).toContain("z-index: calc(var(--z-system) + 2)");
    expect(rule(".remote-banner")).toContain("z-index: calc(var(--z-system) + 2)");
    expect(rule(".remote-saver")).toMatch(/z-index: calc\(var\(--z-system\) \+ 3\).*keep-color/);
    // The card moves with the burn-in shift, and so do the dot, the chip and the banner (finding B-5; the page dots and
    // the grid note sit inside the shifted workspace).
    expect(rule(".remote-card")).toContain("translate: var(--device-shift-x, 0px) var(--device-shift-y, 0px)");
    expect(rule(".remote-link-state")).toContain("translate: var(--device-shift-x, 0px) var(--device-shift-y, 0px)");
    expect(rule(".remote-banner")).toContain("translate: calc(-50% + var(--device-shift-x, 0px)) var(--device-shift-y, 0px)");
    // Under the card nothing of the dashboard can be reached (finding B-9).
    expect(document.querySelector(".remote-hold")?.hasAttribute("inert")).toBe(true);
    expect(document.querySelector<HTMLElement>(".remote-standby")!.style.getPropertyValue("--device-shift-x")).toMatch(/^-?\d+px$/);
  });

  it("offers the device sheet to keyboard and screen reader users", async () => {
    await render(<RemoteApp link={fakeLink({ state: "open", everOpen: true, attemptsFailed: 0 })} pairSecret={null} device={device} />);
    const opener = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Dieses Gerät");
    expect(opener?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(opener?.getAttribute("aria-expanded")).toBe("false");
    // Connected: nothing covers the dashboard.
    expect(document.querySelector(".remote-hold")?.hasAttribute("inert")).toBe(false);
    expect(rule(".remote-sheet-open:not(:focus-visible)")).toContain("clip-path: inset(50%)");
  });

  it("leads from the menu to sending files, and no card of a PC that is away covers that sheet: it says itself that it goes on", async () => {
    let state: Partial<LinkState> = { state: "open", everOpen: true, attemptsFailed: 0, tier: "launch", files: true };
    const listeners = new Set<() => void>(), base = fakeLink({}).get();
    let now = { ...base, ...state } as LinkState;
    const link: RemoteLink = { ...fakeLink({}), get: () => now, subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
      files: { base: "http://192.0.2.10:47823", ask: async () => ({ outcome: "lost" }), session: () => null, open: () => false, onRoad: () => false, lookHome: () => undefined, onChange: () => () => undefined, onForgotten: () => () => undefined } };
    vi.useRealTimers();
    const profile = defaultProfile();
    profile.settings.language = "de";
    profile.settings.onboarding = { setup: "done" };
    let toPage: (data: unknown) => void = () => undefined;
    setTransport({ kind: "socket", ready: () => true, onState: () => () => undefined, onMessage: (listener) => { toPage = listener; }, send: (message) => {
      const { id, method } = message as { id: string; method: string };
      queueMicrotask(() => toPage({ id, result: method === "init" ? { profile, snapshot: {}, layoutId: null, requests: [], notifications: [], version: "1.2.2" } : true }));
    } }, "remote");
    await render(<RemoteApp link={link} pairSecret={null} device={device} />);
    await settle();
    await click(getByRole("button", "Dieses Gerät"));
    // The first thing in the menu, so it is always at the same place.
    const menu = getByRole("dialog", "Dieses Gerät"), entry = menu.querySelector(".send-entry")!;
    expect(menu.querySelector("header")!.nextElementSibling).toBe(entry);
    await click(entry);
    expect(queryByRole("dialog", "Dieses Gerät")).toBeNull();
    expect(getByRole("dialog", "An den PC senden")).toBeTruthy();
    state = { state: "closed", attemptsFailed: 3, awaySince: Date.now() - 60_000 };
    await act(async () => { now = { ...now, ...state }; for (const fn of [...listeners]) fn(); });
    expect(document.querySelector(".remote-overlay")).toBeNull();
    expect(document.querySelector(".remote-hold")!.hasAttribute("inert")).toBe(false);
    await click(getByRole("button", "Schließen", getByRole("dialog", "An den PC senden")));
    expect(document.querySelector(".remote-overlay")?.textContent).toContain("PC schläft oder ist aus");
  });

  it("\"Neu verbinden\" loads the page anew only when no file would be lost by it", () => {
    const reload = vi.fn(), reconnect = vi.fn();
    const link = (road: boolean) => ({ get: () => ({ road }) as LinkState, reconnect });
    setSendLine("1 von 3 gesendet", true);
    connectAgain(link(false), reload);
    expect([reload.mock.calls.length, reconnect.mock.calls.length]).toEqual([0, 1]);
    // Everything has arrived, or nothing was ever picked.
    setSendLine("Angekommen", false);
    connectAgain(link(false), reload);
    setSendLine(null, false);
    connectAgain(link(false), reload);
    expect([reload.mock.calls.length, reconnect.mock.calls.length]).toEqual([2, 1]);
    // On the road the page's own address does not answer.
    connectAgain(link(true), reload);
    expect([reload.mock.calls.length, reconnect.mock.calls.length]).toEqual([2, 2]);
  });

  it("a pairing that waited for this page pairs once: whoever forgets the device later is not paired again by it", async () => {
    let state = fakeLink({ state: "unpaired" as LinkState["state"], paired: false, attemptsFailed: 0 }).get();
    const heard = new Set<() => void>(), pair = vi.fn();
    const link: RemoteLink = { ...fakeLink({}), get: () => state, subscribe: (fn) => { heard.add(fn); return () => { heard.delete(fn); }; }, pair };
    const now = (patch: Partial<LinkState>) => act(async () => { state = { ...state, ...patch }; heard.forEach((fn) => fn()); });
    await render(<RemoteApp link={link} pairSecret={null} device={device} held={{ secret: "AAAAAAAAAAAAAAAAAAAAAA", name: "Demo", go: true, again: true }} />, { strict: false });
    expect(pair).toHaveBeenCalledOnce();
    await now({ state: "open", paired: true });
    await now({ state: "unpaired", paired: false });
    expect(document.querySelector(".remote-pair form")).not.toBeNull();
    expect(pair).toHaveBeenCalledOnce();
  });

  it("ends an iPhone's Home Screen app where iOS keeps it short, and never gives the status bar's room away", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 402); vi.stubGlobal("innerHeight", 812); vi.stubGlobal("screen", { width: 402, height: 874 });
    const real = window.getComputedStyle.bind(window);
    const edges = vi.spyOn(globalThis, "getComputedStyle").mockImplementation((element) => {
      const style = real(element);
      // The probe of the free edges (screenReport.ts freeEdges).
      if ((element as HTMLElement).style?.visibility === "hidden") return { getPropertyValue: (name: string) => (name === "padding-top" ? "62px" : "0px") } as CSSStyleDeclaration;
      return style;
    });
    const root = document.documentElement;
    try {
      await render(<RemoteApp link={fakeLink({ state: "unpaired" as LinkState["state"], paired: false })} pairSecret={null} device={device} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(SECOND_LOOK_MS + 50); });
      expect([root.hasAttribute("data-short"), root.style.getPropertyValue("--safe-top")]).toEqual([true, ""]);
    } finally { vi.useRealTimers(); edges.mockRestore(); root.removeAttribute("data-short"); root.style.backgroundColor = ""; }
  });

  it("speaks the device's language on the pairing screen, before the PC's profile is there", async () => {
    const start = async (saved: string | null, browser: string) => {
      vi.stubGlobal("navigator", { ...globalThis.navigator, language: browser });
      if (saved) localStorage.setItem("emberdeck-language", saved); else localStorage.removeItem("emberdeck-language");
      const container = document.createElement("div");
      document.body.append(container);
      await act(async () => { startRemote(container, fakeLink({ state: "unpaired" as LinkState["state"], paired: false }), null); });
      const text = container.textContent ?? "";
      container.remove();
      return text;
    };
    try {
      const german = await start(null, "de-DE"), english = await start(null, "en-US");
      expect(german).not.toBe("");
      expect(english).not.toBe(german);
      expect(document.documentElement.lang).toBe("en");
      // The language used last on this device wins over the browser's.
      expect(await start("de", "en-US")).toBe(german);
    } finally { setLanguage("de"); }
  });

  it("offers an update the PC has ready over the dashboard, only on a device and only while the link is there", async () => {
    // The PC answers here: a set-up profile, and an update this device may confirm.
    const profile = defaultProfile();
    profile.settings.language = "de";
    profile.settings.onboarding = { setup: "done" };
    let toPage: (data: unknown) => void = () => undefined;
    setTransport({
      kind: "socket", ready: () => true, onState: () => () => undefined, onMessage: (listener) => { toPage = listener; },
      send: (message) => {
        const { id, method } = message as { id: string; method: string };
        queueMicrotask(() => toPage({ id, result: method === "init" ? { profile, snapshot: { updateOffer: { version: "1.2.3", state: "ready", confirm: false } }, layoutId: null, requests: [], notifications: [], version: "1.2.2" } : true }));
      },
    }, "remote");
    const open = async (patch: Partial<LinkState>) => {
      cleanup();
      await render(<RemoteApp link={fakeLink({ state: "open", everOpen: true, attemptsFailed: 0, ...patch })} pairSecret={null} device={device} />);
      for (let round = 0; round < 10; round++) await act(async () => { await partsLoading(); await Promise.resolve(); });
      return document.querySelector(".app[data-role=device] .hint-card.device-update h2")?.textContent ?? null;
    };
    expect(await open({})).toBe("EmberDeck 1.2.3 ist bereit");
    // Not in the PC's preview of the device, and not while the link is being built again (ConnectionState has the word).
    expect(await open({ role: "preview" })).toBeNull();
    expect(await open({ state: "connecting" })).toBeNull();
    expect(await open({ state: "closed", updating: true, awaySince: Date.now() })).toBeNull();
    expect(document.querySelector(".remote-overlay")?.textContent).toContain("EmberDeck wird aktualisiert …");
  });

  it("tells only a browser on Android that was paired before about the app, and only when the PC has it", async () => {
    const connected = { state: "open" as const, everOpen: true, attemptsFailed: 0 };
    const android = { platform: "android" as const, form: "phone" as const, standalone: false };
    const perhaps = { platform: "other" as const, form: "tablet" as const, standalone: false, maybeAndroid: true as const };
    const note = async (patch: Partial<LinkState>, on: typeof android | typeof device | typeof perhaps) => {
      cleanup();
      await render(<RemoteApp link={fakeLink({ ...connected, ...patch })} pairSecret={null} device={on} />);
      for (let round = 0; round < 10 && partsLoading(); round++) await act(async () => { await partsLoading(); });
      return document.querySelector(".remote-app-notice")?.textContent ?? "";
    };
    expect(await note({ appShipped: 3 }, android)).toContain("Für Android gibt es die EmberDeck-App");
    expect(await note({}, android)).toBe("");
    expect(await note({ appShipped: 3 }, device)).toBe("");
    // A Linux computer that could be taken for Android was paired on purpose.
    expect(await note({ appShipped: 3 }, perhaps)).toBe("");
    // In the app: only its own note, when it is older than the PC's.
    vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 1, version: "1.1.0", code: 3, webview: "130", via: "wifi" }) });
    expect(await note({ appShipped: 3 }, android)).toBe("");
    expect(await note({ appShipped: 4 }, android)).toContain("Eine neue App-Version ist da.");
  });
});
