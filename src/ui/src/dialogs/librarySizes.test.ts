// The widget library's size chips and placement (librarySizes.ts): Klein/Mittel/Groß from the catalogue in the raster
// shown (coarse 12 and 6 columns, fine 24 columns, portrait), "Passend" where only a smaller size fits, the default
// choice, exact placement or a new page, portrait places that leave the others where they are, and the smallest sizes
// of a phone layout. Pure functions; widgets and pages invented.
import { describe, expect, it } from "vitest";
import { phoneMinSize } from "../deviceLayouts";
import type { Raster } from "../layoutEdit";
import { newWidget, overlaps } from "../profile";
import { portraitLayout } from "../portrait";
import type { Widget, WidgetKind } from "../types";
import { cellsOnPage, defaultSize, fitsAtAll, newPageWidget, placeNew, sizeOptions, type SizeOption } from "./librarySizes";

const landscape: Raster = { portrait: false, columns: 12 };
const probe = (kind: WidgetKind): Widget => ({ ...newWidget(kind), id: "probe" });
const at = (kind: WidgetKind, id: string, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind), id, x, y, w, h });
const summary = (options: SizeOption[]) => options.map((o) => `${o.id} ${o.cells.w}x${o.cells.h}${o.placed ? "" : " new"}`);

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
