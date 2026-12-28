// Arranges the cards of one page by itself: no holes, no card below its smallest size, the order kept. Pure: the same
// cards always give the same picture.
//
// How: the board is cut in two, again and again (across or along), until every piece holds one card; the pieces keep the
// order of the list, so the first card always lies top left. Of all cuts the cheapest win (dynamic programming over "cards
// i to j in a piece of w × h"): a card wants its wished number of cells, a shape its widget was made for, and cuts at
// halves and thirds look calmer than others. A page with little on it fills only a part of the board, from the top
// (upright) or from the left (turned), and what stays free is one area at the end.
import type { WidgetKind } from "../../types";
import { sizePresets, smallestSize } from "./sizes";
import { inside, packAround } from "./reflow";
import type { Board, Box, Form, Place, Side, Size } from "./types";

/** Everything here counts in coarse cells; a fine page doubles the result (follow.ts). */
const boards: Readonly<Record<Side, Board>> = { portrait: { cols: 6, rows: 12, factor: 1 }, landscape: { cols: 12, rows: 6, factor: 1 } };
const CELLS = 72;

export interface Card {
  id: string;
  kind: WidgetKind;
  /** The cells it would like to have. */
  wish: number;
  /** How closely it belongs to the card before it: 0 for the first of a group on the other side, larger inside one
   * (follow.ts orderOf). Cards of one group stay beside each other. */
  bond?: number;
}

/** How little a widget gains from more room than it asks for: those with one job (a switch, a value) a lot of that,
 * lists, pictures and players hardly any. */
const stiffness: Partial<Record<WidgetKind, number>> = {
  photos: .16, media: .2, clock: .24, news: .26, game: .26, notes: .3, checklist: .3, weather: .3, sensors: .3, homecontrols: .34, agents: .34, notifications: .36, markets: .38, discord: .4, windows: .4,
  mixer: .46, friends: .46, calendar: .5, shortcuts: .5, github: .5, limits: .6, network: .6, storage: .66, controls: .66, capture: .66, audiodevices: .66, volume: .72, timer: .72, custom: .8, batteries: .85, power: .9, oled: 1.1, powerplan: 1.1, hdr: 1.1, phone: 1.1, micmute: 1.2, dnd: 1.2,
};
/** ln(width / height) of a cell on usual phones and tablets. */
const cellShape: Readonly<Record<Form, Readonly<Record<Side, number>>>> = { phone: { portrait: .05, landscape: .14 }, tablet: { portrait: .4, landscape: -.2 } };
const square = (n: number) => n * n;
/** A cut in the middle is the calmest, then thirds, then quarters. */
function cutCost(at: number, whole: number) {
  const part = Math.min(at, whole - at) / whole;
  return part > .499 ? 0 : Math.abs(part - 1 / 3) < .02 ? .05 : Math.abs(part - .25) < .02 ? .08 : Math.abs(part - 5 / 12) < .02 ? .1 : .16;
}
const cutCosts = Float64Array.from({ length: 13 * 13 }, (_, i) => cutCost(i % 13, Math.floor(i / 13)));

interface Spec { min: Size; wish: number; stiff: number; /** ln(width / height) that suits it at a number of cells. */ shape: (area: number) => number; blank?: boolean }
function specOf(card: Card, form: Form, side: Side): Spec {
  const presets = sizePresets(card.kind, form), min = smallestSize(card.kind, form);
  const known = presets.map((p) => ({ area: Math.log(p[side].w * p[side].h), shape: Math.log(p[side].w / p[side].h) }));
  const shape = (area: number) => {
    const at = Math.log(area), next = known.findIndex((k) => k.area >= at);
    if (next === 0) return known[0].shape;
    if (next < 0) return known[known.length - 1].shape;
    const a = known[next - 1], b = known[next], part = b.area - a.area > .01 ? (at - a.area) / (b.area - a.area) : 1;
    return a.shape + (b.shape - a.shape) * part;
  };
  return { min, wish: Math.max(min.w * min.h, card.wish), stiff: stiffness[card.kind] ?? .5, shape };
}
/** What stays free inside the part in use: the last "card" of a page the person left more than a sixth of free. */
const blankSpec: Spec = { min: { w: 2, h: 2 }, wish: 1, stiff: 0, shape: () => 0, blank: true };
/** What it costs when the cards stand in another order than the first one given: the picture has to be clearly better. */
const REORDERED = .35;

/** A room at the start of the board, and what the rest of it costs: the cells it leaves free, and a rest too narrow for
 * anything more, which looks forgotten. */
interface Room { w: number; h: number; free: number; rest: number }
const restCost = (lines: number) => (lines === 1 ? .14 : lines === 2 ? .07 : 0);
const STRIDE = 13;
/** Neighbouring cards of a list in a piece of each size (w · STRIDE + h): the least cost, NaN while nobody asked, and the cut
 * that gives it. */
interface Stretch { costs: Float64Array; cuts: Int16Array }
/** Kept from one question to the next: a card in hand is tried at every position between the same others, and the next
 * page often has the same neighbours too. */
const stretches = new Map<string, Stretch>();
class Solver {
  private readonly n: number;
  private readonly own: (Stretch | undefined)[] = [];
  /** Cells the first i cards need at least. */
  private readonly need: number[] = [0];
  private readonly slim: number;
  private readonly cell: number;
  private readonly upright: boolean;
  /** `names`: what makes a card's costs what they are, one text per card. */
  constructor(private readonly specs: readonly Spec[], private readonly bonds: readonly number[], private readonly names: readonly string[], form: Form, side: Side, private readonly blankCost: number) {
    this.n = specs.length;
    for (const { min } of specs) this.need.push(this.need[this.need.length - 1] + min.w * min.h);
    this.slim = form === "tablet" ? .48 : .64;
    this.cell = cellShape[form][side];
    this.upright = side === "portrait";
  }
  private leaf(index: number, w: number, h: number): number {
    const s = this.specs[index];
    if (w < s.min.w || h < s.min.h) return Infinity;
    const area = w * h;
    // Upright, what is free lies below the cards; a free strip beside all of them looks forgotten.
    if (s.blank) return this.blankCost * area + (this.upright && h > 2.5 * w ? .3 : 0);
    const more = Math.log(area / s.wish), like = s.shape(area), shape = Math.log(w / h), off = Math.max(0, Math.abs(shape - like) - .18);
    // Strips look lost, unless the widget itself is one (batteries, power plan).
    const strip = Math.max(0, Math.abs(shape + this.cell) - Math.max(this.slim, Math.abs(like + this.cell) + .12));
    return (more > 0 ? s.stiff : 1.25) * square(more) + .8 * square(off) + 1.6 * strip * strip + .4 * strip;
  }
  /** Cards i to j. How closely the first one belongs to the card before it makes no difference among them. */
  private stretch(i: number, j: number): Stretch {
    const at = i * this.n + j;
    let found = this.own[at];
    if (!found) {
      let name = this.names[i];
      for (let k = i + 1; k <= j; k++) name += `/${this.bonds[k]}${this.names[k]}`;
      found = stretches.get(name);
      if (!found) stretches.set(name, found = { costs: new Float64Array(STRIDE * STRIDE).fill(NaN), cuts: new Int16Array(STRIDE * STRIDE) });
      this.own[at] = found;
    }
    return found;
  }
  /** The least cost of cards i to j in a piece of w × h; Infinity when they do not fit. */
  solve(i: number, j: number, w: number, h: number): number {
    if (this.need[j + 1] - this.need[i] > w * h) return Infinity;
    const stretch = this.stretch(i, j), key = w * STRIDE + h, known = stretch.costs[key];
    if (known === known) return known;
    if (i === j) return stretch.costs[key] = this.leaf(i, w, h);
    let cost = Infinity, cut = 0, loosest = Infinity;
    for (let k = i + 1; k <= j; k++) loosest = Math.min(loosest, this.bonds[k]);
    for (let after = i; after < j; after++) {
      // Cards that lie together on the other side stay together.
      const torn = .05 * Math.min(2, this.bonds[after + 1] - loosest);
      const before = this.need[after + 1] - this.need[i], behind = this.need[j + 1] - this.need[after + 1];
      for (let down = 1; down >= 0; down--) {
        // Both pieces need the cells of their cards at least.
        const whole = down ? h : w, across = down ? w : h, last = whole - Math.ceil(behind / across);
        for (let at = Math.ceil(before / across); at <= last; at++) {
          // Rows of different heights are usual, columns of different widths less so. A stack on the left reads a little
          // later than what lies beside it.
          const uneven = cutCosts[whole * STRIDE + at], look = torn + (down ? uneven * .4 : uneven + (after > i ? .03 : 0));
          if (look >= cost) continue;
          const first = look + this.solve(i, after, down ? w : at, down ? at : h);
          if (first >= cost) continue;
          const all = first + this.solve(after + 1, j, down ? w : w - at, down ? h - at : h);
          if (all < cost) { cost = all; cut = ((after - i) * STRIDE + at) * 2 + down; }
        }
      }
    }
    stretch.costs[key] = cost;
    stretch.cuts[key] = cut;
    return cost;
  }
  read(i: number, j: number, at: Place, out: Place[]) {
    if (i === j) { out[i] = at; return; }
    const cut = this.stretch(i, j).cuts[at.w * STRIDE + at.h], down = cut % 2 === 1, rest = (cut - (down ? 1 : 0)) / 2, size = rest % STRIDE, after = i + (rest - size) / STRIDE;
    this.read(i, after, { ...at, ...(down ? { h: size } : { w: size }) }, out);
    this.read(after + 1, j, down ? { ...at, y: at.y + size, h: at.h - size } : { ...at, x: at.x + size, w: at.w - size }, out);
  }
}

/** A solver for these cards in this order; one card more, the last, is an area that stays free. */
function solverOf(cards: readonly Card[], form: Form, side: Side, blankCost: number): Solver {
  const names = [...cards.map(({ kind, wish }) => `${kind} ${wish}`), `blank ${blankCost}`].map((name) => `${form} ${side} ${name}`);
  return new Solver([...cards.map((card) => specOf(card, form, side)), blankSpec], [...cards.map((card) => card.bond ?? 0), 0], names, form, side, blankCost);
}
/** Places for the cards in this order without a hole between them, or null when that is not possible. */
function cut(cards: readonly Card[], form: Form, side: Side, free: number): { places: Place[]; cost: number } | null {
  const { cols, rows } = boards[side];
  // A full page stays full; one with room left keeps some of it, as one area at the end.
  const spare = free <= 6 ? .05 : free <= 18 ? .02 : .006, blankCost = Math.max(.015, spare);
  const rooms: Room[] = [];
  if (side === "portrait") for (let h = rows; h >= 2; h--) rooms.push({ w: cols, h, free: cols * (rows - h), rest: restCost(rows - h) });
  else for (let w = cols; w >= 2; w--) rooms.push({ w, h: rows, free: rows * (cols - w), rest: restCost(cols - w) });
  // Only some of the attempts have the free area at the end.
  const solver = solverOf(cards, form, side, blankCost);
  let best: { places: Place[]; cost: number } | null = null;
  const attempt = (count: number, extra: number) => {
    for (const room of rooms) {
      const most = (best?.cost ?? Infinity) - room.free * spare - room.rest - extra, own = solver.solve(0, count - 1, room.w, room.h);
      if (own >= most) continue;
      const places: Place[] = [];
      solver.read(0, count - 1, { x: 0, y: 0, w: room.w, h: room.h }, places);
      // Clearly emptier than the person left the page: its cards could be larger.
      const blank = places.slice(cards.length).reduce((sum, p) => sum + p.w * p.h, room.free), empty = .04 * Math.max(0, blank - free - 6);
      if (own + empty < most) best = { places: places.slice(0, cards.length), cost: own + empty + room.free * spare + room.rest + extra };
    }
  };
  attempt(cards.length, 0);
  if (free > CELLS / 6) attempt(cards.length + 1, .02);
  return best;
}

/** Any arrangement of these sizes on the board, for pages so full that no cut in the given orders works: the first ones
 * about where a page begins, the last ones about where it ends. */
export function packSmallest(sizes: readonly Size[], board: Board): Place[] | null {
  const lying = board.cols > board.rows, short = lying ? board.rows : board.cols;
  let cells = 0;
  const cards = sizes.map((size, i): Box => {
    const line = Math.floor(cells / short), at = cells % short;
    cells += size.w * size.h;
    return { id: `${i}`, x: lying ? line : at, y: lying ? at : line, w: size.w, h: size.h };
  });
  const packed = packAround(board, cards, null), places = new Map(packed?.map(({ id, ...place }) => [id, place]));
  return packed ? cards.map((card) => places.get(card.id)!) : null;
}
/** Cards grown into the free cells beside and below them, a row or column at a time. */
function grown(places: readonly Place[], board: Board): Place[] {
  const all = places.map((p) => ({ ...p }));
  const room = (own: Place, cell: Place) => inside(board, cell) && !all.some((p) => p !== own && cell.x < p.x + p.w && p.x < cell.x + cell.w && cell.y < p.y + p.h && p.y < cell.y + cell.h);
  for (let changed = true; changed;) {
    changed = false;
    for (const p of all) {
      if (room(p, { x: p.x, y: p.y + p.h, w: p.w, h: 1 })) { p.h++; changed = true; }
      if (room(p, { x: p.x + p.w, y: p.y, w: 1, h: p.h })) { p.w++; changed = true; }
    }
  }
  return all;
}

/** Orders with the largest card at one end of the page and all others beside it, in their order. At the end only turned:
 * read by rows it still comes after them. At the start only before small ones on a page with room left: they keep their
 * size, what is free lies behind them. */
function aroundLargest(cards: readonly Card[], side: Side, free: number): { cards: Card[]; price: number }[] {
  const largest = cards.reduce((best, own) => (own.wish > best.wish ? own : best));
  const at = cards.indexOf(largest), others = cards.filter((own) => own !== largest), alone = { ...largest, bond: 0 }, orders: { cards: Card[]; price: number }[] = [];
  if (side === "landscape" && at > 0 && at < others.length) orders.push({ cards: [...others, alone], price: REORDERED });
  if (free > CELLS / 6 && at > 0 && cards.slice(0, at).every((own) => own.wish * 2 <= largest.wish)) orders.push({ cards: [alone, ...others], price: REORDERED + .1 });
  return orders;
}

const fitting = new Map<string, boolean>();
/** Whether these widgets can share one page on this side, each at least at its smallest size. */
export function canShare(kinds: readonly WidgetKind[], form: Form, side: Side): boolean {
  const sizes = kinds.map((kind) => smallestSize(kind, form)).sort((a, b) => b.w * b.h - a.w * a.h || b.h - a.h);
  if (sizes.reduce((sum, s) => sum + s.w * s.h, 0) > CELLS) return false;
  const key = `${side}|${sizes.map((s) => `${s.w}${s.h}`).join()}`;
  let known = fitting.get(key);
  if (known === undefined) {
    known = !!packSmallest(sizes, boards[side]);
    if (fitting.size > 4000) fitting.clear();
    fitting.set(key, known);
  }
  return known;
}

/** Places (coarse cells) for all cards on this side. `orders`: the same cards in one or more orders, the best one first.
 * `free`: how many cells the page leaves free where the person arranged it. `across`: it is arranged from its other side.
 * Null: they cannot share a page. */
export function arrange(orders: readonly (readonly Card[])[], form: Form, side: Side, free: number, across = false): Box[] | null {
  const cards = orders[0];
  if (!cards?.length) return [];
  if (stretches.size > 3000) stretches.clear();
  let best: { boxes: Box[]; cost: number } | null = null;
  for (const { cards: order, price } of [...orders.map((own, i) => ({ cards: own, price: i ? REORDERED : 0 })), ...(across ? aroundLargest(cards, side, free) : [])]) {
    const found = cut(order, form, side, free);
    if (found && found.cost + price < (best?.cost ?? Infinity)) best = { boxes: order.map((card, k) => ({ id: card.id, ...found.places[k] })), cost: found.cost + price };
  }
  if (best) return best.boxes;
  const packed = packSmallest(cards.map((card) => smallestSize(card.kind, form)), boards[side]);
  return packed && grown(packed, boards[side]).map((place, i) => ({ id: cards[i].id, ...place }));
}

/** What an area that stays free beside the cards costs: an edge of it, a whole strip before them, and its cells. Where the
 * others had to get smaller nothing should stay free. */
const FREE_EDGE = .1, FREE_FIRST = .15, freeCost = (cells: number, room: number) => cells * (room > 6 ? .02 : .08);
/** What it costs per cell that a card goes to a strip away from where it lies. */
const FAR = .03;
interface Filled { cost: number; w: number; h: number }
/** A card and where it lies now. */
export interface Lying extends Card { at: Place }
/** The other cards around one that has its place already (coarse cells), each about as large as it wishes and not far from
 * where it lies. What is free above, beside and below it is cut into strips, and every strip is filled like a board of its
 * own, in the order of the list. Null: no strips take them all. One card is asked for at many places, so what belongs to
 * the list is made ready once. */
export function arrangeAround(orders: readonly (readonly Lying[])[], form: Form, side: Side): (held: Place) => { boxes: Box[]; cost: number } | null {
  if (stretches.size > 3000) stretches.clear();
  const { cols, rows } = boards[side], n = orders[0].length, wishes = orders[0].reduce((sum, card) => sum + card.wish, 0);
  const lists = orders.map((cards, i) => ({ cards, solver: solverOf(cards, form, side, .05), price: i ? REORDERED : 0, loosest: Math.min(...cards.slice(1).map((card) => card.bond ?? 0)), known: new Map<number, Filled>() }));
  /** Cards i to j in a strip: all of it, or without the lines at its end that stay free. `room`: how many cells stay free
   * when all cards have the size they wish. */
  const fill = ({ solver, known }: (typeof lists)[number], i: number, j: number, w: number, h: number, room: number): Filled => {
    if (j < i) return { cost: 2 * FREE_EDGE + freeCost(w * h, room), w: 0, h: 0 };
    const key = (((i * 40 + j) * STRIDE + w) * STRIDE + h) * 2 + Number(room > 6), asked = known.get(key);
    if (asked) return asked;
    let best: Filled = { cost: solver.solve(i, j, w, h), w, h };
    if (best.cost < Infinity) for (let across = w; across > 0; across--) for (let down = h; down > 0; down--) {
      const free = freeCost(w * h - across * down, room) + (across < w ? FREE_EDGE : 0) + (down < h ? FREE_EDGE : 0);
      if (free >= best.cost) break;
      const cost = free + solver.solve(i, j, across, down);
      if (cost < best.cost) best = { cost, w: across, h: down };
    }
    known.set(key, best);
    return best;
  };
  return (held) => {
    const right = held.x + held.w, low = held.y + held.h, room = cols * rows - held.w * held.h - wishes, corners = [held.x * held.y, (cols - right) * held.y, held.x * (rows - low), (cols - right) * (rows - low)];
    let best: { boxes: Box[]; cost: number } | null = null;
    // Each corner of the board belongs to the strip above or below the card (its bit is set) or to the one beside it.
    for (let bits = 0; bits < 16; bits++) {
      if (corners.some((cells, i) => !cells && bits & (1 << i))) continue;
      const [nw, ne, sw, se] = [1, 2, 4, 8].map((bit) => !!(bits & bit)), strip = (x: number, y: number, to: number, end: number): Place => ({ x, y, w: to - x, h: end - y });
      const above = strip(nw ? 0 : held.x, 0, ne ? cols : right, held.y), below = strip(sw ? 0 : held.x, low, se ? cols : right, rows);
      const before = strip(0, nw ? held.y : 0, held.x, sw ? low : rows), after = strip(right, ne ? held.y : 0, cols, se ? low : rows);
      // Read by rows or by columns.
      for (const order of [[above, before, after, below], [before, above, below, after]]) for (const list of lists) {
        const strips = order.filter((own) => own.w > 0 && own.h > 0);
        // What the first i cards cost in the strips so far, and for each strip how many of them came before it.
        let costs = Array.from({ length: n + 1 }, (_, i) => (i ? Infinity : list.price));
        const starts = strips.map((own) => {
          const { x, y, w, h } = own, next = costs.map(() => Infinity), from = costs.map(() => 0), none = own === above || own === before ? FREE_FIRST : 0;
          const away = list.cards.map(({ at }) => { const cx = at.x + at.w / 2, cy = at.y + at.h / 2; return FAR * (Math.max(0, x - cx, cx - x - w) + Math.max(0, y - cy, cy - y - h)); });
          for (let i = 0; i <= n; i++) if (costs[i] < (best?.cost ?? Infinity)) for (let j = i, way = 0; j <= n; j++) {
            const torn = j > i && j < n ? .05 * Math.min(2, (list.cards[j].bond ?? 0) - list.loosest) : 0, cost = costs[i] + (j > i ? torn + way : none) + fill(list, i, j - 1, w, h, room).cost;
            if (cost < next[j]) { next[j] = cost; from[j] = i; }
            way += away[j] ?? 0;
          }
          costs = next;
          return from;
        });
        if (costs[n] >= (best?.cost ?? Infinity)) continue;
        const places: Place[] = [];
        for (let s = strips.length - 1, j = n; s >= 0; j = starts[s--][j]) {
          const i = starts[s][j], { w, h } = fill(list, i, j - 1, strips[s].w, strips[s].h, room);
          if (j > i) list.solver.read(i, j - 1, { ...strips[s], w, h }, places);
        }
        best = { boxes: list.cards.map((card, i) => ({ id: card.id, ...places[i] })), cost: costs[n] };
      }
    }
    return best;
  };
}
