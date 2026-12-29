// The person's screens as they stand on the desk, small enough for a dialog: order, neighbours and shape stay, differences in size are
// pressed together, so that every screen is large enough for its name and a finger. Pure (deskMap.test.ts).
import type { Box } from "./capturePlan";

/** A screen as Windows places it. */
export interface Placed { x: number; y: number; width: number; height: number }
/** The smallest screen of the drawing, and the space between two (px). */
export const LEAST = { width: 88, height: 56 }, APART = 10;

/** Windows lets screens touch, and a corner may reach a little past the neighbour's. */
const beside = (a: Placed, b: Placed) => a.x + a.width * .98 <= b.x, above = (a: Placed, b: Placed) => a.y + a.height * .98 <= b.y;

/** The drawing with the largest screen `scale` times its size. `press`: 0 keeps the sizes, 1 makes all equally large. */
function drawn(screens: readonly Placed[], scale: number, press: number): Box[] {
  const size = (s: Placed) => Math.sqrt(s.width * s.height), most = Math.max(...screens.map(size));
  const boxes = screens.map((s): Box => { const by = scale * (press + (1 - press) * size(s) / most) * most / size(s); return { x: 0, y: 0, width: s.width * by, height: s.height * by }; });
  const left = Math.min(...screens.map((s) => s.x)), top = Math.min(...screens.map((s) => s.y));
  const inOrder = (by: (s: Placed) => number) => [...screens.keys()].sort((a, b) => by(screens[a]) - by(screens[b]));
  // Where its middle is on the desk, but always past the ones it stands beside.
  for (const i of inOrder((s) => s.x)) {
    const past = screens.flatMap((s, j) => j !== i && beside(s, screens[i]) ? [boxes[j].x + boxes[j].width + APART] : []);
    boxes[i].x = Math.max(0, (screens[i].x - left + screens[i].width / 2) * scale - boxes[i].width / 2, ...past);
  }
  for (const i of inOrder((s) => s.y)) {
    const past = screens.flatMap((s, j) => j !== i && !beside(s, screens[i]) && !beside(screens[i], s) && above(s, screens[i]) ? [boxes[j].y + boxes[j].height + APART] : []);
    boxes[i].y = Math.max(0, (screens[i].y - top + screens[i].height / 2) * scale - boxes[i].height / 2, ...past);
  }
  const from = { x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)) };
  return boxes.map((b) => ({ ...b, x: b.x - from.x, y: b.y - from.y }));
}
const extent = (boxes: readonly Box[]) => ({ width: Math.max(...boxes.map((b) => b.x + b.width)), height: Math.max(...boxes.map((b) => b.y + b.height)) });
const touch = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The place of every screen in a room of `width` × at most `height` px. Null: they cannot be drawn as they stand (too many for the
 * width, or Windows did not say where they are); equal tiles from left to right do then. */
export function deskMap(screens: readonly Placed[], width: number, height: number): Box[] | null {
  if (!screens.length || screens.some((s) => !(s.width > 0 && s.height > 0))) return null;
  const largest = Math.max(...screens.map((s) => Math.max(s.width, s.height)));
  for (const press of [.45, .7, .9]) for (let long = Math.min(width, 320); long >= LEAST.width; long -= 6) {
    const boxes = drawn(screens, long / largest, press), all = extent(boxes);
    if (all.width > width || all.height > height) continue;
    if (boxes.every((b) => b.width >= LEAST.width && b.height >= LEAST.height) && !boxes.some((a, i) => boxes.some((b, j) => i < j && touch(a, b)))) return boxes;
    break; // smaller ones only get worse: press them more
  }
  return null;
}
