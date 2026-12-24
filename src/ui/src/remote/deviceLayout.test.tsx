// The mobile layout (user test 1, findings 11–13, 15): space for the optional tablet island and
// the connection state (never on a card, also with safe areas), the connection state's own class, and the hint to turn
// the device for a layout with a fixed orientation (never for "Automatisch", and never the panel's orientation on a
// device). The DeckContext hooks read a fake; profiles and data are invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "../types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    DeckProvider: ({ children }: { children: ReactNode }) => children,
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { cssRules } from "../test/cssRules";
import { cleanup, render } from "../test/dom";
import { readStyles } from "../test/styles";
import { setTransport } from "../transport";
import type { DeviceLayout, Orientation } from "../types";
import type { DeviceInfo } from "./device";
import { layoutOrientation, screenShape, turnTo } from "./orientation";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteApp } from "./RemoteApp";
import { RotateHint } from "./RotateHint";

const css = readFileSync(join(__dirname, "remote.css"), "utf8");
const rules = cssRules(css, "remote.css");
const decl = (selector: string, prop: string, context: string[] = []) =>
  rules.find((r) => r.selector === selector && r.context.join("|") === context.join("|"))?.declarations.find((d) => d.prop === prop)?.value ?? "";
/** A length in px from a custom property of :root, resolving var() (with its fallback for a property no rule sets, or
 * `set` for one set at run time) and calc() sums of the others. */
function px(name: string, scope = ":root", set: Record<string, string> = {}): number {
  const raw = set[name] ?? (decl(scope, name) || decl(":root", name));
  const resolved = raw.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g, (_, v: string, fallback?: string) =>
    `${set[v] ?? (decl(scope, v) || decl(":root", v)) ? px(v, scope, set) : parseFloat(fallback ?? "NaN")}px`);
  return resolved.replace(/^calc\((.*)\)$/, "$1").split("+").reduce((sum, part) => sum + parseFloat(part), 0);
}

function fakeLink(patch: Partial<LinkState> = {}): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system", "media"], secure: false,
    tier: "view", lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null, ...patch } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: vi.fn() };
}
const iphone: DeviceInfo = { platform: "iphone", form: "phone", standalone: true };
function screen(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}
function setDeck(orientation: Orientation | undefined | "none", change: (p: Profile) => void = () => undefined) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  profile.settings.autoMode = false;
  const layout: DeviceLayout = { id: "lay-1", name: "Handy", form: "phone", mode: "auto", hidden: [], ...(orientation && orientation !== "none" ? { orientation } : {}) };
  profile.deviceLayouts = orientation === "none" ? [] : [layout];
  change(profile);
  deck.value = {
    profile,
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } },
    run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
const phonePage = (patch: Partial<LinkState> = {}) => render(<RemoteApp link={fakeLink(patch)} pairSecret={null} device={iphone} />, { strict: false });
const hint = () => document.querySelector<HTMLElement>(".remote-rotate");

beforeEach(() => {
  localStorage.clear();
  setLanguage("de");
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); screen(1024, 768); setLanguage("de"); });

describe("the strip above the cards", () => {
  it("holds the audio island and the connection state, so neither lies on a card", () => {
    // The island's row while an island can appear (the capsule, or its empty slot while nothing plays).
    const shown = ":root:has(.device-island,.device-island-slot)";
    const top = px("--device-bar-top"), island = px("--device-island-h"), bar = px("--device-bar", shown);
    // The burn-in shift (up to 4 px up) never takes the island to the edge of the safe area.
    expect(top).toBeGreaterThan(parseFloat(decl(":root", "--device-shift-room-y")));
    expect(island).toBeGreaterThanOrEqual(36);
    expect(island).toBeLessThanOrEqual(37);
    // The cards begin below the island with a gap.
    expect(bar).toBeGreaterThanOrEqual(top + island + 4);
    expect(decl('.app[data-role="device"]', "padding")).toMatch(/^calc\(var\(--safe-top\) \+ var\(--device-bar\)\) /);
    // Island and connection state start at the same line inside the safe area (notch, status bar).
    expect(decl(".device-island", "top")).toBe("calc(var(--safe-top) + var(--device-bar-top))");
    expect(decl(".remote-link-state", "top")).toBe("calc(var(--safe-top) + var(--device-bar-top))");
    expect(decl(".remote-link-state", "right")).toBe("calc(var(--device-dot-right, var(--safe-right)) + 10px)");
    expect(decl(".remote-link-state", "height")).toBe("var(--device-status-h)");
    expect(px("--device-status-h", shown)).toBe(island);
    // While the island is shown the connection state stays right of it with a clear gap; opened, the island takes the
    // top for that moment and the dot and chip step aside (they lie on a higher layer).
    expect(decl(".remote-link-state", "max-width")).toBe("calc(100vw - var(--safe-left) - var(--safe-right) - 20px)");
    expect(decl(":root:has(.device-island) .remote-link-state", "max-width")).toBe("calc(50vw - var(--device-island-w) / 2 - 16px - var(--safe-right) - 10px)");
    // The chip keeps one line; beside the island in a narrow tablet viewport its short form (open lock and "WLAN"), the full
    // text only visually hidden (screen readers keep it). A phone upright is narrower than the breakpoint; a phone on
    // its side (667 px and more) or a tablet is wider.
    expect(decl(".remote-chip", "white-space")).toBe("nowrap");
    const narrow = ["@media (max-width: 479px)"];
    expect(decl(".remote-chip-short", "display")).toBe("none");
    expect(decl(":root:has(.device-island) .remote-chip-short", "display", narrow)).toBe("inline-flex");
    expect(decl(":root:has(.device-island) .remote-chip-full", "clip-path", narrow)).toBe("inset(50%)");
    // The capsule's touch target is at least 40 px high and reaches only into the strip's gaps (never onto a card).
    const reach = Number(/^-(\d+)px /.exec(decl(".di-pill::after", "inset"))?.[1]);
    expect(decl(".di-pill", "position")).toBe("relative");
    expect(island + 2 * reach).toBeGreaterThanOrEqual(40);
    expect(reach).toBeLessThanOrEqual(Math.min(top, bar - top - island));
    // So do they for every sheet and dialog (they would lie on its close button otherwise), whoever opens it.
    const aside = rules.find((r) => r.selector.endsWith(".remote-link-state") && r.declarations.some((d) => d.prop === "opacity" && d.value === "0"));
    for (const open of [".device-island.open", '[role="dialog"]', '[role="alertdialog"]', '[aria-modal="true"]', "dialog[open]"])
      expect(aside?.selector).toContain(open);
    expect(aside?.selector.startsWith(":root:has(")).toBe(true);
    // "Verbinde …" comes below the strip.
    expect(decl(".remote-banner", "top")).toBe("calc(var(--safe-top) + var(--device-bar) + 4px)");
  });

  it("keeps only the connection state's row while no audio island is shown", () => {
    // No island (the setting off, nothing playing, a page with the media widget), but the "Unverschlüsselt" chip.
    const status = px("--device-status-h");
    expect(status).toBeLessThan(px("--device-island-h"));
    expect(px("--device-bar")).toBeGreaterThanOrEqual(px("--device-bar-top") + status + 4);
    // The chip is 13 px per line: one line fits that row.
    expect(decl(".remote-chip", "line-height")).toBe("13px");
    expect(status).toBeGreaterThanOrEqual(13 + 2);
  });

  it("grows by exactly the app notice's row while it is shown, with and without the island's row (additive, L3)", () => {
    const notice = cssRules(readFileSync(join(__dirname, "appNotice.css"), "utf8"), "appNotice.css");
    // One formula: the notice's measured height (AppUpdateNotice.tsx sets --app-notice-h only while it is shown) adds to
    // the strip; appNotice.css has no second formula per case and no default height that would count without the notice.
    expect(decl(":root", "--device-bar")).toContain("var(--app-notice-h, 0px)");
    expect(notice.some((r) => r.declarations.some((d) => d.prop === "--device-bar" || d.prop === "--app-notice-h"))).toBe(false);
    const shown = ":root:has(.device-island,.device-island-slot)";
    for (const scope of [":root", shown]) {
      expect(px("--device-bar", scope)).toBeGreaterThan(0);
      expect(px("--device-bar", scope, { "--app-notice-h": "50px" }) - px("--device-bar", scope)).toBe(50);
    }
    // The strip never folds to the dot while the notice is there.
    expect(rules.some((r) => r.selector === ":root:not(:has(.device-island,.device-island-slot,.remote-chip,.remote-app-notice))")).toBe(true);
  });

  it("stripCollapsesToTheDotWhenNothingElseIsInIt", () => {
    // The Android app on the cable: no island, no chip, no notice of the app (L3) – the strip only wasted height.
    const only = ":root:not(:has(.device-island,.device-island-slot,.remote-chip,.remote-app-notice))";
    expect(rules.some((r) => r.selector === only)).toBe(true);
    // The cards start below the safe area with the gap of the sides (6 px, the grid adds half the card gap), but at least
    // 15 px below it: 3 px under the dot (review minor 3).
    expect(decl(only, "--device-bar")).toBe("max(6px, calc(15px - var(--card-gap, 12px) / 2))");
    const dotBottom = px("--device-bar-top", only) + (px("--device-status-h", only) + parseFloat(decl(".remote-dot", "height"))) / 2;
    expect(15 - dotBottom).toBeGreaterThanOrEqual(2);
    // The dot: small, centred in the connection state's row, which starts at the safe area – so the burn-in shift (which
    // it keeps) never takes it higher than the safe area – and at least 36 px from a side without inset, so a rounded
    // screen corner never cuts it; with a notch at the side it keeps 10 px from it.
    const dot = parseFloat(decl(".remote-dot", "height"));
    expect(decl(".remote-link-state", "align-items")).toBe("center");
    expect(px("--device-bar-top", only) + (px("--device-status-h", only) - dot) / 2).toBeGreaterThanOrEqual(parseFloat(decl(":root", "--device-shift-room-y")));
    expect(decl(only, "--device-dot-right")).toBe("max(var(--safe-right), 26px)");
    expect(decl(".remote-link-state", "translate")).toBe("var(--device-shift-x, 0px) var(--device-shift-y, 0px)");
  });

  it("gives the connection state its own class: the settings' .remote-status pushed it onto the cards", async () => {
    setDeck(undefined);
    screen(932, 430);
    await phonePage();
    const state = document.querySelector(".remote-link-state");
    expect(state?.querySelector(".remote-chip-full")?.textContent).toBe("Unverschlüsselt (Heimnetz)");
    expect(state?.querySelector(".remote-chip-short")?.textContent).toBe("Heimnetz");
    expect(state?.querySelector(".remote-chip-short")?.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector(".remote-status")).toBeNull();
    // No global stylesheet styles the device's own parts.
    const global = cssRules(readStyles()).filter((r) => /\.(remote-link-state|device-island|di-[\w-]+|remote-rotate)\b/.test(r.selector));
    expect(global.map((r) => r.selector)).toEqual([]);
    // The phone's connection status needs no island row, regardless of the PC setting.
    expect(document.querySelector(".app")?.getAttribute("data-island")).toBe("off");
    expect(document.querySelector(".device-island, .device-island-slot")).toBeNull();
    cleanup();
    setDeck(undefined, (p) => { p.settings.audioIsland = false; });
    await phonePage();
    expect(document.querySelector(".app")?.getAttribute("data-island")).toBe("off");
  });
});

describe("the Android app's back on the phone page", () => {
  it("closes the device sheet: the page answers the app's back while it runs (remote/appBack.ts)", async () => {
    setDeck(undefined);
    await phonePage();
    const open = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === "Dieses Gerät")!;
    await act(async () => { open.click(); });
    expect(open.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector(".remote-sheet")).not.toBeNull();
    const back = new Event("emberdeck-back", { cancelable: true });
    await act(async () => { window.dispatchEvent(back); });
    expect(back.defaultPrevented).toBe(true);
    expect(document.querySelector(".remote-sheet")).toBeNull();
    expect(open.getAttribute("aria-expanded")).toBe("false");
    // Gone with the page.
    cleanup();
    const after = new Event("emberdeck-back", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe("a layout with a fixed orientation", () => {
  it("asks to turn only when the screen has the other shape, never for Automatisch", () => {
    expect(screenShape(430, 932)).toBe("portrait");
    expect(screenShape(932, 430)).toBe("landscape");
    expect(turnTo("landscape", "portrait")).toBe("landscape");
    expect(turnTo("portrait", "landscape")).toBe("portrait");
    expect(turnTo("landscape", "landscape")).toBeNull();
    expect(turnTo("auto", "portrait")).toBeNull();
    expect(turnTo(undefined, "landscape")).toBeNull();
    // A layout that never chose is "Automatisch".
    expect(layoutOrientation({})).toBe("auto");
    expect(layoutOrientation(null)).toBe("auto");
  });

  it("shows the hint on a mismatch, covers the dashboard and goes as soon as the device is turned", async () => {
    setDeck("landscape");
    screen(430, 932);
    await phonePage();
    expect(hint()?.dataset.to).toBe("landscape");
    expect(hint()?.textContent).toContain("Ins Querformat drehen");
    expect(hint()?.textContent).toContain("Dieses Gerät steht auf „Immer quer“. Ändern lässt sich das am PC unter Handy & Tablet → dieses Handy → Einstellungen → Aussehen.");
    // An iPhone may hold portrait with its lock.
    expect(hint()?.textContent).toContain("Dreht sich nichts? Im Kontrollzentrum die Hochformatsperre ausschalten.");
    expect(document.querySelector(".remote-hold")?.hasAttribute("inert")).toBe(true);
    // The connection state stays above it.
    expect(document.querySelector(".remote-link-state")).not.toBeNull();
    expect(decl(".remote-rotate", "z-index")).toBe("calc(var(--z-overlay) + 5)");
    screen(932, 430);
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect(hint()).toBeNull();
    expect(document.querySelector(".remote-hold")?.hasAttribute("inert")).toBe(false);
  });

  it("names the device as the PC stores it, in German and English (integration: ready.name, R43)", async () => {
    setDeck("landscape");
    screen(430, 932);
    await phonePage({ name: "Testgerät" });
    expect(hint()?.textContent).toContain("Ändern lässt sich das am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Aussehen.");
    cleanup();
    setLanguage("en");
    await phonePage({ name: "Testgerät" });
    expect(hint()?.textContent).toContain("You can change this on the PC under Phone & tablet → “Testgerät” → Settings → Look.");
  });

  it("shows no hint when the shapes match or the layout follows the screen", async () => {
    setDeck("portrait");
    screen(430, 932);
    await phonePage();
    expect(hint()).toBeNull();
    cleanup();
    setDeck("auto");
    screen(932, 430);
    await phonePage();
    expect(hint()).toBeNull();
  });

  it("never takes the panel's orientation for a layout that never chose one", async () => {
    // The panel is set to landscape (Einstellungen); the phone's own settings say "Dreht mit".
    setDeck(undefined, (p) => { p.settings.orientation = "landscape"; });
    screen(430, 932);
    await phonePage();
    expect(hint()).toBeNull();
    expect(document.querySelector("[data-orientation]")?.getAttribute("data-orientation")).toBe("portrait");
  });

  it("says it in English and names the platform's rotation lock", async () => {
    setLanguage("en");
    await render(<RotateHint to="portrait" form="tablet" platform="android" />, { strict: false });
    expect(hint()?.textContent).toContain("Rotate to portrait");
    expect(hint()?.textContent).toContain("This device is set to “Portrait”. You can change this on the PC under Phone & tablet → this tablet → Settings → Look.");
    expect(hint()?.textContent).toContain("Nothing turns? Turn on Auto-rotate in Quick Settings.");
    cleanup();
    await render(<RotateHint to="landscape" form="tablet" platform="ipad" still />, { strict: false });
    expect(hint()?.textContent).toContain("Rotate to landscape");
    expect(hint()?.textContent).toContain("Nothing turns? Turn off Rotation Lock in Control Center.");
    expect(hint()?.hasAttribute("data-still")).toBe(true);
    cleanup();
    // An iPhone held landscape can always turn back to portrait: no lock line.
    await render(<RotateHint to="portrait" form="phone" platform="iphone" />, { strict: false });
    expect(hint()?.querySelector(".remote-rotate-lock")).toBeNull();
    cleanup();
    await render(<RotateHint to="landscape" form="phone" platform="other" />, { strict: false });
    expect(hint()?.textContent).toContain("Nothing turns? Turn off the device's rotation lock.");
  });

  it("turns the picture only with motion allowed", () => {
    const moving = rules.filter((r) => r.selector.includes(".remote-rotate") && r.declarations.some((d) => d.prop.startsWith("animation")));
    expect(moving.length).toBeGreaterThan(0);
    for (const rule of moving) {
      expect(rule.context).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(rule.selector).toContain(":not([data-still])");
    }
  });
});
