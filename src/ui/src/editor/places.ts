// Geometry of the editors: the part a finger means, where something carried lands, and how a window is divided. Pure.
import type { Point } from "./hand";

/** `plain`: a ring, bar or curve the card has no room for: it shows only the number. `round`: how round its corners are drawn. */
export interface Box { id: string; x: number; y: number; w: number; h: number; plain?: boolean; round?: number }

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
/** Some of them stand beside each other. */
export const inOneRow = (boxes: readonly Box[]) => boxes.some((a, i) => boxes.some((b, j) => i < j && beside(a, b)));
/** The place something gets among `boxes` (in their order) when it is let go there. `level`: whether a single one stood in one row with the part in
 * the hand; without it its shape tells the side it leaves free. */
export function indexAt(boxes: readonly Box[], at: Point, level?: boolean): number {
  if (!boxes.length) return 0;
  // In a row counts what is nearest across, so the end of a shorter row is its end.
  const row = boxes.reduce((best, box) => (outside(box.y, box.h, at.y) < outside(best.y, best.h, at.y) ? box : best));
  const near = nearest(boxes.filter((box) => beside(box, row)), at)!, others = boxes.filter((box) => box !== near);
  const across = others.some((box) => beside(box, near)) || (!others.length && (level ?? near.w > near.h));
  return boxes.indexOf(near) + Number(across ? at.x > near.x + near.w / 2 : at.y > near.y + near.h / 2);
}

/** The line that shows where something lands on a card that cannot make room for it at once (`boxes` without the part in the
 * hand, `index` among them), 4 px thick. Null: nothing stands there yet. */
export function lineAt(boxes: readonly Box[], index: number, level?: boolean): Omit<Box, "id"> | null {
  const after = boxes[index], near = after ?? boxes.at(-1);
  if (!near) return null;
  const across = boxes.some((box) => box !== near && beside(box, near)) || (boxes.length === 1 && (level ?? near.w > near.h));
  return across ? { x: after ? near.x - 7 : near.x + near.w + 3, y: near.y, w: 4, h: near.h } : { x: near.x, y: after ? near.y - 7 : near.y + near.h + 3, w: near.w, h: 4 };
}

export interface Size { width: number; height: number }
export interface EditorPlaces {
  /** The widget above, the shelf below: in a window higher than wide, and for a card so wide that beside the shelf nobody
   * could read it. */
  upright: boolean;
  /** Little height: the search stands in the head row, the sentence below the widget goes. */
  flat: boolean;
  /** Beside shelf and widget only scraps of the dashboard would show: a calm surface instead. */
  calm: boolean;
  /** Narrow: the areas are a row above the tiles, not a column beside them. */
  row: boolean;
  /** Width of the left side in px (not upright). */
  left: number;
  /** The most height the widget's side takes in px (upright). */
  most: number;
}
/** Narrowest shelf: three tiles in a row with the areas beside them; two, with their whole names, below the areas. */
const SLIM = 500, SLIM_ROW = 352;
/** px of the head row, and what goes around the card beside it: the name, the sentence, the gaps and margins (editor.css). */
const head = (flat: boolean) => (flat ? 58 : 64);
const around = ({ flat, calm }: EditorPlaces) => ({ across: 42 + (calm ? 0 : 32), down: (flat ? 44 + 8 : 50 + 46 + 24) + 14 + (calm ? 0 : 32) });
/** How large a card is drawn there (1: as on the dashboard). */
export function cardScale(places: EditorPlaces, width: number, height: number, card: Size): number {
  const { across, down } = around(places);
  return Math.min(1, (places.upright ? width - 28 : width - places.left - across) / card.width, ((places.upright ? places.most : height - head(places.flat)) - down) / card.height);
}
/** `card`: its size on the dashboard. The shelf gives way to it, as far as its tiles stay easy to read. */
export function editorPlaces(width: number, height: number, card?: Size): EditorPlaces {
  const high = height > width, flat = height < 560, calm = high || flat || width < 1200;
  const above: EditorPlaces = { upright: true, flat, calm: true, row: true, left: width - 28, most: Math.round(height - head(flat) - Math.max(flat ? 184 : 250, high ? .36 * height : 0)) };
  const usual: EditorPlaces = { upright: high, flat, calm, row: high || width < 900, left: Math.round(Math.min(760, Math.max(width * .43, Math.min(520, width * .5)))), most: above.most };
  if (high) return { ...usual, left: above.left };
  if (!card) return usual;
  const scale = (places: EditorPlaces) => cardScale(places, width, height, card);
  /** As narrow as the card asks for, never below `least`. */
  const slim = (places: EditorPlaces, least: number): EditorPlaces => {
    const { across, down } = around(places), wanted = width - across - card.width * Math.min(1, (height - head(flat) - down) / card.height);
    return { ...places, left: Math.round(Math.max(Math.min(least, places.left), Math.min(places.left, wanted))) };
  };
  let beside = slim(usual, usual.row ? SLIM_ROW : SLIM);
  // The areas above the tiles need less width; only where no dashboard shows behind (a narrow window) that is no loss.
  if (!beside.row && width < 1200 && scale(beside) < .95) { const other = slim({ ...usual, row: true }, SLIM_ROW); if (scale(other) > scale(beside) + .05) beside = other; }
  return scale(beside) < .8 && scale(above) > scale(beside) + .15 ? above : beside;
}
