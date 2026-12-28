// How the HDR card divides its room: every screen that can be switched is a switch of the same size, below or beside each other,
// as large as the card allows. What does not fit is behind "+N": in a place of its own, or in a narrow strip beside or below.
// Pure. The sizes depend on the card, the names and the text size, never on a state: nothing moves when a screen is switched.
//
// A larger card never shows less than a smaller one. So everything here only grows with the room, and of two ways to divide it the
// one that shows more wins, in this order: the screens, the switch, the whole name, the symbol, then the letters.

export interface HdrRoom {
  /** The card in px, the space between two switches, and the person's text size as far as the card grants it. */
  width: number; height: number; gap: number; scale: number;
  /** How wide a text is (em). */
  em: (text: string) => number;
}
/** In px. `look`: all in a line ("row"), below each other ("stack"), or symbol and switch above the texts ("corner"). `icon`,
 * `toggle` 0: left out, a tap still switches. `text`: the width a text has. `wording`: which name of each screen fits.
 * `chip`: where "+N" stands ("cell": in the last place; "all": no switch has room beside it, the card as a whole opens the
 * list), `chipSize`: how wide or high the strip is. */
export interface HdrFace {
  look: "row" | "stack" | "corner"; cols: number; rows: number; shown: number; chip: "cell" | "side" | "below" | "all" | null; chipSize: number;
  width: number; height: number; icon: number; toggle: number; name: number; small: number; space: number; side: number; text: number; wording: number[];
}
type Cell = Pick<HdrFace, "look" | "icon" | "toggle" | "name" | "small" | "space" | "side" | "text" | "wording">;

/** A finger, the smallest name and word, the height of a line (em), a switch's height to its width. */
const FINGER = 44, NAME = 13, SMALL = 12, LINE = 1.22, FLAT = .575;
/** The word below the name is a little smaller. */
const WORD = .82;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** The largest value of `low` to `high` that is `right`, when all below it are as well; `low` when none is. */
function largest(low: number, high: number, right: (value: number) => boolean): number {
  if (right(high)) return high;
  for (let i = 0; i < 14; i++) { const middle = (low + high) / 2; if (right(middle)) low = middle; else high = middle; }
  return low;
}

/** One look in a place of `w` x `h`, or null where it does not fit whole. */
function drawn(look: HdrFace["look"], names: readonly (readonly string[])[], words: readonly string[], w: number, h: number, { scale, em }: HdrRoom,
  { icon: withIcon, toggle: withToggle, short }: { icon: boolean; toggle: boolean; short: boolean }): Cell | null {
  if (look === "corner" && !(withIcon && withToggle)) return null;
  const row = look === "row", air = row ? 5 : look === "corner" ? 8 : 11, side = row ? between(6, w * .042, 28) : look === "stack" ? between(5, w * .05, 30) : between(7, Math.min(w, h) * .085, 24);
  /** What everything would like to have in a place as high as `tall`: symbol, switch and letters grow together. */
  const sizes = (tall: number) => {
    const space = row ? between(6, Math.min(tall * .2, w * .04), 26) : look === "stack" ? between(3, tall * .035, 22) : between(3, tall * .05, 14);
    const icon = !withIcon ? 0 : row ? between(18, tall * .4, Math.min(96, w * .15)) : look === "stack" ? between(18, Math.min(tall * .25, w * .34), 120) : between(18, Math.min(tall * .25, w * .2), 60);
    const toggle = !withToggle ? 0 : row ? between(36, Math.min(tall * .86, 26 + tall * .45), Math.min(132, w * .2)) : look === "stack" ? between(36, Math.min(tall * .3, w * .34), 130) : between(36, Math.min(tall * .4, w * .34), 100);
    return { space, icon, toggle, want: scale * (row ? between(NAME, Math.min(5.5 + tall * .17, 7 + w * .05), 46) : between(NAME, Math.min(5 + tall * .1, 6 + w * .055), 52)),
      text: w - 2 * side - (row ? (icon && icon + space) + (toggle && toggle + space) : 0) };
  };
  const least = sizes(0), word = Math.max(...words.map(em));
  if (look === "corner" && least.icon + least.toggle + 6 > w - 2 * side) return null;
  // The longest names that stand whole in the smallest letters, all of them long or all of them short; without `short` they
  // have to be the first.
  const first = names.map((some) => some.findIndex((name) => em(name) * NAME <= least.text));
  if (first.some((i) => i < 0 || (!short && i > 0)) || word * SMALL > least.text) return null;
  const wording = names.map((some) => Math.min(some.length - 1, Math.max(...first))), widest = Math.max(...names.map((some, i) => em(some[wording[i]])));
  // Beside each other they share the width: all grow until it is used up, so a higher place never takes from the letters.
  const full = sizes(row ? largest(0, h, (tall) => { const { text, want } = sizes(tall); return text >= widest * Math.max(NAME, want) && text >= word * SMALL; }) : h), { space, text } = full;
  const small = (name: number) => Math.max(SMALL, Math.min(name * WORD, text / word));
  /** What everything takes of the height. */
  const high = (name: number, sign: number, flip: number) => { const lines = (name + small(name)) * LINE; return row ? Math.max(lines, sign, flip * FLAT)
    : look === "corner" ? Math.max(sign, flip * FLAT) + space + lines : (sign && sign + space) + lines + (flip && flip * FLAT + space); };
  const most = Math.max(NAME, Math.min(full.want, text / widest)), at = (part: number) => [NAME + (most - NAME) * part, least.icon + (full.icon - least.icon) * part, least.toggle + (full.toggle - least.toggle) * part] as const;
  // Too high: the letters give way to the smallest, symbol and switch with them, all by the same share.
  if (high(...at(0)) > h - air) return null;
  const [name, icon, toggle] = at(largest(0, 1, (part) => high(...at(part)) <= h - air));
  return { look, icon, toggle, name, small: small(name), space, side, text, wording };
}

/** The size of the letters that decides between two looks: the one that does not suit the shape of the place only where that
 * brings something, all in a line in a tall place for example. */
const letters = ({ look, name }: Cell, w: number, h: number) => look === (w >= h * 1.9 ? "row" : "stack") ? name : name - .5;

/** What a place of this size shows: the switch, whole names, the symbol, then the largest letters. */
function cell(names: readonly (readonly string[])[], words: readonly string[], w: number, h: number, room: HdrRoom, toggles: readonly boolean[] = [true, false]): Cell {
  for (const toggle of toggles) for (const short of [false, true]) for (const icon of [true, false]) {
    const found = (["row", "stack", "corner"] as const).flatMap((look) => drawn(look, names, words, w, h, room, { icon, toggle, short }) ?? []);
    if (found.length) return found.reduce((a, b) => letters(b, w, h) > letters(a, w, h) + .01 ? b : a);
  }
  // Too narrow for a word at all: what is left ends in "…".
  return { look: "stack", icon: 0, toggle: 0, name: NAME, small: SMALL, space: 2, side: 4, text: w - 8, wording: names.map((some) => some.length - 1) };
}

/** `names`: of every screen, the longest wording first. `words`: what a switch usually says (on, off). */
export function hdrFace(names: readonly (readonly string[])[], words: readonly string[], room: HdrRoom): HdrFace {
  const { width: w, height: h, gap, em } = room, count = names.length;
  // Narrower than its word nothing can be read.
  const least = Math.max(FINGER, Math.max(...words.map(em)) * SMALL + 10);
  let best: HdrFace | null = null, rank: number[] = [];
  const look = (width: number, height: number, chip: HdrFace["chip"]) => {
    const most = Math.max(1, Math.min(count, Math.floor((width + gap + .01) / (least + gap)))), high = Math.max(1, Math.min(count, Math.floor((height + gap + .01) / (FINGER + gap))));
    for (let cols = 1; cols <= most; cols++) for (let rows = 1; rows <= high; rows++) {
      const places = cols * rows, shown = chip === "cell" ? places - 1 : Math.min(count, places);
      if (chip ? shown < 1 || shown >= count : places < count || (rows - 1) * cols >= count) continue;
      const cw = (width - (cols - 1) * gap) / cols, ch = (height - (rows - 1) * gap) / rows, face = cell(names, words, cw, ch, room);
      // Three stand in one line, as their names say. At last, where the letters are alike: no empty place, rather below each other
      // than side by side, not too flat.
      const next = [shown, +(face.toggle > 0), +!face.wording.some(Boolean), +(face.icon > 0), count === 3 && !chip ? shown - places : 0, Math.round(letters(face, cw, ch) * 2), chip ? 0 : shown - places, -cols, Math.min(ch, cw / 3.2)], other = next.findIndex((value, i) => Math.abs(value - (rank[i] ?? -99)) > .01);
      if (best && (other < 0 || next[other] < rank[other])) continue;
      best = { ...face, cols, rows, shown, chip, chipSize: chip && chip !== "cell" ? FINGER : 0, width: cw, height: ch };
      rank = next;
    }
  };
  look(w, h, null);
  if (!best) {
    look(w, h, "cell");
    if (w - FINGER - gap >= least) look(w - FINGER - gap, h, "side");
    if (h - FINGER - gap >= FINGER) look(w, h - FINGER - gap, "below");
  }
  return best ?? { ...cell([["HDR"]], words, w, h, room, [false]), cols: 1, rows: 1, shown: 0, chip: "all", chipSize: 0, width: w, height: h };
}

/** The switches with a quiet line of `line` px below them, or null where it would cost them something: all of them are there,
 * each with symbol, whole name and switch. */
export function withLine(names: readonly (readonly string[])[], words: readonly string[], room: HdrRoom, line: number): HdrFace | null {
  const less = hdrFace(names, words, { ...room, height: room.height - line });
  return !less.chip && less.icon && less.toggle && !less.wording.some(Boolean) ? less : null;
}
