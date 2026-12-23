// The tour of what's new in 0.26 against the real interface (happy-dom, no host): after an update the card "Neu in
// EmberDeck" offers it, every step's control exists once the step's action ran, and the end closes everything again.
// Wide (1280 × 720: settings with a side list) and small (800 × 480: settings as tiles), German and English. Whether a
// highlight is really on screen is checked once headless with the showcase demo data (happy-dom has no layout); the card
// closing by itself is covered in shell/HintCards.test.tsx. DeckContext reads a fake; profile and data are invented.
import { act } from "react";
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
    // An installed copy: "EmberDeck vollständig entfernen" is offered.
    useDeckStatus: () => ({ ready: true, connected: true, version: value().version, app: { canUninstall: true }, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { setLanguage, t } from "./i18n";
import { partsLoading } from "./lazyPart";
import { newsTour } from "./onboarding/newsTour";
import { defaultProfile } from "./profile";
import { emptySnapshot } from "./snapshotStore";

let container: HTMLDivElement;
let root: Root;
let update: ReturnType<typeof vi.fn>;
const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (size: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });
function setDeck(language: "de" | "en") {
  const profile = defaultProfile();
  profile.settings.language = language;
  profile.settings.autoMode = false;
  // Seen last: 0.25.2, now 0.26.0 (the version with release notes in this build).
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.25.2" };
  update = vi.fn();
  deck.value = {
    profile, version: "0.26.0",
    snapshot: { ...emptySnapshot, audio: { sessions: [], devices: [
      { id: "demo-out", name: "Speakers", flow: "Render", volume: 0.5, mute: false, active: true },
      { id: "demo-mic", name: "Microphone", flow: "Capture", volume: 0.8, mute: false, active: true },
    ] } },
    run: vi.fn(async () => undefined), update, toast: vi.fn(), undo: vi.fn(), redo: vi.fn(), replace: vi.fn(), setEditing: vi.fn(),
    restartHistory: vi.fn(), dismissToast: vi.fn(),
  };
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  setLanguage("de");
  viewport(1024, 768);
});
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
async function press(scope: Element, name: string) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name);
  expect(button, `button "${name}"`).toBeDefined();
  await act(async () => { button!.click(); });
}

describe("tour of what's new in 0.26", () => {
  for (const language of ["de", "en"] as const)
    for (const [width, height, layout] of [[1280, 720, ".settings-side"], [800, 480, ".settings-overview"]] as const)
      it(`finds every step's control (${language}, ${width} × ${height})`, async () => {
        setLanguage(language);
        viewport(width, height);
        setDeck(language);
        await act(async () => { root.render(<App />); });
        await later(0);
        // What's new waits for the release notes, which load when it may be offered (onboarding/releaseNotes.ts).
        // The spotlight itself can be a second lazy load after its release notes.
        for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; });
        const card = document.querySelector(".hint-card")!;
        expect(card.getAttribute("aria-label")).toBe(t("Neu in Version {version}", { version: "0.26.0" }));
        await press(card, t("Neuheiten zeigen"));
        expect(update).toHaveBeenCalled(); // like "Schließen": this version counts as seen
        const steps = newsTour("0.25.2", "0.26.0")!.steps;
        expect(steps).toHaveLength(8);
        for (const [index, step] of steps.entries()) {
          await later(300); // the step's action ran; the tour looks for its target every 200 ms
          // A step that opens the settings window waits for it to load (lazyPart.tsx, shell/PanelDialogs.tsx).
          for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; });
          await later(300);
          const tourCard = document.querySelector(".tour-card")!;
          expect(tourCard.querySelector("h2")?.textContent).toBe(step.title);
          expect(document.querySelector(step.target!), `${step.title}: ${step.target}`).not.toBeNull();
          if (index === 0) expect(document.querySelector(step.target!)!.matches(layout)).toBe(true);
          await press(tourCard, index === steps.length - 1 ? t("Fertig") : t("Weiter"));
        }
        await later(300);
        expect(document.querySelector(".tour")).toBeNull();
        expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0); // mixer and settings closed again
      });
});
