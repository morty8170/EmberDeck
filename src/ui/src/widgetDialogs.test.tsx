// Component tests (happy-dom, no host): widget settings show what belongs to the widget first and the common look as a
// section that opens on demand; colour, list and search controls carry names that say what they are about; the widget
// library marks "goes onto a new page" calmly and focuses its search only after mouse or keyboard. Fixtures invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot, Widget } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
  };
});

import { defaultProfile, newWidget } from "./profile";
import { WidgetSettings } from "./dialogs";
import { WidgetLibrary } from "./dialogs/WidgetLibrary";
import { FeatureSettings } from "./FeatureSettings";
import { AudioDialog } from "./AgentDialogs";
import { ModeSettings } from "./dialogs/ModeSettings";
import { setLanguage } from "./i18n";
import { partsLoading } from "./lazyPart";

const snapshot = (): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
});
/** A profile whose only Start page holds `widgets`. */
function profileWith(widgets: Widget[]) {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "p1", name: "Seite 1", widgets }];
  return profile;
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});
function setDeck(profile: Profile, snap: Snapshot = snapshot()) {
  deck.value = { profile, snapshot: snap, run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn() };
}
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  // Options that load when first needed (lazyPart.tsx).
  for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; });
  await act(async () => { await Promise.resolve(); });
}
const labelsOf = (selector: string) => [...document.querySelectorAll(selector)].map((e) => e.getAttribute("aria-label"));
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the large mixer", () => {
  it("has the way to every app right under the faders, before the devices", async () => {
    const devices = [{ id: "out", name: "Testausgabe", flow: "Render", volume: .5, mute: false, active: true }];
    setDeck(defaultProfile(), { ...snapshot(), audio: { devices, sessions: [] } } as unknown as Snapshot);
    await render(<AudioDialog onClose={() => undefined} selection={newWidget("mixer")} />);
    const link = document.querySelector(".mixer-all-toggle")!, row = link.parentElement!;
    expect([...row.children].map((button) => button.textContent)).toEqual(["Alle Apps zeigen", "Apps auswählen"]);
    expect(row.previousElementSibling?.classList.contains("mix-strips")).toBe(true);
    expect(row.nextElementSibling?.classList.contains("mixer-devices")).toBe(true);
    await act(async () => { (link as HTMLElement).click(); });
    expect(document.querySelector(".mixer-all-toggle")?.textContent).toBe("Weniger Apps zeigen");
  });
});

describe("automatic modes", () => {
  it("count the games in a whole sentence, in both languages", async () => {
    for (const [language, text] of [["de", "1 von 2 Spielen schalten auf Gaming. Antippen zum Ändern."], ["en", "1 of 2 games switch to Gaming. Tap to change."]] as const) {
      setLanguage(language);
      const profile = defaultProfile();
      profile.settings.modeRules = { ...profile.settings.modeRules, gamingExcluded: ["b"] } as Profile["settings"]["modeRules"];
      setDeck(profile);
      (deck.value as { run: unknown }).run = vi.fn(async (method: string) => method === "games.library" ? [{ id: "a", title: "Sample", source: "Steam" }, { id: "b", title: "Sample 2", source: "Steam" }] : undefined);
      await render(<ModeSettings key={language} />);
      expect(document.querySelector(".mode-games > p")?.textContent).toBe(text);
    }
    setLanguage("de");
  });
});

describe("widget settings", () => {
  it("show the widget's own options first and the common look as a closed section below", async () => {
    const clock = { ...newWidget("clock"), id: "w1" };
    setDeck(profileWith([clock]));
    await render(<WidgetSettings mode="standard" pageId="p1" widget={clock} onClose={() => undefined} />);
    const own = document.querySelector('[role="radiogroup"][aria-label="Design"]')!;
    const look = document.querySelector<HTMLDetailsElement>("details.widget-section")!;
    expect(own).not.toBeNull();
    expect(look.open).toBe(false);
    expect(look.querySelector("summary")?.textContent).toContain("Aussehen");
    expect(before(own, look)).toBe(true);
    // Label, card style, accent and title row live inside the section.
    expect([...look.querySelectorAll("label")].some((l) => l.textContent?.startsWith("Beschriftung"))).toBe(true);
    expect(look.querySelector('[role="radiogroup"][aria-label="Kartenstil"]')).not.toBeNull();
    // The second "Like theme" sits under its own visible heading.
    const accent = look.querySelector('[role="group"][aria-label="Akzentfarbe dieses Widgets"]')!;
    expect(accent.closest(".field")?.querySelector(".field-label")?.textContent).toBe("Akzentfarbe");
    // The long press comes after the look, under "Bedienung".
    const handling = [...document.querySelectorAll("details.widget-section > summary strong")].find((h) => h.textContent === "Bedienung")!;
    expect(before(look, handling)).toBe(true);
    expect(before(handling, document.querySelector('select[aria-label="Lang drücken auf die Karte"]')!)).toBe(true);
  });

  it("name the accent colours instead of reading out hex codes", async () => {
    const clock = { ...newWidget("clock"), id: "w1" };
    setDeck(profileWith([clock]));
    await render(<WidgetSettings mode="standard" pageId="p1" widget={clock} onClose={() => undefined} />);
    const names = labelsOf(".widget-style-row .accent-dot");
    expect(names).toEqual(["Orange", "Türkis", "Hellblau", "Lavendel", "Rosa", "Hellgrün", "Koralle", "Magenta"]);
    expect(names.some((n) => /#/.test(n ?? ""))).toBe(false);
  });

  it("say how to get a second page without sending you into edit mode you are already in", async () => {
    const clock = { ...newWidget("clock"), id: "w1" };
    setDeck(profileWith([clock]));
    await render(<WidgetSettings mode="standard" pageId="p1" widget={clock} onClose={() => undefined} />);
    expect(document.body.textContent).toContain("Zum Verschieben gibt es noch keine zweite Seite.");
    expect(document.body.textContent).not.toContain("im Bearbeiten-Modus eine Seite hinzufügen");
  });

  it("make the 26 emergency hotkey letters one Tab stop", async () => {
    const oled = { ...newWidget("oled"), id: "w1" };
    setDeck(profileWith([oled]));
    await render(<WidgetSettings mode="standard" pageId="p1" widget={oled} onClose={() => undefined} />);
    const radios = [...document.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="Notfall-Hotkey"] [role="radio"]')];
    expect(radios).toHaveLength(26);
    expect(radios.filter((r) => r.tabIndex === 0).map((r) => r.textContent)).toEqual(["O"]);
  });

  it("name each chosen Home Assistant device on its buttons and label the device search", async () => {
    const home = { ...newWidget("homecontrols"), id: "w1", config: { haEntities: ["light.desk", "switch.fan"] } };
    setDeck(profileWith([home]), { ...snapshot(), haStatus: "Verbunden", haControls: [
      { id: "light.desk", name: "Schreibtisch", domain: "light", state: "on" }, { id: "switch.fan", name: "Ventilator", domain: "switch", state: "off" },
    ] } as Snapshot);
    await render(<WidgetSettings mode="standard" pageId="p1" widget={home} onClose={() => undefined} />);
    expect(labelsOf(".ha-selected button")).toEqual(["Schreibtisch nach vorn", "Schreibtisch nach hinten", "Schreibtisch entfernen",
      "Ventilator nach vorn", "Ventilator nach hinten", "Ventilator entfernen"]);
    expect(document.querySelector('input[aria-label="Geräte suchen"]')).not.toBeNull();
  });
});

describe("feature settings lists", () => {
  it("name the feed, symbol and repository on their buttons", async () => {
    setDeck(defaultProfile());
    const feeds = { newsFeeds: [{ id: "f1", url: "https://example.com/feed", title: "Beispiel" }] };
    await render(<FeatureSettings widget={newWidget("news")} draft={feeds} setDraft={() => undefined} />);
    expect(labelsOf(".ha-selected button")).toEqual(["Beispiel nach vorn", "Beispiel nach hinten", "Beispiel entfernen"]);
    await render(<FeatureSettings widget={newWidget("github")} draft={{ githubRepos: ["example/demo"] }} setDraft={() => undefined} />);
    expect(labelsOf(".ha-selected button")).toEqual(["example/demo nach vorn", "example/demo entfernen"]);
    await render(<FeatureSettings widget={newWidget("markets")} draft={{ marketSymbols: [{ id: "s1", kind: "crypto", symbol: "btc", name: "Testcoin" }] }} setDraft={() => undefined} />);
    expect(labelsOf(".market-selected button")).toEqual(["Testcoin nach vorn", "Testcoin entfernen"]);
    expect(labelsOf(".market-selected input")).toEqual(["Testcoin: Kurswarnung über", "Testcoin: Kurswarnung unter"]);
  });
});

describe("widget library", () => {
  const full = () => profileWith([{ ...newWidget("notes"), id: "big", x: 0, y: 0, w: 12, h: 6 }]);
  it("explains a full page once without repeating the same badge on every preview", async () => {
    setDeck(full());
    await render(<WidgetLibrary mode="standard" pageId="p1" onClose={() => undefined} />);
    expect(document.querySelector(".library-full")).not.toBeNull();
    expect(document.querySelector(".library-full")?.textContent).toContain("Was du hinzufügst, kommt auf eine neue Seite.");
    expect(document.querySelectorAll(".library-option .library-fit")).toHaveLength(0);
  });
  it("marks only entries that need a new page when a narrow gap remains", async () => {
    const partial = full();
    partial.layouts.standard[0].widgets[0].w = 10;
    setDeck(partial);
    await render(<WidgetLibrary mode="standard" pageId="p1" onClose={() => undefined} />);
    expect(document.querySelector(".library-free")).not.toBeNull();
    const marks = [...document.querySelectorAll(".library-option .library-fit")];
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      expect(mark.classList.contains("new-page")).toBe(true);
      // Only the screen-reader text, no visible sentence on every card.
      expect([...mark.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())).toHaveLength(0);
      expect(mark.querySelector(".sr-only")?.textContent).toBe("Kommt auf eine neue Seite");
    }
  });

  it("focuses its search after a mouse or keyboard opening, not after a touch", async () => {
    setDeck(full());
    const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
    window.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch" }));
    await render(<WidgetLibrary mode="standard" pageId="p1" onClose={() => undefined} />);
    await settle();
    expect(document.activeElement?.getAttribute("type")).not.toBe("search");
    act(() => root.unmount());
    root = createRoot(container);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await render(<WidgetLibrary mode="standard" pageId="p1" onClose={() => undefined} />);
    await settle();
    expect(document.activeElement?.getAttribute("type")).toBe("search");
  });
});
