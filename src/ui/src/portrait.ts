// Home pages on a portrait screen: their own 6 × 12 raster instead of the landscape 12 × 6 raster squeezed into the
// width. A cell is about as large as in landscape (transposed), so widgets keep their height in rows and become half
// or full width. Where a page was never arranged in portrait, the widgets are placed in reading order of the
// landscape layout (top row first, left to right). Once a page is arranged in portrait
// ("Layout anpassen" in portrait), each widget keeps its own portrait place in `widget.portrait`; the landscape
// layout is never touched.
import type { Orientation, Widget } from "./types";
import { overlaps, widgetCatalog } from "./profile";

export const PORTRAIT_COLUMNS = 6;
export const PORTRAIT_ROWS = 12;
export type Placement = { x: number; y: number; w: number; h: number };

/** Portrait wins when the window is clearly taller than wide; "landscape"/"portrait" force a raster. */
export function resolveOrientation(setting: Orientation | undefined, width: number, height: number): "landscape" | "portrait" {
  if (setting === "landscape" || setting === "portrait") return setting;
  return height > width * 1.05 ? "portrait" : "landscape";
}

const minSize = (widget: Widget) => {
  const spec = widgetCatalog[widget.kind];
  return { w: Math.min(PORTRAIT_COLUMNS, spec?.minW ?? 1), h: Math.min(PORTRAIT_ROWS, spec?.minH ?? 1) };
};

/** A stored portrait place that is inside the raster and not smaller than the widget allows. */
export function validPlacement(p: unknown, widget?: Widget): p is Placement {
  const v = p as Placement;
  if (!v || typeof v !== "object" || ![v.x, v.y, v.w, v.h].every(Number.isInteger)) return false;
  const min = widget ? minSize(widget) : { w: 1, h: 1 };
  return v.x >= 0 && v.y >= 0 && v.w >= min.w && v.h >= min.h && v.x + v.w <= PORTRAIT_COLUMNS && v.y + v.h <= PORTRAIT_ROWS;
}

/** Half (3) or full (6) width: wide landscape widgets (5 columns and more) span the screen, all others share a row
 *  with one neighbour. Two halves always fill a row, so no column strip stays unusable. */
function preferredWidth(widget: Widget) {
  const half = PORTRAIT_COLUMNS / 2;
  return widget.w >= 5 || minSize(widget).w > half ? PORTRAIT_COLUMNS : half;
}

/** Rows a widget wants at least in portrait, where it is narrower than in landscape: measured at 600 × 1024 in its
 *  standard size, AI Development cut off "open sessions" and Home switches their third and fourth switch. */
export const portraitMinRows: Partial<Record<Widget["kind"], number>> = { agents: 4, homecontrols: 4 };
const preferredRows = (widget: Widget) => Math.min(PORTRAIT_ROWS, Math.max(widget.h, portraitMinRows[widget.kind] ?? 0));

function freeSlot(taken: Placement[], want: Placement, min: { w: number; h: number }): Placement | null {
  const sizes: { w: number; h: number }[] = [];
  for (let w = want.w; w >= min.w; w--) for (let h = want.h; h >= min.h; h--) sizes.push({ w, h });
  // Preferred size first, then the largest area, taller before wider (portrait has rows to spare).
  sizes.sort((a, b) => Number(b.w === want.w && b.h === want.h) - Number(a.w === want.w && a.h === want.h) || b.w * b.h - a.w * a.h || b.h - a.h);
  for (const size of sizes)
    for (let y = 0; y + size.h <= PORTRAIT_ROWS; y++)
      for (let x = 0; x + size.w <= PORTRAIT_COLUMNS; x++)
        if (!taken.some((other) => overlaps({ x, y, ...size }, other))) return { x, y, ...size };
  return null;
}

/**
 * Portrait place of every widget of a page, by widget id. Stored places are kept as long as they are valid and do
 * not overlap an earlier one; all other widgets are placed in the free space in landscape reading order. A widget
 * that does not fit even at its smallest size is missing from the map (the edit mode says so).
 */
export function portraitLayout(widgets: Widget[]): Map<string, Placement> {
  const result = new Map<string, Placement>();
  const taken: Placement[] = [];
  const open: Widget[] = [];
  for (const widget of widgets) {
    const stored = widget.portrait;
    if (validPlacement(stored, widget) && !taken.some((other) => overlaps(stored, other))) {
      const place = { x: stored.x, y: stored.y, w: stored.w, h: stored.h };
      result.set(widget.id, place); taken.push(place);
    } else open.push(widget);
  }
  open.sort((a, b) => a.y - b.y || a.x - b.x);
  const arrange = (width: (widget: Widget) => number) => {
    const places = new Map<string, Placement>();
    const used = [...taken];
    for (const widget of open) {
      const want = { x: 0, y: 0, w: width(widget), h: preferredRows(widget) };
      const place = freeSlot(used, want, minSize(widget));
      if (place) { places.set(widget.id, place); used.push(place); }
    }
    return places;
  };
  let placed = arrange(preferredWidth);
  // A dense page (many small tiles): half widths use the room up in blocks of three columns before the smaller sizes
  // are tried. A second pass at the smallest widths then shows more widgets and wins; pages that fit keep the first.
  if (placed.size < open.length) {
    const dense = arrange((widget) => minSize(widget).w);
    if (dense.size > placed.size) placed = dense;
  }
  for (const [id, place] of placed) result.set(id, place);
  return result;
}

/** The page's widgets with every computed portrait place stored, as after arranging the page in portrait. */
export function withPortrait(widgets: Widget[], places: Map<string, Placement>): Widget[] {
  return widgets.map((widget) => {
    const place = places.get(widget.id);
    return place ? { ...widget, portrait: { ...place } } : widget;
  });
}
