// The sizes the widget library offers for a new widget and where it goes on the page (0.34). "Klein" is the smallest size
// the widget works at, "Mittel" the catalogue's size, "Groß" up to half again as large, as large as the page still has
// room for (otherwise that size on a new page); where "Mittel" no longer fits but more than "Klein" does, "Passend" fills
// the room there. Sizes are in the page's unit (gridUnit.ts: coarse 12 × 6, fine 24 × 12) and are shown in cells of the
// raster shown (layoutEdit.ts rasterSize: the 6-column raster shows two profile columns as one; portrait has its own
// places, portrait.ts). A chosen size is placed as it is: on a page without room for it the widget goes onto a new page,
// as before. Pure functions without React or the host, tested in librarySizes.test.ts.
import { arrangeOpposite, maxPageWidgets, phoneMinSize, rotatedSize } from "../deviceLayouts";
import type { GridUnit } from "../gridUnit";
import { rasterSize, rasterStep, rasterUnit, type Raster } from "../layoutEdit";
import { freePosition, minSize, overlaps, widgetCatalog } from "../profile";
import { portraitLayout, withPortrait, type Placement } from "../portrait";
import type { DeviceLayout, Widget, WidgetKind } from "../types";
import { sizePresets } from "../devices/layout/sizes";

export type SizeId = "small" | "fit" | "medium" | "large" | "custom";
export type Size = { w: number; h: number };

export interface SizeOption {
  id: SizeId;
  /** Landscape size in the page's unit (the widget's w and h in the profile). */
  land: Size;
  /** On a portrait raster: the widget's own portrait place size, in the page's unit. */
  portrait?: Size;
  /** In cells of the raster shown: what the chip says. */
  cells: Size;
  /** The page's widgets with the new one at this size, or null: it goes onto a new page. */
  placed: Widget[] | null;
  /** Explicit alternative if the selected size fits here but the other orientation needs rearranging. */
  rearranged?: Widget[] | null;
}

/** Where the library adds: the page's widgets, its raster, and for a phone or tablet layout its form (its smallest sizes
 * count there, deviceLayouts.ts phoneMinSize; a smaller widget would be grown by the device target anyway). */
export interface SizeTarget {
  widgets: Widget[];
  raster: Raster;
  form?: DeviceLayout["form"];
}

const same = (a: Size | undefined, b: Size | undefined) => !!a && !!b && a.w === b.w && a.h === b.h;
const snapUp = (n: number, step: number) => Math.ceil(n / step) * step;
/** A landscape size on the raster's steps (the 6-column raster takes even widths only) and inside the page. */
const stepped = (size: Size, unit: GridUnit, step: number): Size => ({ w: Math.min(unit.cols, snapUp(size.w, step)), h: Math.min(unit.rows, size.h) });

/** Smallest landscape size in the page's unit. */
export function landscapeMin(kind: WidgetKind, unit: GridUnit, form?: DeviceLayout["form"]): Size {
  const own = minSize(kind, unit);
  if (!form) return own;
  const phone = phoneMinSize(kind, form, false, unit.fine);
  return { w: Math.max(own.w, phone.w), h: Math.max(own.h, phone.h) };
}
/** Smallest portrait size in the page's unit (never wider or taller than the portrait raster). */
export function portraitMin(kind: WidgetKind, unit: GridUnit, form?: DeviceLayout["form"]): Size {
  const own = minSize(kind, unit);
  const phone = form ? phoneMinSize(kind, form, true, unit.fine) : own;
  return { w: Math.min(unit.portraitCols, Math.max(own.w, phone.w)), h: Math.min(unit.portraitRows, Math.max(own.h, phone.h)) };
}

/** The first free place of exactly this size among `taken` (top to bottom, left to right), or null. */
function slot(taken: readonly Placement[], size: Size, cols: number, rows: number, step = 1): Placement | null {
  for (let y = 0; y + size.h <= rows; y++)
    for (let x = 0; x + size.w <= cols; x += step) {
      const place = { x, y, w: size.w, h: size.h };
      if (!taken.some((other) => overlaps(place, other))) return place;
    }
  return null;
}

/** The largest size from `from` to `to` (both included, widths in `step`) that `fits`, other than the ones in `skip`;
 * the larger area first, then the wider one. Null when none does. */
function largestFitting(from: Size, to: Size, step: number, fits: (size: Size) => boolean, skip: readonly Size[] = []): Size | null {
  let best: Size | null = null;
  for (let w = to.w; w >= from.w; w -= step)
    for (let h = to.h; h >= from.h; h--) {
      const size = { w, h };
      if (best && (w * h < best.w * best.h || (w * h === best.w * best.h && w <= best.w))) continue;
      if (skip.some((s) => same(s, size)) || !fits(size)) continue;
      best = size;
    }
  return best;
}

/**
 * The page's widgets with `widget` added at the size of `option`, or null when the page has no room for it. Landscape:
 * the first free place of exactly that size. Portrait: the widgets shown keep their portrait places (as when the page is
 * arranged in portrait) and the new one gets the first free portrait place of its size; in the landscape layout, which
 * is not shown, it takes free room down to its smallest size. Adding never moves another widget, and a landscape add
 * writes nothing about the others: a card without a portrait place of its own keeps following its landscape one.
 */
export function placeNew(widgets: Widget[], widget: Widget, option: Pick<SizeOption, "land" | "portrait">, target: SizeTarget): Widget[] | null {
  if (widgets.length >= maxPageWidgets) return null;
  const { raster } = target;
  const unit = rasterUnit(raster), step = rasterStep(raster);
  if (!raster.portrait) {
    const place = freePosition(widgets, option.land.w, option.land.h, option.land.w, option.land.h, step, unit);
    if (!place) return null;
    if (target.form) {
      // A landscape add must also fit after rotating, without moving or hiding older cards.
      const places = portraitLayout(widgets, unit);
      if (places.size !== widgets.length) return null;
      const taken = [...places.values()];
      const min = portraitMin(widget.kind, unit, target.form);
      const find = (size: Size) => slot(taken, size, unit.portraitCols, unit.portraitRows);
      const fit = largestFitting(min, option.portrait ?? min, 1, (size) => !!find(size));
      if (!fit) return null;
      const next = [...widgets, { ...widget, ...place, portrait: find(fit)! }];
      // Only the new card's portrait place is stored. The others are arranged around it and must end up where they were.
      const after = portraitLayout(next, unit);
      return widgets.every((w) => { const was = places.get(w.id)!, is = after.get(w.id); return !!is && is.x === was.x && is.y === was.y && same(is, was); }) ? next : null;
    }
    const { portrait: _portrait, ...rest } = widget;
    return [...widgets, { ...rest, ...place }];
  }
  const min = landscapeMin(widget.kind, unit, target.form);
  const land = freePosition(widgets, option.land.w, option.land.h, min.w, min.h, step, unit);
  if (!land) return null;
  const places = portraitLayout(widgets, unit);
  if (target.form && places.size !== widgets.length) return null;
  const size = option.portrait ?? portraitMin(widget.kind, unit, target.form);
  const own = slot([...places.values()], size, unit.portraitCols, unit.portraitRows);
  if (!own) return null;
  return [...withPortrait(widgets, places), { ...widget, ...land, portrait: own }];
}

function placement(probe: Widget, target: SizeTarget, size: Omit<SizeOption, "placed" | "rearranged">): SizeOption {
  const option = { ...size, placed: placeNew(target.widgets, probe, size, target) };
  return option.placed ? option : { ...option, rearranged: fitOppositeForPage(probe, target, option) };
}

/** `widget` at the size of `option` as the only widget of a new page (top left; on a portrait raster its portrait place). */
export function newPageWidget(widget: Widget, option: Pick<SizeOption, "land" | "portrait">, target: Pick<SizeTarget, "raster">): Widget {
  const unit = rasterUnit(target.raster);
  const { portrait: _portrait, ...rest } = widget;
  const placed: Widget = { ...rest, x: 0, y: 0, w: Math.min(unit.cols, option.land.w), h: Math.min(unit.rows, option.land.h) };
  if (option.portrait) placed.portrait = { x: 0, y: 0, w: option.portrait.w, h: option.portrait.h };
  return placed;
}

/** The size chips for `probe` (the widget as it would be added) on the target's page, smallest first. Chips that would
 * show the same cells as an earlier one are left out (a widget whose smallest size is its catalogue size has no
 * "Mittel"). */
export function sizeOptions(probe: Widget, target: SizeTarget): SizeOption[] {
  const { raster, widgets, form } = target;
  const kind = probe.kind;
  const unit = rasterUnit(raster), step = rasterStep(raster), { scale } = rasterSize(raster);
  const spec = widgetCatalog[kind];
  const min = stepped(landscapeMin(kind, unit, form), unit, step);
  const land = (size: Size): Size => ({ w: Math.min(unit.cols, Math.max(min.w, snapUp(size.w, step))), h: Math.min(unit.rows, Math.max(min.h, size.h)) });
  const [, medium, large] = form ? sizePresets(kind, form, unit.fine) : [];
  const def = land(medium?.landscape ?? { w: spec.w * unit.factor, h: spec.h * unit.factor });
  const big = land(large?.landscape ?? { w: Math.ceil(def.w * 1.5), h: Math.ceil(def.h * 1.5) });
  const pmin = portraitMin(kind, unit, form);
  const build = (id: SizeId, size: Size, portrait?: Size): SizeOption => placement(probe, target, {
    id, land: size, ...(portrait ? { portrait } : {}),
    cells: raster.portrait && portrait ? portrait : { w: size.w / scale, h: size.h },
  });
  let options: SizeOption[];
  if (!raster.portrait) {
    const fits = (size: Size) => !!freePosition(widgets, size.w, size.h, size.w, size.h, step, unit);
    options = [build("small", min, form && pmin), build("medium", def, medium?.portrait)];
    if (!options[1].placed) {
      const room = largestFitting(min, def, step, fits, [min, def]);
      if (room) {
        const fit = build("fit", room, medium?.portrait);
        if (fit.placed || fit.rearranged) options.splice(1, 0, fit);
      }
    }
    if (!same(big, def)) options.push(build("large", largestFitting(def, big, step, fits, [def]) ?? big, large?.portrait));
  } else {
    // The portrait place the widget gets on an empty page (half or full width, its rows): its catalogue size upright.
    const alone = portraitLayout([{ ...probe, x: 0, y: 0, ...def, portrait: undefined }], unit).get(probe.id);
    const pdef = medium?.portrait ?? (alone ? { w: Math.max(pmin.w, alone.w), h: Math.max(pmin.h, alone.h) } : pmin);
    const pbig = large?.portrait ?? { w: unit.portraitCols, h: Math.min(unit.portraitRows, Math.ceil(pdef.h * 1.5)) };
    const taken = [...portraitLayout(widgets, unit).values()];
    // Test the visible gap first. placement also checks whether the hidden raster can be arranged.
    const fits = (size: Size) => !!slot(taken, size, unit.portraitCols, unit.portraitRows);
    options = [build("small", min, pmin), build("medium", def, pdef)];
    if (!options[1].placed) {
      const room = largestFitting(pmin, pdef, 1, fits, [pmin, pdef]);
      if (room) {
        const fit = build("fit", def, room);
        if (fit.placed || fit.rearranged) options.splice(1, 0, fit);
      }
    }
    if (!same(pbig, pdef)) options.push(build("large", big, largestFitting(pdef, pbig, 1, fits, [pdef]) ?? pbig));
  }
  return options.filter((option, index) => !options.slice(0, index).some((earlier) => same(earlier.cells, option.cells)));
}

/** Width and height chosen by hand are in visible cells, even on a 6-column page.
 * The other orientation gets comparable area, using that widget's own proportions. */
export function customSize(probe: Widget, target: SizeTarget, presets: readonly SizeOption[], requested: Size): SizeOption {
  const { cols, rows, scale } = rasterSize(target.raster);
  const min = presets[0].cells;
  const cells = { w: Math.max(min.w, Math.min(cols, requested.w)), h: Math.max(min.h, Math.min(rows, requested.h)) };
  const unit = rasterUnit(target.raster);
  const other = presets.find((p) => p.id === "medium") ?? presets[0];
  const land = { w: cells.w * scale, h: cells.h };
  const geometry = target.raster.portrait
    ? { portrait: cells, land: rotatedSize(cells, other.land, presets[0].land, unit.cols, unit.rows, rasterStep(target.raster)) }
    : { land, portrait: other.portrait && rotatedSize(land, other.portrait, presets[0].portrait!, unit.portraitCols, unit.portraitRows, 1) };
  return placement(probe, target, { id: "custom", cells, ...geometry });
}

/** Offer a separate action if only the other orientation blocks this placement.
 * Never move a visible card, lose a widget, or change the configuration. */
export function fitOppositeForPage(probe: Widget, target: SizeTarget, option: SizeOption): Widget[] | null {
  if (option.placed || !option.portrait || target.widgets.length >= maxPageWidgets) return null;
  const { widgets, raster, form } = target;
  const unit = rasterUnit(raster), step = rasterStep(raster);
  const places = portraitLayout(widgets, unit);
  const shown = raster.portrait ? slot([...places.values()], option.portrait, unit.portraitCols, unit.portraitRows)
    : slot(widgets, option.land, unit.cols, unit.rows, step);
  if (!shown || (raster.portrait && places.size !== widgets.length)) return null;
  const added = raster.portrait ? { ...probe, ...option.land, portrait: shown }
    : { ...probe, ...shown, portrait: { x: 0, y: 0, ...option.portrait } };
  return arrangeOpposite([...withPortrait(widgets, places), added], unit, form, !raster.portrait, step);
}

/** The chip chosen at first: "Mittel" where it fits, else "Passend", else "Klein" where it fits; on a page without room
 * "Mittel" (it goes onto a new page). */
export function defaultSize(options: readonly SizeOption[]): SizeOption {
  const by = (id: SizeId) => options.find((option) => option.id === id);
  const medium = by("medium") ?? by("small")!;
  const choices = [medium, by("fit"), by("small")];
  return choices.find((o) => o?.placed) ?? choices.find((o) => o?.rearranged) ?? medium;
}

/** Whether `kind` still fits the page at its smallest size (the list marks the others: they go onto a new page). Kinds
 * with the same smallest sizes share the answer in `known`: on a full fine page finding out can take milliseconds each. */
export function fitsAtAll(probe: Widget, target: SizeTarget, known = new Map<string, boolean>()): boolean {
  const unit = rasterUnit(target.raster);
  const min = stepped(landscapeMin(probe.kind, unit, target.form), unit, rasterStep(target.raster));
  const portrait = target.raster.portrait || target.form ? portraitMin(probe.kind, unit, target.form) : undefined;
  const sizes = [min.w, min.h, portrait?.w, portrait?.h].join();
  let fits = known.get(sizes);
  if (fits === undefined) {
    const smallest = placement(probe, target, { id: "small", land: min, portrait, cells: target.raster.portrait ? portrait! : min });
    known.set(sizes, fits = !!(smallest.placed || smallest.rearranged));
  }
  return fits;
}

/** Places of a page's widgets in cells of the raster shown (portrait: the computed portrait places; hidden ones left
 * out), for the small map of the page under the preview. */
export function cellsOnPage(widgets: Widget[], raster: Raster): (Placement & { id: string; kind: WidgetKind })[] {
  const unit = rasterUnit(raster), { scale } = rasterSize(raster);
  if (raster.portrait) {
    const places = portraitLayout(widgets, unit);
    return widgets.flatMap((w) => { const p = places.get(w.id); return p ? [{ ...p, id: w.id, kind: w.kind }] : []; });
  }
  return widgets.map((w) => ({ x: w.x / scale, y: w.y, w: w.w / scale, h: w.h, id: w.id, kind: w.kind }));
}
