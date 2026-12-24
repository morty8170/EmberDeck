// How buttons of one rank share a card on a phone or tablet (EvenTiles.tsx draws it): all of one size, filling the card,
// with readable names. A name breaks only at a space or a hyphen, never inside a word, and it ends in "…" only where even
// one tile a row is too narrow for it: before that the card shows fewer, wider tiles and "+N" for the rest. Pure, so
// tests can ask for every size.
import { nameWidth } from "../../evenRow";

/** What one tile says: its name's wordings, the longest first, and a line of explanation that shows only where it fits
 * whole. `bar`: a line along its lower edge shows its value (`.deck-tile-level`), of which its text stays clear. */
export interface TileText { names: readonly string[]; detail?: string; bar?: boolean }
/** The card's room: inner width and height, the gap between tiles (px), and the person's text size. `em`: how wide a text
 * is in the page's font (em); without it evenRow.ts's mean widths. */
export interface TileRoom { width: number; height: number; gap: number; scale: number; em?: (text: string) => number }
/** "stack": symbol, name and state one below the other; "row": the symbol beside them; "low": symbol and state in one
 * line above the name (a tile hardly higher than a finger). */
export type TileLook = "stack" | "row" | "low";
/** The same for every tile of a card. Sizes in px: the name, the line under it, the symbol, the space between them and at
 * the sides, the room the longest name takes (and beside it: `spare`, for a longer state), and above the symbol where
 * names may take two lines (the symbols beside each other stand on one line then). `round`: how far the corners are
 * rounded, never into the text. `state`: whether the line under the name shows. `wording`: each tile's name, as an index
 * into its `names`. */
export interface TileFace { look: TileLook; font: number; small: number; icon: number; space: number; side: number; text: number; spare: number; top: number; round: number; lines: number; state: boolean; wording: number[] }
/** `apart`: the gap between the rows. `slim`: the width of "+N" where it is a narrow column of its own beside `cols`
 * columns of tiles, else 0. */
export interface EvenGrid extends TileFace { cols: number; rows: number; apart: number; shown: number; hidden: number; slim: number }

/** Widths of a name (em): on one line, on two, the lower one of these two (0: it never breaks), and its longest word. */
interface Name { one: number; two: number; last: number; word: number }
interface Text { names: Name[]; line: number }
/** Names in a shorter wording, very long ones that end in "…", and names (or words) that do not fit though they are not. */
export interface Cut { short: number; cut: number; broken: number }

/** A finger; how close rows may stand so that one more has that height; the smallest symbol and text; a tile's borders; a
 * tile wide enough to read a name that ends in "…". */
const FINGER = 44, CLOSE = 8, SYMBOL = 16, LETTERS = 12, EDGE = 2, READABLE = 80;
/** From this width on (em, about 18 letters) a name may end in "…": a file's name is not worth all other tiles. */
const LONG = 10;
/** A tile's best shape: wide enough for a name, high enough for a symbol above it. Its corners: this part of the shorter
 * side, less where a text would reach into them, but never sharp (px). */
const SHAPE = 1.8, ROUND = .22, SHARP = 6;
/** Height of a name (em): two lines stand further apart, so nothing of a third one reaches into them. */
const LINE = 1.17, high = (lines: number) => lines > 1 ? lines * 1.25 : LINE;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** How far a corner may be rounded beside a text that ends `x` px from the side and `y` px above the edge (px, inside the
 * border). */
const clear = (x: number, y: number) => x + y + Math.sqrt(2 * x * y) + EDGE / 2;

/** A name's parts between which it may break: at a space, after a hyphen. */
const partsOf = (name: string) => name.match(/[^ -]*[ -]*/g)!.filter(Boolean);
/** How wide the longest word of the names is (em), which never breaks. One above `most` does not count. */
export const longestWord = (names: readonly string[], em: (text: string) => number, most = Infinity) =>
  Math.max(0, ...names.flatMap(partsOf).map((part) => em(part.trim())).filter((width) => width <= most));

function measured(name: string, em: (text: string) => number): Name {
  const parts = partsOf(name), line = (from: number, to?: number) => em(parts.slice(from, to).join("").trim());
  const one = em(name), best = { one, two: one, last: 0, word: longestWord([name], em) };
  for (let at = 1; at < parts.length; at++) {
    const last = line(at), two = Math.max(line(0, at), last);
    if (two < best.two) Object.assign(best, { two, last });
  }
  return best;
}

/** The largest text up to `want` px with which every name fits `room` px. A shorter wording comes in only where the
 * longer one would make all of them small. Null: on two lines a word would be cut. */
function nameFont(tiles: readonly Text[], room: number, want: number, lines: number, least: number) {
  let font = want, short = 0, cut = 0, broken = 0, widest = 0;
  const good = Math.max(least, Math.min(want * .88, least * 1.06)), wording: number[] = [];
  for (const { names } of tiles) {
    const ems = names.map((name) => lines > 1 ? name.two : name.one);
    const fits = ems.findIndex((em) => room / em >= good), at = fits < 0 ? ems.length - 1 : fits, em = ems[at];
    wording.push(at);
    widest = Math.max(widest, em);
    if (at) short++;
    if (room / em >= least) { font = Math.min(font, room / em); continue; }
    // On one line a name ends in "…". On two it breaks between words, and only a very long word ends so.
    if (lines > 1 && room / names[at].word < least && names[at].word <= LONG) return null;
    font = least;
    if (em > LONG && room / LONG >= least) cut++;
    else broken++;
  }
  return { font, short, cut, broken, widest, wording };
}

/** The look of a tile of `w` × `h` px and its sizes, with text of `least` px and more. `live`: the tiles have a state (on,
 * off, 40 %) that shows wherever the name leaves room for it. `bar`: one of them has a bar along its lower edge. */
function tileFace(w: number, h: number, tiles: readonly Text[], live: boolean, scale: number, least: number, bar = false): TileFace & Cut {
  let best = null as (TileFace & Cut) | null, most = -Infinity;
  // What symbol and text may fill of the height: below them is a little air or the bar (deviceTiles.css), above them as much.
  const full = bar ? h - 2 * (between(6, h * .046, 14) + 9) : h * .92;
  const look = (name: TileLook, lines: number, stated: boolean, sides: readonly [number, number], room: number, want: number, symbol: number, bonus: number) => {
    const stack = name === "stack", roomy = stack ? between(1, h * .05, 18) : between(4, symbol * .3, 24);
    // Name and state (.8 of its size, never below the smallest text) have to fit the height; the symbol above them stays
    // larger than their letters.
    const under = stated && name !== "low", text = high(lines) + (under ? 1 : 0);
    const limit = Math.min((room - (under ? least * 1.25 : 0)) / high(lines), room / text);
    if (limit < least) return;
    // A small text size (a phone begins with 90 %) stops at the smallest letters.
    const large = Math.min(Math.max(least, want * scale), limit, stack ? Math.max(least, (full - roomy - 1) / (text + 1.5)) : limit);
    // Narrow margins only where a name would not fit otherwise, and then smaller letters before the names fill them.
    sides.forEach((side, tight) => {
      const wide = w - EDGE - 2 * side - (name === "row" ? symbol + roomy : 0), names = nameFont(tiles, wide, large, lines, least);
      // A state beside the symbol has room for a short word or "100 %", else there is none.
      if (!names || (name === "low" && wide - symbol - roomy < least * 2.7)) return;
      const { widest, wording, short, cut, broken } = names, font = tight && name !== "row" ? Math.max(least, Math.min(names.font, (wide - 4) / widest)) : names.font;
      const score = Math.min(font, 22) + bonus - (lines > 1 ? 3 : 1) - tight * 3 - short * 3 - (cut * 8 + broken * 100) * (lines > 1 ? .8 : 1) - (live && !stated ? 9 : 0);
      if (score <= most) return;
      most = score;
      // An explanation shows where every tile's fits on one line and the tile has a line to spare.
      const line = Math.max(0, ...tiles.map((tile) => tile.line));
      const detail = !live && line > 0 && wide / line >= least && h >= (stack ? 96 : 60) && font * high(lines) + Math.max(least, Math.min(font * .8, wide / line)) * LINE + 1 <= room;
      const small = Math.max(least, detail ? Math.min(font * .8, wide / line) : font * .8);
      const used = font * high(lines) + (under || detail ? small * LINE + 1 : 0), space = stack ? between(1, full - SYMBOL - used, roomy) : roomy;
      const icon = stack ? between(SYMBOL, Math.min(w * .42, Math.max(h * .36, font * 1.5), full - space - used), 132) : symbol;
      const text = Math.min(wide, Math.max(widest * font, detail ? line * small : 0) + 1), top = Math.max(0, (h - icon - space - used) / 2);
      // Below the symbol the lowest line of the names and the explanation come near the corners.
      const lowest = Math.max(...tiles.map(({ names: all }, i) => lines < 2 ? all[wording[i]].one : all[wording[i]].one * font > wide ? all[wording[i]].last : 0)) * font;
      const beside = (width: number, size: number, above: number) => clear((w - EDGE - Math.min(wide, width)) / 2, Math.max(0, top - EDGE / 2 - size * .04 + above));
      best = { look: name, font, small, icon, space, side, text, spare: name === "row" ? (wide - text) / 2 : 0, top,
        round: Math.min(Math.min(w, h) * ROUND, Math.max(SHARP, stack ? Math.min(beside(lowest, font, under || detail ? small * LINE + 1 : 0), detail ? beside(line * small, small, 0) : 99) : 99)),
        lines, state: stated || detail, wording, short, cut, broken };
    });
  };
  const symbol = between(SYMBOL, Math.min(h * .46, w * .2), 96), shape = w / h;
  for (const stated of live ? [true, false] : [false]) for (const lines of [1, 2]) {
    look("stack", lines, stated, [between(2, w * .04, 16), 1], (stated ? Math.min(full, h - 8) : full) - SYMBOL - 1, between(LETTERS, 7.5 + .062 * Math.min(w, h * 1.4), 34), 0, 0);
    look("row", lines, stated, [between(6, w * .05, 24), 4], bar ? full : h - 5, between(LETTERS, 7 + .12 * h, 32), symbol,
      shape >= (h < 64 ? 2.1 : 2.5) ? 3 : shape < 1.5 ? -14 : -6);
  }
  if (live) look("low", 1, true, [between(3, w * .04, 8), 2], h - 5 - SYMBOL, Math.min(13, 15 / scale), SYMBOL, -4);
  // Lower than any look needs (a card of a few px): the symbol beside the name.
  return best ?? { look: "row", font: least, small: least, icon: SYMBOL, space: 4, side: 4, text: Math.max(0, w - 28), spare: 0, top: 0, round: Math.min(w, h) * ROUND, lines: 1, state: false,
    wording: tiles.map(({ names }) => names.length - 1), short: 0, cut: 0, broken: tiles.length };
}

/** Columns and rows for `tiles` in `room`: all of them where every one keeps a finger's size and its words whole, with as
 * few empty places as possible; otherwise as many as do, and "+N" opens the rest: in the last place, or (`slim`) as a
 * narrow column beside one or two rows, which leaves their names more room. With room for one button only, that button is
 * the card (`shown` 0: it has the card's name and opens them all). */
export function evenGrid(tiles: readonly TileText[], { width, height, gap, scale, em = (text) => nameWidth(text, 1) * .955 }: TileRoom, live = false, card = ""): EvenGrid & Cut {
  const texts = tiles.map(({ names, detail }): Text => ({ names: names.map((name) => measured(name, em)), line: detail ? em(detail) : 0 }));
  const count = tiles.length, bar = tiles.some((tile) => tile.bar), close = Math.min(gap, CLOSE), most = Math.max(1, Math.floor((height + close) / (FINGER + close) + .01));
  const grid = (least: number) => {
    let best = null as (EvenGrid & Cut) | null, lowest: number[] = [];
    const rate = (cols: number, rows: number, shown: number, narrow = false) => {
      const apart = rows > 1 ? Math.min(gap, (height - rows * FINGER) / (rows - 1)) : gap;
      const h = (height - (rows - 1) * apart) / rows, slim = narrow ? between(FINGER, h * .4, 60) : 0;
      const w = (width - (slim ? slim + gap : 0) - (cols - 1) * gap) / cols, hidden = count - shown;
      if (!(w > 0) || (w < FINGER && (slim || cols > 1))) return;
      const face = tileFace(w, h, shown ? texts.slice(0, shown) : [{ names: [measured(card, em)], line: 0 }], live && shown > 0, scale, least, bar && shown > 0);
      // Ranked: a tile to press whose name one can read, names whole, few behind "+N" (a long name that ends in "…" counts
      // half as much), then the look: an empty place weighs more the shorter the row is, "+N" as large as a tile a little,
      // pillars and flat strips by how far off they are.
      const cost = [!shown || (face.broken && w < READABLE) ? 1 : 0, shown ? face.broken : 0, hidden + face.cut / 2,
        (hidden ? slim ? 0 : .35 : (cols * rows - count) / cols * 2.5) + Math.abs(Math.log(w / h / SHAPE)) + face.short * .07];
      const at = cost.findIndex((value, i) => value !== lowest[i]);
      if (best && (at < 0 || cost[at] > lowest[at])) return;
      lowest = cost;
      best = { cols, rows, apart, shown, hidden, slim, ...face };
    };
    if (height > 0) for (let cols = 1; cols <= count; cols++) for (let rows = Math.min(most, Math.ceil(count / cols)); rows; rows--) {
      const places = cols * rows;
      if (places >= count) { rate(cols, rows, count); continue; }
      if (rows < 3) rate(cols, rows, places, true);
      if (places > 1) rate(cols, rows, places - 1);
      else if (most < 2) rate(1, 1, 0);
    }
    return best;
  };
  const readable = between(LETTERS, 9 * scale, 14), best = grid(readable);
  // Large text gives way where the smallest one brings the names whole or everything into the card; for a very long name
  // only if the tiles stay as they are.
  const small = readable > LETTERS && best && (best.broken || best.hidden || best.cut) ? grid(LETTERS) : null;
  if (best) return small && (small.broken < best.broken || (!small.broken && !small.hidden
    && (best.broken || best.hidden || (!small.cut && small.cols === best.cols)))) ? small : best;
  // Not laid out yet: everything, so the first frame is never empty.
  const cols = Math.ceil(Math.sqrt(count)) || 1;
  return { cols, rows: Math.ceil(count / cols) || 1, apart: gap, shown: count, hidden: 0, slim: 0, ...tileFace(100, 100, texts, live, scale, LETTERS) };
}
