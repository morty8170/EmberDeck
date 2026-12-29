// The shelf as people use it (happy-dom, no host): its boards, what stands on them, the search, the sizes, adding with a
// tap and picking up with a pull, and what a tile says about the page shown. The pictures have tests of their own
// (Still.test.tsx, stillDevice.test.tsx), the places of the tiles too (shelfItems.test.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
vi.mock("./Still", async (original) => ({ ...(await original<object>()), StillWidget: ({ kind, config }: { kind: string; config?: object }) => <i data-picture={kind} data-config={JSON.stringify(config ?? null)} /> }));

import { act } from "react";
import { sampleCustom } from "../../custom";
import { setLanguage } from "../../i18n";
import { defaultProfile, newWidget } from "../../profile";
import { emptySnapshot } from "../../snapshotStore";
import { cssRules, selectorList } from "../../test/cssRules";
import { allByRole, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, type } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import type { DeviceLayout, Page, Widget, WidgetConfig, WidgetKind } from "../../types";
import { StudioContext, type Studio } from "./contract";
import { ShelfColumn } from "./Shelf";
import { StudioRoomContext, type StudioRoom } from "./store";

const made = (kind: WidgetKind, id: string, config: WidgetConfig = {}): Widget => ({ ...newWidget(kind), id, config });
const page = (id: string, ...widgets: Widget[]): Page => ({ id, name: id, widgets: widgets.map((widget, i) => ({ ...widget, x: (i % 3) * 4, y: Math.floor(i / 3) * 3, w: 4, h: 3 })) });
const calls = { add: vi.fn<Studio["add"]>(), lift: vi.fn<Studio["lift"]>(), setPreset: vi.fn<Studio["setPreset"]>(), editLayout: vi.fn() };
interface Given { withPc?: boolean; pages?: Page[]; at?: number; layout?: Partial<DeviceLayout> | null; full?: WidgetKind[]; preset?: Studio["preset"]; hand?: StudioRoom["hand"]; ready?: boolean; paired?: boolean }

const show = async ({ withPc = true, pages = [page("one")], at = 0, layout = null, full = [], preset = "medium", hand = null, ready = true, paired = false }: Given = {}) => {
  const studio = { device: { info: paired ? { id: "dev" } : null, name: "Handy", form: "phone", width: 390, height: 844 }, set: { form: "phone", pages }, page: at, side: "portrait", preset, configuring: null, selected: null,
    hasRoom: (kind: WidgetKind) => !full.includes(kind), add: calls.add, lift: calls.lift, setPreset: calls.setPreset } as unknown as Studio;
  const room = { studio, withPc, layout, hand, status: ready ? { usage: withPc ? "both" : "devices" } : null, remote: { failed: false }, edit: { editLayout: calls.editLayout } } as unknown as StudioRoom;
  return render(<StudioRoomContext.Provider value={room}><StudioContext.Provider value={studio}><div className="app"><ShelfColumn /></div></StudioContext.Provider></StudioRoomContext.Provider>);
};
const boards = () => allByRole("radio", getByRole("radiogroup", /^(Kategorien|Categories)$/));
const board = (name: string) => boards().find((button) => nameOf(button) === name)!;
const tiles = () => [...document.querySelectorAll<HTMLElement>(".shelf-tile")];
const tile = (kind: WidgetKind) => document.querySelector<HTMLElement>(`.shelf-tile[data-kind="${kind}"]`)!;
const said = () => document.querySelector("h2")!.textContent;
const field = () => document.querySelector<HTMLInputElement>('input[type="search"]')!;
const rules = cssRules(readFileSync(join(__dirname, "shelf.css"), "utf8"));
/** What the column's stylesheet says for a selector, or only in this query. */
const declared = (selector: string, prop: string, query?: string) => rules.filter((rule) => selectorList(rule.selector).includes(selector) && (query ? rule.context.some((c) => c.endsWith(query)) : !rule.context.length))
  .flatMap((rule) => rule.declarations).filter((d) => d.prop === prop).map((d) => d.value);

beforeEach(() => {
  fakeDeck.reset();
  for (const call of Object.values(calls)) call.mockClear();
  // Tiles have places once the list has a width.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
});
afterEach(async () => {
  // The shelf remembers its board while the app runs.
  if (document.querySelector(".shelf-boards")) await click(boards().find((button) => /^(Zeit|Time)/.test(nameOf(button)))!);
  cleanup();
  vi.restoreAllMocks();
  setLanguage("de");
});

describe("the boards", () => {
  it("are one group; the PC's own widgets stand there only when the PC shows a dashboard, favourites never", async () => {
    const shown = await show();
    expect(shown.querySelector('[data-tour="device-shelf"]')).not.toBeNull();
    expect(boards().map(nameOf)).toEqual(["Mein PC", "Zeit & Info", "Medien", "System", "Steuern", "Mehr"]);
    expect([said(), board("Zeit & Info").getAttribute("aria-checked")]).toEqual(["Zeit & Info", "true"]);
    await show({ withPc: false });
    expect(boards().map(nameOf)).toEqual(["Zeit & Info", "Medien", "System", "Steuern", "Mehr"]);
  });

  it("all stay in sight, each large enough for a finger, while notes stand below them", () => {
    const px = (value?: string) => parseFloat(value ?? "NaN"), low = "shelf (max-height: 320px)", own = rules.filter((rule) => rule.selector.startsWith(".st-left-main:has("));
    const kept = px(/^min\((\d+px)/.exec(own.flatMap((rule) => rule.declarations).find((d) => d.prop === "min-height")!.value)![1]);
    const [button, gap, edge] = [declared('.app .shelf-boards > button[role="radio"]', "min-height", low), declared(".shelf-boards", "gap", low), declared(".shelf-boards", "padding-block", low)].map((all) => px(all[0]));
    expect(button).toBeGreaterThanOrEqual(44);
    expect(6 * button + 5 * gap + 2 * edge).toBeLessThanOrEqual(kept);
    expect(kept).toBeLessThanOrEqual(320);
    // The notes make the room, they roll.
    expect(own.find((rule) => rule.selector.endsWith(".st-notes"))!.declarations).toContainEqual({ prop: "flex-shrink", value: "1", important: false });
  });

  it("change with a tap or an arrow key and are one stop for Tab", async () => {
    await show();
    expect(boards().map((button) => button.tabIndex)).toEqual([-1, 0, -1, -1, -1, -1]);
    await click(board("Medien"));
    expect([said(), tiles().map((e) => e.dataset.kind)[0]]).toEqual(["Medien", "media"]);
    await focus(board("Medien"));
    await key(board("Medien"), "ArrowDown");
    expect(said()).toBe("System");
    // It is the same one when the shelf comes back.
    cleanup();
    await show();
    expect(said()).toBe("System");
  });

  it("wait for the PC to say how it is used, but the column is there at once", async () => {
    const shown = await show({ ready: false });
    expect(shown.querySelector('[data-tour="device-shelf"]')).not.toBeNull();
    expect(document.querySelector(".shelf")).toBeNull();
  });

  it("say the same in English", async () => {
    setLanguage("en");
    await show();
    expect(boards().map(nameOf)).toEqual(["My PC", "Time & info", "Media", "System", "Control", "More"]);
    expect(allByRole("radio", getByRole("radiogroup", "Widget size")).map(nameOf)).toEqual(["Small", "Medium", "Large"]);
    expect(nameOf(tile("clock"))).toMatch(/^Add /);
  });
});

describe("a card people fill themselves", () => {
  it("starts empty, though its picture shows an example; one of the PC or a template comes as it is", async () => {
    const profile = defaultProfile(), choice = { shortcutIds: [profile.shortcuts[0]!.id] };
    profile.layouts.standard = [page("start", made("shortcuts", "pc-short", choice))];
    fakeDeck.reset({ profile });
    await show({ paired: true });
    await click(board("Steuern"));
    expect(JSON.parse(tile("shortcuts").querySelector<HTMLElement>("[data-picture]")!.dataset.config!)).toEqual(choice);
    await click(tile("shortcuts"));
    await click(board("Mehr"));
    expect(JSON.parse(tile("custom").querySelector<HTMLElement>("[data-picture]")!.dataset.config!)).toHaveProperty("custom");
    await click(tile("custom"));
    await click(board("Mein PC"));
    await click(tile("shortcuts"));
    expect(calls.add.mock.calls.map(([{ kind, config }]) => [kind, config])).toEqual([["shortcuts", { shortcutIds: [] }], ["custom", {}], ["shortcuts", choice]]);
  });
  it("comes as before on a typical phone nobody has paired: there its shortcuts cannot be chosen", async () => {
    await show();
    await click(board("Steuern"));
    await click(tile("shortcuts"));
    expect(calls.add.mock.calls[0]![0].config).toBeUndefined();
  });
});

describe("a widget", () => {
  it("is a picture with its name; a tap adds it in the chosen size, a pull picks it up", async () => {
    await show({ preset: "large" });
    const clock = tile("clock");
    expect(clock.querySelector('[data-picture="clock"]')).not.toBeNull();
    expect([nameOf(clock), clock.querySelector(".shelf-tile-name")!.textContent]).toEqual(["Uhr & Datum hinzufügen", "Uhr & Datum"]);
    await click(clock);
    expect(calls.add).toHaveBeenCalledExactlyOnceWith({ kind: "clock", config: undefined, preset: "large" });
    await act(async () => { clock.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
    expect(calls.lift).toHaveBeenCalledTimes(1);
    const [, widget, picture] = calls.lift.mock.calls[0];
    expect(widget).toEqual({ kind: "clock", config: undefined, preset: "large" });
    expect(picture.className).toBe("shelf-tile-picture");
  });

  it("is shown and added the way the person has set one up already", async () => {
    const notes: WidgetConfig = { notes: [{ id: "n", title: "Einkauf", text: "Brot" }] };
    const profile = defaultProfile();
    profile.layouts.standard = [page("start", made("notes", "pc-notes", notes))];
    fakeDeck.reset({ profile });
    await show();
    expect(tile("notes").querySelector("[data-config]")!.getAttribute("data-config")).toBe(JSON.stringify(notes));
    await click(tile("notes"));
    expect(calls.add).toHaveBeenLastCalledWith({ kind: "notes", config: notes, preset: "medium" });
    // What the PC does not show itself is not taken from there.
    await show({ withPc: false });
    expect(tile("notes").querySelector("[data-config]")!.getAttribute("data-config")).toBe("null");
  });

  it("has a tick with a tooltip when it is on the page shown or on another one", async () => {
    await show({ pages: [page("one", made("clock", "a")), page("two", made("weather", "b"))] });
    const tick = (kind: WidgetKind) => tile(kind).querySelector(".shelf-tile-tick")?.getAttribute("title");
    expect([tick("clock"), tick("weather"), tick("calendar")]).toEqual(["Schon auf dieser Seite", "Schon auf einer anderen Seite", undefined]);
    expect(nameOf(tile("clock"))).toBe("Uhr & Datum hinzufügen. Schon auf dieser Seite");
  });

  it("says when the page shown has no room for it, and a tap still adds it", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, haStatus: "Verbunden" } });
    await show({ full: ["calendar"] });
    expect(tile("calendar").querySelector("small")!.textContent).toBe("nächste Seite");
    // As large as it fits on one line there (shelfItems.ts).
    expect(parseFloat(tile("calendar").querySelector("small")!.style.fontSize)).toBeGreaterThanOrEqual(12);
    expect(declared(".shelf-tile-name > small", "white-space")).toEqual(["nowrap"]);
    expect(nameOf(tile("calendar"))).toBe("Kalender hinzufügen. Kommt auf eine andere Seite");
    expect(tile("clock").querySelector("small")).toBeNull();
    await click(tile("calendar"));
    expect(calls.add).toHaveBeenCalledTimes(1);
  });
});

describe("what has to be set up first", () => {
  const sign = (kind: WidgetKind) => tile(kind).querySelector("[data-needs]")?.getAttribute("title");

  it("has a small sign that says why, in the name too, as long as that is so", async () => {
    await show({ pages: [page("one", made("calendar", "a"))] });
    expect([sign("weather"), sign("calendar"), sign("clock")]).toEqual(["Noch kein Wetterstandort eingerichtet.", "Home Assistant ist nicht verbunden.", undefined]);
    expect(nameOf(tile("calendar"))).toBe("Kalender hinzufügen. Schon auf dieser Seite. Home Assistant ist nicht verbunden.");
    // No second text on the tile, and the signs beside each other on the corner of its picture.
    expect(tile("calendar").querySelector(".shelf-tile-name")!.textContent).toBe("Kalender");
    expect([...tile("calendar").querySelector(".shelf-tile-card > .shelf-tile-signs")!.children].map((e) => e.getAttribute("title"))).toEqual(["Home Assistant ist nicht verbunden.", "Schon auf dieser Seite"]);
    await act(async () => { fakeDeck.actions.patchSnapshot({ haStatus: "Verbunden" }); });
    expect([sign("calendar"), nameOf(tile("calendar"))]).toEqual([undefined, "Kalender hinzufügen. Schon auf dieser Seite"]);
    await act(async () => { fakeDeck.actions.update((p) => { p.settings.weather.enabled = true; }); });
    expect(sign("weather")).toBeUndefined();
  });

  it("says it in English", async () => {
    setLanguage("en");
    await show();
    expect([sign("weather"), sign("calendar")]).toEqual(["No weather location set up yet.", "Home Assistant is not connected."]);
  });
});

describe("a template of the widget builder", () => {
  const open = async (...names: string[]) => {
    const profile = defaultProfile();
    profile.settings.widgetTemplates = names.map((name, i) => ({ id: `t${i}`, name, custom: sampleCustom() }));
    fakeDeck.reset({ profile });
    await show({ pages: [page("one", made("custom", "a", { title: "Klima", custom: sampleCustom() }))] });
    await click(board("Mehr"));
  };
  const templates = () => fakeDeck.profile.settings.widgetTemplates!.map(({ name }) => name);
  const shown = () => tiles().map((e) => e.querySelector(".shelf-tile-name")!.textContent!).filter((name) => ["Klima", "Zimmer", "Werte"].includes(name));

  it("can be deleted there; Rückgängig puts it back in its place, and nothing is added", async () => {
    await open("Klima", "Zimmer", "Werte");
    // Only the person's own templates have a menu.
    expect(allByRole("button").filter((e) => e.classList.contains("shelf-more")).map(nameOf).sort()).toEqual(["Weitere Aktionen für „Klima“", "Weitere Aktionen für „Werte“", "Weitere Aktionen für „Zimmer“"]);
    const own = tiles().findIndex((e) => e.textContent === "Klima"), next = tiles()[own + 1], dots = getByRole("button", "Weitere Aktionen für „Klima“");
    expect(dots.previousElementSibling).toBe(tiles()[own]);
    await focus(dots);
    await click(dots);
    const menu = getByRole("dialog", "Weitere Aktionen für „Klima“"), remove = getByRole("button", "Vorlage löschen", menu);
    expect([dots.getAttribute("aria-expanded"), document.activeElement]).toEqual(["true", remove]);
    // Escape leaves everything as it was, with the focus on the dots.
    await key(remove, "Escape");
    expect([queryByRole("dialog"), document.activeElement, templates()]).toEqual([null, dots, ["Klima", "Zimmer", "Werte"]]);
    await click(dots);
    await click(getByRole("button", "Vorlage löschen"));
    expect([templates(), shown().sort(), queryByRole("dialog")]).toEqual([["Zimmer", "Werte"], ["Werte", "Zimmer"], null]);
    // The keyboard goes on at the next tile.
    expect(document.activeElement).toBe(next);
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect([text, action!.label]).toEqual(["Vorlage „Klima“ gelöscht.", "Rückgängig"]);
    await act(async () => { action!.run(); });
    expect([templates(), shown().sort()]).toEqual([["Klima", "Zimmer", "Werte"], ["Klima", "Werte", "Zimmer"]]);
    expect(calls.add).not.toHaveBeenCalled();
    expect(calls.lift).not.toHaveBeenCalled();
  });

  it("found by the search alone leaves the focus in the search once it is deleted", async () => {
    await open("Zimmer im Dach");
    await type(field(), "Zimmer im Dach");
    expect(tiles()).toHaveLength(1);
    await click(getByRole("button", "Weitere Aktionen für „Zimmer im Dach“"));
    await click(getByRole("button", "Vorlage löschen"));
    expect([tiles(), document.activeElement]).toEqual([[], field()]);
  });

  it("has the same menu in English", async () => {
    setLanguage("en");
    await open("Klima").catch(() => undefined);
    await click(board("More"));
    await click(getByRole("button", "More actions for “Klima”"));
    expect(getByRole("dialog").textContent).toBe("KlimaDelete templateCards you already have stay.");
  });
});

describe("the sizes", () => {
  it("are one group for everything on the shelf", async () => {
    await show();
    const group = getByRole("radiogroup", "Größe der Widgets"), all = allByRole("radio", group);
    expect(all.map(nameOf)).toEqual(["Klein", "Mittel", "Groß"]);
    expect(all.map((button) => button.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    await click(all[2]);
    expect(calls.setPreset).toHaveBeenLastCalledWith("large");
    // Every tile has another size then, none is gone.
    const before = tiles().map((e) => e.style.height), names = tiles().map(nameOf).sort();
    await show({ preset: "large" });
    expect(tiles().map(nameOf).sort()).toEqual(names);
    expect(tiles().map((e) => e.style.height)).not.toEqual(before);
  });
});

describe("the search", () => {
  it("looks through all boards, also for the words people use, says how much it found and ends with a board", async () => {
    await show();
    expect(nameOf(field()) || field().placeholder).toBe("Widget suchen");
    await type(field(), "RAM");
    expect(tiles().map((e) => e.dataset.kind)).toContain("sensors");
    expect(said()).toMatch(/^\d+ gefunden$/);
    expect(boards().filter((button) => button.getAttribute("aria-checked") === "true")).toEqual([]);
    await click(board("Steuern"));
    expect(field().value).toBe("");
    expect(said()).toBe("Steuern");
  });

  it("says whole what it is for, in one word where the chosen text size leaves no more room", async () => {
    const hint = async (width: number, fontScale: number) => {
      cleanup();
      const profile = defaultProfile();
      profile.settings.fontScale = fontScale;
      fakeDeck.reset({ profile });
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
      await show();
      return [document.querySelector(`label[for="${field().id}"]`)!.textContent, field().placeholder];
    };
    expect([await hint(175, 1), await hint(145, 1.4), await hint(250, 1.4)]).toEqual([["Widget suchen", "Widget suchen"], ["Widget suchen", "Suchen"], ["Widget suchen", "Widget suchen"]]);
    setLanguage("en");
    expect([await hint(175, 1), await hint(145, 1.4), await hint(250, 1.4)]).toEqual([["Search widgets", "Search widgets"], ["Search widgets", "Search"], ["Search widgets", "Search widgets"]]);
  });

  it("helps when nothing is found", async () => {
    await show();
    await type(field(), "xyzxyz");
    expect(tiles()).toEqual([]);
    expect(said()).toBe("Nichts gefunden");
    await click(getByRole("button", "Suche leeren"));
    expect(tiles().length).toBeGreaterThan(5);
  });

  it("finds a widget of the PC by its own name, and it once", async () => {
    const profile = defaultProfile();
    profile.layouts.standard = [page("start", made("clock", "a", { title: "Büro in Lissabon" }), made("weather", "b"))];
    fakeDeck.reset({ profile });
    await show();
    await type(field(), "Lissabon");
    expect(tiles().map((e) => e.querySelector(".shelf-tile-name")!.textContent)).toEqual(["Büro in Lissabon"]);
    await type(field(), "Wetter");
    expect(tiles().filter((e) => e.dataset.kind === "weather")).toHaveLength(1);
  });
});

describe("the widgets of the PC", () => {
  const layout = { id: "l", name: "Handy", form: "phone", mode: "custom", pages: [], hidden: [], seenPanelWidgets: ["a"] } as unknown as DeviceLayout;
  const withPages = () => {
    const profile = defaultProfile();
    profile.layouts.standard = [page("start", made("clock", "a"), made("weather", "b", { title: "Zuhause" }))];
    fakeDeck.reset({ profile });
  };

  it("stand on their own board, what is new for this device first; looking at it once is enough", async () => {
    withPages();
    await show({ layout });
    expect(board("Mein PC").dataset.news).toBe("true");
    await click(board("Mein PC"));
    expect(allByRole("heading").filter((e) => e.tagName === "H3").map((e) => e.textContent)).toEqual(["Neu vom PC", "Auf deinem PC"]);
    expect(tiles().map((e) => e.querySelector(".shelf-tile-name")!.textContent)).toEqual(["Zuhause", "Uhr & Datum"]);
    calls.editLayout.mockClear();
    await click(getByRole("button", "Alle gesehen"));
    const [id, change, options] = calls.editLayout.mock.calls[0] as [string, (l: DeviceLayout) => void, object], next = structuredClone(layout);
    change(next);
    expect([id, options, next.seenPanelWidgets]).toEqual(["l", { history: false }, ["a", "b"]]);
    await show({ layout: next });
    expect(board("Mein PC").dataset.news).toBeUndefined();
    expect(queryByRole("button", "Alle gesehen")).toBeNull();
  });

  it("are no longer new once one of them lies on the device, however it got there", async () => {
    withPages();
    await show({ layout, pages: [page("one", made("weather", "copy", { title: "Zuhause" }))] });
    const next = structuredClone(layout);
    (calls.editLayout.mock.calls[0][1] as (l: DeviceLayout) => void)(next);
    expect(next.seenPanelWidgets).toEqual(["a", "b"]);
  });

  it("say so when there is none", async () => {
    const profile = defaultProfile();
    profile.layouts.standard = [page("start")];
    fakeDeck.reset({ profile });
    await show();
    await click(board("Mein PC"));
    expect(document.querySelector(".shelf-none")!.textContent).toBe("Auf den Start-Seiten deines PCs liegt noch kein Widget.");
  });
});
