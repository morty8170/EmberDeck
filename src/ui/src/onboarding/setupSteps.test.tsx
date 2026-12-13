// First-run setup and recovery (happy-dom, no host): "Weiter" on the display step applies the marked screen, the
// orientation appears once, the chosen template's description is shown in full, the coordinates wait for a place,
// and the dialog for an unreadable profile cannot be closed without a decision. Fixtures are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Monitor, Profile, SetupStep, Snapshot } from "../types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "0.26.0", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { Setup } from "./Setup";
import { LoadErrorDialog } from "./Recovery";
import { firstRunProfile } from "./state";
import { Dialog } from "../dialogs";
import { tabbable, topOverlay } from "../overlayStack";
import { readStyles } from "../test/styles";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Layer rules taken from the real stylesheets (component tests load no CSS), with the z-index scale resolved. */
function realLayers(selectors: string[]): string {
  const css = readStyles() + readFileSync(join(__dirname, "setup.css"), "utf8");
  const scale = new Map([...css.matchAll(/--z-([\w-]+):\s*(\d+)/g)].map((m) => [m[1], m[2]]));
  return selectors.map((selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{[^}]*?z-index:\\s*var\\(--z-([\\w-]+)\\)`).exec(css);
    if (!m || !scale.has(m[1])) throw new Error(`No layer rule for ${selector}`);
    return `${selector} { position: fixed; z-index: ${scale.get(m[1])}; }`;
  }).join("\n");
}

const primary: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 2560, height: 1440, scale: 1 } as Monitor;
const panel: Monitor = { id: "D2", deviceName: "\\\\.\\DISPLAY2", primary: false, x: 2560, y: 0, width: 1280, height: 720, scale: 1 } as Monitor;
const snapshot = (monitors: Monitor[]): Snapshot => ({
  sensors: [], oledActive: false, monitors, dashboardDeviceName: primary.deviceName, haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
} as Snapshot);

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
function setDeck(step: SetupStep, monitors: Monitor[], tweak?: (p: Profile) => void) {
  const profile = firstRunProfile("de", {});
  // The panel's way (phones and tablets: onboardingUsage.test.tsx); with one monitor the setup would preselect those.
  profile.settings.onboarding = { step, path: "custom", usage: "panel" };
  tweak?.(profile);
  run = vi.fn(async (method: string) => method === "display.apply" ? true : undefined);
  deck.value = {
    profile, snapshot: snapshot(monitors), run, toast: vi.fn(), replace: vi.fn(),
    // Changes go into the fake profile like the real store does; the next render reads them.
    update: vi.fn((change: (p: Profile) => void) => { const next = structuredClone(deck.value.profile as Profile); change(next); deck.value = { ...deck.value, profile: next }; }),
  };
}
const profile = () => deck.value.profile as Profile;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
  await act(async () => { await Promise.resolve(); });
}
const setup = () => <Setup onFinish={() => undefined} onCancelRerun={() => undefined} />;
const button = (name: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === name) as HTMLButtonElement;
const press = async (name: string) => { await act(async () => { button(name).click(); }); await act(async () => { await Promise.resolve(); }); };
const radiogroup = (name: string) => container.querySelector(`[role="radiogroup"][aria-label="${name}"]`);
/** Tab (or Shift+Tab) on the focused element, as the keyboard sends it; happy-dom moves no focus by itself. */
const tab = async (shiftKey = false) => {
  await act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true })); });
};

describe("display step", () => {
  it("applies the marked (recommended) screen in full screen when pressing Weiter", async () => {
    setDeck("display", [primary, panel]);
    await render(setup());
    expect(button("Auf diesem Bildschirm anzeigen")).toBeUndefined(); // one way forward instead of two levels
    await press("Weiter");
    expect(run).toHaveBeenCalledWith("display.apply", { id: "D2", fullscreen: true });
    expect(profile().settings.displayId).toBe("D2");
    expect(profile().settings.fullscreen).toBe(true);
    expect(profile().settings.onboarding?.step).toBe("interests");
  });

  it("says that Weiter moves EmberDeck when the marked screen is another one", async () => {
    setDeck("display", [primary, panel]);
    await render(setup());
    expect(container.textContent).toContain("Mit „Weiter“ wechselt EmberDeck auf den markierten Bildschirm");
  });

  it("uses a window on the main screen with the option on", async () => {
    setDeck("display", [primary, panel]);
    await render(setup());
    await act(async () => { container.querySelector<HTMLInputElement>('input[aria-label="Als Fenster nutzen"]')!.click(); });
    await press("Weiter");
    expect(run).toHaveBeenCalledWith("display.apply", { id: "D1", fullscreen: false });
    expect(profile().settings.fullscreen).toBe(false);
  });

  it("moves nothing when the marked screen is already in use (a re-run without changes)", async () => {
    setDeck("display", [primary, panel], (p) => { p.settings.displayId = "D2"; p.settings.fullscreen = true; });
    deck.value = { ...deck.value, snapshot: { ...(deck.value.snapshot as Snapshot), dashboardDeviceName: panel.deviceName } };
    await render(setup());
    expect(container.textContent).not.toContain("Mit „Weiter“ wechselt");
    await press("Weiter");
    expect(run).not.toHaveBeenCalledWith("display.apply", expect.anything());
    expect(profile().settings.onboarding?.step).toBe("interests");
  });

  it("still moves when the saved screen is right but EmberDeck runs on another one", async () => {
    setDeck("display", [primary, panel], (p) => { p.settings.displayId = "D2"; p.settings.fullscreen = true; });
    await render(setup());
    await press("Weiter");
    expect(run).toHaveBeenCalledWith("display.apply", { id: "D2", fullscreen: true });
  });

  it("offers the orientation here, and not again in design or summary", async () => {
    setDeck("display", [primary, panel]);
    await render(setup());
    expect(radiogroup("Ausrichtung")).not.toBeNull();
    setDeck("summary", [primary, panel]);
    await render(setup());
    expect(radiogroup("Ausrichtung")).toBeNull();
  });
});

describe("radio groups of the setup", () => {
  /** The options of a group, its Tab stops and the chosen one, as a keyboard user meets them. */
  const radios = (name: string) => [...radiogroup(name)!.querySelectorAll<HTMLElement>('[role="radio"]')];
  const stops = (name: string) => radios(name).filter((r) => r.tabIndex === 0);
  const arrow = async (name: string, key: string) => {
    const group = radiogroup(name)!;
    stops(name)[0].focus();
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
    await render(setup());
    expect(group.isConnected).toBe(true);
  };
  const chosen = (name: string) => radios(name).find((r) => r.getAttribute("aria-checked") === "true");

  it("choose the screen with the arrow keys from one Tab stop", async () => {
    setDeck("display", [primary, panel]);
    await render(setup());
    expect(stops("Bildschirm für EmberDeck")).toHaveLength(1);
    expect(chosen("Bildschirm für EmberDeck")?.getAttribute("aria-label")).toMatch(/^.*1280 × 720/);
    await arrow("Bildschirm für EmberDeck", "ArrowLeft");
    expect(chosen("Bildschirm für EmberDeck")?.getAttribute("aria-label")).toMatch(/2560 × 1440/);
    expect(stops("Bildschirm für EmberDeck")).toEqual([chosen("Bildschirm für EmberDeck")]);
  });

  it("choose the template and, on a new run, how it is taken over", async () => {
    setDeck("preset", [panel], (p) => { p.settings.onboarding = { ...p.settings.onboarding, rerun: true, apply: "add" }; });
    await render(setup());
    expect(stops("Dashboard-Vorlagen")).toHaveLength(1);
    const first = chosen("Dashboard-Vorlagen");
    await arrow("Dashboard-Vorlagen", "ArrowDown");
    expect(chosen("Dashboard-Vorlagen")).not.toBe(first);
    expect(profile().settings.onboarding?.preset).toBeTruthy();
    expect(stops("Wie übernehmen")).toHaveLength(1);
    await arrow("Wie übernehmen", "End");
    expect(profile().settings.onboarding?.apply).toBe("replace");
  });

  it("choose the theme with the arrow keys from one Tab stop", async () => {
    setDeck("design", [primary, panel]);
    await render(setup());
    expect(stops("Theme")).toHaveLength(1);
    const before = profile().settings.style ?? "ember";
    await arrow("Theme", "ArrowRight");
    expect(profile().settings.style).not.toBe(before);
    expect(stops("Theme")).toHaveLength(1);
  });
});

describe("other steps", () => {
  it("start the design step with the animations off; one tap switches them on", async () => {
    setDeck("design", [primary, panel]);
    await render(setup());
    const chosen = () => radiogroup("Animationen")!.querySelector('[aria-checked="true"]')?.textContent;
    expect(chosen()).toBe("Aus");
    await press("Sanft");
    expect(profile().settings.reducedMotion).toBe(false);
    expect(profile().settings.decor?.motion).toBe(2);
    await render(setup());
    expect(chosen()).toBe("Sanft");
  });

  it("show the orientation in the design step only when there is no display step", async () => {
    setDeck("design", [primary, panel]);
    await render(setup());
    expect(radiogroup("Ausrichtung")).toBeNull();
    setDeck("design", [panel]);
    await render(setup());
    expect(radiogroup("Ausrichtung")).not.toBeNull();
  });

  it("stack the template cards so each takes its content's height", () => {
    // As grid rows the cards were sized too low (measured in Edge: 76 px for 88 px of content), so the description of
    // the recommended template ran over the card's edge.
    const rule = readFileSync(join(__dirname, "setup.css"), "utf8").match(/\n\.preset-list \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("display: flex");
    expect(rule).toContain("flex-direction: column");
  });

  it("show the description of the chosen template in full under the preview", async () => {
    setDeck("preset", [panel]);
    await render(setup());
    const tagline = container.querySelector(".preset-detail .preset-tagline");
    expect(tagline?.textContent).toBe("Uhr, Wetter, Musik, Leistung und Schnellzugriffe – ein guter Start für alles.");
  });

  it("lies in the modal stack: a dialog left open behind the setup no longer takes Escape", async () => {
    // The real layers: setup 1500, dialogs 40 (the stylesheets are not loaded in component tests).
    const style = document.createElement("style");
    style.textContent = ".setup { position: fixed; z-index: 1500; } .dialog-backdrop { position: fixed; z-index: 40; }";
    document.head.append(style);
    try {
      setDeck("interests", [panel]);
      const onClose = vi.fn();
      const behind = (open: boolean) => <><Dialog title="Dein EmberDeck" onClose={onClose}><button>Innen</button></Dialog>{open && setup()}</>;
      await render(behind(true));
      expect(topOverlay()).toBe(container.querySelector(".setup"));
      await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
      expect(onClose).not.toHaveBeenCalled();
      // Once the setup is closed, the dialog below answers again.
      await render(behind(false));
      await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally { style.remove(); }
  });

  it("open the FPS explanation above the setup with the focus; Escape closes only the explanation", async () => {
    const style = document.createElement("style");
    style.textContent = realLayers([".setup", ".dialog-backdrop", ".dialog-backdrop.setup-backdrop"]);
    document.head.append(style);
    try {
      setDeck("integrations", [panel], (p) => { p.settings.onboarding = { ...p.settings.onboarding, interests: ["gaming"] }; });
      deck.value = { ...deck.value, snapshot: { ...(deck.value.snapshot as Snapshot), fps: { status: "Keine Freigabe", needsPermission: true } } };
      await render(setup());
      await press("FPS freischalten");
      const explanation = [...document.querySelectorAll<HTMLElement>(".dialog")].find((d) => d.querySelector("h2")?.textContent === "FPS freischalten");
      expect(explanation).toBeDefined();
      expect(topOverlay()).toBe(explanation);
      expect(explanation!.contains(document.activeElement)).toBe(true);
      await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
      expect(explanation!.isConnected).toBe(false);
      expect(container.querySelector(".setup")).not.toBeNull();
      expect(topOverlay()).toBe(container.querySelector(".setup"));
    } finally { style.remove(); }
  });

  it("keeps Tab inside like a dialog: from the last stop to the first, and back with Shift+Tab", async () => {
    setDeck("interests", [panel]);
    await render(setup());
    const stops = tabbable(container.querySelector<HTMLElement>(".setup")!);
    expect(stops.length).toBeGreaterThan(2);
    const first = stops[0], last = stops.at(-1)!;
    last.focus();
    await tab();
    expect(document.activeElement).toBe(first);
    await tab(true);
    expect(document.activeElement).toBe(last);
  });

  it("takes the focus back from a dialog left open behind it with the next Tab", async () => {
    const style = document.createElement("style");
    style.textContent = ".setup { position: fixed; z-index: 1500; } .dialog-backdrop { position: fixed; z-index: 40; }";
    document.head.append(style);
    try {
      setDeck("interests", [panel]);
      await render(<><Dialog title="Dein EmberDeck" onClose={() => undefined}><button>Innen</button></Dialog>{setup()}</>);
      const frame = container.querySelector<HTMLElement>(".setup")!;
      // The dialog is rendered into the body (portal), the setup into the container.
      [...document.querySelectorAll<HTMLButtonElement>(".dialog button")].find((b) => b.textContent === "Innen")!.focus();
      await tab();
      expect(document.activeElement).toBe(tabbable(frame)[0]);
      await tab(true);
      expect(document.activeElement).toBe(tabbable(frame).at(-1));
    } finally { style.remove(); }
  });

  it("show the coordinates only once a place is chosen", async () => {
    setDeck("integrations", [panel]);
    await render(setup());
    expect(container.textContent).not.toContain("Koordinaten");
    expect(container.textContent).toContain("Erst einen Ort suchen.");
    setDeck("integrations", [panel], (p) => { p.settings.weather = { ...p.settings.weather, name: "Sampletown", latitude: 50, longitude: 10 }; });
    await render(setup());
    expect(container.textContent).toContain("Koordinaten");
  });
});

describe("dialogs that need a decision", () => {
  it("offer no close button, and Escape or a tap beside them does nothing", async () => {
    const onClose = vi.fn();
    await render(<Dialog title="Wichtig" onClose={onClose} closable={false}><button>Weiter</button></Dialog>);
    expect(document.querySelector('[aria-label="Schließen"]')).toBeNull();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    const backdrop = document.querySelector<HTMLElement>(".dialog-backdrop")!;
    vi.spyOn(performance, "now").mockReturnValue(performance.now() + 10_000);
    await act(async () => { backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    vi.restoreAllMocks();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("close as before when they are closable", async () => {
    const onClose = vi.fn();
    await render(<Dialog title="Normal" onClose={onClose}><p>Text</p></Dialog>);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[aria-label="Schließen"]')).not.toBeNull();
  });

  it("include the unreadable-profile dialog, which darkens the dashboard behind it", async () => {
    setDeck("welcome", [panel]);
    deck.value = { ...deck.value, run: vi.fn(async (method: string) => method === "backups.list" ? [] : undefined), clearLoadError: vi.fn() };
    await render(<LoadErrorDialog reason="Die Profildatei ist beschädigt oder nicht lesbar." />);
    expect(document.querySelector('[aria-label="Schließen"]')).toBeNull();
    expect(document.querySelector(".dialog-backdrop")?.classList.contains("blocking-backdrop")).toBe(true);
    expect(document.body.textContent).toContain("Keine automatische Sicherung vorhanden.");
  });
});
