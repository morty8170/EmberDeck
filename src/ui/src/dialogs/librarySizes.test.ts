// The widget library's size chips and placement (librarySizes.ts): Klein/Mittel/Groß from the catalogue in the raster
// shown (coarse 12 and 6 columns, fine 24 columns, portrait), "Passend" where only a smaller size fits, the default
// choice, exact placement or a new page, portrait places that leave the others where they are, and the smallest sizes
// of a phone layout. Pure functions; widgets and pages invented.
import { describe, expect, it } from "vitest";
import { phoneMinSize } from "../deviceLayouts";
import type { Raster } from "../layoutEdit";
import { newWidget, overlaps, widgetCatalog } from "../profile";
import { portraitLayout } from "../portrait";
import type { Widget, WidgetKind } from "../types";
import { cellsOnPage, customSize, defaultSize, fitOppositeForPage, fitsAtAll, newPageWidget, placeNew, sizeOptions, type SizeOption } from "./librarySizes";

const landscape: Raster = { portrait: false, columns: 12 };
const probe = (kind: WidgetKind): Widget => ({ ...newWidget(kind), id: "probe" });
const at = (kind: WidgetKind, id: string, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind), id, x, y, w, h });
const summary = (options: SizeOption[]) => options.map((o) => `${o.id} ${o.cells.w}x${o.cells.h}${o.placed ? "" : " new"}`);

describe("what still fits (the list's marks)", () => {
  it("gives every kind the same answer when kinds of one size share it, and works a size out only once", () => {
    const page: Widget[] = Array.from({ length: 18 }, (_, i) => ({ ...at("dnd", "w" + i, (i % 6) * 4, Math.floor(i / 6) * 3, 4, 3) }));
    for (const form of [undefined, "phone", "tablet"] as const) for (const portrait of [false, true]) for (const widgets of [page.slice(0, 7), page]) {
      const target = { widgets, raster: { portrait, columns: 24 } as Raster, form };
      const known = new Map<string, boolean>();
      const kinds = Object.keys(widgetCatalog) as WidgetKind[];
      for (const kind of kinds) expect(fitsAtAll(probe(kind), target, known), `${form} ${portrait} ${kind}`).toBe(fitsAtAll(probe(kind), target));
      expect(known.size).toBeLessThan(kinds.length * .6);
    }
  });
});

describe("size chips", () => {
  it("offer the smallest, the catalogue's and half again as large on an empty page (12 columns)", () => {
    expect(summary(sizeOptions(probe("clock"), { widgets: [], raster: landscape }))).toEqual(["small 2x2", "medium 4x3", "large 6x5"]);
    // Smallest size = catalogue size: no "Mittel" of the same size.
    expect(summary(sizeOptions(probe("volume"), { widgets: [], raster: landscape }))).toEqual(["small 2x2", "large 3x3"]);
  });

  it("say cells of the 6-column raster (two profile columns each, even widths only)", () => {
    const options = sizeOptions(probe("sensors"), { widgets: [], raster: { portrait: false, columns: 6 } });
    expect(summary(options)).toEqual(["small 2x2", "medium 2x3", "large 3x5"]);
    expect(options.every((o) => o.land.w % 2 === 0)).toBe(true);
  });

  it("use the fine raster's own units (24 × 12, the lower minimum of the clock)", () => {
    const options = sizeOptions(probe("clock"), { widgets: [], raster: { portrait: false, columns: 24 } });
    expect(summary(options)).toEqual(["small 4x3", "medium 8x6", "large 12x9"]);
    expect(options.map((o) => o.land)).toEqual([{ w: 4, h: 3 }, { w: 8, h: 6 }, { w: 12, h: 9 }]);
  });

  it("follow the portrait raster: half or full width, the widget's rows", () => {
    const options = sizeOptions(probe("clock"), { widgets: [], raster: { portrait: true, columns: 12 } });
    expect(summary(options)).toEqual(["small 2x2", "medium 3x3", "large 6x5"]);
    // The landscape size stored with it stays the catalogue's ladder (the page is not shown in landscape now).
    expect(options.map((o) => o.land)).toEqual([{ w: 2, h: 2 }, { w: 4, h: 3 }, { w: 6, h: 5 }]);
  });

  it("add \"Passend\" where only a smaller size fits, and choose it at first", () => {
    const widgets = [at("notes", "n", 0, 0, 12, 4)];
    const options = sizeOptions(probe("clock"), { widgets, raster: landscape });
    expect(summary(options)).toEqual(["small 2x2", "fit 4x2", "medium 4x3 new", "large 6x5 new"]);
    expect(defaultSize(options).id).toBe("fit");
    // "Groß" takes the room the page has, up to half again as large.
    expect(summary(sizeOptions(probe("network"), { widgets, raster: landscape })).at(-1)).toBe("large 6x2");
  });

  it("choose \"Mittel\" where it fits, and \"Mittel\" on a new page where nothing fits", () => {
    expect(defaultSize(sizeOptions(probe("clock"), { widgets: [], raster: landscape })).id).toBe("medium");
    const full = sizeOptions(probe("clock"), { widgets: [at("notes", "n", 0, 0, 12, 6)], raster: landscape });
    expect(full.every((o) => !o.placed)).toBe(true);
    expect(defaultSize(full).id).toBe("medium");
  });

  it("keep the smallest sizes of a phone layout (its target grows smaller widgets anyway)", () => {
    const options = sizeOptions(probe("clock"), { widgets: [], raster: { portrait: true, columns: 12 }, form: "phone" });
    const land = phoneMinSize("clock", "phone", false, false), upright = phoneMinSize("clock", "phone", true, false);
    for (const option of options) {
      expect(option.land.w >= land.w && option.land.h >= land.h, option.id).toBe(true);
      expect(option.portrait!.w >= upright.w && option.portrait!.h >= upright.h, option.id).toBe(true);
    }
  });
});

describe("placing a new widget", () => {
  it("puts the chosen size exactly where it is free, or nowhere (then a new page)", () => {
    const widgets = [at("clock", "c", 0, 0, 4, 3)];
    const placed = placeNew(widgets, probe("weather"), { land: { w: 8, h: 3 } }, { widgets, raster: landscape })!;
    expect(placed.at(-1)).toMatchObject({ id: "probe", x: 4, y: 0, w: 8, h: 3 });
    expect(placeNew(widgets, probe("weather"), { land: { w: 12, h: 6 } }, { widgets, raster: landscape })).toBeNull();
    expect(newPageWidget(probe("weather"), { land: { w: 12, h: 6 } }, { raster: landscape })).toMatchObject({ x: 0, y: 0, w: 12, h: 6 });
    expect(fitsAtAll(probe("weather"), { widgets, raster: landscape })).toBe(true);
    expect(fitsAtAll(probe("weather"), { widgets: [at("notes", "n", 0, 0, 12, 6)], raster: landscape })).toBe(false);
  });

  it.each([[12, false], [12, true], [24, false], [24, true]] as const)("takes 36 of the smallest on a page; the 37th goes onto a new one (%i columns, upright %s)", (columns, portrait) => {
    const f = columns / 12, raster: Raster = { portrait, columns };
    const place = (i: number, across: number) => ({ x: i % across * 2 * f, y: Math.floor(i / across) * f, w: 2 * f, h: f });
    const widgets = Array.from({ length: 36 }, (_, i): Widget => ({ ...newWidget("batteries"), id: "w" + i, ...place(i, 6), portrait: place(i, 3) }));
    const small = { land: { w: 2 * f, h: f }, portrait: { w: 2 * f, h: f } };
    const last = placeNew(widgets.slice(0, 35), probe("batteries"), small, { widgets: widgets.slice(0, 35), raster })!;
    expect(last.at(-1)).toMatchObject(portrait ? { id: "probe", ...place(35, 6), portrait: place(35, 3) } : { id: "probe", ...place(35, 6) });
    expect([placeNew(widgets, probe("batteries"), small, { widgets, raster }), fitsAtAll(probe("batteries"), { widgets, raster })]).toEqual([null, false]);
  });

  it("in portrait keeps the places shown and gives the new widget its own portrait place", () => {
    const portrait: Raster = { portrait: true, columns: 12 };
    const widgets = [at("clock", "c", 0, 0, 4, 3), at("timer", "t", 4, 0, 4, 3)];
    const before = portraitLayout(widgets);
    const options = sizeOptions(probe("network"), { widgets, raster: portrait });
    const medium = options.find((o) => o.id === "medium")!;
    expect(medium.portrait).toEqual({ w: 3, h: 2 });
    const placed = medium.placed!;
    for (const id of ["c", "t"]) expect(placed.find((w) => w.id === id)!.portrait).toEqual(before.get(id));
    const added = placed.find((w) => w.id === "probe")!;
    expect(added.portrait).toEqual({ x: 0, y: 3, w: 3, h: 2 });
    // Its landscape place is free as well.
    expect(widgets.some((w) => overlaps(w, added))).toBe(false);
    expect(newPageWidget(probe("network"), medium, { raster: portrait }).portrait).toEqual({ x: 0, y: 0, w: 3, h: 2 });
  });

  it("maps a page in cells of the raster shown (the 6-column raster halves the columns)", () => {
    const widgets = [at("clock", "c", 0, 0, 4, 3), at("timer", "t", 4, 0, 8, 3)];
    expect(cellsOnPage(widgets, { portrait: false, columns: 6 }).map(({ x, y, w, h }) => [x, y, w, h])).toEqual([[0, 0, 2, 3], [2, 0, 4, 3]]);
  });
});


describe("custom widget sizes and portrait space", () => {
  it("uses the displayed columns, clamps at the minimum and honors the fine raster", () => {
    const clock = probe("clock");
    const coarse = { widgets: [], raster: { columns: 6 as const, portrait: false } };
    expect(customSize(clock, coarse, sizeOptions(clock, coarse), { w: 5, h: 1 }).placed?.[0]).toMatchObject({ w: 10, h: 2 });
    const fine = { widgets: [], raster: { columns: 24 as const, portrait: false } };
    expect(customSize(clock, fine, sizeOptions(clock, fine), { w: 17, h: 11 }).placed?.[0]).toMatchObject({ w: 17, h: 11 });
  });
  it("can add a card in portrait even when its hidden landscape counterpart needs arranging", () => {
    const widgets = [{ ...at("clock", "a", 0, 0, 12, 6), portrait: { x: 0, y: 0, w: 6, h: 5 } }];
    const original = structuredClone(widgets);
    const target = { widgets, raster: { ...landscape, portrait: true }, form: "phone" as const };
    const next = probe("clock");
    const free = customSize(next, target, sizeOptions(next, target), { w: 5, h: 4 });
    expect(free.placed).toBeNull();
    const fit = fitOppositeForPage(next, target, free)!;
    expect(fit[0].portrait).toEqual(widgets[0].portrait);
    expect(fit[1].portrait).toEqual({ x: 0, y: 5, w: 5, h: 4 });
    expect(overlaps(fit[0], fit[1])).toBe(false);
    expect(fit[1].w).toBeGreaterThanOrEqual(phoneMinSize("clock", "phone", false, false).w);
    expect(widgets).toEqual(original);
    expect(fitOppositeForPage(next, target, { ...free, portrait: { w: 5, h: 8 } })).toBeNull();
  });
});

describe("device catalogue, paired sizes", () => {
  for (const form of ["phone", "tablet"] as const) for (const columns of [6, 12, 24] as const) for (const portrait of [true, false]) {
    it(`offers every fitting widget in place when only the hidden ${form} grid is full (${columns}, upright ${portrait})`, () => {
      const factor = columns === 24 ? 2 : 1;
      const existing = { ...at("oled", "old", 0, 0, (portrait ? 12 : 2) * factor, (portrait ? 6 : 2) * factor),
        portrait: { x: 0, y: 0, w: (portrait ? 2 : 6) * factor, h: (portrait ? 2 : 12) * factor } };
      const target = { widgets: [existing], raster: { columns, portrait }, form };
      const before = structuredClone(target);
      const kinds = Object.keys(widgetCatalog) as WidgetKind[];
      expect(kinds).toHaveLength(34);
      for (const kind of kinds) {
        const next = probe(kind);
        const options = sizeOptions(next, target);
        const selected = defaultSize(options);
        expect(fitsAtAll(next, target), kind).toBe(true);
        expect(selected.placed, kind).toBeNull();
        const moved = selected.rearranged!;
        expect(moved?.map((w) => w.id), kind).toEqual(["old", "probe"]);
        expect(cellsOnPage(moved, target.raster)[0], kind).toEqual(cellsOnPage([existing], target.raster)[0]);
        expect(cellsOnPage(moved, target.raster)[1], kind).toMatchObject(selected.cells);
        for (const upright of [true, false]) {
          const [old, added] = moved.map((card) => upright ? card.portrait! : card);
          const min = phoneMinSize(kind, form, upright, columns === 24);
          expect(overlaps(old, added), kind).toBe(false);
          expect(added.w, kind).toBeGreaterThanOrEqual(min.w);
          expect(added.h, kind).toBeGreaterThanOrEqual(min.h);
          for (const box of [old, added]) {
            expect(box.x + box.w, kind).toBeLessThanOrEqual((upright ? 6 : 12) * factor);
            expect(box.y + box.h, kind).toBeLessThanOrEqual((upright ? 12 : 6) * factor);
            if (!upright && columns === 6) expect([box.x % 2, box.w % 2], kind).toEqual([0, 0]);
          }
        }
      }
      expect(target).toEqual(before);
    });
  }

  it.each(["audiodevices", "agents"] as const)("uses the 12 × 11 upright gap for %s on a dense phone page", (kind) => {
    const target = { form: "phone" as const, raster: { columns: 24 as const, portrait: true }, widgets: [
      { ...at("batteries", "a", 0, 0, 12, 12), portrait: { x: 0, y: 0, w: 12, h: 4 } },
      { ...at("storage", "d", 12, 0, 12, 12), portrait: { x: 0, y: 4, w: 12, h: 9 } },
    ] };
    const pick = defaultSize(sizeOptions(probe(kind), target));
    const cards = pick.rearranged!;
    expect(cards.at(-1)!.portrait).toMatchObject({ y: 13, w: 12 });
    expect(cards.reduce((sum, w) => sum + w.w * w.h, 0)).toBeGreaterThanOrEqual(180);
    expect(cards.map((w) => w.portrait).slice(0, 2)).toEqual(target.widgets.map((w) => w.portrait));
  });

  it("uses a comparable area when a full page is sized manually in either orientation", () => {
    for (const portrait of [true, false]) {
      const target = { widgets: [], form: "phone" as const, raster: { ...landscape, portrait } };
      const card = probe("storage");
      const chosen = customSize(card, target, sizeOptions(card, target), portrait ? { w: 6, h: 12 } : { w: 12, h: 6 });
      expect(chosen.placed?.[0]).toMatchObject({ w: 12, h: 6, portrait: { w: 6, h: 12 } });
    }
  });

  for (const form of ["phone", "tablet"] as const) for (const columns of [6, 12, 24] as const) for (const portrait of [true, false]) {
    it(`keeps every ${form} choice usable in both orientations (${columns}, upright ${portrait})`, () => {
      const raster = { portrait, columns };
      const target = { widgets: [], raster, form };
      const factor = columns === 24 ? 2 : 1;
      for (const kind of Object.keys(widgetCatalog) as WidgetKind[]) {
        const card = probe(kind);
        const sizes = sizeOptions(card, target);
        const free = customSize(card, target, sizes, { w: 4, h: 4 });
        expect(new Set(sizes.map(({ cells }) => JSON.stringify(cells))).size).toBe(sizes.length);
        for (const option of [...sizes, free]) {
          const saved = newPageWidget(card, option, target);
          expect(option.placed, kind).toEqual([saved]);
          for (const rotated of [false, true]) {
            const box = rotated ? saved.portrait! : saved;
            const min = phoneMinSize(kind, form, rotated, columns === 24);
            expect(box.w, kind).toBeGreaterThanOrEqual(min.w);
            expect(box.h, kind).toBeGreaterThanOrEqual(min.h);
            expect(box.w).toBeLessThanOrEqual(factor * (rotated ? 6 : 12));
            expect(box.h).toBeLessThanOrEqual(factor * (rotated ? 12 : 6));
          }
        }
      }
    });
  }
  it("uses compact rows for batteries and drives on the same page in both orientations", () => {
    const target = { widgets: [] as Widget[], raster: { ...landscape, portrait: true }, form: "phone" as const };
    const first = defaultSize(sizeOptions(probe("batteries"), target)).placed![0];
    const drive = { ...probe("storage"), id: "drive" };
    for (const portrait of [true, false]) {
      const next = defaultSize(sizeOptions(drive, { ...target, widgets: [first], raster: { ...landscape, portrait } }));
      expect(next.placed?.[0]).toEqual(first);
      const added = next.placed![1];
      expect(added.portrait).toEqual({ x: 0, y: 2, w: 6, h: 3 });
      expect(overlaps(first, added)).toBe(false);
      expect(overlaps(first.portrait!, added.portrait!)).toBe(false);
    }
  });
  it("requires the explicit alternative when only the hidden portrait is full", () => {
    const full = { ...at("clock", "c", 0, 0, 4, 6), portrait: { x: 0, y: 0, w: 6, h: 12 } };
    const target = { widgets: [full], raster: landscape, form: "phone" as const };
    expect(fitsAtAll(probe("storage"), target)).toBe(true);
    expect(sizeOptions(probe("storage"), target).every(o => !o.placed)).toBe(true);
    const reflow = defaultSize(sizeOptions(probe("storage"), target)).rearranged!;
    expect(reflow[0]).toMatchObject({ x: 0, y: 0, w: 4, h: 6 });
    expect(overlaps(reflow[0].portrait!, reflow[1].portrait!)).toBe(false);
    expect(full.portrait.h).toBe(12);
  });
});
