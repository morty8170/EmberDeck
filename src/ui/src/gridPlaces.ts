// The places WidgetGrid (Grid.tsx) hands GridStack. GridStack fixes every collision it is given by pushing cards down;
// on a full page with a fixed number of rows (maxRow) there is no room below, and its _fixCollisions and moveNode call
// each other until the stack runs out ("Die Oberfläche hat einen Fehler", RangeError: Maximum call stack size exceeded).
// So GridStack only ever gets a layout without collisions: every card inside the raster and on cells of its own. A valid
// layout (every checked profile, every automatic device layout) comes back unchanged. Otherwise – a device's profile is
// the host's projection and never repaired there, an own layout from before a change – the cards keep their places in
// the page's order, one that overlaps an earlier card or leaves the raster takes the first free place of its size (never
// the place of a later card), and a card without room gets none (the grid names it, as for a portrait page).
// Only the display changes: the profile is not touched and nothing is saved because of this (GridStack's change events
// during init and load are not taken). Only an edit by the user in the layout editor saves places, as with every edit:
// then the places as shown, and a card without a place keeps the one it has stored.
import type { Placement } from "./portrait";

const overlap = (a: Placement, b: Placement) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** A whole size between 1 and `max` cells (also for a value that is no number). */
const whole = (value: number, max: number) => Number.isFinite(value) ? Math.min(max, Math.max(1, Math.round(value))) : 1;

/** The places of the cards in `order` (ids; earlier ones win) from `drawn`, without a collision in a raster of `cols` ×
 *  `rows`. Ids without a drawn place, or without room left, are missing from the result. */
export function collisionFreePlaces(order: readonly string[], drawn: ReadonlyMap<string, Placement>, cols: number, rows: number): Map<string, Placement> {
  const out = new Map<string, Placement>();
  const taken: Placement[] = [];
  const free = (p: Placement) => p.w > 0 && p.h > 0 && p.x >= 0 && p.y >= 0 && p.x + p.w <= cols && p.y + p.h <= rows
    && taken.every((o) => !overlap(p, o));
  const take = (id: string, p: Placement) => { out.set(id, p); taken.push(p); };
  const moved: string[] = [];
  // Valid cards first, so a broken card before them can never take their place.
  for (const id of order) {
    const p = drawn.get(id);
    if (!p) continue;
    if (free(p)) take(id, { x: p.x, y: p.y, w: p.w, h: p.h }); else moved.push(id);
  }
  for (const id of moved) {
    const p = drawn.get(id)!;
    const w = whole(p.w, cols), h = whole(p.h, rows);
    search: for (let y = 0; y + h <= rows; y++)
      for (let x = 0; x + w <= cols; x++)
        if (free({ x, y, w, h })) { take(id, { x, y, w, h }); break search; }
  }
  return out;
}
