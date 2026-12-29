// First-run setup and recovery (happy-dom, no host): "Weiter" on the display step applies the marked screen, the
// orientation appears once, the chosen template's description is shown in full, the coordinates wait for a place,
// and the dialog for an unreadable profile cannot be closed without a decision. Fixtures are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Interest, Monitor, Onboarding, Profile, SetupStep, Snapshot } from "../types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "0.26.0", app: deck.value.app ?? null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { Setup } from "./Setup";
import { earlierTours, tours } from "./newsTour";
import { LoadErrorDialog } from "./Recovery";
import { firstRunProfile } from "./state";
import { Dialog } from "../dialogs";
import { setLanguage } from "../i18n";
import { tabbable, topOverlay } from "../overlayStack";
import { readStyle, readStyles } from "../test/styles";
import { cssRules } from "../test/cssRules";
import { type } from "../test/dom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { soon } from "../test/soon";

/** The setup's stylesheets: setup.css loads at start (the setup's layer while it loads, tour, hint cards),
 * styles/setup-steps.css with the setup itself (Setup.tsx, bundleBudget.ts). */
const setupCss = () => readFileSync(join(__dirname, "setup.css"), "utf8") + "\n" + readStyle("setup-steps.css");

/** Layer rules taken from the real stylesheets (component tests load no CSS), with the z-index scale resolved. */
function realLayers(selectors: string[]): string {
  const css = readStyles() + setupCss();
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
  setLanguage("de");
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

describe("design step", () => {
  it("offers Classic and Glass; a tap saves the choice, Weiter without one leaves it open", async () => {
    setDeck("design", [primary]);
    await render(setup());
    const options = [...container.querySelectorAll<HTMLButtonElement>(".design-option")];
    expect(options.map((b) => [b.querySelector("strong")!.textContent, b.getAttribute("aria-pressed")])).toEqual([["Classic", "true"], ["Glass", "false"]]);
    await press("Weiter");
    expect("interfaceDesign" in profile().settings).toBe(false);
    setDeck("design", [primary]);
    await render(setup());
    await act(async () => { container.querySelectorAll<HTMLButtonElement>(".design-option")[1].click(); });
    expect(profile().settings.interfaceDesign).toBe("glass");
  });
});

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

  it("says beside the screens where the touch lands: a wrong one below the question, an unknown one where the help stands", async () => {
    const notes = async (touch: boolean, on?: Monitor) => {
      setDeck("display", [primary, panel].map((m) => (m === on ? { ...m, touch: true } : m)));
      deck.value = { ...deck.value, app: { touch } };
      await render(setup());
      return [".setup-text", ".setup-content", ".setup-help"].map((part) => [...container.querySelectorAll(`${part} .link-button`)].length);
    };
    // The panel is marked (recommended).
    expect(await notes(false)).toEqual([0, 0, 0]);
    expect(await notes(true, panel)).toEqual([0, 0, 0]);
    expect(await notes(true, primary)).toEqual([1, 0, 0]);
    expect(container.querySelector(".setup-text")!.textContent).toContain("Windows ordnet den Touch einem anderen Bildschirm zu.");
    expect(await notes(true)).toEqual([0, 0, 1]);
    expect(container.querySelector(".setup-help")!.textContent).toContain("Reagiert das Panel beim Antippen an der falschen Stelle?");
    await press("Touch dem Bildschirm zuordnen");
    expect(run).toHaveBeenCalledWith("system.open", { name: "touch" });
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
  it("take the language chosen first into the new dashboard: its own shortcut is named in it, a name of one's own stays", async () => {
    setDeck("welcome", [panel], (p) => { p.shortcuts.push({ id: "own", label: "Werkstatt", type: "system", target: "display" }); });
    const names = () => profile().shortcuts.map((s) => s.label);
    await render(setup());
    await press("English");
    expect(profile().settings.language).toBe("en");
    expect(names()).toEqual(["Audio", "Display", "Discord", "Werkstatt"]);
    await render(setup());
    await press("Deutsch");
    expect(names()).toEqual(["Audio", "Anzeige", "Discord", "Werkstatt"]);
  });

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
    const rule = setupCss().match(/\n\.preset-list \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("display: flex");
    expect(rule).toContain("flex-direction: column");
  });

  it("give the device's templates rows as high as their words, also with large text", () => {
    // With plain 1fr rows the scrolling list stopped at the buttons' min-height, and the second line ran over the edge.
    const rows = cssRules(readStyle("setup-device.css")).filter((r) => r.selector === ".devicelayout-choices .preset-list")
      .flatMap((r) => r.declarations.filter((d) => d.prop === "grid-auto-rows").map((d) => d.value));
    expect(rows).toEqual(["minmax(min-content, 1fr)"]);
  });

  it("write on the accent with its own ink: a fixed dark one turns light in the light designs", () => {
    const onAccent = cssRules(setupCss()).filter((r) => r.declarations.some((d) => d.prop === "background" && d.value === "var(--accent)"));
    const inks = onAccent.flatMap((r) => r.declarations.filter((d) => d.prop === "color").map((d) => `${r.selector}: ${d.value}`));
    expect(inks.length).toBeGreaterThan(4);
    expect(inks.filter((ink) => !ink.endsWith(": var(--accent-ink)"))).toEqual([]);
  });

  it("show the description of the chosen template in full under the preview", async () => {
    setDeck("preset", [panel]);
    await render(setup());
    const tagline = container.querySelector(".preset-detail .preset-tagline");
    expect(tagline?.textContent).toBe("Uhr, Wetter, Musik, Leistung und Schnellzugriffe – ein guter Start für alles.");
  });

  it("sum up many interests: the first two and how many more", async () => {
    const answer = async (interests: Interest[]) => {
      setDeck("summary", [panel], (p) => { p.settings.onboarding = { ...p.settings.onboarding, interests }; });
      await render(setup());
      return [...container.querySelectorAll(".summary-answers button")].find((b) => b.querySelector("small")?.textContent === "Interessen")!.querySelector("strong")!.textContent;
    };
    expect(await answer([])).toBe("Keine Auswahl");
    expect(await answer(["gaming", "media", "smarthome"])).toBe("Gaming, Musik & Medien, Smart Home");
    expect(await answer(["gaming", "media", "smarthome", "info"])).toBe("Gaming, Musik & Medien und 2 weitere");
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

});

describe("connections step", () => {
  // Nutzertest 1, finding 2: the weather could not be switched on in the setup; it went on by itself once a place was
  // typed. Now it has its own switch first, the place after it, and the card says honestly what is on.
  const weatherSwitch = () => container.querySelector<HTMLInputElement>('input[role="switch"][aria-label="Wetter anzeigen"]')!;
  const placeField = () => container.querySelector<HTMLInputElement>('input[role="combobox"]');
  const weatherCard = () => weatherSwitch().closest(".integration-card")!;
  const sampletown = { id: 1, name: "Sampletown", latitude: 50, longitude: 10, admin1: "Region", country: "Testland" };
  const flip = async () => { await act(async () => { weatherSwitch().click(); }); await render(setup()); };

  it("switches the weather on with its own switch; the place search only comes after it", async () => {
    setDeck("integrations", [panel]);
    await render(setup());
    expect(weatherSwitch().checked).toBe(false);
    expect(weatherSwitch().disabled).toBe(false);
    expect(placeField()).toBeNull();
    expect(weatherCard().textContent).toContain("Aus. Eingeschaltet wählst du einen Ort; das Wetter kommt dann von Open-Meteo.");
    await flip();
    expect(weatherSwitch().checked).toBe(true);
    expect(placeField()).not.toBeNull();
    // On, but without a place: it says so, and the profile keeps the weather off until there is one (no weather at 0/0).
    expect(weatherCard().textContent).toContain("Noch ohne Ort: Wähle einen Ort, sonst bleibt das Wetter aus.");
    expect(profile().settings.weather.enabled).toBe(false);
    expect(weatherCard().textContent).toContain("Open-Meteo · CC BY 4.0");
  });

  it("takes the place chosen with the switch on, and switched off keeps the place for later", async () => {
    setDeck("integrations", [panel]);
    run.mockImplementation(async (method: string) => method === "weather.search" ? [sampletown] : undefined);
    await render(setup());
    await flip();
    await type(placeField()!, "Sample");
    await soon(() => expect(container.querySelector('[role="option"]')).not.toBeNull());
    await act(async () => { container.querySelector<HTMLButtonElement>('[role="option"]')!.click(); });
    expect(profile().settings.weather).toMatchObject({ enabled: true, name: "Sampletown", latitude: 50, longitude: 10 });
    await render(setup());
    expect(weatherCard().textContent).toContain("An: Wetter für Sampletown.");
    await flip();
    expect(profile().settings.weather).toMatchObject({ enabled: false, name: "Sampletown", latitude: 50, longitude: 10 });
    expect(placeField()).toBeNull();
    // Off with a place: it says which place comes back with the switch.
    expect(weatherCard().textContent).toContain("Aus. Eingeschaltet zeigt EmberDeck das Wetter für Sampletown.");
  });

  it("switches a saved place on at once, and a place typed in is never the way to switch it on", async () => {
    setDeck("integrations", [panel], (p) => { p.settings.weather = { ...p.settings.weather, enabled: false, name: "Sampletown", latitude: 50, longitude: 10 }; });
    await render(setup());
    // Off: no search to type into.
    expect(placeField()).toBeNull();
    await flip();
    expect(profile().settings.weather.enabled).toBe(true);
    expect(placeField()!.value).toBe("Sampletown");
  });

  it("leaves the search empty for coordinates without a place name (never the raw \"Mein Standort\")", async () => {
    setDeck("integrations", [panel], (p) => { p.settings.weather = { ...p.settings.weather, enabled: true, name: "Mein Standort", latitude: 50, longitude: 10 }; });
    await render(setup());
    expect(weatherSwitch().checked).toBe(true);
    expect(placeField()!.value).toBe("");
  });

  it("lays the cards out in one grid: weather across the top, two columns of equal height, no half-empty last row", async () => {
    // The screenshot of the test: Discord and Sensoren side by side with different heights, Spiele alone in half the width.
    setDeck("integrations", [panel], (p) => { p.settings.onboarding = { ...p.settings.onboarding, interests: ["gaming", "communication"] }; });
    await render(setup());
    const grid = container.querySelector(".connections-grid")!;
    const cards = [...grid.children];
    expect(cards.map((c) => c.querySelector(":scope > h3")?.textContent)).toEqual(["Wetter", "Discord", "Sensoren", "Spiele"]);
    // The same card everywhere: the class, a heading with its symbol as the first thing in it.
    for (const card of cards) {
      expect(card.classList.contains("integration-card")).toBe(true);
      expect(card.firstElementChild?.tagName).toBe("H3");
      expect(card.querySelector(":scope > h3 > svg")).not.toBeNull();
    }
    const rules = cssRules(setupCss());
    const declared = (prop: string, value: string) => rules.filter((r) => r.selector.includes("connections-grid") && r.declarations.some((d) => d.prop === prop && d.value === value));
    // Two columns where there is room (the step's own width, so it holds on 800 × 480 and 1280 × 720 alike) …
    expect(declared("grid-template-columns", "repeat(2, minmax(0, 1fr))").some((r) => r.context.some((c) => c.startsWith("@container")))).toBe(true);
    // … rows whose cards share the height, with the fields of a stretched card at their own height (no gaps) …
    expect(declared("align-items", "stretch").length).toBeGreaterThan(0);
    expect(declared("flex", "none").some((r) => r.selector.endsWith(".field"))).toBe(true);
    // … except while a guide is open: then every card keeps its own height (review I1: the neighbour of an opened Discord
    // guide stood tall and empty). The rule must match the grid exactly then, and not without an open guide.
    // (happy-dom does not evaluate :has() in matches(), so its two parts are checked on their own.)
    const loose = declared("align-items", "start").map((r) => /^(.+):has\((.+)\)$/.exec(r.selector)).find(Boolean)!;
    expect(loose.slice(1)).toEqual([".connections-grid", ".integration-guide[open]"]);
    expect(grid.matches(loose[1])).toBe(true);
    expect(grid.querySelector(loose[2])).toBeNull();
    const guide = grid.querySelector<HTMLDetailsElement>("details.integration-guide")!;
    guide.setAttribute("open", "");
    expect(grid.querySelector(loose[2])).toBe(guide);
    guide.removeAttribute("open");
    // … and the weather card plus a card left alone in the last row across the full width.
    const full = declared("grid-column", "1 / -1").map((r) => r.selector).join(",");
    expect(cards[0].matches(full)).toBe(true);
    expect(cards.at(-1)!.matches(full)).toBe(true);
    expect(cards.slice(1, -1).some((c) => c.matches(full))).toBe(false);
    // With an even number of cards below the weather, none of them spans.
    setDeck("integrations", [panel], (p) => { p.settings.onboarding = { ...p.settings.onboarding, interests: ["gaming"] }; });
    await render(setup());
    const even = [...container.querySelector(".connections-grid")!.children];
    expect(even.map((c) => c.querySelector(":scope > h3")?.textContent)).toEqual(["Wetter", "Sensoren", "Spiele"]);
    expect(even.slice(1).some((c) => c.matches(full))).toBe(false);
  });
});

describe("the end of the setup", () => {
  /** Finishes with this state and says which earlier what's-new tours the help (HelpPanel.tsx) lists before and after it. */
  const listed = async (onboarding: Partial<Onboarding>) => {
    const ids = (p: Profile) => earlierTours(p.settings.onboarding, "0.26.0").map((tour) => tour.id);
    setDeck("summary", [panel], (p) => { p.settings.onboarding = { ...p.settings.onboarding, ...onboarding }; });
    const before = ids(profile());
    await render(null);
    await render(setup());
    vi.useFakeTimers();
    try {
      await press(onboarding.rerun ? "Übernehmen" : "Dashboard starten");
      await act(async () => { vi.advanceTimersByTime(1500); });
    } finally { vi.useRealTimers(); }
    const [finished] = vi.mocked(deck.value.replace as (p: Profile) => void).mock.calls[0];
    expect(finished.settings.onboarding).toMatchObject({ setup: "done", seenVersion: "0.26.0" });
    return [before, ids(finished)];
  };

  it("keeps the earlier what's-new tours the help still offers when the setup ran again", async () => {
    const waiting = ["0.25.0", "0.24.0"];
    expect(await listed({ rerun: true, seenVersion: "0.26.0", toursOffered: ["0.23.0", "0.26.0"] })).toEqual([waiting, waiting]);
    // Nothing recorded yet: everything after the version seen last still waits, though the setup moves that version on.
    expect(await listed({ rerun: true, seenVersion: "0.23.0" })).toEqual([waiting, waiting]);
    // From the update card, only the phone and tablet part.
    expect(await listed({ rerun: true, path: "remote", seenVersion: "0.23.0", toursOffered: ["0.23.0"] })).toEqual([waiting, waiting]);
    // "Liste ausblenden" stays as well.
    expect(await listed({ rerun: true, seenVersion: "0.26.0", toursOffered: Object.keys(tours) })).toEqual([[], []]);
  });

  it("offers a new installation no earlier tours: it has skipped none", async () => {
    expect((await listed({}))[1]).toEqual([]);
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
