// How the HDR card divides its room: every screen that can be switched is a switch of the same size, below or beside each other,
// as large as the card allows. What does not fit is behind "+N": in a place of its own, or in a narrow strip beside or below.
// Pure. The sizes depend on the card, the names and the text size, never on a state: nothing moves when a screen is switched.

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

/** One look in a place of `w` x `h`, or null where it does not fit whole. */
function drawn(look: HdrFace["look"], names: readonly (readonly string[])[], words: readonly string[], w: number, h: number, { scale, em }: HdrRoom,
  { icon: withIcon, toggle: withToggle, short }: { icon: boolean; toggle: boolean; short: boolean }): Cell | null {
  if (look === "corner" && !(withIcon && withToggle)) return null;
  const row = look === "row", air = row ? 5 : look === "corner" ? 8 : 11;
  let icon = 0, toggle = 0, space: number, side: number;
  if (row) {
    side = between(6, w * .042, 28); space = between(6, Math.min(h * .2, w * .04), 26);
    icon = between(18, h * .4, Math.min(96, w * .15)); toggle = between(36, Math.min(h * .86, 26 + h * .45), Math.min(132, w * .2));
  } else if (look === "stack") {
    side = between(5, w * .05, 30); space = between(3, h * .035, 22);
    icon = between(18, Math.min(h * .25, w * .34), 120); toggle = between(36, Math.min(h * .3, w * .34), 130);
  } else {
    side = between(7, Math.min(w, h) * .085, 24); space = between(3, h * .05, 14);
    icon = between(18, Math.min(h * .25, w * .2), 60); toggle = between(36, Math.min(h * .4, w * .34), 100);
    if (icon + toggle + 6 > w - 2 * side) return null;
  }
  if (!withIcon) icon = 0;
  if (!withToggle) toggle = 0;
  const text = w - 2 * side - (row ? (icon && icon + space) + (toggle && toggle + space) : 0);
  // The longest names that stand whole in the smallest letters, all of them long or all of them short; without `short` they
  // have to be the first.
  const first = names.map((some) => some.findIndex((name) => em(name) * NAME <= text)), word = Math.max(...words.map(em));
  if (first.some((i) => i < 0 || (!short && i > 0)) || word * SMALL > text) return null;
  const wording = names.map((some) => Math.min(some.length - 1, Math.max(...first)));
  const widest = Math.max(...names.map((some, i) => em(some[wording[i]])));
  const want = row ? between(NAME, Math.min(5.5 + h * .17, 7 + w * .05), 46) : between(NAME, Math.min(5 + h * .1, 6 + w * .055), 52);
  /** What everything takes of the height. */
  const lines = (name: number) => (name + small(name)) * LINE, small = (name: number) => Math.max(SMALL, Math.min(name * WORD, text / word));
  const high = (name: number, sign: number, flip: number) => row ? Math.max(lines(name), sign, flip * FLAT) : look === "corner" ? Math.max(sign, flip * FLAT) + space + lines(name)
    : (sign && sign + space) + lines(name) + (flip && flip * FLAT + space);
  let name = Math.max(NAME, Math.min(want * scale, text / widest));
  // Too high: the letters give way to the smallest, then symbol and switch, all by the same share.
  if (high(name, icon, toggle) > h - air) {
    const least = { icon: icon && 18, toggle: toggle && 36 };
    if (high(NAME, least.icon, least.toggle) > h - air) return null;
    const at = (part: number) => [NAME + (name - NAME) * part, least.icon + (icon - least.icon) * part, least.toggle + (toggle - least.toggle) * part] as const;
    let low = 0, up = 1;
    for (let i = 0; i < 12; i++) { const middle = (low + up) / 2; if (high(...at(middle)) > h - air) up = middle; else low = middle; }
    [name, icon, toggle] = at(low);
  }
  return { look, icon, toggle, name, small: small(name), space, side, text, wording };
}

/** What a place of this size shows: whole names first, then the switch, then the symbol. */
function cell(names: readonly (readonly string[])[], words: readonly string[], w: number, h: number, room: HdrRoom, toggles: readonly boolean[] = [true, false]): Cell & { whole: boolean } {
  // The usual look for the place, unless the other one has clearly larger letters; the third only where neither fits.
  const liking = { row: w >= h * 1.9 ? 1.1 : 1, stack: w >= h * 1.9 ? 1 : 1.1, corner: .5 };
  for (const short of [false, true]) for (const toggle of toggles) for (const icon of [true, false]) {
    const found = (["row", "stack", "corner"] as const).flatMap((look) => drawn(look, names, words, w, h, room, { icon, toggle, short }) ?? []);
    if (found.length) return { ...found.reduce((a, b) => b.name * liking[b.look] > a.name * liking[a.look] ? b : a), whole: !short };
  }
  // Too narrow for a word at all: what is left ends in "…".
  return { look: "stack", icon: 0, toggle: 0, name: NAME, small: SMALL, space: 2, side: 4, text: w - 8, wording: names.map((some) => some.length - 1), whole: false };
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
      const cw = (width - (cols - 1) * gap) / cols, ch = (height - (rows - 1) * gap) / rows, face = cell(names, words, cw, ch, room), free = chip ? 0 : places - shown;
      // As many as possible, then readable, then the largest letters, rather below each other than side by side; an empty
      // place looks unfinished.
      const next = [shown, +face.whole, +(face.toggle > 0), +(face.icon > 0), face.name * (cols > 1 ? .8 : 1) * (free ? .85 : 1), Math.min(ch, cw / 3.2)], other = next.findIndex((value, i) => Math.abs(value - (rank[i] ?? -1)) > .01);
      if (best && (other < 0 || next[other] < rank[other])) continue;
      const { whole: _, ...rest } = face;
      best = { ...rest, cols, rows, shown, chip, chipSize: chip && chip !== "cell" ? FINGER : 0, width: cw, height: ch };
      rank = next;
    }
  };
  look(w, h, null);
  if (!best) {
    look(w, h, "cell");
    if (w - FINGER - gap >= least) look(w - FINGER - gap, h, "side");
    if (h - FINGER - gap >= FINGER) look(w, h - FINGER - gap, "below");
  }
  if (best) return best;
  const { whole: _, ...all } = cell([["HDR"]], words, w, h, room, [false]);
  return { ...all, cols: 1, rows: 1, shown: 0, chip: "all", chipSize: 0, width: w, height: h };
}

/** The switches with a quiet line of `line` px below them, or null where it would cost them something: all of them are there,
 * each with symbol, whole name and switch. */
export function withLine(names: readonly (readonly string[])[], words: readonly string[], room: HdrRoom, line: number): HdrFace | null {
  const less = hdrFace(names, words, { ...room, height: room.height - line });
  return !less.chip && less.icon && less.toggle && less.look !== "corner" && less.height >= 46 && !less.wording.some(Boolean) ? less : null;
}
