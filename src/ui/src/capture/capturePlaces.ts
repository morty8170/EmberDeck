// How the last picture and its words share their place in a capture card (capturePlan.ts says where that place is). The
// picture is always whole; its own room never depends on what was captured, so nothing moves when one comes or its size is known.
// Pure (capturePlaces.test.ts asks for every size).
import type { Box } from "./capturePlan";

type Em = (text: string) => number;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Height of a line (em); the smallest letters; the quiet line beside the name; the lowest picture worth its room. */
const LINE = 1.25, LETTERS = 12, QUIET = .88, PICTURE = 44;
/** The room for a picture is as wide as most screens are. */
const WIDE = 16 / 9;

/** `beside`: the words stand right of the picture, else below it. `slot`: the picture's room. `title`, `line`: which wording of each
 * fits (null: none), `text`: the width they get. Sizes in px. */
export interface ViewFace { beside: boolean; pad: number; gap: number; slot: { width: number; height: number }; font: number; small: number; text: number; title: number | null; line: number | null }

/** A tile of `width` × `height` px. `titles`, `lines`: the wordings that may come, the longest first; the longest line there can be
 * decides about the room, not the one that stands there now. */
export function viewFace(width: number, height: number, scale: number, em: Em, titles: readonly string[], lines: readonly string[]): ViewFace {
  const pad = between(6, Math.min(width, height) * .07, 14), w = width - 2 * pad, h = height - 2 * pad, beside = width >= height * 2.5;
  const gap = beside ? between(8, height * .12, 16) : between(4, height * .04, 10);
  const want = between(LETTERS, between(12, 8.5 + .05 * Math.min(width * .7, height * 1.6), 17) * scale, h / LINE);
  // Two lines where the picture stays large enough beside or above them, else one, else the picture alone.
  const rows = [2, 1].find((count) => (count > 1 ? LETTERS * LINE * 2 : LETTERS * LINE) <= (beside ? h : h - gap - PICTURE)) ?? 0;
  const space = (beside ? h : h - gap - PICTURE) / LINE, most = rows < 2 ? space : space / (1 + QUIET) >= LETTERS / QUIET ? space / (1 + QUIET) : space - LETTERS;
  const picture = beside ? Math.min(h * WIDE, w * .62) : w, room = beside ? w - picture - gap : w;
  // Letters give way before a name does.
  const font = Math.max(LETTERS, Math.min(want, most, room / em(titles[0]))), small = Math.max(LETTERS, font * QUIET);
  const words = rows ? font * LINE + (rows > 1 ? small * LINE : 0) : 0, slot = { width: picture, height: beside ? h : h - (rows ? words + gap : 0) };
  // The letters were sized so that the name fills its line exactly: the last digit of that number must not cost the name.
  const fits = (options: readonly string[], size: number) => { const at = options.findIndex((text) => em(text) * size <= room + 1e-6); return at < 0 ? null : at; };
  const title = rows ? fits(titles, font) : null, line = rows > 1 && title !== null ? fits(lines, small) : null;
  if (title === null) return { beside, pad, gap: 0, slot: { width: Math.min(w, h * WIDE), height: h }, font, small, text: 0, title, line };
  const text = Math.min(room, Math.ceil(Math.max(em(titles[title]) * font, line === null ? 0 : em(lines[line]) * small)) + 1);
  return { beside, pad, gap, slot, font, small, text, title, line };
}

/** The page: picture, what it is, four actions and, where there is room, earlier ones. `wide`: the picture stands left of all that. */
export interface PageFace { wide: boolean; pad: number; slot: Box; info: Box; actions: Box; strip: Box | null; count: number; font: number }

/** From this height on earlier pictures have a row of their own (px). */
const TALL = 420, STRIP = 74;

export function pageFace(width: number, height: number, scale: number): PageFace {
  const pad = height < 320 ? 12 : 14, gap = 10, w = width - 2 * pad, h = height - 2 * pad, font = between(LETTERS, 13 * scale, 18), info = Math.ceil(font * 1.35);
  const box = (x: number, y: number, bw: number, bh: number): Box => ({ x: pad + x, y: pad + y, width: bw, height: bh });
  if (width > height * 2.4) {
    // Never wider than what most screens fill, so the actions keep their names whole.
    const slot = Math.min(h * WIDE, w * .55), x = slot + 14, side = w - x, acts = Math.min(154, h - info - gap), rest = h - info - gap - acts - gap;
    const strip = rest >= 56 ? box(x, info + acts + 2 * gap, side, Math.min(rest, 120)) : null;
    // Without earlier ones the words and the actions stand in the middle of the picture's height.
    const top = strip ? 0 : (h - info - gap - acts) / 2;
    return { wide: true, pad, slot: box(0, 0, slot, h), info: box(x, top, side, info), actions: box(x, top + info + gap, side, acts), strip, count: strip ? 3 : 0, font };
  }
  const acts = between(46, h * .16, 60), strip = height >= TALL ? STRIP : 0, below = info + gap + acts + (strip ? gap + strip : 0), high = h - below - gap;
  return { wide: false, pad, slot: box(0, 0, w, high), info: box(0, high + gap, w, info), actions: box(0, high + gap + info + gap, w, acts),
    strip: strip ? box(0, h - strip, w, strip) : null, count: strip ? Math.min(6, Math.floor(width / 170)) : 0, font };
}
