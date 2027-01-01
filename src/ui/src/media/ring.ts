// The circle around a cover: the timeline of the record (Disc.tsx) and the music (RingMusic.tsx). Pure: no page. A turn is a share of
// the whole circle, 0 to 1, clockwise from the top; sizes are those of the drawing (viewBox), whose middle is 0/0.
import type { VisualizerStyle } from "../bars";

/** Where the music stands: from the cover's edge outwards. */
export interface Field { from: number; to: number }
/** The drawing: half its side and the timeline's circle; the cover's edge and the music's field on a record, which has the timeline
 * around it, and on a card, where the music has all of the rim. */
export const RING = { half: 320, line: 304, record: { cover: 208, music: { from: 218, to: 290 } }, card: { cover: 206, music: { from: 216, to: 317 } } } as const;
/** Bands of the host's spectrum. */
export const BANDS = 24;

const round = (n: number) => Math.round(n * 10) / 10;
/** A place on a circle. */
export function polar(radius: number, turn: number): [number, number] {
  const angle = turn * 2 * Math.PI;
  return [round(Math.sin(angle) * radius), round(-Math.cos(angle) * radius)];
}
/** The turn of a place seen from the middle. */
export const turnOf = (x: number, y: number) => (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1;

/** Where a pull has led: the finger went from `shown` to `turn` the short way. Past the top it stays at the end or at the
 * beginning, so that a title never jumps from its last second to its first. */
export function follow(shown: number, turn: number): number {
  const by = ((turn - shown) % 1 + 1.5) % 1 - .5;
  return Math.min(1, Math.max(0, shown + by));
}

/** The way around the timeline's circle, from the top: how much of it is gone is its dash (Disc.tsx), so a step changes one number. */
export const wayAround = (radius: number = RING.line) => `M0 ${-radius}A${radius} ${radius} 0 0 1 0 ${radius}A${radius} ${radius} 0 0 1 0 ${-radius}`;

/** How wide the ring takes a finger, in the drawing's units, on a record of `side` px: at least 44 px across, never more than
 * the ring itself and a part of the cover's edge; the rest of the cover stays the play button. */
export function reach(side: number): { from: number; to: number } {
  const unit = 2 * RING.half / Math.max(1, side), outside = RING.half + 8 * unit, wide = Math.max(outside - 254, 44 * unit);
  return { from: Math.max(RING.record.cover * .84, outside - wide), to: outside };
}

/* ---- The music around the cover ---- */
/** How the looks are drawn: strokes around the circle and their width, segments on top of each other. `fine`: large enough for twice as
 * many parts. */
const LOOKS = { bars: { fine: 96, few: 48, width: 7.5 }, blocks: { fine: 48, few: 24, width: 21 }, line: { fine: 96, few: 72 }, wave: { fine: 96, few: 72 } } as const;
/** Segments of a stroke of the blocks, and the gap between two of them. */
export const STEPS = 5, GAP = 4;
/** From this side (px) on the strokes stand twice as close. */
export const FINE = 150;
/** What stands there in silence, as a share of the field. */
const REST = .07;

/** The bands around the circle: twice from the lowest to the highest and back, so the deep tones stand at the top and at the bottom and
 * the ring is even; where it closes its first and its last place have the same band. `count`: places, a multiple of 4. */
export function around(levels: readonly number[], count: number): number[] {
  const quarter = count / 4, per = BANDS / quarter;
  const group = (at: number) => { let most = 0; for (let i = Math.floor(at * per); i < Math.max(Math.floor(at * per) + 1, (at + 1) * per); i++) most = Math.max(most, levels[i] ?? 0); return Math.min(1, most); };
  const way = Array.from({ length: quarter }, (_, at) => group(at));
  return Array.from({ length: count }, (_, at) => { const half = at % (2 * quarter); return way[half < quarter ? half : 2 * quarter - 1 - half]!; });
}
/** Each place a little like its neighbours, around the circle. */
const softened = (values: readonly number[]) => values.map((value, i) => (values.at(i - 1)! + 2 * value + values[(i + 1) % values.length]!) / 4);
/** What stands out from its neighbours stands out more, so a curve swings instead of lying around the cover like a second rim. */
function swinging(values: readonly number[], more: number): number[] {
  const calm = softened(softened(softened(values)));
  return values.map((value, i) => Math.min(1, Math.max(0, calm[i]! + more * (value - calm[i]!))));
}

/** A closed curve through the places (Catmull-Rom as cubic Béziers), the same at its seam as everywhere else. */
function closed(points: readonly (readonly [number, number])[]): string {
  const n = points.length, at = (i: number) => points[(i + n) % n]!;
  let d = `M${at(0)[0]} ${at(0)[1]}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${round(b[0] + (c[0] - a[0]) / 6)} ${round(b[1] + (c[1] - a[1]) / 6)} ${round(c[0] - (e[0] - b[0]) / 6)} ${round(c[1] - (e[1] - b[1]) / 6)} ${c[0]} ${c[1]}`;
  }
  return `${d}Z`;
}
/** A whole circle against the clock: the hole of a filled shape. */
const hole = (radius: number) => `M0 ${-radius}A${radius} ${radius} 0 1 0 0 ${radius}A${radius} ${radius} 0 1 0 0 ${-radius}Z`;

/** The music in one path. "bars": strokes that grow outwards. "blocks": the same in whole segments (`strokeOf` cuts them). "line": one
 * thin line that swings. "wave": the edge of a soft body around the cover (`bodyOf`). Silence: every look at rest, close to the cover. */
export function musicPath(look: VisualizerStyle, levels: readonly number[], { from, to }: Field, fine: boolean): string {
  const count = LOOKS[look][fine ? "fine" : "few"], high = to - from, places = around(levels, count), turn = (i: number) => (i + .5) / count;
  if (look === "bars" || look === "blocks") {
    // (A round end reaches over its stroke; a segment ends before its gap.)
    const step = high / STEPS, half = look === "blocks" ? 0 : strokeOf(look, { from, to }, fine).width / 2;
    return places.map((level, i) => {
      const end = look === "blocks" ? from + Math.max(1, Math.round(level * STEPS)) * step - GAP : from + half + Math.max(.02, level) * (high - 2 * half), a = polar(from + half, turn(i)), b = polar(end, turn(i));
      return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
    }).join("");
  }
  // (The wave lies lower and swings wider, so its body stays light.)
  return closed((look === "wave" ? softened(softened(swinging(places, 5))).map((level) => Math.max(0, 1.3 * level - .38)) : swinging(softened(places), 2.4)).map((level, i) => polar(from + (REST + (1 - REST) * level) * (high - strokeOf(look, { from, to }, fine).width / 2), turn(i))));
}
/** The wave's body: from its edge to the cover. */
export const bodyOf = (edge: string, { from }: Field) => `${edge}${hole(from)}`;
/** All segments of the blocks, lit or not. */
export const allBlocks = (field: Field, fine: boolean) => musicPath("blocks", Array(BANDS).fill(1), field, fine);
/** How the strokes of a look are drawn in a field: their width, and for the blocks the cuts between the segments. */
export const strokeOf = (look: VisualizerStyle, { from, to }: Field, fine: boolean): { width: number; dash?: string } =>
  look === "line" ? { width: fine ? 5 : 10 } : look === "wave" ? { width: fine ? 3.6 : 8 } : { width: LOOKS[look].width * (fine ? 1 : look === "bars" ? 1.75 : 2), ...(look === "blocks" && { dash: `${round((to - from) / STEPS - GAP)} ${GAP}` }) };

/** Levels for a small picture of a look in the settings: a drawing of how it looks, no measurement. */
export const SAMPLE: readonly number[] = Array.from({ length: BANDS }, (_, i) => .6 + .34 * Math.sin(i * 1.45 + 1) - (i % 5 === 3 ? .12 : 0));
