// Layout rules of the editor without React, GridStack or the host bridge, so every edge case can be tested on its own:
// which raster a set of pages needs, straightening a page for the coarse raster, the check of a layout GridStack
// reports, moving a widget with the keyboard (position and size fields), and the free area shown in the library.
import type { Page, Widget } from "./types";
import type { LayoutTarget } from "./layoutTarget";
import { freePosition, overlaps, widgetCatalog } from "./profile";
import { PORTRAIT_COLUMNS, PORTRAIT_ROWS, portraitLayout, withPortrait, type Placement } from "./portrait";

/** Editing session (editSession.ts): the target's pages differ from the ones at the start of the session. */
export const sessionChanged = (start: Page[] | null, current: Page[]) => !!start && JSON.stringify(start) !== JSON.stringify(current);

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
 * valid layout and marks these widgets. `scale` is 2 in the coarse landscape raster, otherwise 1.
 */
export function invalidNodes(widgets: Widget[], nodes: Map<string, Node>, cols: number, rows: number, scale: number): string[] {
  return widgets.filter((widget) => {
    const node = nodes.get(widget.id);
    if (!node) return false;
    const spec = widgetCatalog[widget.kind];
    const x = node.x ?? 0, y = node.y ?? 0, w = node.w ?? 0, h = node.h ?? 0;
    return ![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || x + w > cols || y + h > rows
      || w < Math.min(cols, Math.ceil((spec?.minW ?? 1) / scale)) || h < (spec?.minH ?? 1);
  }).map((widget) => widget.id);
}

/** The raster a page is shown in: landscape 12 × 6 (coarse: 6 × 6 with scale 2) or portrait 6 × 12. */
export type Raster = { portrait: boolean; columns: 6 | 12 };
export const rasterSize = ({ portrait, columns }: Raster) => portrait
  ? { cols: PORTRAIT_COLUMNS, rows: PORTRAIT_ROWS, scale: 1 }
  : { cols: columns, rows: 6, scale: 12 / columns };
/** Step of free places in profile columns: the coarse raster puts widgets on even columns only. */
export const rasterStep = ({ columns }: Raster): 1 | 2 => columns === 6 ? 2 : 1;

/** Smallest size of a widget in raster cells of the raster shown. */
export function minCells(widget: Widget, raster: Raster) {
  const spec = widgetCatalog[widget.kind];
  const { cols, rows, scale } = rasterSize(raster);
  return { w: Math.min(cols, Math.ceil((spec?.minW ?? 1) / scale)), h: Math.min(rows, spec?.minH ?? 1) };
}

/** Where a widget is shown, in raster cells (portrait: its computed portrait place); null when hidden in portrait. */
export function cellsOf(widgets: Widget[], id: string, raster: Raster): Placement | null {
  if (raster.portrait) return portraitLayout(widgets).get(id) ?? null;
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
    const places = portraitLayout(widgets);
    if ([...places].some(([other, at]) => other !== id && overlaps(place, at))) return { error: "taken" };
    // Like arranging in portrait: every widget shown keeps its place from now on, the landscape layout stays.
    return { widgets: withPortrait(widgets, places).map((w) => w.id === id ? { ...w, portrait: { ...place } } : w) };
  }
  const next = { x: place.x * scale, y: place.y, w: place.w * scale, h: place.h };
  if (widgets.some((other) => other.id !== id && overlaps(next, other))) return { error: "taken" };
  return { widgets: widgets.map((w) => w.id === id ? { ...w, ...next } : w) };
}

/**
 * Largest free area of a page in cells of the raster shown, for the hint in the widget library (in the coarse raster
 * two profile columns are one cell; in portrait the computed portrait places count). Null when less than the smallest
 * widget (2 × 2 profile units) is free – then no widget fits there and the library says so.
 */
export function largestFree(widgets: Widget[], raster: Raster): { w: number; h: number } | null {
  const { cols, rows, scale } = rasterSize(raster);
  const taken: Placement[] = raster.portrait
    ? [...portraitLayout(widgets).values()]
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
  // The smallest widgets need 2 × 2 profile units: one coarse cell is two of them.
  return best && best.w * scale >= 2 && best.h >= 2 ? best : null;
}

/**
 * The page with a new widget added at the largest free size, or null when it does not fit (the library then puts it
 * on a new page). In portrait it must also fit the portrait raster: the widgets shown keep their places there and the
 * new one takes free room, so adding never moves another widget. The step follows the raster unless given.
 */
export function addToPage(widgets: Widget[], widget: Widget, raster: Raster, step: 1 | 2 = rasterStep(raster)): Widget[] | null {
  const spec = widgetCatalog[widget.kind];
  const pos = freePosition(widgets, widget.w, widget.h, spec.minW, spec.minH, step);
  if (!pos) return null;
  const added = { ...widget, ...pos };
  if (!raster.portrait) return [...widgets, added];
  // The places shown now are fixed first; only the new widget looks for room around them.
  const shown = withPortrait(widgets, portraitLayout(widgets));
  const own = portraitLayout([...shown, added]).get(widget.id);
  if (!own) return null;
  return [...shown, { ...added, portrait: { ...own } }];
}

/** Whether a widget kind still fits on the page in the raster shown (portrait: after the automatic arrangement). */
export const fitsOnPage = (widgets: Widget[], probe: Widget, raster: Raster, step: 1 | 2 = rasterStep(raster)) => !!addToPage(widgets, probe, raster, step);
