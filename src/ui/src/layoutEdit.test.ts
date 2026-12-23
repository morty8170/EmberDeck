// Edge cases of the layout editor that used to be testable only with the host: the coarse raster after presets, the
// change check of GridStack layouts, dense portrait pages, keyboard placement, the library's free area and loading
// profiles with broken layouts.
import { describe, expect, it, vi } from "vitest";
import { GridStackEngine } from "gridstack/dist/gridstack-engine.js";
import { commit, defaultProfile, loadRepairedProfile, newWidget, repairProfile, restartHistory, undo, validateProfile } from "./profile";
import { applyPreset, presetById, presets } from "./onboarding/presets";
import {
  addToPage, cellsOf, discardSession, fitsCoarse, hasOwnContent, invalidNodes, largestFree, notCoarse, placeWidget,
  sessionChanged, straightenForCoarse, swapPartner, swapPlaces,
} from "./layoutEdit";
import { panelTarget } from "./layoutTarget";
import { portraitLayout } from "./portrait";
import { pushNeighbours, type PushEngine } from "./gridPush";
import type { Profile, Widget, WidgetKind } from "./types";

const copy = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;
const at = (kind: WidgetKind, x: number, y: number, w: number, h: number, id = `${kind}-${x}-${y}`): Widget => ({ ...newWidget(kind, x, y), id, w, h });
const overlapFree = (widgets: Widget[]) => widgets.every((a, i) => widgets.slice(i + 1).every((b) =>
  !(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y)));
const coarse = { portrait: false, columns: 6 } as const;
const fine = { portrait: false, columns: 12 } as const;
const tall = { portrait: true, columns: 12 } as const;

describe("coarse raster and presets", () => {
  it("a preset with half coarse cells switches a 6-column profile to 12 columns", () => {
    const base = defaultProfile();
    base.settings.columns = 6;
    const balanced = applyPreset(base, presetById("balanced")!, new Set(), "replace");
    expect(notCoarse(balanced.layouts.standard).length).toBeGreaterThan(0);
    expect(balanced.settings.columns).toBe(12);
    // A preset that fits the coarse raster keeps it.
    expect(applyPreset(base, presetById("blank")!, new Set(), "replace").settings.columns).toBe(6);
    for (const preset of presets) {
      const next = applyPreset(base, preset, new Set(), "replace");
      expect(next.settings.columns === 6 ? notCoarse(next.layouts.standard) : [], preset.id).toEqual([]);
    }
  });
  it("loading, import and profile slots get the fine raster for half coarse cells instead of a crooked page", () => {
    const p = defaultProfile();
    p.settings.columns = 6;
    p.layouts.standard[0].widgets = [at("clock", 1, 0, 3, 3)];
    expect(validateProfile(copy(p)).settings.columns).toBe(12);
    const { profile, repairs } = repairProfile(copy(p));
    expect(profile.settings.columns).toBe(12);
    expect(repairs).toContain("setting:columns");
    // Only Start counts: the old layouts of the fixed views are never shown in the raster.
    const q = defaultProfile();
    q.settings.columns = 6;
    q.layouts.standard[0].widgets = [];
    q.layouts.gaming[0].widgets = [at("clock", 1, 0, 3, 3)];
    expect(validateProfile(copy(q)).settings.columns).toBe(6);
  });
  it("straightens a page for the coarse raster without overlaps and above the smallest sizes", () => {
    const widgets = [at("clock", 0, 0, 3, 3), at("weather", 3, 0, 3, 3), at("media", 6, 0, 3, 3), at("shortcuts", 9, 0, 3, 3), at("volume", 0, 3, 2, 2)];
    const straight = straightenForCoarse(widgets)!;
    expect(straight.every(fitsCoarse)).toBe(true);
    expect(overlapFree(straight)).toBe(true);
    expect(straight.every((w) => w.x + w.w <= 12 && w.w >= 2)).toBe(true);
    expect(straight.find((w) => w.kind === "volume")).toEqual(widgets[4]); // already even: unchanged
    expect(straight.map((w) => w.id)).toEqual(widgets.map((w) => w.id)); // order kept
  });
  it("gives up instead of overlapping when a full page cannot be straightened", () => {
    const full = Array.from({ length: 4 }, (_, i) => at("media", i * 3, 0, 3, 6, `m${i}`));
    expect(straightenForCoarse(full)).toBeNull();
  });
});

describe("change check of GridStack layouts", () => {
  const widgets = [at("clock", 0, 0, 4, 3, "a"), at("media", 4, 0, 4, 3, "b")];
  it("refuses half cells, places past the edge and sizes below the minimum", () => {
    const check = (a: object, b: object = { x: 4, y: 0, w: 4, h: 3 }, cols = 12, scale = 1) =>
      invalidNodes(widgets, new Map([["a", a], ["b", b]]), cols, 6, scale);
    expect(check({ x: 0, y: 0, w: 4, h: 3 })).toEqual([]);
    expect(check({ x: 1.5, y: 0, w: 1.5, h: 3 }, { x: 0, y: 3, w: 2, h: 3 }, 6, 2)).toEqual(["a"]);
    expect(check({ x: 10, y: 0, w: 4, h: 3 })).toEqual(["a"]);
    expect(check({ x: 0, y: 4, w: 4, h: 3 })).toEqual(["a"]);
    expect(check({ x: 0, y: 0, w: 4, h: 1 })).toEqual(["a"]); // clock needs 2 rows
    expect(check({ x: 0, y: 0, w: 1, h: 3 }, { x: 2, y: 0, w: 1, h: 3 }, 6, 2)).toEqual(["b"]); // media: 3 → 2 coarse
  });
  it("GridStack keeps half cells it is given, which is why presets must not produce them", () => {
    const engine = new GridStackEngine({ column: 6, maxRow: 6 });
    engine.addNode({ id: "x", x: 1.5, y: 0, w: 1.5, h: 3 });
    expect(engine.nodes[0].x).toBe(1.5);
  });
});

describe("GridStack engine guard", () => {
  it("still has the internal notify the resize push relies on, and the push moves the neighbour", () => {
    const engine = new GridStackEngine({ column: 12, maxRow: 6 });
    engine.addNode({ id: "a", x: 0, y: 0, w: 4, h: 3 });
    engine.addNode({ id: "b", x: 4, y: 0, w: 4, h: 3 });
    const notify = vi.spyOn(engine as unknown as { _notify: () => void }, "_notify");
    expect(typeof (engine as unknown as PushEngine)._notify).toBe("function");
    pushNeighbours(engine as unknown as PushEngine, [{ id: "b", x: 6 }]);
    expect(engine.nodes.find((n) => n.id === "b")?.x).toBe(6);
    expect(notify).toHaveBeenCalled();
  });
  it("warns instead of failing silently when the engine has no notify", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const moved: unknown[] = [];
    pushNeighbours({ nodes: [{ id: "b" }], moveNode: (node, options) => moved.push([node, options]) }, [{ id: "b", x: 6 }]);
    expect(moved).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("_notify"));
    warn.mockRestore();
  });
});

describe("dense portrait pages", () => {
  it("shows all 18 small tiles that fill the landscape page", () => {
    const kinds: WidgetKind[] = ["volume", "micmute", "dnd"];
    const tiles = Array.from({ length: 18 }, (_, i) => at(kinds[i % 3], (i % 6) * 2, Math.floor(i / 6) * 2, 2, 2, `t${i}`));
    const places = portraitLayout(tiles);
    expect(places.size).toBe(18);
    expect(overlapFree([...places.values()].map((p, i) => ({ ...tiles[i], ...p })))).toBe(true);
  });
  it("shows all 12 clocks of 2 × 3", () => {
    const clocks = Array.from({ length: 12 }, (_, i) => at("clock", (i % 6) * 2, Math.floor(i / 6) * 3, 2, 3, `c${i}`));
    expect(portraitLayout(clocks).size).toBe(12);
  });
  it("keeps the half and full widths on pages that fit", () => {
    const places = portraitLayout(defaultProfile().layouts.standard[0].widgets);
    expect([...places.values()].every((p) => p.w === 3 || p.w === 6)).toBe(true);
  });
});

describe("placing a widget with the keyboard", () => {
  const page = [at("clock", 0, 0, 4, 3, "a"), at("media", 4, 0, 4, 3, "b")];
  it("moves and resizes in the fine raster, refuses taken room, the edge and too small sizes", () => {
    const moved = placeWidget(page, "a", { x: 0, y: 3, w: 4, h: 3 }, fine);
    expect("widgets" in moved && moved.widgets.find((w) => w.id === "a")).toMatchObject({ x: 0, y: 3, w: 4, h: 3 });
    expect(placeWidget(page, "a", { x: 2, y: 0, w: 4, h: 3 }, fine)).toEqual({ error: "taken" });
    expect(placeWidget(page, "a", { x: 10, y: 0, w: 4, h: 3 }, fine)).toEqual({ error: "edge" });
    expect(placeWidget(page, "a", { x: 0, y: 0, w: 1, h: 3 }, fine)).toEqual({ error: "min" });
  });
  it("works in cells of the coarse raster and leaves the landscape layout alone in portrait", () => {
    expect(cellsOf(page, "b", coarse)).toEqual({ x: 2, y: 0, w: 2, h: 3 });
    const wider = placeWidget(page, "b", { x: 2, y: 0, w: 3, h: 3 }, coarse);
    expect("widgets" in wider && wider.widgets.find((w) => w.id === "b")).toMatchObject({ x: 4, w: 6 });
    const before = cellsOf(page, "b", tall)!;
    const down = placeWidget(page, "a", { x: 0, y: 6, w: 3, h: 3 }, tall);
    if (!("widgets" in down)) throw new Error("refused");
    expect(down.widgets.map(({ x, y, w, h }) => ({ x, y, w, h }))).toEqual(page.map(({ x, y, w, h }) => ({ x, y, w, h })));
    expect(down.widgets.find((w) => w.id === "a")?.portrait).toEqual({ x: 0, y: 6, w: 3, h: 3 });
    expect(down.widgets.find((w) => w.id === "b")?.portrait).toEqual(before); // the other widget stays put
  });
});

describe("changing places without dragging", () => {
  const page = [at("clock", 0, 0, 4, 3, "a"), at("media", 4, 0, 8, 3, "b"), at("controls", 0, 3, 6, 3, "c"), at("shortcuts", 6, 3, 6, 3, "d")];
  const places = (widgets: Widget[] | null) => widgets?.map(({ id, x, y, w, h }) => [id, x, y, w, h].join(" "));
  it("finds the one widget in the way and swaps places and sizes, in every raster", () => {
    expect(swapPartner(page, "a", { x: 1, y: 0, w: 4, h: 3 }, fine)?.id).toBe("b");
    for (const raster of [fine, coarse]) expect(places(swapPlaces(page, "a", "b", raster))).toEqual(["a 4 0 8 3", "b 0 0 4 3", "c 0 3 6 3", "d 6 3 6 3"]);
    expect(swapPlaces(swapPlaces(page, "a", "b", fine)!, "a", "b", fine)).toEqual(page);
    const upright = swapPlaces(page, "a", "c", tall)!, [before, after] = [page, upright].map((widgets) => portraitLayout(widgets));
    expect(places(upright)).toEqual(places(page));
    expect([after.get("a"), after.get("c"), after.get("b"), after.get("d")]).toEqual([before.get("c"), before.get("a"), before.get("b"), before.get("d")]);
  });
  it("offers nothing with two widgets in the way, none, or one that would get too small", () => {
    expect(swapPartner(page, "a", { x: 0, y: 1, w: 5, h: 3 }, fine)).toBeNull();
    expect(swapPartner(page, "a", { x: 0, y: 0, w: 4, h: 3 }, fine)).toBeNull();
    // The controls need three columns, the clock has two.
    const narrow = [at("clock", 0, 0, 2, 3, "a"), at("controls", 2, 0, 6, 3, "c")];
    expect(swapPartner(narrow, "a", { x: 1, y: 0, w: 2, h: 3 }, fine)).toBeNull();
    expect(swapPlaces(narrow, "a", "c", fine)).toBeNull();
    expect(swapPlaces(narrow, "a", "a", fine)).toBeNull();
    expect(swapPlaces(narrow, "a", "gone", fine)).toBeNull();
  });
});

describe("free area in the widget library", () => {
  it("names the area in cells of the raster shown", () => {
    const page = [at("clock", 0, 0, 8, 6)];
    expect(largestFree(page, fine)).toEqual({ w: 4, h: 6 });
    expect(largestFree(page, coarse)).toEqual({ w: 2, h: 6 });
  });
  it("says there is no room when less than the smallest widget is free", () => {
    const almostFull = [at("clock", 0, 0, 11, 6), at("volume", 11, 0, 1, 6)];
    expect(largestFree([at("clock", 0, 0, 11, 6)], fine)).toBeNull(); // 1 × 6 left
    expect(largestFree(almostFull, fine)).toBeNull();
  });
  it("counts the portrait places in portrait and never moves widgets that are shown when adding", () => {
    const page = [at("clock", 0, 0, 4, 3, "a"), at("media", 4, 0, 4, 3, "b"), at("shortcuts", 8, 0, 4, 3, "c")];
    const before = portraitLayout(page);
    const added = addToPage(page, newWidget("timer"), tall, 1);
    if (!added) throw new Error("did not fit");
    const after = portraitLayout(added);
    for (const [id, place] of before) expect(after.get(id)).toEqual(place);
    expect(after.size).toBe(page.length + 1);
    // Two wide widgets fill the portrait page but leave two landscape columns: the library puts a new widget on a
    // new page instead of adding one that portrait would hide.
    const wide = [at("clock", 0, 0, 5, 6, "l"), at("media", 5, 0, 5, 6, "r")];
    expect(largestFree(wide, fine)).toEqual({ w: 2, h: 6 });
    expect(largestFree(wide, tall)).toBeNull();
    expect(addToPage(wide, newWidget("volume"), fine, 1)).not.toBeNull();
    expect(addToPage(wide, newWidget("volume"), tall, 1)).toBeNull();
  });
});

describe("removing widgets with own content", () => {
  it("asks only for notes, checklists and builder widgets with something in them", () => {
    const notes = newWidget("notes");
    expect(hasOwnContent(notes)).toBe(false);
    expect(hasOwnContent({ ...notes, config: { notes: [{ id: "n", title: "", text: "Einkauf" }] } })).toBe(true);
    expect(hasOwnContent({ ...newWidget("checklist"), config: { lists: [{ id: "l", title: "Heute", items: [] }] } })).toBe(false);
    expect(hasOwnContent({ ...newWidget("checklist"), config: { lists: [{ id: "l", title: "Heute", items: [{ id: "i", text: "x", done: false }] }] } })).toBe(true);
    expect(hasOwnContent(newWidget("custom"))).toBe(true);
    expect(hasOwnContent(newWidget("clock"))).toBe(false);
  });
});

describe("loading broken layouts", () => {
  it("moves an overlapping widget to free room instead of dropping it", () => {
    const p = defaultProfile();
    p.layouts.standard[0].widgets = [at("clock", 0, 0, 4, 3, "a"), at("weather", 2, 0, 4, 3, "b")];
    expect(() => validateProfile(copy(p))).toThrow("überschneiden");
    const { profile, repairs } = loadRepairedProfile(copy(p));
    expect(profile.layouts.standard[0].widgets.map((w) => w.id).sort()).toEqual(["a", "b"]);
    expect(overlapFree(profile.layouts.standard[0].widgets)).toBe(true);
    expect(repairs).toContain("widget:weather");
  });
  it("puts it on a new page when its page is full, and pulls widgets past the edge back in", () => {
    const p = defaultProfile();
    p.layouts.standard[0].widgets = [at("clock", 0, 0, 12, 6, "a"), at("weather", 0, 0, 4, 3, "b"), at("media", 10, 4, 4, 3, "c")];
    const { profile } = loadRepairedProfile(copy(p));
    const pages = profile.layouts.standard;
    expect(pages.flatMap((page) => page.widgets.map((w) => w.id)).sort()).toEqual(["a", "b", "c"]);
    expect(pages.length).toBe(3);
    for (const page of pages) expect(overlapFree(page.widgets)).toBe(true);
    expect(() => validateProfile(copy(profile))).not.toThrow();
  });
  it("names an unknown widget kind when a strict check meets one", () => {
    const p = defaultProfile();
    p.layouts.standard[0].widgets.push({ id: "future", kind: "hologram" as never, x: 0, y: 0, w: 2, h: 2, config: {} });
    expect(() => validateProfile(copy(p))).toThrow("Unbekannter Widget-Typ");
  });
});

describe("one editing session", () => {
  it("undo starts afresh: an accent changed before editing stays", () => {
    const p = defaultProfile();
    let history = { past: [] as Profile[], present: p, future: [] as Profile[] };
    history = commit(history, { ...copy(p), settings: { ...p.settings, accent: "#123456" } });
    history = restartHistory(history);
    const moved = copy(history.present);
    moved.layouts.standard[0].widgets[0].config.title = "Neu";
    history = commit(history, moved);
    history = undo(undo(history));
    expect(history.present.settings.accent).toBe("#123456");
    expect(history.present.layouts.standard[0].widgets[0].config.title).toBeUndefined();
  });
  it("discarding brings back the Start pages of the session start and keeps everything else", () => {
    const start = defaultProfile();
    const now = copy(start);
    now.layouts.standard[0].widgets.pop();
    now.settings.accent = "#123456";
    expect(sessionChanged(start.layouts.standard, now.layouts.standard)).toBe(true);
    // Through the panel's layout target (layoutTarget.ts), as the editing session does it.
    let back = now;
    discardSession(panelTarget(now, (change) => { back = copy(back); change(back); }, { portrait: false, columns: 12 }, 8), start.layouts.standard);
    expect(back.layouts.standard).toEqual(start.layouts.standard);
    expect(back.settings.accent).toBe("#123456");
    expect(sessionChanged(start.layouts.standard, back.layouts.standard)).toBe(false);
    expect(sessionChanged(null, back.layouts.standard)).toBe(false);
  });
});
