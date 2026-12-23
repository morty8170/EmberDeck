// How the usage limits share a card on a phone or tablet (LimitsDevice.tsx draws it): the agents below one another or beside
// each other, each with its name and a gauge per window; one without limits only has a strip. Pure, no React: the same card
// always looks the same, and tests can ask for every size.
//
// A larger card never says less than a smaller one, so what it says comes first, always in the same order: the values, the
// agents' names, which window each value belongs to, when that starts again, how old a reading is, and last the ring
// instead of the bar with its warning – a ring only where all the rest has room around it. Among cards that say the same the
// largest values win. It always reads in the same order, too: an agent and then its windows.
import { nameWidth } from "../../evenRow";
import type { CardSize } from "./controlStyle";

/** What an agent's part says: its name and per window the window's name and when it starts again; without limits (null)
 * `why`, the longest wording first. */
export interface LimitsText { name: string; gauges: readonly { label: string; when?: string | null }[] | null; why?: readonly string[] }
/** "bar": value and bar; else a ring around the value, its texts "under" it or at its "side". */
export type LimitsLook = "bar" | "under" | "side";
/** Where a window's name stands: once above its column ("heads"), before the value ("line"), above it ("top"), with the
 * ring ("text"), or nowhere; and when it starts again: in the same line, below the bar, or with the ring, after a symbol
 * (`sign`) where that fits as well. */
export type LabelPlace = "" | "heads" | "line" | "top" | "text";
export type WhenPlace = "" | "line" | "below" | "text";
/** The same for all gauges of a card, in px: the letters of a value and of the texts, ring and bar, the space between them,
 * the width of the texts at a ring's side, and how many lines a ring's texts keep for a warning. */
interface Face { look: LimitsLook; label: LabelPlace; when: WhenPlace; sign: boolean; value: number; note: number; ring: number; bar: number; gap: number; words: number; warn: number }
/** The strip of an agent without limits: at the card's foot or side, `size` px of it, with its name and `text`. */
export interface LimitsRest { at: "foot" | "side"; size: number; lines: number; text: string; name: number; note: number }
/** `agents`, `windows`: below one another ("rows") or beside each other ("cols"), `places` windows each; `head`: where an
 * agent's name stands, in a column of `lead` px with `apart` after it, or `under` px above its gauges; `between`: the space
 * between gauges; `edge`, `margin`: the card's sides, `air`: above and below an agent, `row`: the line with the windows'
 * names; `cell`: the room of one gauge, `part`: of an agent; `each`: that is a finger's size, so each agent is a button of
 * its own, else the card is one; `aged`: an old reading's time has room behind the name or below it. `steps`: how much the
 * card says, the most important first: names, the windows' names and times (8 each), an old reading's time (4), the ring (2)
 * and its warning (1). */
export interface LimitsGrid extends Face {
  agents: "rows" | "cols"; windows: "rows" | "cols"; places: number; head: "" | "beside" | "above"; name: number; lead: number; apart: number; under: number;
  between: number; edge: number; margin: number; air: number; row: number; cell: CardSize; part: CardSize; each: boolean; aged: boolean; steps: number; rest: LimitsRest | null;
}
type Em = (text: string) => number;
/** `heads`: the windows' names where every agent has the same ones; `scale`: the person's text size as far as this card
 * grants it (design/cardText.css), `text`: all of it; `em`: how wide a text is in the device's font; `aged`: how wide an old
 * reading's time is (em), behind an agent's name or below it; `warnings`: what stands with some rings ("Voll in ~2 Std."). */
export interface LimitsOptions { heads?: readonly string[] | null; scale?: number; text?: number; em?: Em; aged?: number; warnings?: readonly string[] }

/** A finger; the smallest letters of a value and a name, of the other texts; the smallest ring with a value inside, and the
 * largest (px at text size 1). */
const FINGER = 44, LEAST = 13, SMALL = 12, RING = 54, LARGEST = 300;
/** Line heights of a name and of the texts; a unit's share of its value; the symbol before a time with its space, and the
 * space between two texts in a line (em). */
const UNIT = .56;
export const NAME_LINE = 1.2, LINE = 1.25, SIGN = 1.3, SPACE = .8;
/** A ring's share for its value: "100 %" just fits. */
const INSIDE = .3;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const mean: Em = (text) => nameWidth(text, 1);
/** Large text raises the smallest letters only a little: words go before size. */
const smallest = (text: number) => text > 1.08 ? 1.08 + (text - 1.08) * .1 : text;
/** A card's margins at the sides, above and below, and the letters of its names and texts, which grow with it. */
const measures = ({ width, height }: CardSize) => {
  const large = Math.min(width, height * 1.9);
  return { edge: between(6, Math.min(width, height * 2) * .045, 26), margin: between(3, height * .05, 22), names: 10.9 + .0128 * large, notes: 10.4 + .0095 * large };
};

/** A text in two lines, broken where the longer one is shortest (em). */
const halved = (text: string, em: Em) => {
  const words = text.split(" ");
  return Math.min(...words.map((_, i) => Math.max(em(words.slice(0, i).join(" ")), em(words.slice(i).join(" ")))));
};
/** The widths of a card's texts in em: the widest name, window and time, warning in one line and in two, "100" and "%". */
interface Widths { name: number; label: number; when: number; warning: readonly [number, number]; digits: number; percent: number }
interface Room { w: number; h: number; least: number; scale: number; note: number }
/** A face and how good it is. */
interface Found { face: Face; worth: number }
/** The largest value of which "100 %" fits `room` px. */
const fitting = ({ digits, percent }: Widths, room: number) => {
  const font = room / (digits + percent * UNIT);
  return font * UNIT >= SMALL ? font : (room - percent * SMALL) / digits;
};

/** Value and bar in a cell; null where the value would be smaller than one can read. */
function barFace({ w, h, least, scale, note }: Room, em: Widths, label: LabelPlace, when: WhenPlace, sign: boolean): Found | null {
  const bar = between(3, h * .1, 13), gap = between(1.2, h * .055, 9), time = em.when + (sign ? SIGN : 0), line = when === "line" ? (time + SPACE) * note : 0;
  const rest = bar + gap + ((label === "top" ? 1 : 0) + (when === "below" ? 1 : 0)) * (note * LINE + gap / 2);
  // (A column's head may take half the space beside it.)
  if (Math.max(label === "heads" ? em.label * note - 4 : 0, label === "top" ? em.label * note + line : 0, when === "below" ? time * note : 0) > w) return null;
  const value = Math.min(between(LEAST * least, (4 + .7 * (h - rest)) * scale, 60 * scale), h - rest, fitting(em, w - (label === "line" ? (em.label + SPACE) * note + line : label === "top" ? 0 : line)));
  // Beside or above other words the value stays the largest.
  if (value < Math.max(LEAST * least, note * (label || when ? 1.04 : 1)) - .01) return null;
  return { face: { look: "bar", label, when, sign, value, note, ring: 0, bar, gap, words: 0, warn: 0 }, worth: Math.log(value) + .3 * Math.log(Math.min(1, (value + rest) / h)) };
}
/** A ring in a cell with its texts, `warn` lines of a warning among them; null where it would be too small for its value. */
function ringFace({ w, h, least, note }: Room, em: Widths, look: "under" | "side", label: LabelPlace, when: WhenPlace, sign: boolean, warn: 0 | 1 | 2): Found | null {
  const lines = (label === "text" ? 1 : 0) + (when ? 1 : 0) + warn, high = lines * note * LINE;
  const wide = Math.max(label === "text" ? em.label : 0, when ? em.when + (sign ? SIGN : 0) : 0, warn ? em.warning[warn - 1] : 0) * note;
  const gap = look === "under" ? between(2, h * .035, 12) : between(6, w * .05, 22);
  if (wide > w || high > h || (look === "side" && !lines)) return null;
  const ring = Math.min(LARGEST, look === "under" ? Math.min(w, h - (lines ? high + gap : 0)) : Math.min(h, w - wide - gap));
  if (ring < RING * least || ring * INSIDE < note * 1.04 || (label === "heads" && em.label * note > (look === "under" ? w : ring))) return null;
  const area = look === "under" ? Math.max(ring, wide) * (ring + (lines ? gap + high : 0)) : (ring + gap + wide) * ring;
  return { face: { look, label, when, sign, value: ring * INSIDE, note, ring, bar: 0, gap, words: look === "side" ? wide : 0, warn }, worth: Math.log(ring) + .3 * Math.log(area / (w * h)) };
}

/** What letters `times` smaller than the card's own cost: a tenth is hardly seen, a quarter looks like another card. */
const smaller = (times: number) => .6 * Math.log(times) + 4 * Math.max(0, Math.log(times) - .12);

/** The layout for agents with limits. Not laid out yet: the smallest card's table, so the first frame is never empty. */
function layout(box: CardSize, texts: readonly LimitsText[], { heads = null, scale = 1, text = scale, em = mean, aged = 0, warnings = [] }: LimitsOptions): LimitsGrid {
  const { width: W, height: H } = box, count = Math.max(1, texts.length), all = texts.flatMap(({ gauges }) => gauges ?? []);
  const widths: Widths = { name: Math.max(.1, ...texts.map(({ name }) => em(name))), label: Math.max(0, ...all.map(({ label }) => em(label))),
    when: Math.max(0, ...all.map(({ when }) => when ? em(when) : 0)), warning: [Math.max(0, ...warnings.map(em)) * 1.03, Math.max(0, ...warnings.map((warning) => halved(warning, em))) * 1.03],
    digits: em("100") + .12, percent: em("%") };
  const most = Math.max(1, ...texts.map(({ gauges }) => gauges?.length ?? 0)), none: CardSize = { width: 0, height: 0 };
  const first: LimitsGrid = { agents: "rows", windows: "cols", places: most, head: "beside", look: "bar", label: heads ? "heads" : "line", when: "", sign: false, value: LEAST, note: SMALL, ring: 0, bar: 3, gap: 1, words: 0, warn: 0,
    name: LEAST, lead: 46, apart: 6, under: 0, between: 6, edge: 6, margin: 3, air: 0, row: heads ? SMALL * 1.3 : 0, cell: none, part: none, each: false, aged: false, steps: 0, rest: null };
  if (!(W > 0 && H > 0)) return first;
  const { edge: side, margin, names, notes } = measures(box);
  const search = (scale: number, least: number, rings = true): { grid: LimitsGrid; worth: number } | null => {
    let best: { grid: LimitsGrid; worth: number } | null = null;
    for (const agents of count > 1 ? ["rows", "cols"] as const : ["rows"] as const) for (const windows of most > 1 ? ["cols", "rows"] as const : ["cols"] as const) {
      // An agent and then its windows: two by two the agents are the rows, as in the table.
      if (agents === "cols" && windows === "rows") continue;
      for (const head of ["beside", "above", ""] as const) for (const shrink of [1, .92, .84, .76, 0]) for (const label of ["heads", "in", ""] as const) for (const old of aged && head === "beside" ? [aged, 0] : [0]) {
        // (With the smallest letters the sides are no wider than on a small card.)
        const table = label === "heads", edge = shrink ? side : Math.min(side, 9), width = (agents === "cols" ? W / count : W) - 2 * edge;
        if (table && !(heads && agents === "rows" && windows === "cols" && head !== "above")) continue;
        const name = Math.max(LEAST * least, names * scale * shrink), note = Math.max(SMALL * least, notes * scale * shrink);
        if (head === "above" && widths.name * name > width) continue;
        const lead = head === "beside" ? Math.max(widths.name * name, old * note) + 1 : 0, apart = lead ? between(6, W * .022, 24) : 0, row = table ? note * 1.3 : 0;
        const high = (H - 2 * margin - row) / (agents === "rows" ? count : 1), air = agents === "rows" && count > 1 ? between(1, H * .012, 8) : 0;
        const under = head === "above" ? between(0, high * .025, 8) : 0, inner = high - 2 * air - (head === "above" ? name * NAME_LINE + under : 0);
        const gap = windows === "cols" ? between(8, (width - lead - apart) * .05, 28) : between(2, inner * .03, 16);
        const cell = windows === "cols" ? { width: (width - lead - apart - (most - 1) * gap) / most, height: inner } : { width: width - lead - apart, height: (inner - (most - 1) * gap) / most };
        if (!(cell.width > 0 && cell.height > 0)) continue;
        const dated = aged > 0 && (head === "above" ? widths.name * name + (SPACE + aged) * note <= width : old > 0 && high - 2 * air >= name * NAME_LINE + note * LINE);
        const room: Room = { w: cell.width, h: cell.height, least, scale, note }, places: LabelPlace[] = label === "in" ? ["line", "top"] : [label];
        // The time with its symbol, else without.
        const signs = widths.when ? [true, false] : [false], whens: WhenPlace[] = widths.when ? ["line", "below"] : [];
        const found = places.flatMap((place) => [barFace(room, widths, place, "", false), ...whens.flatMap((when) => signs.map((sign) => barFace(room, widths, place, when, sign)))]);
        if (rings && label && head) for (const look of ["under", "side"] as const) for (const sign of signs)
          for (const warn of warnings.length ? [0, 1, 2] as const : [0] as const) found.push(ringFace(room, widths, look, table ? "heads" : "text", widths.when ? "text" : "", sign, warn));
        for (const one of found) {
          if (!one) continue;
          const { face } = one, steps = (!head ? 0 : !label ? 1 : widths.when && !face.when ? 2 : 3) * 8 + (dated ? 4 : 0) + (face.ring ? 2 : 0) + (face.warn ? 1 : 0);
          // Two agents look calmest as a table, else with their names above, one agent with its name above; letters stay
          // steady from one size to the next, and a time says more with its symbol.
          const worth = one.worth + (head === "above" ? count > 1 ? .1 : .35 : count > 1 && table ? .16 : 0) - smaller(notes * scale / note) - (face.when && !face.sign ? face.ring ? .2 : .12 : 0);
          if (best && (steps < best.grid.steps || (steps === best.grid.steps && worth <= best.worth))) continue;
          best = { worth, grid: { ...face, agents, windows, places: most, head, name, lead, apart, under, between: gap, edge, margin, air, row, cell, part: { width, height: high }, steps, each: width >= FINGER && high >= FINGER, aged: dated, rest: null } };
        }
      }
    }
    return best;
  };
  // Smaller letters before a word or a time is left out, but not for a ring.
  const said = (one: ReturnType<typeof search>) => one ? one.grid.steps >> 2 : -1;
  const own = search(scale, smallest(text)), small = text > 1 && said(own) < (aged ? 7 : 6) ? search(Math.min(scale, 1), 1, false) : null;
  return (said(small) > said(own) ? small : own)?.grid ?? { ...first, edge: 2, margin: 0 };
}

/**
 * The layout for `texts` in a box of `box` px. An agent without limits has a strip at the card's foot, or at the side of a
 * flat card where that says more or leaves the others clearly more room, and its reason in full before a ring.
 */
export function limitsGrid(box: CardSize, texts: readonly LimitsText[], options: LimitsOptions = {}): LimitsGrid {
  const known = texts.filter(({ gauges }) => gauges), none = texts.find(({ gauges }) => !gauges);
  if (!none || !known.length) return layout(box, texts, options);
  const { em = mean, scale = 1, text = scale } = options, { width, height } = box, [why = "—"] = none.why ?? [];
  if (!(width > 0 && height > 0)) return { ...layout(box, known, options), rest: { at: "foot", size: 20, lines: 1, text: why, name: LEAST, note: SMALL } };
  const { edge, margin, names, notes } = measures(box), pad = between(1.5, height * .018, 9), least = smallest(text);
  const found: { grid: LimitsGrid; rank: number[] }[] = [];
  const take = (rest: LimitsRest) => {
    const grid = layout(rest.at === "foot" ? { width, height: height - rest.size } : { width: width - rest.size, height }, known, options);
    // Its letters are the others' ones: never larger, and smaller only where that gives clearly more room.
    const own = { ...rest, name: Math.min(rest.name, grid.name), note: Math.min(rest.note, grid.note) };
    found.push({ grid: { ...grid, each: false, rest: own }, rank: [grid.steps >> 2, rest.text === why ? 1 : 0, grid.steps, grid.value * (rest.at === "foot" ? rest.lines > 1 ? 1.1 : 1.2 : 1) * Math.min(1, own.note / grid.note)] });
  };
  for (const [name, note] of [[Math.max(LEAST * least, names * scale), Math.max(SMALL * least, notes * scale)], [LEAST * least, SMALL * least]]) {
    const own = em(none.name) * name, free = width - 2 * edge, line = [...none.why ?? [], "—"].find((words) => own + (SPACE + em(words)) * note <= free);
    const foot = name * NAME_LINE + 2 * pad + margin / 2;
    if (line) take({ at: "foot", size: foot, lines: 1, text: line, name, note });
    if (line !== why && Math.max(own, em(why) * note) <= free) take({ at: "foot", size: foot + note * LINE, lines: 2, text: why, name, note });
    if (foot > height * .16) for (const lines of [1, 2]) {
      const size = Math.max(own, (lines > 1 ? halved(why, em) : em(why)) * note) + 2 * edge + 1;
      if (size <= width * .4 && name * NAME_LINE + lines * note * LINE <= height - 2 * margin) take({ at: "side", size, lines: lines + 1, text: why, name, note });
    }
  }
  const better = (a: number[], b: number[]) => { const at = a.findIndex((value, i) => value !== b[i]); return at >= 0 && a[at] > b[at]; };
  return found.reduce<(typeof found)[number] | null>((best, one) => best && !better(one.rank, best.rank) ? best : one, null)?.grid ?? layout(box, known, options);
}
