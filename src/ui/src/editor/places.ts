// Geometry of the editors: the part a finger means, where something carried lands, and how a window is divided. Pure.
import type { Point } from "./hand";

export interface Box { id: string; x: number; y: number; w: number; h: number }

const outside = (from: number, length: number, at: number) => Math.max(from - at, 0, at - from - length);
const distance = (box: Box, { x, y }: Point) => Math.hypot(outside(box.x, box.w, x), outside(box.y, box.h, y));
/** The part under the point, else the nearest: a small card needs no targets of 44 px that lie on each other. */
export function nearest(boxes: readonly Box[], at: Point): Box | null {
  let best: Box | null = null, least = Infinity;
  for (const box of boxes) { const d = distance(box, at); if (d < least) { best = box; least = d; } }
  return best;
}
/** Both stand in one row: more than half of the lower one beside the other. */
const beside = (a: Box, b: Box) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > .5 * Math.min(a.h, b.h);
/** The place something gets among `boxes` (in their order) when it is let go there. */
export function indexAt(boxes: readonly Box[], at: Point): number {
  if (!boxes.length) return 0;
  // In a row counts what is nearest across, so the end of a shorter row is its end.
  const row = boxes.reduce((best, box) => (outside(box.y, box.h, at.y) < outside(best.y, best.h, at.y) ? box : best));
  const near = nearest(boxes.filter((box) => beside(box, row)), at)!, others = boxes.filter((box) => box !== near);
  const across = others.some((box) => beside(box, near)) || (!others.length && near.w > near.h);
  return boxes.indexOf(near) + Number(across ? at.x > near.x + near.w / 2 : at.y > near.y + near.h / 2);
}

export interface EditorPlaces {
  /** Higher than wide: the widget above, the shelf below. */
  upright: boolean;
  /** Little height: the search stands in the head row, the sentence below the widget goes. */
  flat: boolean;
  /** Beside shelf and widget only scraps of the dashboard would show: a calm surface instead. */
  calm: boolean;
  /** Narrow: the areas are a row above the tiles, not a column beside them. */
  row: boolean;
  /** Width of the left side in px (not upright). */
  left: number;
}
export function editorPlaces(width: number, height: number): EditorPlaces {
  const upright = height > width, flat = height < 560;
  return { upright, flat, calm: upright || flat || width < 1200, row: upright || width < 900, left: Math.round(Math.min(760, Math.max(width * .43, Math.min(520, width * .5)))) };
}
