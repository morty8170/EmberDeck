// One switch as a card of its own on a phone or tablet (SoloTile.tsx draws it): symbol, name and state, one below the other
// or, on flat cards, beside each other, as large as the card allows. Pure, `em` says how wide a text is. The sizes depend on
// the card alone, not on the switch or its state: cards of one size beside each other look alike, and nothing jumps at a
// touch. What a text does not find room for changes its wording: two lines where the card is high enough, else a shorter one.

/** What a switch says, the longest wording first. `live`: the state is one (on, off, muted); otherwise it only explains the
 * name and is left out where it does not fit whole. */
export interface SoloText { names: readonly string[]; states: readonly string[]; live: boolean }
export interface SoloRoom {
  /** The card in px, and the person's text size. */
  width: number; height: number; scale: number;
  /** The width of a text in em, in the name's weight or (`light`) in the state's. */
  em: (text: string, light?: boolean) => number;
  /** The widest name among the switches (em): all of them are drawn as large as this one may be. */
  widest: number;
}
export interface SoloLine { text: string; lines: number; font: number; width: number }
/** Sizes in px: the symbol above ("stack") or beside ("row") the texts, the space between them and at the sides, the name
 * and the state (null: left out). */
export interface SoloFace { look: "stack" | "row"; icon: number; gap: number; side: number; name: SoloLine; state: SoloLine | null }

/** The smallest name, state and symbol; the height of a line (em). */
const NAME = 13, STATE = 12, ICON = 20, LINE = 1.22;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const high = (line: SoloLine | null) => line ? line.lines * line.font * LINE : 0;

/** The width of a text in two lines, broken at a space or behind a hyphen (em); one that cannot be broken never fits. */
export function halved(text: string, em: (text: string) => number): number {
  let best = Infinity;
  for (const at of text.matchAll(/ |-(?=.)/g)) {
    const end = at.index + (at[0] === "-" ? 1 : 0);
    best = Math.min(best, Math.max(em(text.slice(0, end)), em(text.slice(at.index + 1))));
  }
  return best;
}

/** A text for `room` px at `font` px: whole, in two lines (`tall`), a little smaller, or shorter, in this order; null when
 * even the shortest is too wide at the smallest size. */
function fitted(wordings: readonly string[], room: number, font: number, least: number, tall: boolean, em: (text: string) => number): SoloLine | null {
  const line = (text: string, size: number): SoloLine => ({ text, lines: 1, font: size, width: em(text) * size });
  for (const text of wordings) {
    const own = room / em(text), half = halved(text, em);
    if (own >= Math.max(least, font * .88)) return line(text, Math.min(font, own));
    if (tall && room / half >= font) return { text, lines: 2, font, width: half * font };
    if (own >= Math.max(least, font * .76)) return line(text, own);
  }
  for (const text of wordings) if (room / em(text) >= least) return line(text, room / em(text));
  return null;
}

/** A name no wording of which fits one line, in two of smaller letters (as small as a state's) rather than with a "…": a
 * person's own power plan. */
function folded(wordings: readonly string[], room: number, font: number, height: number, em: (text: string) => number): SoloLine | null {
  for (const text of wordings) {
    const half = halved(text, em), size = Math.min(font, room / half, height / (2 * LINE));
    if (size >= STATE) return { text, lines: 2, font: size, width: half * size };
  }
  return null;
}

export function soloFace({ names, states, live }: SoloText, { width: w, height: h, scale, em, widest }: SoloRoom): SoloFace {
  const least = between(NAME, NAME * scale, 16), light = (text: string) => em(text, true);
  const row = w >= h * 1.75;
  const side = row ? between(6, w * .045, 32) : between(4, w * .04, 32);
  // (Beside large letters it takes less of the width, or a higher card of the same width would have smaller ones.)
  const icon = row ? between(24, Math.min(h * .5, w * .175 / between(1, scale, 1.2)), 120) : between(ICON, Math.min(w * .42, h * .36), 96 + Math.min(w, h) * .12);
  const gap = row ? between(7, icon * .28, 30) : between(2, h * .035, 18);
  const room = w - 2 * side - (row ? icon + gap : 0);
  /** The last wording on a card too narrow for any ("…" in the end). */
  const last = (wordings: readonly string[], font: number): SoloLine => ({ text: wordings[wordings.length - 1], lines: 1, font, width: room });
  const want = row ? Math.min(7 + h * .155, 46) : Math.min(5 + h * .115, 18.6 + Math.min(w, h) * .043);
  const font = Math.max(least, Math.min(want * scale, room / widest * (row ? .97 : .87)));
  // Name and state have the card's height (row) or what the symbol leaves of it.
  const space = h * .92 - (row ? 0 : ICON + gap), lines = space * (row ? .8 : 1);
  const name = fitted(names, room, Math.min(font, space / (2 * LINE)), NAME, (font * 2 + STATE) * LINE <= lines, em)
    ?? folded(names, room, font, live ? lines - STATE * LINE : lines, em) ?? last(names, NAME);
  const small = Math.max(STATE * between(1, scale, 1.2), font * .8), left = row ? lines - high(name) : h * .94 - gap - high(name);
  // The symbol keeps its size whatever the state says: a long state has two lines only where they fit beside that.
  const symbol = row ? icon : between(ICON, left - small * LINE, icon);
  const state = live || small * LINE <= left - (row ? 0 : ICON) ? fitted(states, room, small, STATE, live && small * 2 * LINE <= left - (row ? 0 : symbol), light) ?? (live ? last(states, STATE) : null) : null;
  return { look: row ? "row" : "stack", icon: symbol, gap, side, name, state };
}
