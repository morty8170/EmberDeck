// How values (drives, batteries, sensors chosen by hand) share a card on a phone or tablet (LevelCells.tsx draws it): equal cells that
// fill the card, with letters as large as their cell allows. Pure, no React: the same card always looks the same, and tests
// can ask for every size.
//
// A larger card never says less than a smaller one. So what the cells say comes first, always in the same order: the
// value, its state, the word after it ("free"), the name, then the facts one by one. The limits for that depend on a
// cell's width or height alone. Only the last facts give way where they would cost the values more than a quarter of their
// size (KEEP); among cards that say the same, proportions and the size of the letters decide.
//
// Under a value stands its bar, a graph of its last readings (it takes the height that is left, down to the cell's edges) or
// nothing (`picture`). Sensors chosen by hand (`large`) turn the order round, for their letters say enough: first values as
// large as the card allows, then the words – a name without room beside its letter stands below the value.
import { nameWidth } from "../../evenRow";
import type { CardSize } from "./controlStyle";

/** What a cell says: its value and unit, the word after them ("free"), its letter ("C:"; without one its symbol stands
 * there), its short name, the word of its state, and what else there is to know, the most useful first. `widest`: what the
 * value may come to at most, where it changes all the time: the letters keep their size then. */
export interface LevelText { value: string; widest?: string; unit?: string; tail?: string; letter?: string; name?: string; state?: string; facts?: readonly string[] }
/** "row": name and value in one line, the bar under them ("tight": without any air); "low": a row too low for that, the bar
 * between them; "stack": one below the other. */
export type LevelLook = "low" | "tight" | "row" | "stack";
export type LevelPicture = "bar" | "graph" | "none";
/** What every cell of a card says besides its value: `marks` its state's symbol, `tail` the word after the value (there, or
 * in the narrowest cells beside the letter), `named` its name, and below the bar up to `most` facts in `lines` lines of
 * `wide` em (`under`: its name is the first of them). */
export interface LevelSay { marks: boolean; tail: "" | "value" | "head"; named: boolean; under?: boolean; lines: number; wide: number; most: number }
/** The same for every cell of a card, in px: value, name, facts, the symbol before the name, the bar or graph, the space at the sides
 * and between the lines, and a symbol as a picture above them (0: none). */
export interface LevelFace extends LevelSay { look: LevelLook; value: number; name: number; note: number; icon: number; bar: number; pad: number; gap: number; sign: number }
/** `each`: every cell is a finger's size, so each is a button of its own; else the card is one. `foot`: height of the line
 * below the cells ("+N", an outage). */
export interface LevelGrid extends LevelFace { cols: number; rows: number; shown: number; hidden: number; each: boolean; foot: number }
/** The width of a text in em of its size. */
type Em = (text: string) => number;

/** A finger; the smallest letters of a value and a name, of a fact and a unit; the lowest row at all, the lowest that says
 * more than its value and state, and the highest that may have its bar between its ends; a value with words around it (px at
 * text size 1). What the bar under a line needs at least (px). */
const FINGER = 44, LEAST = 13, SMALL = 12, LINE = 13.4, ROW = 18, LOW = 30, CLEAR = 17, UNDER = 5;
/** Line heights of a value and of the smaller texts; a unit's, a state symbol's and a name's symbol's share (levelCells.css). */
const VALUE_LINE = 1.1, TEXT_LINE = 1.22, UNIT = .56, MARK = .8, ICON = 1.12;
/** A card's room for one more fact in every cell (px²); the share of the largest possible value that facts may cost. */
const FACT = 7500, KEEP = .75;
/** Large values: the share of the largest possible one that words may cost, how much of a stack's height one gets at most over
 * a graph, a bar and nothing, and the smallest with a name around it. */
const LARGE = .8, SHARE = { graph: .36, bar: .44, none: .56 }, NAMED = 18;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const mean: Em = (text) => nameWidth(text, 1);
/** Large text raises the smallest letters only a little: words go before size. */
const smallest = (text: number) => text > 1.08 ? 1.08 + (text - 1.08) * .1 : text;

const DOT = " · ";
const below = ({ state, name, facts = [] }: LevelText, under = false) => [...state ? [state] : [], ...under && name ? [name] : [], ...facts];
type Below = Pick<LevelSay, "under" | "lines" | "wide" | "most">;
/** In which line each fact stands, by their widths (em): each whole and in their order; the first that does not fit ends them. */
function flow(widths: readonly number[], { lines, wide, most }: Below, dot: number): { at: number[]; widest: number } {
  const at: number[] = [];
  let line = -1, used = 0, widest = 0;
  for (const width of widths.slice(0, most)) {
    if (line >= 0 && used + dot + width <= wide) used += dot + width;
    else if (line + 1 < lines && width <= wide) { line++; used = width; }
    else break;
    at.push(line);
    widest = Math.max(widest, used);
  }
  return { at, widest };
}
/** What stands below a cell's bar: its state in a word and its facts, as many as fit. */
export function factLines(text: LevelText, say: Below, em: Em = mean): string[] {
  const facts = below(text, say.under), lines: string[] = [];
  flow(facts.map(em), say, em(DOT)).at.forEach((line, i) => { lines[line] = lines[line] ? lines[line] + DOT + facts[i] : facts[i]; });
  return lines;
}

/** The widths of a cell's texts, in em of their size; `under`: its facts with its name among them; `dot`: of what parts them. */
interface Cell { value: number; unit: number; tail: number; lead: number; name: number; marked: boolean; facts: number[]; under: number[]; dot: number }
/** The largest value whose line fits `room` px, with its unit and, where asked for, the word after it. */
function fitting({ value, unit, tail }: Cell, room: number, tailed: boolean): number {
  const small = unit + (tailed ? tail : 0), font = room / (value + small * UNIT);
  return font * UNIT >= SMALL ? font : (room - small * SMALL) / value;
}

/** `least`: the smallest letters' share; `plain`: only the values, in smaller letters than the person chose; `grow`: large
 * values first, and how much larger than beside a bar and others of their kind. */
interface Room { w: number; h: number; scale: number; least: number; most: number; pictured: boolean; symbol: boolean; plain: boolean; picture: LevelPicture; grow?: number }
/** What a graph has at least: between the ends of a low row, under a line, under two. */
const graphHeight = (look: LevelLook, h: number) => look === "low" ? h * .6 : Math.max(8, h * (look === "stack" ? .3 : .36));
/** How a cell looks that says `say`, its letters as large as its size allows, and how good that is; null where they would
 * be smaller than one can read. `apart`: only with its symbol as a picture above the name, which then has the whole line. */
function sized(look: LevelLook, say: LevelSay, cells: readonly Cell[], { w, h, scale, least, pictured, picture, grow }: Room, apart = false): { face: LevelFace; worth: number } | null {
  const low = look === "low", stack = look === "stack", tight = look === "tight", high = tight ? 1 : VALUE_LINE, graph = picture === "graph", bare = picture === "none";
  const pad = between(5, 2 + w * .045, 26), room = w - 2 * pad, margin = graph && !low ? between(4, h * .055, 16) : stack ? 6 : tight ? 1 : 4;
  const large = Math.max(LEAST * least, Math.min(low ? 0 : stack ? Math.min(5.2 + h * .058, 3.8 + w * .08) : Math.min(6.2 + h * .15, 10 + w * .03), 25) * scale);
  const small = Math.max(SMALL * least, Math.min(stack ? Math.min(4.2 + h * .045, 5 + w * .055) : 7.4 + h * .066, 20) * scale);
  const bar = bare ? 0 : graph ? graphHeight(look, h) : low ? between(3, h * .28, 5) : stack ? between(3, 1 + h * .052, Math.min(28, 3 + w * .1)) : tight ? 3 : between(3, h * .1, 24);
  const gap = low ? 0 : stack ? between(1, h * .026 - .6, 18) : tight ? 1 : between(1, h * .07, 14);
  const clear = (low ? LEAST : say.lines || (stack && say.tail === "value") ? CLEAR : say.named || say.tail ? grow ? NAMED : 14 : LEAST) * least;
  const more = grow ?? 1, wish = (low ? LEAST : stack ? between(20, Math.min(h * .29, w * .33) * more, 112 * more) : between(LEAST, (4.7 + h * .28) * more, 68 * more)) * scale;
  const want = Math.max(clear, grow && stack ? Math.min(wish, h * SHARE[picture]) : wish);
  const notes = say.lines ? cells.map((c) => flow(say.under ? c.under : c.facts, say, c.dot)) : [], lines = Math.max(0, ...notes.map(({ at }) => (at.at(-1) ?? -1) + 1));
  const widest = Math.max(.1, ...notes.map((note) => note.widest));
  let best: { face: LevelFace; worth: number } | null = null;
  // The smaller texts give way to the value step by step, down to the smallest letters.
  for (const k of [1, .92, .84, .76, .68, .6, 0]) {
    let name = Math.max(LEAST * least, large * k);
    const head = (c: Cell) => (apart ? 0 : c.lead) + (say.named ? c.name : say.tail === "head" ? c.tail : 0), marked = (c: Cell) => say.marks && c.marked;
    if (stack) for (const c of cells) name = Math.min(name, marked(c) ? Math.min((room - SMALL) / (head(c) + .3), room / (head(c) + .3 + MARK)) : room / Math.max(.1, head(c)));
    if (name < LEAST * least - .01) return best;
    // What stands in the value's line beside it: letter or symbol, name, the state's symbol, and space (or the bar).
    const beside = stack ? 0 : low ? name * 1.1 + (say.marks || say.tail || say.named ? Math.max(name * 1.5, room * .22) : name * 1.1) : name * .6;
    const note = lines ? Math.max(SMALL * least, Math.min(small * k, room / widest)) : 0;
    const rest = (stack ? name * TEXT_LINE + gap : 0) + (low || bare ? 0 : gap + bar) + lines * (note * TEXT_LINE + gap);
    let value = Math.min(want, low ? want : (h - margin - rest) / high);
    // The state's symbol stands by the value, clear of the name.
    const line = (c: Cell) => head(c) * name + (marked(c) ? Math.max(SMALL, name * MARK) + name * .75 : 0);
    for (const c of cells) value = Math.min(value, fitting(c, room - beside - (stack ? 0 : line(c)), say.tail === "value"));
    if (value < clear - .01 || (look === "row" && name * TEXT_LINE + rest > h - 2)) continue;
    // Room left over: on a cell higher than wide its symbol as a picture. Small letters in a large cell look lost, and so
    // does everything in a hollow one. A graph fills it.
    const over = graph ? 0 : (stack ? h - 2 * between(4, h * .05, 24) : h * .84) - value * high - rest;
    const sign = pictured && stack && over >= 60 && h > w * 1.02 ? Math.min(w * .4, over * .7, 120) : 0;
    if (apart && !sign) continue;
    const worth = Math.log(Math.min(value, 24)) + .5 * Math.log(Math.max(1, value / 24)) - .3 * Math.log(large / name) - (note ? .2 * Math.log(small / note) : 0)
      - .6 * Math.max(0, Math.log(Math.min(h * .3, w * .26) * scale / value)) - 1.5 * Math.max(0, (over - sign) / h - .25)
      // A bar between its ends of a dot's length says nothing.
      - (low ? 2 * Math.max(0, .2 - Math.min(...cells.map((c) => room - 14 - line(c) - (c.value + (c.unit + (say.tail ? c.tail : 0)) * UNIT) * value)) / room) : 0);
    if (!best || worth > best.worth) best = { worth, face: { ...say, look, lines, value, name, note, icon: name * ICON, bar: graph && !low ? h - margin - value * high - rest + bar : bar, pad, gap, sign } };
  }
  return best;
}

/** How much a cell of `w` × `h` px says, by how many steps of the fixed order and how many facts of all cells, and its look. */
interface Found { face: LevelFace; steps: number; facts: number; worth: number }
function levelFaces(cells: readonly Cell[], at: Room): Found[] {
  const { w, h, least, most, plain, picture, grow } = at, shape = w / h / 1.6, all: Found[] = [], graph = picture === "graph", bare = picture === "none";
  if (h < LINE * least) return all;
  const looks: LevelLook[] = graph || bare ? h < (graph ? 28 : 22) * least ? [graph ? "low" : "tight"] : h < FINGER * .96 * least ? ["row"] : ["row", "stack"]
    : h < LEAST * least + UNDER ? ["low"] : h < 22 * least ? ["low", "tight"] : h < LOW * least ? ["low", "row"] : h < FINGER * .96 * least ? ["row"] : ["row", "stack"];
  // Large values: long, low cells are rows, others stacks – unless they are too low – so a card keeps its look from size to size.
  if (grow && (w / h < 3 || h > 110)) looks.reverse();
  for (const look of looks) {
    if (grow && all.length) break;
    const stack = look === "stack", bar = bare ? 0 : graph ? graphHeight(look, h) : stack ? Math.min(28, 1 + h * .052) : Math.min(24, h * .1), gap = stack ? between(1, h * .026 - .6, 18) : between(1, h * .07, 14);
    // As many lines below the bar as leave the value about a quarter of the height, and as many letters as the width has.
    const above = stack ? between(LEAST, 5.2 + h * .058, 25) * least * TEXT_LINE + gap + 6 : 4, line = between(SMALL, stack ? 4.2 + h * .045 : 7.4 + h * .066, 20) * least * TEXT_LINE + gap;
    const lines = look === "low" || look === "tight" ? 0 : between(0, Math.floor((h * .736 - above - gap - bar) / line), stack ? h > 260 ? 4 : 3 : 2);
    const say = { lines, wide: (w - 2 * between(5, 2 + w * .045, 26)) / (between(SMALL, 9.6 + w * .013, 16) * least), most };
    const facts = lines ? cells.reduce((sum, c) => sum + flow(c.facts, say, c.dot).at.length, 0) : 0;
    const order = [cells.some((c) => c.marked), cells.some((c) => c.tail > 0), cells.some((c) => c.name > 0), facts > 0];
    // Long cells for a row, high ones for a stack.
    const shaped = stack ? .5 * Math.max(0, Math.log(shape)) : look === "low" ? 0 : .8 * Math.max(0, -Math.log(shape));
    if (grow) {
      // Every way to say more or less: how much of it the values can afford is decided among all cards (levelGrid). The lowest
      // rows keep to their letters.
      const names = look !== "low" && cells.some((c) => c.name > 0), room = 1 + Math.floor((most - 1) / least ** 2);
      for (const marks of order[0] ? [true, false] : [false]) for (const [named, under] of names ? [[true, false], [false, true], [false, false]] : [[false, false]]) for (let count = plain ? 0 : lines; count >= (under ? 1 : 0); count--) {
        const says: LevelSay = { ...say, marks, tail: "", named, ...under ? { under } : {}, lines: count, most: count && room + (under ? 1 : 0) };
        // Below the value no cell says less than its neighbours, except for a word about its state.
        const below = cells.filter((c) => !c.marked).map((c) => ({ words: under ? c.under : c.facts, dot: c.dot }));
        while (says.most && below.some(({ words, dot }) => flow(words, says, dot).at.length < Math.min(words.length, says.most))) says.most--;
        if (count && !says.most) continue;
        const found = sized(look, says, cells, at);
        if (found) all.push({ face: found.face, steps: (marks ? 1 : 0) + (named ? 4 : under ? 2 : 0), facts: says.most - (under ? 1 : 0), worth: found.worth - shaped });
      }
      continue;
    }
    steps: for (let steps = plain ? 0 : look === "tight" && !bare ? 1 : order.length; steps >= 0; steps--) {
      // Words need air between rows.
      if (steps && (!order[steps - 1] || (steps > 1 && h < ROW * least))) continue;
      const [marks, tailed, named, more] = order.map((has, i) => has && i < steps);
      for (const tail of !tailed ? [""] as const : stack && !named ? ["value", "head"] as const : ["value"] as const) {
        const says = { ...say, marks, named, tail, lines: more ? lines : 0 };
        const found = sized(look, says, cells, at) ?? (stack && at.symbol ? sized(look, says, cells, at, true) : null);
        if (!found) continue;
        all.push({ face: found.face, steps, facts: more ? facts : 0, worth: found.worth - shaped });
        break steps;
      }
    }
  }
  return all;
}

/** The proportions a cell likes (width : height): long where it is low, for its bar; calmer the higher it is. */
const ideal = (height: number) => between(1.35, 3 - height / 105, 2.8);

/**
 * The cells for `texts` in a box of `box` px. All of them wherever that is possible, however small the card: a row needs
 * about 14 px. What does not fit is counted in the line below the cells (`foot`), which an outage (`note`) needs as well.
 * `symbol`: symbols stand before the names; `text`: the person's text size, `scale`: as much of it as this card grants
 * (design/cardText.css; smaller only where not one cell fits); `em`: how wide a text is in the device's font; `picture`:
 * what stands for the level; `large`: large values before words.
 * Not laid out yet: everything in one column, so the first frame is never empty.
 */
export function levelGrid(box: CardSize, texts: readonly LevelText[], { symbol = false, note = false, scale = 1, text = scale, em = mean, picture = "bar", large = false }: { symbol?: boolean; note?: boolean; scale?: number; text?: number; em?: Em; picture?: LevelPicture; large?: boolean } = {}): LevelGrid {
  // Alone on the card, or without anything under it, a value has more room to grow.
  const grow = large ? (picture === "none" ? 1.35 : 1) * (texts.length === 1 ? 1.25 : 1) : undefined;
  const count = texts.length, dot = em(DOT);
  const cells = texts.map((text): Cell => {
    const { value, widest = value, unit, tail, letter, name, state } = text;
    return { value: Math.max(em(value), em(widest)) + (unit ? .14 : 0), unit: unit ? em(unit) : 0, tail: tail ? em(tail) + .3 : 0, lead: letter ? em(letter) : symbol ? ICON : 0, name: name ? em(name) + .4 : 0,
      marked: !!state, facts: below(text).map(em), under: below(text, true).map(em), dot };
  });
  const first: LevelGrid = { look: "row", value: LEAST, name: LEAST, note: 0, icon: 15, bar: 3, pad: 5, gap: 1, sign: 0, marks: false, tail: "", named: false, lines: 0, wide: 0, most: 0,
    cols: 1, rows: Math.max(1, count), shown: count, hidden: 0, each: true, foot: 0 };
  if (!count || !(box.width > 0 && box.height > 0)) return first;
  // Smaller letters before a value is left out.
  for (const foot of note ? [true] : [false, true]) for (const size of [scale, Math.min(scale, 1), SMALL / LEAST]) {
    const all: { grid: LevelGrid; missing: number; steps: number; facts: number; size: number; cost: number }[] = [];
    const plain = size < scale, least = plain ? size : smallest(text), line = foot ? between(SMALL, Math.min(box.height * .045, box.width * .06), 17) * Math.max(1, least) * 1.26 : 0, height = box.height - line;
    for (let cols = 1; cols <= count; cols++) {
      const w = box.width / cols;
      for (let rows = Math.ceil(count / cols); rows >= 1; rows--) {
        const shown = Math.min(count, cols * rows), empty = cols * rows - shown, h = height / rows;
        if (shown < count && !foot) break;
        const found = levelFaces(cells, { w, h, scale: size, least, most: 1 + Math.floor(box.width * height / count / FACT), pictured: symbol || count === 1, symbol, plain, picture, grow });
        // Two and one below them look like two ranks; no place left empty, good proportions, large letters.
        for (const { face, steps, facts, worth } of found) all.push({ grid: { ...face, cols, rows, shown, hidden: count - shown, each: h >= FINGER && w >= FINGER && shown === count, foot: line },
          missing: count - shown + (count === 3 && empty ? .5 : 0), steps, facts, size: face.value * (empty ? .9 : 1), cost: empty * .5 + .45 * Math.abs(Math.log(w / h / ideal(h))) - worth });
        if (found.length) break;
      }
    }
    // Few hidden, then what they say – more facts, though, only where the values stay about as large as they can be – and
    // among those the best look.
    let left = all;
    const keep = (rate: (one: (typeof all)[number]) => number, slack = 0) => { const top = Math.max(...left.map(rate)); left = left.filter((one) => rate(one) >= top - Math.abs(top) * slack); };
    keep((one) => -one.missing); if (large) keep((one) => one.size, 1 - LARGE); keep((one) => one.steps); keep((one) => one.size, 1 - KEEP); keep((one) => one.facts); keep((one) => -one.cost);
    const best = left[0]?.grid;
    if (best && (best.hidden === 0 || size === SMALL / LEAST)) return best;
  }
  return { ...first, rows: 1, shown: 1, hidden: count - 1, each: false };
}
