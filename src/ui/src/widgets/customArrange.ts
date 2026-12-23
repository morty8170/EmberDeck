// How the blocks of a built widget share a card on a phone or tablet (CustomDevice.tsx draws it). The arrangement chosen
// at the PC is a wish: it stays where its blocks read about as well as in any other; a narrow card stacks them, a flat
// one puts them beside each other. The blocks keep their order, buttons and switches have one size of at least a finger,
// values beside each other are equally wide where that leaves all names whole, else as wide as they need, and what has no
// room is "+N". Pure: no React and no page, the room says how wide letters are, so the same card always gets the same
// arrangement and tests can ask for every size.
import type { BlockType, CustomWidget } from "../custom";
import { flow, lettersOf, lineOf, type Letters, type Measure } from "./direct/lines";

/** One block as the arrangement sees it. `text`: a number, at the widest it will soon be ("888" for "9 %"), so nothing
 * jumps while it changes, or words, which may take several lines. `states`: what a button or switch says under its name,
 * the longest wording first, each at its widest. `sign`: a button has a symbol; `away`: a switch that does not answer;
 * `tap`: a value with an action, on a surface of its own. */
export interface Piece { type: BlockType | "more"; label: string; text: string; words?: boolean; unit?: string; states?: readonly string[]; sign?: boolean; away?: boolean; tap?: boolean; size?: "s" | "m" | "l" }
/** The card's room (px), the person's text size and how wide a text is in this device's letters (in em; default: the mean
 * widths of evenRow.ts). */
export interface Room { width: number; height: number; scale: number; em?: Measure }
/** "stack": label, value and sign one below the other; "line": label at the left, value at the right. */
export type Look = "stack" | "line";
/** How a block is drawn in its place, sizes in px: the main text and its lines, the unit (`under`: below the number), the
 * label and its lines, `mark`: a ring's diameter (`inside`: it holds the number), a bar's thickness, a graph's height (its
 * width in a line), the height of a switch or of a button's symbol (0: no sign). `good`: how well it reads. `cut`: a text
 * ends early; `parts`, `labelParts`: its lines where a word alone is too long, each to end for itself; `head`: what stands
 * there of a longer text, up to a whole word. */
export interface Face {
  look: Look; font: number; lines: number; unit: number; under: boolean; label: number; labelLines: number; mark: number; inside: boolean;
  good: number; cut: boolean; parts?: string[]; labelParts?: string[]; head?: string; button?: ButtonFace;
}
/** More of a button or switch: the state under its name (0: no room; `low`: beside the sign above it, on a tile hardly
 * higher than a finger) and which of its wordings, the margin at its sides, the space between sign and name, and the room
 * its name and state take, the same for all beside each other. */
export interface ButtonFace { state: number; says: number; low: boolean; pad: number; space: number; wide: number; tall: number }
/** `over`, `amid`, `below`: room left free above the label, between it and the number and below that, so the labels and
 * numbers beside each other stand at one height. */
export interface Cell extends Face { at: number; width: number; over: number; amid: number; below: number }
/** `gap`: between the blocks of a row (of the plan: of its widest), `apart`: between the rows. `card`: buttons have no room for a finger or there is
 * more to see, so the card itself is one button that opens all; `foot`, `aside`: the room its "+N" has below the rows or at
 * the right of them (px). `slim`: the width of "+N" where it is a narrow column beside the rows, which leaves names more
 * room than a place of its own (0: it has one, or nothing is hidden). */
export interface Plan { rows: { height: number; tiles: boolean; gap: number; cells: Cell[] }[]; gap: number; apart: number; hidden: number; card: boolean; slim: number; aside: number; foot: number }

/** A finger; the height of a line of words and of a number (em); a tile's two borders. */
const FINGER = 44, LINE = 1.25, NUMBER = 1.12, EDGE = 2;
/** The smallest letters (px): of a number or word, and of a name, a unit or a state. A larger text size asks for more, but
 * for its last tenth: letters a little smaller are better than a name that ends early. */
const WORD = 13, SMALL = 12;
const floor = (s: number) => Math.max(1, s / 1.1);
/** A name that ends early has at least this much room (em), or most of its own width; else nobody knows what it says. A
 * unit longer than this (em) stands below its number where that makes the number much larger. */
const STUB = 4.6, MOST = .85, LONG = 2.6;
/** Below that a block reads badly. */
const PLAIN = .1;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const pressed = (p: Piece) => p.type === "button" || p.type === "toggle" || p.type === "more";

interface Words { font: number; lines: number; cut: boolean; parts?: string[]; head?: string }
/** The first lines of a text, the last of them with all that is left. */
const shorten = (lines: string[], shown: number) => [...lines.slice(0, shown - 1), lines.slice(shown - 1).reduce((a, b) => a + (!a || /\S-$/.test(a) ? "" : " ") + b, "")];
/** The last line there is room for, "…" after the last whole word that leaves it room (and never alone on a line). */
function ended(line: string, room: number, letters: Letters): string {
  const words = line.split(" ");
  while (words.length > 1 && lineOf(words.join(" ") + " …", letters) > room) words.pop();
  return words.join(" ").replace(/[\s.,;:–-]+$/, "") + "\u00a0…";
}
/** The largest letters from `most` down to `least` px at which a text stands whole in `w` × `h` px; else the least ones,
 * ended after the lines that have room. No word is broken: with one that no line can hold each of the `parts` ends for
 * itself. `calm`: one line rather than two while its letters are at least that part of theirs; `high`: the most lines. */
export function wordsFit(text: string, w: number, h: number, most: number, least: number, letters = lettersOf(), calm = 1, high = Infinity): Words {
  const line = w / (lineOf(text, letters) + .01);
  // No larger letters could stand whole in this room, however well the lines are filled.
  const top = Math.min(most, 1.03 * h / LINE, 1.02 * Math.max(line, Math.sqrt(h * line / LINE)));
  for (let font = Math.max(least, top); ; font = Math.max(least, font * .95)) {
    const { lines, long } = flow(text, w / font, letters), room = Math.min(high, Math.floor(h / (font * LINE) + .03));
    if (!long && lines.length <= room) return lines.length > 1 && line >= Math.max(least, font * calm) ? { font: line, lines: 1, cut: false } : { font, lines: lines.length, cut: false };
    if (font > least) continue;
    const shown = Math.max(1, Math.min(room, lines.length)), parts = lines.slice(0, shown);
    if (shown < lines.length) parts[shown - 1] = ended(parts[shown - 1], w / font, letters);
    return { font, lines: shown, cut: true, ...(long ? { parts } : { head: parts.join(" ") }) };
  }
}
/** The same for a name: where it ends early each of its lines ends for itself, so "…" stands where the room ends. */
function nameFit(text: string, w: number, h: number, most: number, least: number, letters: Letters, calm: number, high?: number): Words {
  const words = wordsFit(text, w, h, most, least, letters, calm, high);
  return words.cut ? { ...words, head: undefined, parts: shorten(flow(text, w / words.font, letters).lines, words.lines) } : words;
}

/** The largest number from `most` down to `least` px with its unit beside it. A long unit stands under it where that makes
 * the number much larger, a short one only where it has no room else (`stacks`: may it). The unit is half as large, never
 * below 12 px. */
function numberFit(p: Piece, w: number, h: number, most: number, least: number, { em }: Letters, stacks = true) {
  const digits = em(p.text), unit = p.unit ? em(p.unit) : 0;
  const small = (font: number) => unit ? Math.max(Math.min(SMALL, font), font * .5) : 0;
  const wide = (font: number, under: boolean) => under ? Math.max(digits * font, unit * small(font)) : digits * font + (unit && .16 * font + unit * small(font));
  // The largest one of which `each` times its size and `units` times its unit's fill `room`.
  const fill = (room: number, each: number, units: number) => {
    const large = room / (each + units * .5), plain = (room - units * SMALL) / each;
    return large >= 24 || !units ? large : plain >= 12 ? Math.min(24, plain) : room / (each + units);
  };
  const sized = (font: number) => (font > least - .01 ? Math.max(least, font) : 0), top = Math.max(most, least);
  const beside = sized(Math.min(top, h / NUMBER, fill(w, digits + (unit && .16), unit))), below = unit && stacks && (unit > LONG || !beside) ? sized(Math.min(top, w / digits, fill(w, 0, unit), fill(h, NUMBER, 1.15))) : 0, under = below > beside * 1.15;
  const font = under ? below : beside;
  return font ? { font, unit: small(font), under, wide: wide(font, under) } : null;
}

/** How much better a size reads than a plain one; nothing is gained beyond `top`. */
const rate = (value: number, plain: number, top: number) => Math.log(clamp(plain * .6, value, top) / plain);
const blank: Omit<Face, "good" | "look"> = { font: 0, lines: 1, unit: 0, under: false, label: 0, labelLines: 0, mark: 0, inside: false, cut: false };
const named = (label: Words | null) => label ? { label: label.font, labelLines: label.lines, labelParts: label.parts } : {};
const ends = (value: object | null) => !!value && "cut" in value && !!value.cut;
/** A place much higher than wide stays empty above and below. */
const empty = (w: number, h: number) => .8 * Math.max(0, Math.log(h / w / 1.3));
/** A short unit below its number reads worse than beside it. */
const torn = (p: Piece, value: { under?: boolean }, em: Measure) => (value.under && em(p.unit ?? "") <= LONG ? .8 : 0);
/** What a text that ends early costs: a word or name much, a long text the less the more of it stands there. */
const missing = (p: Piece, value: { font: number; lines: number; cut?: boolean } | null, w: number, letters: Letters) => !value?.cut ? 0 : isStory(p) ? .7 * (1 - value.lines * w / value.font / lineOf(p.text, letters)) : .7;
/** A text to read rather than a word to see. */
export const isStory = (p: Piece) => !!p.words && p.text.length > 16;

const measures = (p: Piece) => p.type === "ring" || p.type === "bar" || p.type === "graph";
/** The height of a bar with the space above it: on a low place it is closer to its number (customDevice.css). */
const barred = (mark: number) => mark + Math.min(mark * .9, 1.5 + (mark - 4) * 1.35);
/** The number alone, without its ring, bar or graph. */
const bare = (p: Piece): Piece => (measures(p) ? { ...p, type: "value" } : p);
/** A block that shows something, in `w` × `h` px; null: it does not read there. `any`: better small than not at all;
 * `shared`: others beside it. Where a ring, bar or graph has no room its number stands alone. */
function reading(p: Piece, look: Look, w: number, h: number, letters: Letters, any: boolean, shared: boolean): Face | null {
  if (!measures(p)) return drawn(p, look, w, h, letters, any, shared);
  const face = any ? null : drawn(p, look, w, h, letters, any, shared), number = face ? null : drawn(bare(p), look, w, h, letters, any, shared);
  return number ? { ...number, good: number.good - .5 } : face;
}
/** The largest number a place of this size likes: it grows with the smaller side. */
const topOf = (side: number, s: number) => clamp(16, 8 + .34 * side, 120) * s;
function drawn(p: Piece, look: Look, w: number, h: number, letters: Letters, any: boolean, shared: boolean): Face | null {
  if (p.tap) { w -= 16; h -= 6; }
  const { s, em } = letters, name = SMALL * floor(s), least = any ? 9 : WORD * floor(s), story = isStory(p);
  if (p.type === "image") return { ...blank, look, good: rate(Math.min(w, h * 1.3), 60, 190) - .2 };
  const top = topOf(Math.min(w * (shared ? 1.1 : .8), h), s);
  if (look === "line" && !(story && p.label)) {
    const alone = p.type === "ring" && !shared, high = alone ? h : Math.min(h, 84 * s), bar = p.type === "bar" ? clamp(4, high * .1, 8) : 0, tall = high - (bar && bar + 4);
    if (story) {
      const words = wordsFit(p.text, w, h, clamp(least, .3 * high, 20 * s), name, letters);
      return { ...blank, ...words, look, good: rate(words.font, 14, 20) - missing(p, words, w, letters) };
    }
    // A ring holds its number from a finger's height on, else it is a small sign in front of the label. One alone on a
    // flat card stands beside its number where that is much larger then.
    const title = clamp(name, (alone ? .2 : .32) * tall, (alone ? 30 : 17) * s), ring = p.type !== "ring" ? 0 : alone ? Math.min(280 * s, clamp(tall * .8, w - 18 - em(p.label) * title, tall)) : Math.min(tall, 72 * s), held = ring >= FINGER ? numberFit(p, ring * .7, ring * .66, ring * .3, 12, letters) : null;
    // The value leaves the label its room, at least half of the line for a long one.
    const most = clamp(least, .46 * tall, 30 * s), own = em(p.label) * name + .5, free = (lead: number) => w - lead - (p.label ? 10 + Math.min(own, (w - lead) / 2 - 10) : 0);
    const out = alone && held && (numberFit(p, free(ring + 8), tall, most, least, letters, false)?.font ?? 0) > held.font * 1.3, dial = out ? null : held;
    const lead = ring && (held ? ring : Math.min(ring, 26 * s)) + 8, room = free(lead);
    const value = dial ? null : p.words ? nameFit(p.text, room, tall, most * .9, name, letters, 1) : numberFit(p, room, tall, most, least, letters, false);
    if (!dial && !value) return null;
    const taken = !value ? 0 : "wide" in value ? value.wide : Math.min(room, em(p.text) / value.lines * value.font);
    const rest = w - lead - (value ? taken + 10 : 0);
    const label = p.label ? nameFit(p.label, rest, tall, title, name, letters, alone ? .7 : 1) : null;
    if (label && !any && (rest < Math.min(own * MOST, STUB * name) - .5 || (alone && label.cut))) return null;
    // A graph is a small line between label and value where there is room for it.
    const between = rest - (label ? Math.min(rest, em(p.label) / label.lines * label.font) + 12 : 0), graph = p.type === "graph" && between > 36 ? between : 0;
    const used = lead + taken + (label ? em(p.label) / label.lines * label.font : 0) + graph;
    return { ...blank, ...(dial ?? value), ...named(label), look, mark: bar || (dial ? ring : lead && lead - 8) || graph, inside: !!dial,
      cut: !!label?.cut || ends(value), good: rate((dial ?? value)!.font, 14, 72) - .1 - (label?.cut ? .45 : 0) - (ends(value) ? .7 : 0) - (p.type === "graph" && !graph ? .3 : 0) - (alone ? 0 : .3 * Math.max(0, Math.log(w / (used * 2 + 40)))) - empty(w, h) };
  }
  // The label takes one line, or more where that keeps it whole and the value still has its half. A bar or graph has room
  // before the label gets larger.
  const bar = p.type === "bar" ? clamp(4, h * .065, 16) : 0, sign = bar ? barred(bar) : p.type === "graph" ? (any ? 4 : 20) : 0;
  const title = clamp(name, Math.min((10 + .032 * Math.min(w, h * 1.4)) * s, sign ? (h - sign - least * NUMBER - 1) / LINE : Infinity), 18 * s);
  const headline = (share: number) => nameFit(p.label, w, Math.max(name * LINE, h * share), title, name, letters, .85);
  let label = p.label ? headline(.3) : null;
  if (label?.cut) { const taller = headline(.5); if (!taller.cut || taller.lines > label.lines) label = taller; }
  let room = h - (label ? label.lines * label.font * LINE + clamp(0, h * .02, 6) : 0);
  const cut = !!label?.cut, less = (cut ? .45 : 0) + (story ? 0 : empty(w, h));
  if (cut && w < Math.min(em(p.label) * name * MOST, STUB * name) - .5 && !any) return null;
  if (p.type === "ring") {
    const mark = Math.min(w, room, 280 * s), dial = mark >= (any ? 20 : 42) ? numberFit(p, mark * .735, mark * .66, mark * .3, any ? 7 : 12, letters) : null;
    return dial && { ...blank, ...dial, ...named(label), look, mark, inside: true, cut, good: rate(dial.font, 14, 72) - less - torn(p, dial, em) };
  }
  const mark = bar || (sign && Math.max(sign, room * .5));
  room -= bar ? sign : mark;
  const value = p.words ? wordsFit(p.text, w, room, story ? clamp(name, (10 + .045 * Math.sqrt(w * h)) * s, 30 * s) : top * .75, story ? name : least, letters, story ? 1 : .8) : numberFit(p, w, room, top, least, letters);
  if (!value || room < (story ? name : least)) return null;
  return { ...blank, ...value, ...named(label), look, mark, cut: cut || ends(value),
    good: (story ? rate(value.font, 14, 22) : rate(value.font, 14, 72)) - less - missing(p, "lines" in value ? value : null, w, letters) - torn(p, "under" in value ? value : {}, em) + (p.type === "graph" ? .2 * rate(mark, 24, 120) : 0) };
}

/** A block on a card that is one button itself: a switch is a dot and its name, a button and a picture their name, a long
 * text its beginning, a value stands beside its label or below it. `any`: the only one there, however little it says. */
function listed(p: Piece, look: Look, w: number, h: number, letters: Letters, any: boolean): Face | null {
  const dot = p.type === "toggle" ? 8 : 0, story = isStory(p);
  if (story) return drawn({ ...p, label: "" }, "line", w, h, letters, any, true);
  if (!nameOnly(p)) return drawn(bare(p), look, w, h, letters, any, true);
  const { s, em } = letters, least = WORD * floor(s), across = w - (dot && dot + 7), words = nameFit(p.label, across, h, clamp(least, .36 * h, 17 * s), least, letters, .85, 2);
  if (words.cut && !any && across < Math.min(em(p.label) * least * MOST, STUB * least) - .5) return null;
  return { ...blank, ...words, look, mark: dot, good: rate(words.font, 14, 72) - .1 - (words.cut ? .7 : 0) };
}

/** Where the sign of a button stands – a switch, or the symbol of what it does: above its name, beside it (a switch at the
 * right end), or – where a name has no room beside one – not at all; surface and word say on or off then, too. */
type Place = "above" | "beside" | "none";
/** A button or switch in `w` × `h` px, its state below its name where a line is left for it. For a whole name first the
 * sign beside it, then the margins give way. */
function control(p: Piece, place: Place, w: number, h: number, letters: Letters, any: boolean): Face | null {
  let found: Face | null = null;
  for (const tight of [0, 1, 2]) {
    const face = controlFace(p, place, w, h, letters, any, tight);
    if (face && !face.cut) return face;
    found = face ?? found;
  }
  return found;
}
function controlFace(p: Piece, place: Place, w: number, h: number, letters: Letters, any: boolean, tight: number): Face | null {
  const { s, em } = letters, least = any ? 9 : SMALL * floor(s), toggle = p.type === "toggle";
  const signed = place !== "none" && (toggle || !!p.sign), above = signed && place === "above", small = toggle ? 18 : 16;
  // The proportions of the other cards of buttons (direct/evenGrid.ts).
  const pad = tight > 1 ? (signed && !above ? 6 : 3) : signed && !above ? clamp(8, w * .06, 24) : clamp(5, w * .045, 16);
  const large = tight && !above ? small : toggle ? clamp(small, (above ? .22 : .4) * h, 34) : above ? clamp(small, Math.min(.36 * h, .42 * w), 132) : clamp(small, Math.min(.46 * h, .2 * w), 96);
  const space = !signed ? 0 : above ? clamp(2, .05 * h, 18) : toggle ? clamp(5, pad * .8, 14) : clamp(4, .3 * large, 24);
  const across = w - EDGE - 2 * pad - (signed && !above ? large * (toggle ? 1.75 : 1) + space : 0), down = h - EDGE - clamp(2, .05 * h, 12) - (above ? small + space : 0);
  if ((across < 20 || down < least) && !any) return null;
  const most = clamp(least, (!signed ? 8 + .07 * Math.min(w, h * 1.6) : Math.max(13.5, above ? 7.5 + .062 * Math.min(w, h * 1.4) : 8.5 + .11 * h)) * s, 34 * s), under = (font: number) => Math.max(12, font * .8);
  // Two lines, three only for a name that would end early else, never more.
  const names = (room: number) => { const whole = nameFit(p.label, across, room, most, least, letters, .72, 2); return whole.cut ? nameFit(p.label, across, room, most, least, letters, 1, 3) : whole; };
  let name = names(down), state = 0, says = 0;
  if (p.states?.length) for (const line of [under(name.font), 12]) {
    const lower = names(down - line * LINE), size = Math.min(under(lower.font), down / LINE - lower.lines * lower.font);
    const short = p.states.findIndex((text) => em(text) * size <= across), at = short < 0 ? p.states.findIndex((text) => em(text) * 12 <= across) : short;
    if (lower.cut === name.cut && size >= 11.99 && lower.font > name.font * .72 && at >= 0) { name = lower; says = at; state = Math.max(12, Math.min(size, across / em(p.states[at]))); break; }
  }
  if (name.cut && across < Math.min(em(p.label) * least * MOST, STUB * least) - .5 && !any) return null;
  // Above its name the sign takes what the texts leave.
  const mark = !signed ? 0 : above ? clamp(small, down + small - (name.lines * name.font + state) * LINE, large) : large;
  const low = !state && above && p.states?.length ? p.states.findIndex((text) => em(text) * 12 + (p.away ? 0 : mark * (toggle ? 1.75 : 1) + 5) <= across) : -1;
  if (low >= 0) { state = 12; says = low; }
  return { ...blank, look: signed && !above ? "line" : "stack", font: name.font, lines: name.lines, parts: name.parts, mark, cut: name.cut, button: { state, says, low: low >= 0, pad, space, wide: across, tall: 0 },
    good: (p.type === "more" ? 0 : rate(name.font, 13, 22) * .7 - (name.cut ? .6 : 0) - (p.states?.length && !state ? .4 : 0) - (signed ? 0 : toggle ? .6 : p.sign ? .3 : 0)) - .5 * Math.max(0, Math.log(h / w / 1.15)) - .3 * Math.max(0, Math.log(w / h / 5.5)) - .35 * Math.max(0, name.lines - 2) };
}

/** A block that is only its name on a card that is one button. */
const nameOnly = (p: Piece) => p.type === "button" || p.type === "toggle" || p.type === "image";
/** The least height at which a block reads in a place `w` px wide, and how much of the spare height it takes. */
function needs(p: Piece, look: Look, live: boolean, w: number, height: number, letters: Letters): [least: number, grow: number, more: number] {
  // A unit with no room beside its number stands below it.
  const { em, half } = letters, m = floor(letters.s), inner = w / m - (p.tap ? 16 : 0);
  const below = look === "stack" && p.unit && p.type !== "ring" && em(p.text) * WORD + .16 * WORD + em(p.unit) * SMALL > inner ? 13 : 0;
  // `more`: a second line for a label that has no room in one.
  const more = look === "stack" && p.label && !nameOnly(p) && em(p.label) * SMALL > inner && half(p.label) * SMALL <= inner ? SMALL * LINE * m : 0;
  if (!live) return [(look === "line" || !p.label || nameOnly(p) || isStory(p) ? 17 : 30 + below) * m, 1, more];
  if (pressed(p) || p.tap) return [Math.min(FINGER, height), .8, 0];
  if (look === "line") return [(p.type === "bar" ? 26 : p.type === "image" ? 40 : 19) * m, 1, 0];
  const own = { ring: [44, 1.6], bar: [25, 1], graph: [40, 1.5], image: [44, 1.8], text: [16, 1], value: [15, 1] }[p.type as "ring"];
  return [(own[0] + (p.label && p.type !== "image" ? 15 : 0) + below) * m, own[1], more];
}

/** What a block may do with its name where columns are narrow: keep it on one line, take two, or end early. */
type Names = 0 | 1 | 2;
/** The width a block asks for (px): its name, and its number between the smallest letters (`reach` 0; -1: with no space to
 * the next one but the gap) and the largest a row `h` px high has room for (1). */
function asked(p: Piece, look: Look, live: boolean, h: number, reach: number, names: Names, letters: Letters): number {
  const { s, em } = letters, m = floor(s), name = SMALL * m, word = WORD * m, flat = look === "line", space = reach < 0 ? 1 : 6;
  reach = Math.max(0, reach);
  if (p.type === "more") return FINGER;
  if (live && pressed(p)) return Math.max(FINGER, letters.half(p.label) * name + 10 + EDGE);
  const two = names && h >= 2 * name * LINE + (nameOnly(p) ? 0 : 16 * m), wide = (text: string) => { const own = two ? letters.half(text) : em(text); return names > 1 ? Math.min(own, Math.max(STUB, own * .6)) : own; };
  if (!live && nameOnly(p)) return (p.type === "toggle" ? 15 : 0) + wide(p.label) * word + space / 3;
  if (p.type === "image") return FINGER + reach * Math.max(0, Math.min(h * 1.2, 300) - FINGER);
  const label = p.label && !(isStory(p) && !live) ? wide(p.label) * name : 0;
  if (isStory(p)) return Math.max(label, 9 * word);
  const tall = h - (flat || !label ? 0 : name * LINE + 2) - (p.type === "bar" ? 10 : p.type === "graph" && live ? h * .3 : 0);
  if (p.type === "ring" && live && !flat) return Math.max(label, FINGER + reach * Math.max(0, Math.min(tall, 280 * s) - FINGER)) + space;
  const font = word + reach * Math.max(0, (flat ? clamp(word, .46 * h, 30 * s) : Math.min(tall / NUMBER, topOf(h, s))) - word), unit = p.unit ? em(p.unit) : 0, small = unit * Math.max(name, font * .5);
  const value = p.words ? (two ? letters.half(p.text) : em(p.text)) * Math.max(name, font * .75) : unit > LONG && !flat ? Math.max(em(p.text) * font, small) : em(p.text) * font + (unit && .16 * font + small);
  return (flat ? label + (label && 10) + value + (p.type === "ring" && live ? 34 * s : 0) + space / 3 : Math.max(label, value) + space) + (p.tap ? 18 : 0);
}
/** The columns of rows that stand below each other: equally wide (as far as `weights` say so) where every block has what it
 * asks for then, else the ones that need more are wider. The numbers get smaller first, then names take two lines, then
 * the longest names end early. */
function columnsOf(rows: readonly number[][], weights: readonly number[], pieces: readonly Piece[], look: Look, live: boolean, room: number, h: number, letters: Letters): number[] {
  const ask = (reach: number, names: Names) => weights.map((_, i) => Math.max(...rows.map((row) => asked(pieces[row[i]], look, live, h, reach, names, letters))));
  /** The largest numbers for which the columns have room (-2: none). */
  const most = (names: Names) => {
    const high = sum(ask(1, names));
    if (high <= room) return 1;
    let low = 0, own = sum(ask(0, names));
    if (own > room) return sum(ask(-1, names)) > room ? -2 : -1;
    // What they ask for grows faster and faster, so a step along the straight line is never too long.
    for (let i = 0; i < 3; i++) { low += (1 - low) * (room - own) / (high - own); own = sum(ask(low, names)); }
    return low;
  };
  let names: Names = 0, reach = most(0);
  if (reach < .6) { const two = most(1); if (two * (two > 0 ? .7 : 1) > reach) { names = 1; reach = two; } }
  if (reach < -1) { names = 2; reach = most(2); }
  const own = ask(reach, names), widths = [...own], tight = reach < -1;
  let left = room, open = own.map((_, i) => i);
  while (open.length) {
    // Room to spare: the others share it. Too little: the widest give way.
    const level = left / sum(open.map((i) => (tight ? 1 : weights[i]))), fixed = open.filter((i) => (tight ? own[i] < level : own[i] > level * weights[i]));
    if (!fixed.length) { for (const i of open) widths[i] = tight ? level : level * weights[i]; break; }
    left -= sum(fixed.map((i) => own[i]));
    open = open.filter((i) => !fixed.includes(i));
  }
  return widths;
}

/** The blocks in rows of up to `cols` places; a large one takes two, but not on a card that lists them. */
function inRows(list: readonly number[], pieces: readonly Piece[], cols: number, live = true): number[][] {
  const rows: number[][] = [];
  let used = Infinity;
  for (const at of list) {
    const size = live && cols > 1 && pieces[at].size === "l" ? 2 : 1;
    if (used + size > cols) { rows.push([]); used = 0; }
    rows[rows.length - 1].push(at); used += size;
  }
  return rows;
}

type Wish = Pick<CustomWidget, "layout" | "columns">;
interface Shape { rows: number[][]; bonus: number }
/** The arrangements worth trying: even rows of all blocks, the first one alone above the others, and buttons in rows of
 * their own beside the values' rows. A card that is one button lists its blocks in up to three columns. */
function shapes(pieces: readonly Piece[], wish: Wish, live: boolean): Shape[] {
  const all = pieces.map((_, i) => i), n = all.length, wished = wish.layout === "row" ? n : wish.layout === "column" ? 1 : wish.columns ?? 2;
  const found = new Map<string, Shape>(), add = (rows: number[][], bonus: number) => { const key = rows.join("/"), known = found.get(key); if (!known || known.bonus < bonus) found.set(key, { rows, bonus }); };
  for (let cols = 1; cols <= Math.min(n + 1, live ? 12 : 3); cols++) add(inRows(all, pieces, cols, live), live && cols === wished ? .25 : 0);
  if (!live) return [...found.values()];
  if (n > 2 && !pressed(pieces[0])) for (let cols = 2; cols <= Math.min(n - 1, 5); cols++) add([[0], ...inRows(all.slice(1), pieces, cols)], pieces[0].size === "l" ? .05 : -.6);
  const runs: number[][] = [];
  for (const at of all) { if (at && pressed(pieces[at]) === pressed(pieces[at - 1])) runs[runs.length - 1].push(at); else runs.push([at]); }
  if (runs.length > 1 && runs.length < n)
    for (let cols = 1; cols <= 6; cols++) for (let tiles = 1; tiles <= 5; tiles++)
      add(runs.flatMap((run) => inRows(run, pieces, pressed(pieces[run[0]]) ? tiles : cols)), cols === wished ? .25 : 0);
  return [...found.values()];
}
/** They depend on the kinds and sizes of the blocks only, and one card asks for the same ones many times. */
const shapesOf = new Map<string, Shape[]>();
function knownShapes(pieces: readonly Piece[], wish: Wish, live: boolean): Shape[] {
  const key = [live, wish.layout, wish.columns, ...pieces.map((p) => (pressed(p) ? "b" : "v") + (p.size ?? ""))].join();
  if (!shapesOf.has(key)) { if (shapesOf.size > 200) shapesOf.clear(); shapesOf.set(key, shapes(pieces, wish, live)); }
  return shapesOf.get(key)!;
}
/** Set like the words of a text: each row takes what has room, then as even as the same number of rows allows. Lines and
 * lists of names would be hard to read that way. */
function flowing(pieces: readonly Piece[], live: boolean, width: number, letters: Letters): Shape[] {
  if (pieces.length < 3 || (!live && pieces.some(nameOnly))) return [];
  const own = pieces.map((p) => asked(p, "stack", live, 60 * letters.s, -1, 1, letters)), set = (room: number) => {
    const rows: number[][] = [];
    let used = Infinity;
    pieces.forEach((p, at) => { if (used + own[at] > room || (live && pressed(p) !== pressed(pieces[at - 1]))) { rows.push([]); used = 0; } rows[rows.length - 1].push(at); used += own[at] + (live ? 6 : 12); });
    return rows;
  };
  const full = set(width).length;
  let even = width;
  for (let step = width / 2; step > 4; step /= 2) if (set(even - step).length === full) even -= step;
  return [{ rows: set(even), bonus: -.25 }];
}

/** What the space between the rows gets of the height that is left, at the most. */
const SHARE = .4;
/** What a list of lines costs beside places with larger numbers. */
const LISTED = .15;
/** What it costs when the rows have no space between them. */
const CLOSE = .12;
/** Numbers at least that part of the usual size make all others as small as they are. */
const ALIKE = .7;
/** A block whose number has the size of the others'. */
const counts = (p: Piece) => ["value", "bar", "graph", "ring", "text"].includes(p.type) && !p.words && p.size !== "l";
/** Numbers of the same rank get one size: the middle one, only a much longer number shrinks alone. */
function alike(cells: Cell[]) {
  const sizes = cells.map((cell) => cell.font).sort((a, b) => a - b), middle = sizes[(sizes.length - 1) >> 1], common = Math.min(...sizes.filter((font) => font >= middle * ALIKE));
  for (const cell of cells) if (cell.font > common) {
    cell.good -= rate(cell.font, 14, 72) - rate(common, 14, 72);
    cell.unit = cell.unit && Math.max(12, cell.unit * common / cell.font);
    cell.font = common;
  }
}
/** The least width of a place (px). */
const narrowest = (p: Piece, live: boolean, width: number) => (live && pressed(p) ? Math.min(FINGER, width) : 24) - .5;
/** One arrangement, or null when a block does not read in its place; false: not even the least heights have room. */
function lay({ rows: ids, bonus }: Shape, look: Look, pieces: readonly Piece[], { width, height }: Room, letters: Letters, gap: number, live: boolean, any: boolean) {
  const { s } = letters, tile = (row: number[]) => live && row.every((at) => pressed(pieces[at]));
  const span = (at: number) => !live ? 1 : ids.length === 1 ? { s: .6, m: 1, l: 1.8 }[pieces[at].size ?? "m"] : pieces[at].size === "l" ? 2 : 1;
  const buttonRows = ids.filter(tile), values = buttonRows.length < ids.length, places = Math.max(1, ...buttonRows.map((row) => sum(row.map(span)))), across = live ? gap : Math.max(gap, 12);
  // About the height of a row of values.
  const near = (height - gap * (ids.length - 1) - buttonRows.length * clamp(FINGER, height / ids.length, 60 * s)) / Math.max(1, ids.length - buttonRows.length);
  const columns = new Map<string, number[]>(), pattern = (row: number[]) => row.map(span).join(" ");
  if (live && look === "line" && ids.some((row) => row.length > 1 && !tile(row))) return null;
  const rows = ids.map((row) => {
    const weight = row.length > 1 ? 1 : { s: .6, m: 1, l: 1.8 }[pieces[row[0]].size ?? "m"], tiles = tile(row), unit = (width + across) / places;
    // "+N" at the end of a flat card is never narrower than a finger.
    const last = row[row.length - 1], chip = tiles && ids.length === 1 && row.length > 1 && pieces[last].type === "more" && unit * span(last) - across < FINGER;
    let widths = chip ? row.map((at) => (at === last ? FINGER : (width - FINGER) / (places - span(last)) * span(at) - across)) : tiles ? row.map((at) => unit * span(at) - across) : [width];
    if (!tiles && row.length > 1) {
      // Rows of the same places have the same columns.
      const key = pattern(row);
      if (!columns.has(key)) columns.set(key, columnsOf(ids.filter((other) => !tile(other) && pattern(other) === key), row.map(span), pieces, look, live, width - across * (row.length - 1), near, letters));
      widths = columns.get(key)!;
    }
    const own = row.map((at, i) => needs(pieces[at], look, live, widths[i], height, letters));
    return { tiles, widths, more: Math.max(...own.map(([, , more]) => more)), height: Math.max(...own.map(([least]) => least)), grow: weight * Math.max(...own.map(([, grow]) => grow)),
      // Under values buttons stay flat until those have all the height they can use, then they grow to nearly as high as wide;
      // the values take the rest. The lines of a list stay close.
      most: !live ? [(look === "line" ? 34 : 64) * s] : !values || !buttonRows.length ? [Infinity] : tiles ? [Math.max(FINGER, Math.min((unit - gap) / 1.9, 76 * s)), Math.max(FINGER, Math.min((unit - gap) / 1.15, 96 * s))] : [1.25 * Math.max(...widths), 0, Infinity] };
  });
  // Rows stand closer where one more has room then, or where their numbers need the height.
  const spare = height - sum(rows.map((row) => row.height)), each = spare / (rows.length - 1 || 1), apart = Math.min(gap, Math.max(live ? 2.5 : 0, live ? Math.max(SHARE * each, Math.min(gap / 2, each)) : each));
  let left = spare - apart * (rows.length - 1);
  if (left < -.5) { if (!any) return false; rows[0].height += left; }
  const second = sum(rows.map((row) => row.more));
  if (second && second <= left) { for (const row of rows) row.height += row.more; left -= second; }
  for (const turn of [0, 1, 2]) for (let open = rows.filter((row) => row.height < row.most[turn]); left > .5 && open.length;) {
    const share = left / sum(open.map((row) => row.grow)), full = open.filter((row) => row.height + share * row.grow > row.most[turn]);
    for (const row of full.length ? full : open) { const more = full.length ? row.most[turn] - row.height : share * row.grow; row.height += more; left -= more; }
    open = full.length ? open.filter((row) => !full.includes(row)) : [];
  }
  // Tiles stand as close beside each other as below.
  const close = live && ids.length > 1 ? Math.max(3, apart) : gap;
  if (close < gap) for (const row of rows) if (row.tiles) row.widths = row.widths.map((w) => (w + across) * (width + close) / (width + across) - close);
  // All switches of a card stand the same way: the one in which their names read best.
  const spots = ids.flatMap((row, r) => row.map((at, i) => ({ at, r, w: rows[r].widths[i], h: rows[r].height }))), buttons = live ? spots.filter(({ at }) => pressed(pieces[at])) : [];
  if (!any && spots.some(({ at, w }) => w < narrowest(pieces[at], live, width))) return null;
  let faces: (Face | null)[] = [], most = -Infinity;
  for (const place of ["above", "beside", "none"] as const) {
    const tried = buttons.map(({ at, w, h }) => control(pieces[at], place, w, h, letters, any));
    // A name ends early only where even a button as wide as the card is too narrow for it.
    if (tried.some((face, i) => !face || (face.cut && !control(pieces[buttons[i].at], "none", width, buttons[i].h, letters, any)?.cut))) continue;
    // A sign stands above the name but on a flat button; one name that ends early counts for all.
    const shape = buttons.length ? buttons[0].w / buttons[0].h : 1, flat = buttons.some(({ at }) => pieces[at].type === "toggle") ? 1.75 : buttons[0]?.h < 64 * s ? 2.1 : buttons[0]?.h < 84 * s ? 1.9 : 2.5;
    const off = place === "above" ? +(shape > flat) * .25 : place === "beside" ? (shape < 1.5 ? .5 : +(shape < flat) * .25) : 0;
    const good = sum(tried.map((face) => face!.good)) / (tried.length || 1) - off - (tried.some((face) => face!.cut) ? .3 : 0);
    if (good > most) { most = good; faces = tried; }
  }
  if (faces.length < buttons.length) return null;
  const cells: Cell[][] = ids.map(() => []), sizes = new Set<string>();
  /** A ring on a flat card has its label beside it, not below; one alone wherever it is larger then. */
  const dialed = (draw: (as: Look) => Face | null) => {
    const below = draw(look), beside = below && pieces.length > 1 ? null : draw("line");
    return beside && !beside.cut && beside.mark > (below?.mark ?? 0) ? beside : below;
  };
  for (const { at, r, w, h } of spots) {
    const p = pieces[at], beside = ids[r].length > 1, ring = p.type === "ring" && look === "stack" && ids.length === 1, draw = (as: Look) => drawn(p, as, w, h, letters, any, beside);
    const face = !live ? listed(p, look, w, h, letters, any) : pressed(p) ? faces.shift()! : (ring ? dialed(draw) : null) ?? (pieces.length > 1 ? reading(p, look, w, h, letters, any, beside) : draw(look));
    if (!face || (live && pieces.length === 1 && measures(p) && !face.mark)) return null;
    if (live && pressed(p) && p.type !== "more") sizes.add(`${Math.round(w)} ${Math.round(h)}`);
    cells[r].push({ ...face, at, width: w, over: 0, amid: 0, below: 0 });
  }
  const all = cells.flat();
  alike(all.filter((cell) => counts(pieces[cell.at]) && !cell.inside));
  let total = 0, weights = 0, worst = Infinity;
  for (const cell of all) {
    const p = pieces[cell.at], weight = p.type === "more" ? 0 : { s: .5, m: 1, l: 2 }[p.size ?? "m"];
    total += weight * cell.good; weights += weight; worst = Math.min(worst, cell.good);
  }
  const cut = all.filter((cell) => cell.cut && !isStory(pieces[cell.at])).length, early = cut * .4;
  // A list of names that end early says little: rather fewer of them. One that loses only its last letters is no such name.
  const lost = all.filter((cell) => cell.cut && !isStory(pieces[cell.at]) && !(cell.labelParts && letters.em(pieces[cell.at].label) * cell.label * MOST <= cell.width)).length;
  if (!live && lost > Math.max(1, spots.length / 4)) return null;
  const longest = Math.max(...ids.map((row) => row.length)), rest = ids[0].length === 1 && ids.length > 1 ? ids.slice(1) : ids;
  // Rows of different lengths, buttons of different sizes and empty places count against an arrangement.
  const uneven = (pieces[ids[ids.length - 1][0]].type === "more" && ids.length > 1 ? .5 : 0) + sum(rest.map((row) => (row.length < longest ? .05 + .3 * (1 - row.length / longest) : 0))) + (sizes.size > 1 ? .25 : 0) + sum(ids.map((row) => tile(row) ? (places - sum(row.map(span))) / places * .35 : 0));
  // A label at the left with its value at the right is for lists.
  const lines = look === "stack" ? 0 : pieces.length > 1 || pieces[0].type === "ring" ? LISTED : .5;
  const crowded = live && ids.length > 1 ? CLOSE * (1 - apart / gap) : 0;
  return { rows: rows.map((row, r) => ({ height: row.height, tiles: row.tiles, gap: row.tiles ? close : gap, cells: cells[r] })), gap, apart, worst, score: total / (weights || 1) + .35 * worst + bonus - uneven - early - lines - crowded };
}

/** The best arrangement of these blocks, or null when they have no room together (undefined: not even their least heights). */
function best(pieces: readonly Piece[], wish: Wish, room: Room, letters: Letters, live: boolean, any = false, tight = false) {
  // Between the blocks, growing with the card (`tight`: as little as possible); buttons stand as close as on the other
  // cards of buttons (deviceTiles.css).
  const side = tight ? 0 : Math.min(room.width, room.height), lines = clamp(1, side * .02, 8), tiles = clamp(3, side * .032, 8), gap = pieces.every(pressed) ? tiles : clamp(4, side * .045, 14);
  let found: Exclude<ReturnType<typeof lay>, false> = null, most = -Infinity, near = false;
  // Rings, bars and graphs stand where there is room for them, else – among others also where something reads badly – their
  // numbers alone.
  for (const plain of [false, true]) {
    if (plain && (!live || any || !pieces.some(measures) || (found && found.worst > PLAIN))) break;
    const list = plain ? pieces.map(bare) : pieces, loss = !plain ? 0 : pieces.length > 1 ? .5 : 1.6;
    for (const look of ["stack", "line"] as const) {
      const close = !live || (look === "line" && !pieces.some(pressed)) ? lines : gap, between = live ? close : Math.max(close, 12);
      const high = list.map((p) => needs(p, look, live, Infinity, room.height, letters)[0]), wide = list.map((p) => narrowest(p, live, room.width));
      for (const shape of any ? [{ rows: [[0]], bonus: 0 }] : [...knownShapes(pieces, wish, live), ...(look === "stack" ? flowing(pieces, live, room.width, letters) : [])]) {
        // Too many rows or places by far: no need to look closer.
        if (!any && sum(shape.rows.map((row) => row.reduce((most, at) => Math.max(most, high[at]), 0))) + (live ? 2.5 : 0) * (shape.rows.length - 1) > room.height + .5) continue;
        if (!any && shape.rows.some((row) => row.reduce((all, at) => all + wide[at] + between, -between) > room.width)) { near = true; continue; }
        const plan = lay(shape, look, list, room, letters, close, live, any), score = plan ? plan.score - loss : -Infinity;
        near ||= plan !== false;
        if (plan && score > most + 1e-9) { found = plan; most = score; }
      }
    }
  }
  if (!found) return near ? null : undefined;
  // Labels have one size, as the numbers do (lay).
  const cells = found.rows.flatMap((row) => row.cells), kinds = (types: string[]) => cells.filter((cell) => types.includes(pieces[cell.at].type));
  const label = Math.min(...cells.filter((cell) => cell.label).map((cell) => cell.label));
  for (const cell of cells) if (cell.label) cell.label = label;
  // Buttons: one size of names, states and signs; the names of a row start at one height.
  const names = kinds(["button", "toggle", ...(live ? [] : ["image"])]), whole = names.filter((cell) => !cell.cut), name = Math.min(...(whole.length ? whole : names).map((cell) => cell.font));
  for (const cell of names) cell.font = Math.min(cell.font, name);
  if (live && names.length) {
    const mark = Math.min(...names.filter((cell) => cell.mark).map((cell) => cell.mark)), state = Math.min(...names.filter((cell) => cell.button!.state).map((cell) => cell.button!.state));
    for (const cell of names) { cell.mark = cell.mark && mark; cell.button!.state = cell.button!.state && state; }
    const low = names.some((cell) => cell.button!.low), lines = (cell: Cell) => flow(pieces[cell.at].label, cell.button!.wide / cell.font, letters).lines;
    for (const cell of names) if (!cell.cut) cell.lines = Math.min(cell.lines, lines(cell).length);
    const wide = Math.max(...names.map((cell) => Math.min(cell.button!.wide, Math.max(...lines(cell).map((line) => letters.em(line) * cell.font), letters.em(pieces[cell.at].states?.[cell.button!.says] ?? "") * cell.button!.state)))) + 1;
    const pad = Math.min(...names.map((cell) => cell.button!.pad));
    for (const row of found.rows) {
      const own = row.cells.filter((cell) => cell.button), tall = own.length > 1 && mark < Infinity ? Math.max(...own.map((cell) => (cell.lines * cell.font + (low ? 0 : cell.button!.state)) * LINE)) : 0;
      for (const cell of own) cell.button = { ...cell.button!, wide, tall, pad, low };
    }
  }
  return { rows: found.rows, gap: found.gap, apart: found.apart };
}

/** Labels and numbers beside each other at one height, as far as their row has room for that: else the labels alone. */
function level<P extends Pick<Plan, "rows">>(plan: P, pieces: readonly Piece[]): P {
  return { ...plan, rows: plan.rows.map((row) => {
    const flat = (cell: Cell) => cell.look === "stack" && ["value", "bar", "text"].includes(pieces[cell.at].type) && !isStory(pieces[cell.at]), own = row.cells.filter(flat);
    if (own.length < 2) return row;
    const parts = own.map((cell) => [cell.label * cell.labelLines * LINE, cell.font * (pieces[cell.at].words ? cell.lines * LINE : NUMBER), (cell.under ? cell.unit * 1.15 : 0) + (pieces[cell.at].type === "bar" && cell.mark ? barred(cell.mark) : 0)]);
    const [head, body, foot] = [0, 1, 2].map((i) => Math.max(...parts.map((part) => part[i]))), full = head + body + foot <= row.height, tall = head + Math.max(...parts.map((part) => part[1] + part[2]));
    if (!full && tall > row.height + .5) return row;
    return { ...row, cells: row.cells.map((cell) => {
      const i = own.indexOf(cell);
      if (i < 0) return cell;
      const [top, number, rest] = parts[i], less = body - number;
      return { ...cell, over: head - top, ...(full ? { amid: less * .85, below: foot - rest + less * .15 } : { below: tall - head - number - rest }) };
    }) };
  }) };
}

/** What has room on a smaller card has it on a larger one, too: there its rows and places are as much larger. `spare`: how
 * much wider the room is while everything stands as close as it may. */
function roomy(find: (room: Room, tight: boolean) => ReturnType<typeof best>, room: Room, spare = 0) {
  type Found = NonNullable<ReturnType<typeof best>>;
  const early = (plan: Found) => plan.rows.reduce((all, row) => all + row.cells.filter((cell) => cell.cut).length, 0);
  let found: Found | null = null;
  for (const [x, y, tight] of [[1, 1, 0], [1, 1, 1], [1, .85, 1], [.85, 1, 1], [1, .7, 1], [.7, 1, 1]]) {
    const plan = find({ ...room, width: (room.width + tight * spare) * x, height: room.height * y }, !!tight);
    if (plan && !(found && early(found) <= early(plan))) found = { ...plan, rows: plan.rows.map((row) => ({ ...row, height: row.height / y, cells: row.cells.map((cell) => ({ ...cell, width: cell.width / x })) })) };
    // Where names end early their blocks stand closer, if that keeps more of them whole.
    if (found && (tight || !early(found))) return found;
    if (plan === undefined && tight) return null;
  }
  return null;
}
/** The most blocks, up to `high`, for which `find` has a plan: with more there is none. */
function mostOf<T>(high: number, find: (shown: number) => T | null): { shown: number; plan: T } | null {
  let found: { shown: number; plan: T } | null = null;
  for (let low = 1; low <= high;) {
    const shown = (low + high) >> 1, plan = find(shown);
    if (plan) { found = { shown, plan }; low = shown + 1; } else high = shown - 1;
  }
  return found;
}

/** The blocks' places on a card. Before it is measured: everything below each other. A larger card never shows less than
 * a smaller one: on a small one letters grow less (design/cardText.css), so where that shows more they do here, too. */
export function arrange(pieces: readonly Piece[], wish: Wish, room: Room): Plan {
  let plan = arranged(pieces, wish, room);
  for (const [scale, width, height] of SMALLER) if (plan.hidden && room.scale > scale && (room.width > width || room.height > height)) {
    const less = arranged(pieces, wish, { ...room, scale }), sides = [{ width: Math.min(room.width, width) }, { height: Math.min(room.height, height) }];
    if (less.hidden < plan.hidden && sides.some((side) => arranged(pieces, wish, { ...room, ...side, scale }).hidden < plan.hidden)) plan = less;
  }
  return plan;
}
/** The text size on a card narrower or lower than that (its room), see design/cardText.css. */
const SMALLER = [[1.2, 238, 162], [1.08, 172, 114]] as const;
function arranged(pieces: readonly Piece[], wish: Wish, room: Room): Plan {
  const count = pieces.length, letters = lettersOf(room.scale, room.em);
  const none = { hidden: 0, card: false, slim: 0, aside: 0, foot: 0 };
  if (!count) return { rows: [], gap: 0, apart: 0, ...none };
  if (!(room.width > 0) || !(room.height > 0)) return arranged(pieces, { layout: "column" }, { ...room, width: 320, height: 90 * count, scale: 1 });
  const live = (list: readonly Piece[], inside = room, spare = 0) => { const plan = roomy((r, tight) => best(list, wish, r, letters, true, false, tight), inside, spare); return plan && level(plan, list); };
  const all = live(pieces) ?? (count === 1 ? best(pieces, wish, room, letters, true, true) : null);
  if (all) return { ...all, ...none };
  // Not all have room: as many as do, "+N" in the last place, or beside them where that shows more …
  const more: Piece = { type: "more", label: `+${count}`, text: "", size: "s" };
  const reads = (plan: Plan) => { const cells = plan.rows.flatMap((row) => row.cells).filter((cell) => cell.at < count - plan.hidden); return sum(cells.map((cell) => cell.good - (cell.cut ? .6 : 0))) / cells.length; };
  const slim = (shown: number): Plan | null => {
    const first = pieces.slice(0, shown), side = Math.min(room.width, room.height), [least, apart] = first.every(pressed) ? [3, clamp(3, side * .035, 10)] : [4, clamp(4, side * .045, 14)], width = room.width - FINGER - apart;
    const plan = width < FINGER && first.some(pressed) ? null : live(first, { ...room, width }, apart - least);
    return plan && plan.rows.length < 4 ? { ...plan, ...none, hidden: count - shown, slim: FINGER } : null;
  };
  const found = mostOf(count - 1, (shown): Plan | null => { const plan = live([...pieces.slice(0, shown), more]); return plan ? { ...plan, ...none, hidden: count - shown } : slim(shown); });
  const other = found && !found.plan.slim ? slim(found.shown) : null, some = found && (other && reads(other) > reads(found.plan) + .15 ? other : found.plan), whole = { ...none, card: true };
  const tiles = pieces.every(pressed);
  if (some && tiles) return some;
  // … or the card as one button that opens them all, its blocks as lines to read and "+N" as a word under them, on a flat
  // card beside them. As many on both: the one that reads better, a text that ends early counts most.
  const inside = tiles ? { width: room.width - 4, height: room.height } : room, plain = pieces.map((p) => (p.tap ? { ...p, tap: false } : p));
  const list = (shown: number, any = false): Plan | null => {
    const fit = (aside: number, foot: number): Plan | null => {
      const plan = roomy((r, tight) => best(plain.slice(0, shown), wish, r, letters, false, any, tight), { ...room, width: inside.width - aside, height: inside.height - foot });
      return plan && { ...level(plan, pieces), ...whole, hidden: count - shown, aside, foot };
    };
    if (shown === count) return fit(0, 0);
    const under = fit(0, 15 * letters.s), beside = room.height < 72 * letters.s ? fit(26 * letters.s, 0) : null;
    return under && beside ? (reads(beside) > reads(under) ? beside : under) : under ?? beside;
  };
  // Of buttons only the first: the next larger card has room for one, too. Never none at all.
  const card = (tiles ? list(1) : list(count) ?? mostOf(count - 1, list)?.plan) ?? (some ? null : list(1, true));
  if (some && (!card || some.hidden < card.hidden || (some.hidden === card.hidden && reads(some) + (some.slim || some.rows[some.rows.length - 1].cells.length > 1 ? .15 : -.3) >= reads(card)))) return some;
  return card ?? { rows: [], gap: 0, apart: 0, ...whole, hidden: count };
}
