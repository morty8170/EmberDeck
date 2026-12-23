// Component tests of the app shell (happy-dom, no host): the dock keeps a name for every button, quitting asks first
// like the PC actions, the first-run setup covers the dashboard while its file loads, and the hint cards are announced
// regions instead of focus-less dialogs. The DeckContext hooks
// read a fake, so the WebView bridge is never reached. Profiles and versions are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Notification, PendingRequest, Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot; version: string };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: value().version, app: null, loadError: "", initError: "" }),
    useInbox: () => deck.value.inbox ?? { requests: [], notifications: [] },
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// The setup's file (loaded when first needed, lazyPart.tsx) arrives when the test lets it: its first moment is checked
// before, the loaded setup after. A real load is asynchronous file work that could finish within the render on one run
// and not on another (it did under parallel load), so the first moment is not left to that race.
const setupFile = vi.hoisted(() => {
  let release = () => undefined as void;
  const ready = new Promise<void>((resolve) => { release = () => resolve(); });
  return { ready, open: () => release() };
});
vi.mock("./onboarding/Setup", async (original) => { await setupFile.ready; return original(); });
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { partsLoading } from "./lazyPart";
import { defaultProfile } from "./profile";

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
let update: ReturnType<typeof vi.fn>;
function setDeck(version = "", seenVersion = "") {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: seenVersion || version || undefined };
  profile.settings.autoMode = false;
  run = vi.fn(async () => undefined);
  update = vi.fn();
  deck.value = {
    profile, version,
    snapshot: { sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet", codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] } },
    run, update, toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(), restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  setDeck();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
  await act(async () => { await Promise.resolve(); });
}
const buttonNamed = (name: string) => [...document.querySelectorAll<HTMLButtonElement>("button")]
  .find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name);
async function click(name: string) {
  const button = buttonNamed(name);
  expect(button, `button "${name}"`).toBeDefined();
  await act(async () => { button!.click(); });
  // A part that loads when first needed (the settings window, lazyPart.tsx) arrives as a person waits for it.
  for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; });
}
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
// Dialogs are named by their title (aria-labelledby), as a screen reader reads them.
const dialogName = (dialog: Element) => document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")?.textContent ?? dialog.getAttribute("aria-label");
const calls = (method: string) => run.mock.calls.filter(([m]) => m === method).length;

describe("dock", () => {
  it("names the add-widget button in edit mode, also when only symbols fit", async () => {
    await render(<App />);
    await click("Einstellungen");
    await click("Layout anpassen");
    const add = document.querySelector<HTMLButtonElement>('[data-tour="add-widget"]');
    expect(add).not.toBeNull();
    // "Nur Symbole" hides the visible word with display: none; the button keeps its name through aria-label.
    expect(add!.getAttribute("aria-label")).toBe("Widget hinzufügen");
    for (const button of document.querySelectorAll(".deck-dock button")) expect(button.getAttribute("aria-label"), button.outerHTML).toBeTruthy();
  });
});

describe("the dots of the pages", () => {
  // happy-dom lays nothing out: twelve dots of 44 px in a row with room for eight (a phone held upright).
  it("keep the one of the page shown in sight, with every page and after the device is turned", async () => {
    let room = 352, turned = () => undefined as void;
    vi.stubGlobal("ResizeObserver", class { constructor(private readonly run: () => void) {} observe(el: Element) { if (el.matches(".page-dots")) turned = this.run; } unobserve() { /* never */ } disconnect() { /* nothing */ } });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".page-dots button") ? 44 : 0; });
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".page-dots button") ? [...this.parentElement!.children].indexOf(this) * 44 : 0; });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".page-dots") ? room : 0; });
    onTestFinished(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
    (deck.value.profile as Profile).layouts.standard = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: "Demo", widgets: [] }));
    await render(<App />);
    const row = document.querySelector<HTMLElement>(".page-dots")!;
    const place = () => row.querySelector<HTMLElement>("[aria-current=page]")!.offsetLeft - row.scrollLeft;
    const inSight = () => place() >= 0 && place() + 44 <= room;
    for (const page of [11, 2, 9]) {
      await click(`Seite ${page}: Demo`);
      expect(inSight(), `page ${page}`).toBe(true);
    }
    // Held across, all of them fit and the row stands at its start; upright again it goes back to the page shown.
    room = 760; row.scrollLeft = 0; turned();
    room = 352; row.scrollLeft = 0;
    expect(inSight()).toBe(false);
    turned();
    expect(inSight()).toBe(true);
  });
});

describe("quit", () => {
  it("asks first; Abbrechen has the focus and Beenden counts only after 900 ms", async () => {
    await render(<App />);
    await click("Einstellungen");
    await click("EmberDeck beenden");
    expect(calls("window.close")).toBe(0);
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1)!;
    expect(dialogName(dialog)).toBe("EmberDeck beenden?");
    await later(0);
    expect(document.activeElement?.textContent).toBe("Abbrechen");
    await click("Beenden");
    expect(calls("window.close")).toBe(0);
    await later(900);
    await click("Beenden");
    expect(calls("window.close")).toBe(1);
  });

  it("Abbrechen keeps EmberDeck open and the settings where they were", async () => {
    await render(<App />);
    await click("Einstellungen");
    await click("EmberDeck beenden");
    await later(900);
    await click("Abbrechen");
    expect(calls("window.close")).toBe(0);
    expect([...document.querySelectorAll('[role="dialog"]')].map(dialogName)).toEqual(["Themes"]);
    expect(document.querySelector('[data-tour="settings-tab-themes"][aria-current="page"]')).not.toBeNull();
  });
});

describe("what the host takes away by itself", () => {
  const note = (id: string, read = false): Notification => ({ id, source: "Claude Code", title: "Claude wartet auf Freigabe", message: "C:\\Demo", priority: "high", time: new Date().toISOString(), read });
  const request = (key: string): PendingRequest => ({ key, agent: "Claude Code", connectionId: "c", sessionId: `session-${key}`, project: "Demo", method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command: "npm test" } }, choices: ["accept", "decline"], createdAt: new Date().toISOString(), stale: false });
  const show = async (notifications: Notification[], requests: PendingRequest[] = []) => { deck.value = { ...deck.value, inbox: { notifications, requests } }; await render(<App />); };
  const asking = () => document.querySelector(".approval-heading .mono")?.textContent;

  it("closes the banner and the window of an answered question; the next question waits a moment", async () => {
    await show([]);
    await show([note("n1")], [request("a"), request("b")]);
    await later(50);
    expect(document.querySelector(".notification-banner")).not.toBeNull();
    expect(asking()).toBe("Sitzung session-a");
    await show([], [request("b")]);
    expect(asking()).toBeUndefined();
    expect(document.querySelector(".pending-float")?.textContent).toContain("Freigabe wartet");
    await later(300);
    expect(document.querySelector(".notification-banner")).toBeNull();
    await later(300);
    expect(asking()).toBe("Sitzung session-b");
  });

  it("is told when the list of notifications opens and closes", async () => {
    await show([note("n1")]);
    const reads = () => run.mock.calls.filter(([method]) => method === "notifications.read").map(([, args]) => args);
    expect(reads()).toEqual([]);
    await click("Meldungen");
    expect(reads()).toEqual([undefined]);
    await show([note("n1", true)]);
    await click("Schließen");
    expect(reads()).toEqual([undefined, { closed: true }]);
  });
});

describe("the shortcuts dialog", () => {
  const dialogs = () => [...document.querySelectorAll('[role="dialog"]')].map(dialogName);
  const listed = () => document.querySelectorAll('[role="dialog"] .all-shortcuts .shortcut-button').length;
  beforeEach(() => {
    const profile = deck.value.profile as Profile;
    profile.settings.dockItems = ["views", "shortcuts", "settings"];
    profile.shortcuts = Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, label: `Demo ${i}`, type: "url", target: "https://example.com/" + i, group: i < 6 ? "Spiele" : "Arbeit" }));
    profile.layouts.standard = [{ id: "p1", name: "Start", widgets: [{ id: "w1", kind: "shortcuts", x: 0, y: 0, w: 4, h: 3, config: { shortcutGroup: "Spiele" } }] }];
  });
  /** "Alle" of the card with the group "Spiele". */
  const openGroup = async () => {
    await click("Alle 6 Shortcuts der Gruppe Spiele zeigen");
    expect([dialogs(), listed()]).toEqual([["Shortcuts: Spiele"], 6]);
  };

  it("shows every shortcut from the menu bar after a card's group was closed", async () => {
    await render(<App />);
    await openGroup();
    await click("Schließen");
    expect(dialogs()).toEqual([]);
    await click("Shortcuts");
    expect([dialogs(), listed()]).toEqual([["Alle Shortcuts"], 9]);
    // And the card's group again, after the menu bar's dialog.
    await click("Schließen");
    await openGroup();
  });

  it("forgets the group without closing: the menu bar's own entry, and another dialog in between", async () => {
    await render(<App />);
    await openGroup();
    await click("Shortcuts");
    expect([dialogs(), listed()]).toEqual([["Alle Shortcuts"], 9]);
    await click("Schließen");
    await openGroup();
    await click("Ansichten");
    expect(dialogs()).toEqual(["Ansicht wählen"]);
    await click("Shortcuts");
    expect([dialogs(), listed()]).toEqual([["Alle Shortcuts"], 9]);
  });
});

describe("reduced motion by default", () => {
  it("starts without particles, but Standby still shifts its content against burn-in", async () => {
    expect(defaultProfile().settings.reducedMotion).toBe(true);
    await render(<App />);
    expect(document.querySelector(".app")!.classList.contains("reduce-motion")).toBe(true);
    expect(document.querySelector(".theme-front .particles")).toBeNull();
    await click("Ansichten");
    await click("Standby");
    const workspace = document.querySelector<HTMLElement>(".workspace")!;
    expect(workspace.dataset.view).toBe("standby");
    // The minute pixel shift is burn-in care, not decoration: it only stops gliding with reduced motion (CSS).
    expect(workspace.style.getPropertyValue("--shift-x")).toMatch(/^-?\d+px$/);
  });
});

describe("first-run setup", () => {
  it("covers the dashboard from the first moment and shows the setup once its file has loaded", async () => {
    (deck.value.profile as Profile).settings.onboarding = { step: "welcome" };
    await render(<App />);
    // The setup loads when it is needed (lazyPart.tsx); its layer is there at once and the dashboard behind is inert.
    expect(document.querySelector('.setup[role="dialog"]')?.getAttribute("aria-label")).toBe("Einrichtung von EmberDeck");
    expect(document.querySelector(".setup-pending.waiting")).not.toBeNull();
    expect(document.querySelector(".workspace")!.hasAttribute("inert")).toBe(true);
    setupFile.open();
    for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; });
    expect(document.querySelector(".setup-pending")).toBeNull();
    expect(document.querySelector(".setup .setup-frame h1")?.textContent).toBeTruthy();
    expect(document.querySelectorAll(".setup")).toHaveLength(1);
  });
});

describe("hint cards", () => {
  it("are announced regions, not dialogs without focus, and Escape inside answers like their quiet button", async () => {
    setDeck("0.25.2", "0.25.1");
    await render(<App />);
    // What's new waits for the release notes, which load when it may be offered (onboarding/releaseNotes.ts).
    await act(async () => { await partsLoading(); });
    const card = document.querySelector<HTMLElement>(".hint-card");
    expect(card).not.toBeNull();
    expect(card!.getAttribute("role")).toBe("region");
    expect(card!.getAttribute("aria-live")).toBe("polite");
    expect(card!.getAttribute("aria-label")).toBe("Neu in Version 0.25.2");
    expect(document.querySelector('.hint-card[role="dialog"]')).toBeNull();
    const close = [...card!.querySelectorAll("button")].find((b) => b.textContent === "Schließen")!;
    await act(async () => { close.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector(".hint-card")).toBeNull();
    // "Schließen" marks the version as seen, so the card does not come back.
    expect(update).toHaveBeenCalled();
  });
});
