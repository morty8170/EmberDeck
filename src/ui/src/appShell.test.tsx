// Component tests of the app shell (happy-dom, no host): the dock keeps a name for every button, quitting asks first
// like the PC actions, the first-run setup covers the dashboard while its file loads, and the hint cards are announced
// regions instead of focus-less dialogs. The DeckContext hooks
// read a fake, so the WebView bridge is never reached. Profiles and versions are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "./types";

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
    useInbox: () => ({ requests: [], notifications: [] }),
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
    expect([...document.querySelectorAll('[role="dialog"]')].map(dialogName)).toEqual(["Dein EmberDeck"]);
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
