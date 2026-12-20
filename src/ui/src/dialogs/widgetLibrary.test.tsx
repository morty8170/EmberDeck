// Component tests (happy-dom, no host) of the widget library with its live preview (0.34): the chosen widget is drawn
// by the real widget, inert and hidden from screen readers, with the size said in words; the arrow keys move through
// the list and Enter adds; the chosen size and quick option go into the new widget; a page without room gets a new page
// with that size; a missing integration shows the widget's real state and "Einrichten" opens its settings section; small
// screens show the list first and the preview as a page; a phone layout gets no live card. DeckContext is the fake deck;
// the layout (side by side or not) and the preview box's size are set here, since happy-dom has no layout. Data invented.
import { act } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, nameOf, queryByRole, render } from "../test/dom";
import { emptySnapshot } from "../snapshotStore";
import { newDeviceLayout } from "../deviceLayouts";
import { deviceTarget } from "../layoutTarget";
import { useDeckActions, useProfile } from "../DeckContext";
import { defaultProfile, newWidget, validateProfile } from "../profile";
import { sampleCustom } from "../custom";
import type { Page, Profile, Snapshot, Widget } from "../types";
import { WidgetLibrary } from "./WidgetLibrary";
import { quickOptions, quickOptionsFor, registerQuickOption, withQuickOptions } from "./libraryOptions";
import { presenceFrom, presenceKey, setupState } from "./librarySetup";

const splitQuery = "(min-width: 900px) and (min-height: 560px) and (orientation: landscape)";
let split = true;
const originalMatchMedia = window.matchMedia;
beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: query === splitQuery ? split : false, media: query, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  // The preview box has a size (happy-dom lays nothing out): the live card is drawn into it.
  for (const name of ["clientWidth", "clientHeight"] as const)
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return this.classList.contains("library-preview-box") ? 600 : 0; } });
});
afterAll(() => {
  window.matchMedia = originalMatchMedia;
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
});

const at = (kind: Widget["kind"], id: string, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind), id, x, y, w, h });
/** Start page "p1" with these widgets. */
function profileWith(widgets: Widget[]): Profile {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "p1", name: "Seite 1", widgets }];
  return profile;
}
const page = () => fakeDeck.profile.layouts.standard[0];
const added = (pg: Page = page()) => pg.widgets.find((w) => !["c", "n"].includes(w.id))!;
let closed = vi.fn<() => void>();
let pageShown = vi.fn<(index: number) => void>();
async function open(profile: Profile, snapshot: Snapshot = emptySnapshot) {
  fakeDeck.reset({ profile, snapshot });
  closed = vi.fn<() => void>(); pageShown = vi.fn<(index: number) => void>();
  await render(<WidgetLibrary mode="standard" pageId="p1" onClose={closed} onPage={pageShown} />);
}
const option = (name: RegExp) => getByRole("option", name);
/** Past the moment a choice has to stay before its live card is mounted. */
const settleChoice = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 220)); });

beforeEach(() => { split = true; });
afterEach(cleanup);

describe("the live preview", () => {
  it("draws the real widget inert and hidden from screen readers, and says the size in words", async () => {
    await open(profileWith([at("clock", "c", 0, 0, 4, 3)]));
    await click(option(/^Netzwerk/));
    await settleChoice();
    const stage = document.querySelector<HTMLElement>(".library-stage")!;
    expect(stage).not.toBeNull();
    expect(stage.hasAttribute("inert")).toBe(true);
    expect(stage.getAttribute("aria-hidden")).toBe("true");
    expect(stage.querySelector('[data-widget-kind="network"]')).not.toBeNull();
    const add = getByRole("button", /^Hinzufügen/);
    expect(nameOf(add)).toBe("Hinzufügen: Netzwerk");
    expect(document.getElementById(add.getAttribute("aria-describedby")!)?.textContent).toBe("Mittel · 4 × 2 · Passt auf diese Seite");
    // Choosing keeps the focus on the controls, never inside the preview.
    await click(getByRole("radio", /^Klein/));
    expect(stage.contains(document.activeElement)).toBe(false);
    expect(document.getElementById(add.getAttribute("aria-describedby")!)?.textContent).toBe("Klein · 2 × 2 · Passt auf diese Seite");
  });

  it("lists every kind with its category and marks what goes onto a new page", async () => {
    await open(profileWith([at("notes", "n", 0, 0, 12, 6)]));
    expect(getByRole("radiogroup", "Kategorie")).not.toBeNull();
    expect(document.querySelector(".library-full")).not.toBeNull();
    await click(getByRole("radio", "Spiele"));
    expect([...document.querySelectorAll('[role="option"] strong')].map((s) => s.textContent)).toEqual(["Spiele", "Steam-Freunde"]);
    expect(getByRole("button", /^Auf neuer Seite hinzufügen/)).not.toBeNull();
  });
});

describe("keyboard", () => {
  it("moves through the list with the arrow keys (focus and choice) and adds with Enter", async () => {
    await open(profileWith([at("clock", "c", 0, 0, 4, 3)]));
    const first = getByRole("option", /^Eigenes Widget/);
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(first.tabIndex).toBe(0);
    first.focus();
    await key(first, "ArrowDown");
    const second = document.activeElement as HTMLElement;
    expect(second.getAttribute("role")).toBe("option");
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(first.getAttribute("aria-selected")).toBe("false");
    expect([...document.querySelectorAll('[role="option"]')].filter((o) => (o as HTMLElement).tabIndex === 0)).toEqual([second]);
    await key(second, "End");
    expect(nameOf(document.activeElement!)).toMatch(/^Steam-Freunde|^Nutzungslimits|^KI-Center|^GitHub/);
    // Up from the first entry goes back to the search.
    await key(document.activeElement!, "Home");
    await key(document.activeElement!, "ArrowUp");
    expect(document.activeElement?.getAttribute("type")).toBe("search");
    await key(document.activeElement!, "ArrowDown");
    await key(document.activeElement!, "ArrowDown");
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(closed).toHaveBeenCalled();
    expect(page().widgets).toHaveLength(2);
  });
});

describe("adding", () => {
  it("stores the chosen size and quick option in the new widget", async () => {
    await open(profileWith([at("clock", "c", 0, 0, 4, 3)]));
    await click(option(/^Hardware/));
    await click(getByRole("radio", "Verlauf"));
    await click(getByRole("radio", /^Klein/));
    await click(getByRole("button", /^Hinzufügen/));
    expect(added()).toMatchObject({ kind: "sensors", w: 3, h: 2, config: { display: "graph" } });
    expect(closed).toHaveBeenCalledTimes(1);
    // One step of the history: Undo takes it back.
    await act(async () => fakeDeck.actions.undo());
    expect(page().widgets.map((w) => w.id)).toEqual(["c"]);
  });

  it("puts it on a new page with the chosen size when this page has no room, and shows that page", async () => {
    await open(profileWith([at("notes", "n", 0, 0, 12, 6)]));
    await click(option(/^Timer/));
    await click(getByRole("radio", "Musik-Sleep-Timer"));
    await click(getByRole("button", /^Auf neuer Seite hinzufügen/));
    const pages = fakeDeck.profile.layouts.standard;
    expect(pages).toHaveLength(2);
    expect(pages[1].widgets).toHaveLength(1);
    expect(pages[1].widgets[0]).toMatchObject({ kind: "timer", x: 0, y: 0, w: 4, h: 3, config: { timerMode: "sleep" } });
    expect(pageShown).toHaveBeenCalledWith(1);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Neue Seite 2 mit „Timer“ angelegt. Wische zwischen den Seiten.");
  });

  it("adds a template from the builder with its own blocks", async () => {
    const profile = profileWith([at("clock", "c", 0, 0, 4, 3)]);
    const custom = sampleCustom();
    profile.settings.widgetTemplates = [{ id: "t1", name: "Zimmerklima", custom }];
    await open(profile);
    expect(getByRole("option", /^Zimmerklima/).getAttribute("aria-selected")).toBe("true");
    await click(getByRole("button", /^Hinzufügen/));
    expect(added()).toMatchObject({ kind: "custom", config: { title: "Zimmerklima", custom } });
  });
});

describe("a missing integration", () => {
  it("shows the widget's real state, and \"Einrichten\" opens its settings section", async () => {
    await open(profileWith([at("clock", "c", 0, 0, 4, 3)]), { ...emptySnapshot, haStatus: "Nicht eingerichtet" });
    await click(option(/^Home-Schalter/));
    await settleChoice();
    expect(document.querySelector(".library-setup.missing")?.textContent).toContain("Home Assistant ist nicht verbunden.");
    // The preview is the real widget (its own "not connected" state), not invented switches.
    expect(document.querySelector('.library-stage [data-widget-kind="homecontrols"]')).not.toBeNull();
    const asked = vi.fn();
    window.addEventListener("emberdeck:open-settings", asked);
    try { await click(getByRole("button", "Einrichten")); }
    finally { window.removeEventListener("emberdeck:open-settings", asked); }
    expect(closed).toHaveBeenCalled();
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toBe("ha");
  });

  it("is quiet once connected, and follows the agent chosen in the quick option", () => {
    const connected = presenceFrom(presenceKey({ ...emptySnapshot, haStatus: "Verbunden", claude: { status: "", installed: true, sessions: [] } } as Snapshot), defaultProfile().settings);
    expect(setupState("homecontrols", {}, connected)).toBeNull();
    expect(setupState("agents", {}, connected)?.state).toBe("missing");
    expect(setupState("agents", { agent: "claude" }, connected)).toBeNull();
    expect(setupState("friends", {}, connected)?.state).toBe("unknown");
    expect(setupState("clock", {}, connected)).toBeNull();
  });
});

describe("small and portrait screens", () => {
  it("show the list first; a tap opens the preview as a page, Zurück returns to the entry", async () => {
    split = false;
    await open(profileWith([at("clock", "c", 0, 0, 4, 3)]));
    expect(document.querySelector(".library-side")).toBeNull();
    expect(queryByRole("button", /^Hinzufügen/)).toBeNull();
    await click(option(/^Timer/));
    expect(getByRole("dialog", "Timer")).not.toBeNull();
    const add = getByRole("button", /^Hinzufügen/);
    expect(document.activeElement).toBe(add);
    expect(document.querySelector(".library-stage [data-widget-kind=\"timer\"]")).not.toBeNull();
    await click(getByRole("button", "Zurück"));
    expect(getByRole("dialog", "Dein Dashboard erweitern")).not.toBeNull();
    expect(nameOf(document.activeElement!)).toMatch(/^Timer/);
  });
});

describe("a phone layout (device centre)", () => {
  it("offers the same list and sizes in its raster, but no live card (only the device centre's preview draws it as there)", async () => {
    const profile = defaultProfile();
    profile.deviceLayouts = [{ ...newDeviceLayout("phone", "Testgerät"), id: "d1", mode: "custom", pages: [{ id: "own", name: "Eigene", widgets: [] }] }];
    fakeDeck.reset({ profile: validateProfile(profile) });
    function Library() {
      const target = deviceTarget(useProfile(), useDeckActions().update, "d1", { portrait: true, columns: 12 }, 8);
      return <WidgetLibrary target={target} pageId="own" onClose={() => undefined} />;
    }
    await render(<Library />);
    await click(option(/^Uhr & Datum/));
    await settleChoice();
    expect(document.querySelector(".library-stage")).toBeNull();
    expect(document.querySelector(".library-stand-in")?.textContent).toContain("Vorschau der Gerätezentrale");
    await click(getByRole("button", /^Hinzufügen/));
    expect(fakeDeck.profile.deviceLayouts![0].pages![0].widgets.map((w) => w.kind)).toEqual(["clock"]);
  });
});

describe("quick options", () => {
  it("are a registry per kind: at most two shown, one id replaces the other, values go into the configuration", () => {
    const before = quickOptions.notes;
    try {
      registerQuickOption("notes", { id: "size", label: "Schriftgröße", choices: () => [["m", "Mittel"], ["l", "Groß"]],
        value: (c) => c.noteSize ?? "m", apply: (c, v) => ({ ...c, noteSize: v === "l" ? "l" : undefined }) });
      registerQuickOption("notes", { id: "size", label: "Schriftgröße", choices: () => [["l", "Groß"]], value: () => "l", apply: (c) => ({ ...c, noteSize: "l" }) });
      expect(quickOptionsFor("notes").map((o) => o.id)).toEqual(["size"]);
      expect(withQuickOptions("notes", { notePaper: true }, { size: "l" })).toEqual({ notePaper: true, noteSize: "l" });
    } finally { if (before) quickOptions.notes = before; else delete quickOptions.notes; }
    expect(withQuickOptions("timer", {}, { mode: "sleep" })).toEqual({ timerMode: "sleep" });
    expect(withQuickOptions("timer", { timerMode: "sleep" }, { mode: "timer" })).toEqual({});
    expect(quickOptionsFor("sensors")[0].value({})).toBe("bars");
  });

  it("offer the clock's designs as small still clocks; the preview takes one at once and Hinzufügen stores it", async () => {
    await open(profileWith([at("weather", "n", 0, 0, 2, 2)]));
    await click(option(/^Uhr & Datum/));
    await settleChoice();
    const designs = getByRole("radiogroup", "Design");
    // Every design as a radio named by its design, its still clock hidden from screen readers (no text chips).
    expect(designs.querySelectorAll('[role="radio"]')).toHaveLength(14);
    expect(designs.querySelectorAll('.clock-thumb[aria-hidden="true"]')).toHaveLength(14);
    expect(getByRole("radio", "Digital", designs).getAttribute("aria-checked")).toBe("true");
    await click(getByRole("radio", "Wortuhr", designs));
    await settleChoice();
    expect(getByRole("radio", "Wortuhr", designs).getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector(".library-stage .cf-words")).not.toBeNull();
    await click(getByRole("button", /^Hinzufügen/));
    expect(added().kind).toBe("clock");
    expect(added().config).toEqual({ clockDesign: "words" });
    // The analog design is stored the way older versions read it.
    expect(withQuickOptions("clock", { showDate: false }, { design: "analog" })).toEqual({ showDate: false, clockStyle: "analog" });
    expect(withQuickOptions("clock", { clockDesign: "flip" }, { design: "digital" })).toEqual({});
  });
});
