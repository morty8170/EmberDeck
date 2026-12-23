// How a timer fills its card on a phone or tablet: where its ring and its buttons stand, how many buttons there are and how
// large the time is. A card there has any size from 94 × 70 px up to the whole page, and only the texts' real widths say
// what fits, so the sizes are worked out here instead of asked for by container queries (as the clock's, clock/facePlan.ts).
// The time stands in the ring and is the largest thing on the card; ring, time and buttons never overlap.
//
// - "card": a small card is the timer's button, its ring follows the card's edge. "row": the ring on the left, the buttons
//   beside it. "column": the ring above the buttons.
// - The ring is a circle. Where it is low and has width to spare it is longer than high, so the time stays large.
// - The places of the buttons depend on the card and the language only, never on what the timer does: starting it moves
//   nothing.
// Pure: TimerDirect.tsx measures the card and the fonts and draws the result.

/** The card in CSS px, and the person's text size (--font-scale). */
export interface TimerBox { width: number; height: number; scale: number }
/** Width of a text per px of its font size: the time, a line under it, a button's label. */
export type TimerEm = (text: string, kind: "time" | "line" | "label") => number;
/** What a button says: its label's wordings, the longest first, or a number with its unit. */
export interface KeyWords { label?: readonly string[]; number?: readonly [string, string] }
/** All a timer's buttons can say. `idle`: start, own length, then the lengths; `busy`: pause, one step more, reset, then
 * the steps; `end`: the one that ends the alarm of a timer that rings. A seventh of both is for large cards only. */
export interface TimerWords { idle: readonly KeyWords[]; busy: readonly KeyWords[]; end?: KeyWords }

export interface Ring { w: number; h: number; line: number; /** Radius of the free room inside its ends. */ room: number }
/** A button: its box in the buttons' area (without the gap), and how its text stands: beside its symbol, under it, or the
 * symbol alone (`wording` −1, else which of its label's); a number beside its unit or above it. */
export interface KeyBox { x: number; y: number; w: number; h: number; look: "row" | "stack" | "icon"; font: number; small: number; icon: number; wording: number }
export interface TimerLayout {
  form: "card" | "row" | "column";
  /** 0: none, 1: two buttons, 2: a step more as well, 3: lengths to choose from, 4: the seventh as well. */
  level: 0 | 1 | 2 | 3 | 4;
  /** The size a time of four digits has in the ring, alone. */
  size: number;
  pad: number; apart: number; ring: Ring;
  /** The buttons' area; `keys` for each state, in the order of `picks`. */
  keys: { w: number; h: number; gap: number; idle: readonly KeyBox[]; busy: readonly KeyBox[] } | null;
  /** While the alarm rings: the ring and the one button that ends it, together in the middle of the card. The button always
   * says what it does: its letters may be smaller than the other buttons', then the ring gives way. */
  end: { ring: Ring; w: number; h: number; key: KeyBox } | null;
}

const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Nothing is written smaller (DESIGN_SYSTEM.md); the least a finger needs. */
export const SMALLEST = 12, FINGER = 44;

/** The largest size a condition holds for (it holds for every smaller one), to a tenth of a px; 0 when none does. */
export function largest(high: number, holds: (size: number) => boolean): number {
  if (high <= 0 || holds(high)) return Math.max(0, high);
  let low = 0;
  for (let i = 0; i < 24 && high - low > .1; i++) { const middle = (low + high) / 2; if (holds(middle)) low = middle; else high = middle; }
  return low;
}

// ---- The ring and what stands in it ----

/** Digits are this high (em): a time has no letters that reach above or below them. */
const DIGITS = .72;
/** A ring of a size: its line grows with it, and a little air stays between line and text. */
export function ringOf(w: number, h: number): Ring {
  const line = Math.round(clamp(4, h * .05, 16) * 2) / 2;
  return { w, h, line, room: h / 2 - line - clamp(2.5, h * .04, 14) };
}
/** Half the width of the free room at `y` px from the ring's middle; less than nothing outside it. */
const halfAt = (ring: Ring, y: number) => Math.abs(y) < ring.room ? (ring.w - ring.h) / 2 + Math.sqrt(ring.room ** 2 - y * y) : -1;

/** The longest shape of a ring of a height against that height: a low one may be long, a high one is a circle. */
const longest = (h: number) => h >= 150 ? 1 : clamp(1.4, 2.3 - Math.max(0, h - 90) * .015, 2.3);
/** The ring in a room: a circle, or longer where that gives the time clearly more width. */
function ringIn(w: number, h: number): Ring {
  const high = Math.floor(Math.min(w, h)), wide = Math.floor(Math.min(w, high * longest(high)));
  return ringOf(wide >= high * 1.22 ? wide : high, high);
}

/** The point at a share of the ring's line, clockwise from its top: where the knob stands that a finger turns. */
export function pointOn({ w, h, line }: Ring, share: number): { x: number; y: number } {
  const r = (h - line) / 2, flat = w - h, arc = Math.PI * r;
  let way = (((share % 1) + 1) % 1) * 2 * (flat + arc);
  if (way <= flat / 2) return { x: w / 2 + way, y: line / 2 };
  way -= flat / 2;
  if (way <= arc) return { x: w - h / 2 + r * Math.sin(way / r), y: h / 2 - r * Math.cos(way / r) };
  way -= arc;
  if (way <= flat) return { x: w - h / 2 - way, y: h - line / 2 };
  way -= flat;
  return way <= arc ? { x: h / 2 - r * Math.sin(way / r), y: h / 2 + r * Math.cos(way / r) } : { x: h / 2 + way - arc, y: line / 2 };
}

/** A line under the time: its wordings, the longest first ("" is its symbol alone). `icon`: from which wording on its
 * symbol stands before it (0: always), `icons`: how many (1). `cut`: a name a person gave, which may end with "…" where even the smallest text is
 * too wide. */
export interface FaceLine { texts: readonly string[]; icon?: number; icons?: number; cut?: boolean }
/** `lines`: those that show, in their order, each with its wording and the room it has. */
export interface TimerFace { time: number; text: number; gap: number; lines: readonly { wording: number; width: number }[] }
/** A line's height and its symbol, per px of its text size. */
export const LINE = 1.25, ICON = 1.2, SPACE = .35;
function lineWidth({ texts, icon = Infinity, icons = 1 }: FaceLine, wording: number, em: TimerEm): number {
  const text = texts[wording] ? em(texts[wording], "line") : 0, signs = wording >= icon ? icons : 0;
  return text + signs * ICON + Math.max(0, signs + (text ? 1 : 0) - 1) * SPACE;
}

/** The time and the lines under it, each as large as the ring's curve lets it be. A line shows only where the time stays
 * nearly as large as without it, and never pushes it below `least` px. */
export function timerFace(ring: Ring, time: string, lines: readonly FaceLine[], scale: number, em: TimerEm, least = 16): TimerFace {
  const wide = em(time, "time"), want = clamp(SMALLEST, Math.max(12.5 * scale, ring.h * .088), Math.max(34, 12.5 * scale));
  const at = (count: number, text: number, step: number) => {
    const gap = count ? text * .42 : 0;
    const shown = lines.slice(0, count).map((line) => {
      const wording = Math.min(step, line.texts.length - 1), width = lineWidth(line, wording, em);
      return { wording, width: line.cut && step >= line.texts.length ? Math.min(5, width) : width };
    });
    const bottom = (size: number, i: number) => (DIGITS * size - count * text * LINE - gap) / 2 + gap + (i + 1) * text * LINE - text * .27;
    const size = largest(ring.h * (count ? .44 : .5), (px) => DIGITS * px + count * text * LINE + gap <= 1.68 * ring.room
      && wide * px / 2 <= halfAt(ring, (DIGITS * px + count * text * LINE + gap) / 2) && shown.every(({ width }, i) => width * text / 2 <= halfAt(ring, bottom(px, i))));
    return { size, text, gap, lines: shown.map(({ wording }, i) => ({ wording, width: Math.floor(2 * halfAt(ring, bottom(size, i))) })) };
  };
  const alone = at(0, want, 0), low = Math.max(alone.size * .76, least);
  let best = alone, most = alone.size;
  const wordings = Math.max(0, ...lines.map((line) => line.texts.length + (line.cut ? 1 : 0)));
  for (let count = 1; count <= lines.length; count++) for (const text of [want, (want + SMALLEST) / 2, SMALLEST]) for (let wording = 0; wording < wordings; wording++) {
    const face = at(count, text, wording), score = face.size * (1 + .16 * count) * (1 - .04 * wording) * (.72 + .28 * text / want);
    if (face.size >= low && score > most) { best = face; most = score; }
  }
  return { time: Math.floor(best.size * 2) / 2, text: Math.floor(best.text * 2) / 2, gap: Math.round(best.gap), lines: best.lines };
}

// ---- The buttons ----

/** A place in the buttons' grid: column, row, columns, rows. */
type Place = readonly [number, number, number, number];
interface Shape { level: 1 | 2 | 3 | 4; cols: number; rows: number; idle: readonly Place[]; busy: readonly Place[]; /** Looks right only this way. */ only?: "row" | "column" }
/** `count` places beside each other from column `x` on, each `wide` columns; the same below each other. */
const across = (y: number, count: number, wide = 1, x = 0): Place[] => Array.from({ length: count }, (_, i) => [x + i * wide, y, wide, 1]);
const down = (y: number, count: number, high = 1, wide = 1): Place[] => Array.from({ length: count }, (_, i) => [0, y + i * high, wide, high]);
const same = (level: Shape["level"], cols: number, rows: number, places: readonly Place[], only?: Shape["only"]): Shape => ({ level, cols, rows, idle: places, busy: places, only });
const shapes: readonly Shape[] = [
  same(1, 2, 1, across(0, 2)),
  same(1, 1, 2, down(0, 2)),
  { level: 2, cols: 6, rows: 1, idle: across(0, 2, 3), busy: across(0, 3, 2) },
  { level: 2, cols: 1, rows: 6, idle: down(0, 2, 3), busy: down(0, 3, 2) },
  { level: 2, cols: 2, rows: 2, idle: down(0, 2, 1, 2), busy: [...down(0, 1, 1, 2), ...across(1, 2)] },
  same(3, 6, 1, across(0, 6), "row"),
  same(3, 4, 2, [...across(0, 2, 2), ...across(1, 4)]),
  same(3, 4, 2, [...down(0, 2, 1, 2), ...across(0, 2, 1, 2), ...across(1, 2, 1, 2)], "row"),
  same(3, 2, 3, [...across(0, 2), ...across(1, 2), ...across(2, 2)]),
  same(3, 2, 4, [...down(0, 2, 1, 2), ...across(2, 2), ...across(3, 2)]),
  same(3, 1, 6, down(0, 6), "column"),
  same(4, 4, 3, [...across(0, 2, 2), ...across(1, 4), ...down(2, 1, 1, 4)]),
  same(4, 2, 4, [...across(0, 2), ...across(1, 2), ...across(2, 2), ...down(3, 1, 1, 2)]),
  same(4, 2, 5, [...down(0, 2, 1, 2), ...across(2, 2), ...across(3, 2), ...down(4, 1, 1, 2)]),
  same(4, 1, 7, down(0, 7), "column"),
];
/** Which of a state's words stand in a shape's places. */
export function picks<T>(level: number, state: "idle" | "busy", all: readonly T[]): T[] {
  if (state === "idle") return all.slice(0, level < 3 ? 2 : level + 3);
  // Pause and reset, from three places on with a step between them; with the lengths' places every step has its own.
  return level === 1 ? [all[0], all[2]] : level === 2 ? all.slice(0, 3) : [all[0], ...all.slice(2, level + 4)];
}

/** The smallest letters of a button's label, and with a large text size: a word that is a little small says more than none. */
const LABEL = 13, LARGE_LABEL = 15;
/** A button's corners: a low one has round ends. */
export const cornerOf = (h: number) => Math.min(h / 2, 26);
/** The width of a button `y` px above or below its middle, where round ends are narrower, without a little air on both sides. */
const widthAt = (w: number, h: number, y: number) => {
  const r = cornerOf(h), over = clamp(0, Math.abs(y) - h / 2 + r, r);
  return w - 2 * (r - Math.sqrt(r * r - over * over)) - 6;
};
/** How far from the middle the letters under a symbol end, and those of a number (above) and its unit (below) begin and end. */
const footOf = (icon: number, font: number) => (icon + 1 + 1.2 * font) / 2 - .19 * font;
const unitOf = (font: number) => Math.max(SMALLEST, font * .56);
const endsOf = (font: number, unit: number) => { const half = (1.05 * font + 1 + 1.1 * unit) / 2; return [half - .16 * font, half - .14 * unit] as const; };
/** How the texts of buttons of one size stand: all of them with a label, or all with their symbol alone. `also`: what the
 * timer's other state says in these places; where both have room for their labels they look the same. `time`: the size of
 * the time beside them, which stays the largest text. `least`: the smallest letters a label may have. */
function lookOf(w: number, h: number, words: readonly KeyWords[], also: readonly KeyWords[], time: number, scale: number, em: TimerEm, least = clamp(LABEL, 11.7 * scale, LARGE_LABEL)): Omit<KeyBox, "x" | "y" | "w" | "h">[] {
  const wide = w - 2 * clamp(4, w * .07, 20), icon = clamp(17, Math.min(h * .46, w * .46), 46);
  const want = Math.max(least, Math.min(clamp(13, h * .29, 24) * clamp(1, scale * .94, 1.3), time * .62));
  /** The symbol beside a label is a little larger than its letters, under it stands the rest of the height. */
  const beside = (font: number) => Math.max(Math.min(17, h * .4), Math.min(icon, h * .4, font * 1.6)), under = Math.min(icon, h * .36);
  const said = ({ label = [] }: KeyWords, room: (font: number) => number) => label.findIndex((text) => em(text, "label") * least <= room(least));
  const set = (keys: readonly KeyWords[], room: (font: number) => number, limit: number) => {
    const font = Math.min(want, limit, ...keys.map((key) => { const text = key.label?.[said(key, room)]; return text ? largest(want, (px) => em(text, "label") * px <= room(px)) : 0; }));
    return font >= least - .1 ? { font, room } : null;
  };
  /** The label beside its symbol, or under it where it is clearly larger there. */
  const labelled = (keys: readonly KeyWords[]) => {
    const row = set(keys, (font) => Math.min(wide, widthAt(w, h, font * .36)) - beside(font) - 6, h * .6), stack = set(keys, (font) => Math.min(wide, widthAt(w, h, footOf(under, font))), (h * .9 - under) / 1.3);
    return row && !(stack && stack.font > row.font * 1.2) ? { ...row, look: "row" as const, icon: beside(row.font) } : stack && { ...stack, look: "stack" as const, icon: under };
  };
  const mine = words.filter((key) => !key.number), found = mine.length ? labelled([...mine, ...also.filter((key) => !key.number)]) ?? labelled(mine) : null;
  // A number and its unit on one line, else the unit under the number.
  const numbers = words.flatMap(({ number }) => number ? [number] : []), widest = (texts: string[]) => Math.max(...texts.map((text) => em(text, "label")));
  const [both, number, unit] = numbers.length ? [widest(numbers.map((n) => n.join(" "))), widest(numbers.map((n) => n[0])), widest(numbers.map((n) => n[1]))] : [0, 0, 0];
  const line = numbers.length ? largest(want * 1.06, (px) => both * px <= Math.min(wide, widthAt(w, h, px * .36))) : 0, flat = line >= least && w > h * 1.15;
  const big = numbers.length ? Math.max(SMALLEST, largest(Math.min(h * .4, 34, Math.max(least, time * .74)), (px) => {
    const [above, below] = endsOf(px, unitOf(px));
    return number * px <= Math.min(wide, widthAt(w, h, above)) && unit * unitOf(px) <= Math.min(wide, widthAt(w, h, below));
  })) : 0, small = unitOf(big);
  return words.map((key) => {
    if (key.number) return flat ? { look: "row", font: line, small: line, icon: 0, wording: 0 } : { look: "stack", font: big, small, icon: 0, wording: 0 };
    return found ? { look: found.look, font: found.font, small: 0, icon: found.icon, wording: said(key, found.room) } : { look: "icon", font: 0, small: 0, icon, wording: -1 };
  });
}
/** What a state's buttons say, and where they stand. */
interface Said { places: readonly Place[]; words: readonly KeyWords[] }
/** The buttons of a state in their area; `other`: the timer's other state in the same area. */
function boxes({ places, words }: Said, other: Said | null, cols: number, rows: number, w: number, h: number, gap: number, time: number, scale: number, em: TimerEm, least?: number): KeyBox[] {
  const cw = (w + gap) / cols, ch = (h + gap) / rows, looks = new Map<string, ReturnType<typeof lookOf>>();
  const alike = (said: Said, [, , wide, high]: Place) => said.words.filter((_, n) => said.places[n][2] === wide && said.places[n][3] === high);
  return places.map((place, i) => {
    const [x, y, wide, high] = place, box = { x: x * cw, y: y * ch, w: wide * cw - gap, h: high * ch - gap }, key = `${wide}x${high}`, group = alike({ places, words }, place);
    const found = looks.get(key) ?? lookOf(box.w, box.h, group, other ? alike(other, place) : [], time, scale, em, least);
    looks.set(key, found);
    return { ...box, ...found[group.indexOf(words[i])] };
  });
}

/** Numbers are not much larger than the words on the buttons beside them. */
function calmer(keys: readonly KeyBox[], words: number): KeyBox[] {
  return keys.map((key) => {
    const font = key.icon ? key.font : Math.min(key.font, words * (key.look === "row" ? 1.3 : 1.5));
    return font === key.font ? key : { ...key, font, small: key.look === "row" ? font : unitOf(font) };
  });
}

// ---- The card ----

/** What a number of buttons is worth: more of them, but not at the price of a small time. */
const WORTH = [.7, .93, 1, 1.16, 1.25];

/** Where everything stands on a card: the best of all shapes, in a row and in a column, with buttons from a finger's size
 * up to a comfortable one – many functions, a large time, little empty room. `all`: every button shows, whatever it costs
 * (the sheet with all functions). */
export function timerLayout(box: TimerBox, words: TimerWords, em: TimerEm, all = false): TimerLayout {
  const small = Math.min(box.width, box.height), pad = Math.round(clamp(6, small * .055, 26)), gap = Math.round(clamp(4, small * .026, 12)), apart = Math.round(clamp(7, small * .045, 30));
  const w = Math.max(1, box.width - 2 * pad), h = Math.max(1, box.height - 2 * pad), sizeOf = (ring: Ring) => timerFace(ring, "00:00", [], 1, em).time;
  const only = ringIn(w, h), alone = sizeOf(only), good = Math.min(alone, clamp(34, Math.min(alone * clamp(.62, .75 - (small - 320) / 700, .75), small * .26), 120));
  /** The side a button should have here to be hit without aiming. */
  const comfortable = clamp(FINGER - gap, small * .14, 64);
  /** On a large card all functions count more: it never shows fewer than a smaller one. */
  const worth = (level: number) => 1 + (WORTH[level] - 1) * (level > 2 ? clamp(1, small / 200, 2) : 1);
  const top = Math.max(...shapes.filter((shape) => shape.idle.length <= words.idle.length).map((shape) => shape.level));
  let most = all ? 0 : WORTH[0] * (.72 + .28 * only.w * only.h / (w * h)), finish: (() => TimerLayout) | null = null;
  for (const shape of shapes) for (const form of ["row", "column"] as const) for (const finger of [FINGER, (FINGER + comfortable + gap) / 2, comfortable + gap]) {
    if ((shape.only && shape.only !== form) || shape.idle.length > words.idle.length || (all && shape.level < top)) continue;
    const row = form === "row", used = { idle: picks(shape.level, "idle", words.idle), busy: picks(shape.level, "busy", words.busy) };
    // The least room: a finger for every button, and its number whole.
    const cell = { w: Math.max(...(["idle", "busy"] as const).flatMap((state) => shape[state].map((place, i) => Math.max(finger,
        used[state][i].number ? gap + 10 + SMALLEST * Math.max(...used[state][i].number!.map((text) => em(text, "label"))) : 0) / place[2]))),
      h: Math.max(...(["idle", "busy"] as const).flatMap((state) => shape[state].map((place) => finger / place[3]))) };
    const least = { w: cell.w * shape.cols - gap, h: cell.h * shape.rows - gap }, room = row ? { w: w - least.w - apart, h } : { w, h: h - least.h - apart };
    if (least.w > w || least.h > h || Math.min(room.w, room.h) < 40) continue;
    const ring = ringIn(room.w, room.h);
    // What the ring leaves goes to the buttons, up to a size that still looks like a button.
    const wide = Math.min(...shape.busy.map((place) => place[2])), high = Math.max(...shape.busy.map((place) => place[3]));
    const free = { w: row ? w - ring.w - apart : w, h: row ? h : h - ring.h - apart };
    const tallest = clamp(finger - gap, ((free.w + gap) / shape.cols * wide - gap) * .92, 130);
    const keysH = Math.floor(Math.min(free.h, (tallest + gap) * shape.rows / high - gap)), one = (keysH + gap) / shape.rows * high - gap;
    const keysW = Math.floor(Math.min(free.w, Math.max(shape.cols * Math.max(3.4 * one, 120) - gap, row ? 0 : ring.w)));
    const side = Math.min(one, (keysW + gap) / shape.cols * wide - gap), long = ((keysW + gap) / shape.cols * wide - gap) / one;
    const time = sizeOf(ring), fill = (ring.w * ring.h + keysW * keysH) / (w * h);
    const score = worth(shape.level) * Math.min(1, time / good) ** 1.3 * (time / alone) ** .3 * Math.min(1, side / comfortable) ** .4 * Math.min(1, 3.2 / long) ** .3 * (.72 + .28 * fill);
    if (score <= most) continue;
    most = score;
    finish = () => {
      const said = (name: "idle" | "busy"): Said => ({ places: shape[name], words: used[name] });
      const drawn = (ring: Ring) => {
        const most = Math.min(row ? w - ring.w - apart : w, Math.max(shape.cols * Math.max(3.4 * one, 120) - gap, row ? 0 : ring.w)), keysW = Math.floor(most);
        const state = (name: "idle" | "busy", other: "idle" | "busy") => boxes(said(name), said(other), shape.cols, shape.rows, keysW, keysH, gap, time, box.scale, em);
        const idle = state("idle", "busy"), busy = state("busy", "idle"), all = [...idle, ...busy], labels = Math.min(...all.filter((key) => key.icon && key.wording >= 0).map((key) => key.font));
        return { ring, keysW, keys: { w: keysW, h: keysH, gap, idle: calmer(idle, labels), busy: calmer(busy, labels) }, mute: all.filter((key) => key.wording < 0).length };
      };
      // Beside the buttons the ring gives way a little where they can then say in words what they do.
      let best = drawn(ring);
      if (row && best.mute) for (const share of [.95, .9, .85]) {
        const wide = Math.floor(ring.w * share), smaller = wide >= ring.h * 1.22 ? ringOf(wide, ring.h) : ringOf(Math.min(wide, ring.h), Math.min(wide, ring.h));
        if (sizeOf(smaller) < time * .9) break;
        const other = drawn(smaller);
        if (other.mute < best.mute) best = other;
      }
      return whole(best);
    };
    const whole = ({ ring, keysW, keys }: { ring: Ring; keysW: number; keys: NonNullable<TimerLayout["keys"]> }): TimerLayout => {
      // Room that is still left opens the gaps, so nothing sticks together in the middle of a tall card.
      const spare = row ? w - ring.w - apart - keysW : h - ring.h - apart - keysH, between = Math.round(apart + Math.min(apart, spare * .3));
      const endH = Math.min(keysH, Math.max(one, 72)), say = words.end?.label ? em(words.end.label.at(-1)!, "label") * LABEL : 0;
      const needs = Math.ceil(Math.max(say + 8, say / .86, say - widthAt(0, endH, footOf(Math.min(46, endH * .36), LABEL)))) + 1;
      // Beside the ring it is no narrow strip, however short its word is.
      const endW = row ? Math.max(keysW, Math.min(Math.max(needs, Math.min(64, w * .27)), w - between - 40)) : keysW, calm = row && endW > w - between - ring.w ? ringIn(w - between - endW, h) : ring;
      const ends = (label: readonly string[], least?: number) => boxes({ places: [[0, 0, 1, 1]], words: [{ label }] }, null, 1, 1, endW, endH, gap, sizeOf(calm), box.scale, em, least)[0];
      const alarm = words.end?.label, long = alarm && ends(alarm), short = alarm && ends(alarm.slice(-1));
      // Large letters say more than a long wording.
      const key = !long || !short ? null : short.wording >= 0 && (long.wording < 0 || short.font > long.font * 1.25) ? { ...short, wording: alarm.length - 1 } : long.wording < 0 ? ends(alarm, SMALLEST) : long;
      return { form, level: shape.level, size: sizeOf(ring), pad, apart: between, ring, keys, end: key && { ring: calm, w: endW, h: endH, key } };
    };
  }
  return finish ? finish() : { form: "card", level: 0, size: alone, pad, apart, ring: only, keys: null, end: null };
}
