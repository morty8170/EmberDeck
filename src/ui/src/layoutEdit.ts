// Layout rules of the editor without React, GridStack or the host bridge, so every edge case can be tested on its own:
// which raster a set of pages needs, straightening a page for the coarse raster, the check of a layout GridStack
// reports, moving a widget with the keyboard (position and size fields), and the free area shown in the library.
import type { Page, Widget } from "./types";
import type { LayoutTarget } from "./layoutTarget";
import { freePosition, minSize, overlaps, widgetCatalog } from "./profile";
import { portraitLayout, withPortrait, type Placement } from "./portrait";
import { coarseUnit, fineUnit, toCoarsePage, toFinePage, type Columns, type GridUnit } from "./gridUnit";
import { withoutEntries } from "./sharedEntries";

/** Editing session (editSession.ts): the target's pages differ from the ones at the start of the session. What is written in a
 * card meanwhile, on the PC or on a phone, is no arranging: "Verwerfen" leaves it. */
export const sessionChanged = (start: Page[] | null, current: Page[]) => !!start && JSON.stringify(start, withoutEntries) !== JSON.stringify(current, withoutEntries);

/** "Verwerfen": the target gets its pages of the session start again (everything else stays as it is now). */
export function discardSession(target: Pick<LayoutTarget, "write">, start: Page[]) {
  target.write(() => structuredClone(start));
}

/** The coarse 6-column raster shows two profile columns as one: positions and widths must be even. */
export const fitsCoarse = (widget: Pick<Widget, "x" | "w">) => widget.x % 2 === 0 && widget.w % 2 === 0;

/** Widgets of these pages that the 6-column raster cannot show (half cells). */
export const notCoarse = (pages: Page[]) => pages.flatMap((page) => page.widgets.filter((widget) => !fitsCoarse(widget)));

/**
 * The page straightened for the 6-column raster: every widget gets an even position and width close to its own,
 * without overlapping another one and not below its smallest size. Widgets keep their order of reading (top left
 * first). Null when a widget finds no place at all (the page then stays as it is and the raster is not switched).
 */
export function straightenForCoarse(widgets: Widget[]): Widget[] | null {
  // Widgets that already fit stay where they are; the others are straightened around them in reading order.
  const placed = widgets.filter(fitsCoarse);
  const byId = new Map(placed.map((widget) => [widget.id, widget]));
  for (const widget of widgets.filter((w) => !fitsCoarse(w)).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const spec = widgetCatalog[widget.kind];
    const minW = Math.ceil((spec?.minW ?? 1) / 2) * 2;
    const down = (n: number) => n - (n % 2);
    const candidates = [
      { x: down(widget.x), w: Math.max(minW, widget.w + (widget.w % 2)) },
      { x: down(widget.x), w: Math.max(minW, down(widget.w)) },
      { x: down(widget.x) + 2, w: Math.max(minW, down(widget.w)) },
    ].filter((c) => c.x + c.w <= 12);
    const free = candidates.map((c) => ({ ...widget, ...c })).find((c) => !placed.some((other) => overlaps(c, other)))
      ?? (() => { const pos = freePosition(placed, widget.w, widget.h, spec?.minW ?? 1, spec?.minH ?? 1, 2); return pos ? { ...widget, ...pos } : null; })();
    if (!free) return null;
    placed.push(free); byId.set(widget.id, free);
  }
  return widgets.map((widget) => byId.get(widget.id)!);
}

/**
 * A fine page back in the coarse raster (leaving "Fein"): halved exactly where every value is even; otherwise each
 * widget gets the coarse cell it mostly covers (at least its smallest size), the others move into free room around the
 * ones placed first, in reading order. Null when a widget finds no place at all (the raster then stays fine).
 */
export function pageToCoarse(page: Page): Page | null {
  const exact = toCoarsePage(page);
  if (exact) return exact;
  const placed: Widget[] = [];
  for (const widget of [...page.widgets].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const min = minSize(widget.kind, coarseUnit);
    const w = Math.min(12, Math.max(min.w, Math.round(widget.w / 2))), h = Math.min(6, Math.max(min.h, Math.round(widget.h / 2)));
    const near = { x: Math.min(12 - w, Math.floor(widget.x / 2)), y: Math.min(6 - h, Math.floor(widget.y / 2)), w, h };
    const place = !placed.some((other) => overlaps(near, other)) ? near : freePosition(placed, w, h, min.w, min.h);
    if (!place) return null;
    // Portrait places were fine cells: the page is arranged in portrait automatically again.
    const { portrait: _portrait, ...rest } = widget;
    placed.push({ ...rest, ...place });
  }
  const { fine: _fine, ...rest } = page;
  return { ...rest, widgets: page.widgets.map((w) => placed.find((p) => p.id === w.id)!) };
}

/**
 * The Start pages for another raster setting. Into 24 columns every place is doubled (nothing moves on screen). Out of it
 * the places are halved where every value is even; the 6-column raster also needs even positions and widths. Where a
 * widget sits on a half cell of the new raster, the result names those widgets (`odd`) unless `fit` asks to fit them to
 * the new cells at once; `noRoom` when that fails. Pages already in the right unit stay as they are.
 */
export function pagesForColumns(pages: Page[], columns: Columns, fit = false): { pages: Page[] } | { odd: Widget[] } | { noRoom: true } {
  if (columns === 24) return { pages: pages.map((page) => toFinePage(page)) };
  const exact = pages.map((page) => toCoarsePage(page));
  const onHalfCells = pages.flatMap((page, i) => exact[i] ? [] : page.widgets.filter((w) => [w.x, w.y, w.w, w.h].some((n) => n % 2 !== 0)));
  if (onHalfCells.length && !fit) return { odd: onHalfCells };
  const coarse = pages.map((page, i) => exact[i] ?? pageToCoarse(page));
  if (coarse.some((page) => !page)) return { noRoom: true };
  if (columns === 12) return { pages: coarse as Page[] };
  const odd = notCoarse(coarse as Page[]);
  if (odd.length && !fit) return { odd };
  const straight = (coarse as Page[]).map((page) => { const widgets = straightenForCoarse(page.widgets); return widgets ? { ...page, widgets } : null; });
  return straight.some((page) => !page) ? { noRoom: true } : { pages: straight as Page[] };
}

/** Something written by hand that removing the widget would lose: notes, checklist items, a widget from the builder.
 *  Such widgets are removed only after a second tap; display widgets go at once. */
export function hasOwnContent(widget: Widget): boolean {
  const c = widget.config;
  if (widget.kind === "notes") return (c.notes ?? []).some((note) => !!note.text?.trim() || !!note.title?.trim());
  if (widget.kind === "checklist") return (c.lists ?? []).some((list) => list.items?.length > 0);
  if (widget.kind === "custom") return (c.custom?.blocks?.length ?? 0) > 0;
  return false;
}

/** A widget's place as GridStack reports it (raster units of the raster shown). */
export type Node = { x?: number; y?: number; w?: number; h?: number };

/**
 * The widgets whose reported place the editor must not save: half cells, outside the raster or below the smallest
 * size. GridStack can push widgets past the edge while another one is dragged; the grid then returns to the last
 * valid layout and marks these widgets. `scale` is 2 in the coarse landscape raster, otherwise 1; `unit` is the page's.
 */
export function invalidNodes(widgets: Widget[], nodes: Map<string, Node>, cols: number, rows: number, scale: number, unit: GridUnit = coarseUnit): string[] {
  return widgets.filter((widget) => {
    const node = nodes.get(widget.id);
    if (!node) return false;
    const min = widgetCatalog[widget.kind] ? minSize(widget.kind, unit) : { w: 1, h: 1 };
    const x = node.x ?? 0, y = node.y ?? 0, w = node.w ?? 0, h = node.h ?? 0;
    return ![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || x + w > cols || y + h > rows
      || w < Math.min(cols, Math.ceil(min.w / scale)) || h < min.h;
  }).map((widget) => widget.id);
}

/** The raster a page is shown in: landscape 12 × 6 (coarse: 6 × 6 with scale 2) or portrait 6 × 12; with 24 columns
 *  the fine raster, 24 × 12 and portrait 12 × 24 (fine pages, gridUnit.ts). */
export type Raster = { portrait: boolean; columns: Columns };
/** The unit the pages of this raster keep their widgets in. */
export const rasterUnit = ({ columns }: Pick<Raster, "columns">): GridUnit => columns === 24 ? fineUnit : coarseUnit;
export const rasterSize = (raster: Raster) => {
  const unit = rasterUnit(raster);
  if (raster.portrait) return { cols: unit.portraitCols, rows: unit.portraitRows, scale: 1 };
  return unit.fine ? { cols: 24, rows: 12, scale: 1 } : { cols: raster.columns, rows: 6, scale: 12 / raster.columns };
};
/** Step of free places in profile columns: the coarse raster puts widgets on even columns only. */
export const rasterStep = ({ columns }: Raster): 1 | 2 => columns === 6 ? 2 : 1;

/** Smallest size of a widget in raster cells of the raster shown. */
export function minCells(widget: Widget, raster: Raster) {
  const min = widgetCatalog[widget.kind] ? minSize(widget.kind, rasterUnit(raster)) : { w: 1, h: 1 };
  const { cols, rows, scale } = rasterSize(raster);
  return { w: Math.min(cols, Math.ceil(min.w / scale)), h: Math.min(rows, min.h) };
}

/** Where a widget is shown, in raster cells (portrait: its computed portrait place); null when hidden in portrait. */
export function cellsOf(widgets: Widget[], id: string, raster: Raster): Placement | null {
  if (raster.portrait) return portraitLayout(widgets, rasterUnit(raster)).get(id) ?? null;
  const widget = widgets.find((w) => w.id === id);
  const { scale } = rasterSize(raster);
  return widget ? { x: widget.x / scale, y: widget.y, w: widget.w / scale, h: widget.h } : null;
}

/** Why a new place is refused, or the page's widgets with the widget at its new place (raster cells). */
export function placeWidget(widgets: Widget[], id: string, place: Placement, raster: Raster): { widgets: Widget[] } | { error: "edge" | "min" | "taken" } {
  const widget = widgets.find((w) => w.id === id);
  const { cols, rows, scale } = rasterSize(raster);
  if (!widget || ![place.x, place.y, place.w, place.h].every(Number.isInteger) || place.x < 0 || place.y < 0
    || place.x + place.w > cols || place.y + place.h > rows) return { error: "edge" };
  const min = minCells(widget, raster);
  if (place.w < min.w || place.h < min.h) return { error: "min" };
  if (raster.portrait) {
    const places = portraitLayout(widgets, rasterUnit(raster));
    if ([...places].some(([other, at]) => other !== id && overlaps(place, at))) return { error: "taken" };
    // Like arranging in portrait: every widget shown keeps its place from now on, the landscape layout stays.
    return { widgets: withPortrait(widgets, places).map((w) => w.id === id ? { ...w, portrait: { ...place } } : w) };
  }
  const next = { x: place.x * scale, y: place.y, w: place.w * scale, h: place.h };
  if (widgets.some((other) => other.id !== id && overlaps(next, other))) return { error: "taken" };
  return { widgets: widgets.map((w) => w.id === id ? { ...w, ...next } : w) };
}

/** The page after two widgets changed places and sizes, as the middle of a card does when another one is dropped there
 * (gridDrop.ts). Null: one of them would get too small, or is not shown. */
export function swapPlaces(widgets: Widget[], id: string, other: string, raster: Raster): Widget[] | null {
  const to = new Map([[id, cellsOf(widgets, other, raster)], [other, cellsOf(widgets, id, raster)]]);
  const fits = (own: string) => {
    const at = to.get(own), widget = widgets.find((w) => w.id === own), min = widget && minCells(widget, raster);
    return !!at && !!min && at.w >= min.w && at.h >= min.h;
  };
  if (id === other || !fits(id) || !fits(other)) return null;
  const { scale } = rasterSize(raster);
  // Portrait: every widget shown keeps its place from now on, the landscape layout stays (as in placeWidget).
  return (raster.portrait ? withPortrait(widgets, portraitLayout(widgets, rasterUnit(raster))) : widgets).map((w) => {
    const at = to.get(w.id);
    return !at ? w : raster.portrait ? { ...w, portrait: { ...at } } : { ...w, x: at.x * scale, y: at.y, w: at.w * scale, h: at.h };
  });
}
/** The only widget in the way of a new place, when the two could change places instead. */
export function swapPartner(widgets: Widget[], id: string, place: Placement, raster: Raster): Widget | null {
  const taken = widgets.filter((w) => { const at = w.id === id ? null : cellsOf(widgets, w.id, raster); return !!at && overlaps(place, at); });
  return taken.length === 1 && swapPlaces(widgets, id, taken[0].id, raster) ? taken[0] : null;
}

/**
 * Largest free area of a page in cells of the raster shown, for the hint in the widget library (in the coarse raster
 * two profile columns are one cell; in portrait the computed portrait places count). Null when less than the smallest
 * widget (2 × 2 profile units) is free – then no widget fits there and the library says so.
 */
export function largestFree(widgets: Widget[], raster: Raster): { w: number; h: number } | null {
  const { cols, rows, scale } = rasterSize(raster);
  const unit = rasterUnit(raster);
  const taken: Placement[] = raster.portrait
    ? [...portraitLayout(widgets, unit).values()]
    : widgets.map((w) => ({ x: w.x / scale, y: w.y, w: w.w / scale, h: w.h }));
  let best: { w: number; h: number } | null = null;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++)
      for (let h = rows - y; h >= 1; h--)
        for (let w = cols - x; w >= 1; w--) {
          if (best && w * h <= best.w * best.h) continue;
          const area = { x, y, w, h };
          if (!taken.some((other) => overlaps(area, other))) best = { w, h };
        }
  // The smallest widgets need 2 × 2 profile units (one coarse cell is two of them); on a fine page 4 × 3.
  const smallest = unit.fine ? { w: 4, h: 3 } : { w: 2, h: 2 };
  return best && best.w * scale >= smallest.w && best.h >= smallest.h ? best : null;
}

/**
 * The page with a new widget added at the largest free size, or null when it does not fit (the library then puts it
 * on a new page). In portrait it must also fit the portrait raster: the widgets shown keep their places there and the
 * new one takes free room, so adding never moves another widget. The step follows the raster unless given.
 */
export function addToPage(widgets: Widget[], widget: Widget, raster: Raster, step: 1 | 2 = rasterStep(raster)): Widget[] | null {
  // Sizes in the unit of the page (newWidget(kind, …, unit) makes them so).
  const unit = rasterUnit(raster);
  const min = minSize(widget.kind, unit);
  const pos = freePosition(widgets, widget.w, widget.h, min.w, min.h, step, unit);
  if (!pos) return null;
  const added = { ...widget, ...pos };
  if (!raster.portrait) return [...widgets, added];
  // The places shown now are fixed first; only the new widget looks for room around them.
  const shown = withPortrait(widgets, portraitLayout(widgets, unit));
  const own = portraitLayout([...shown, added], unit).get(widget.id);
  if (!own) return null;
  return [...shown, { ...added, portrait: { ...own } }];
}
