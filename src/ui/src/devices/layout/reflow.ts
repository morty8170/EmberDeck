// How the other cards make room while one is dragged, dropped or resized on a phone's or tablet's page. Pure geometry on
// one board (types.ts), no React and no widget knowledge.
//
// - The card in hand gets exactly the place asked for; every other card keeps its size and moves as little as possible:
//   first only the cards it covers, then, when they find no gap, any card, last whatever arrangement there is.
// - Always computed from the board as it was when the gesture began, so cards go back to where they were as soon as the
//   hand moves on. The same question always gives the same answer.
// - Null: there is no arrangement with every card at its size (on very full boards of odd sizes: none was found in time).
//   Nothing is ever pushed off the page, and only a card that gets larger makes others smaller (giveWay, stretch).
import type { Board, Box, Place, Size } from "./types";

export const overlaps = (a: Place, b: Place) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const inside = (board: Board, p: Place) => p.x >= 0 && p.y >= 0 && p.w >= 1 && p.h >= 1 && p.x + p.w <= board.cols && p.y + p.h <= board.rows;
export const samePlace = (a: Place | null | undefined, b: Place | null | undefined) => !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
export const clampPlace = (board: Board, p: Place): Place => {
  const w = Math.min(board.cols, Math.max(1, p.w)), h = Math.min(board.rows, Math.max(1, p.h));
  return { x: Math.min(board.cols - w, Math.max(0, p.x)), y: Math.min(board.rows - h, Math.max(0, p.y)), w, h };
};

/** Which cells are taken, one bit mask per row. */
class Cells {
  private readonly rows: Int32Array;
  constructor(readonly board: Board, taken: readonly Place[] = []) { this.rows = new Int32Array(board.rows); for (const p of taken) this.take(p); }
  private mask(p: Place) { return ((1 << p.w) - 1) << p.x; }
  free(p: Place) {
    if (!inside(this.board, p)) return false;
    const mask = this.mask(p);
    for (let y = p.y; y < p.y + p.h; y++) if (this.rows[y] & mask) return false;
    return true;
  }
  take(p: Place) { const mask = this.mask(p); for (let y = p.y; y < p.y + p.h; y++) this.rows[y] |= mask; }
  give(p: Place) { const mask = this.mask(p); for (let y = p.y; y < p.y + p.h; y++) this.rows[y] &= ~mask; }
}

/** The first free place of a size, top to bottom and left to right, or null. */
export function firstFree(board: Board, taken: readonly Place[], size: Size): Place | null {
  const cells = new Cells(board, taken);
  for (let y = 0; y + size.h <= board.rows; y++)
    for (let x = 0; x + size.w <= board.cols; x++) if (cells.free({ x, y, ...size })) return { x, y, ...size };
  return null;
}
/** The first free place of the wanted size, else of the largest one down to `min`. */
export function firstFit(board: Board, taken: readonly Place[], want: Size, min: Size): Place | null {
  const sizes: Size[] = [];
  for (let w = want.w; w >= Math.min(min.w, want.w); w--) for (let h = want.h; h >= Math.min(min.h, want.h); h--) sizes.push({ w, h });
  sizes.sort((a, b) => b.w * b.h - a.w * a.h || b.w - a.w);
  for (const size of sizes) { const place = firstFree(board, taken, size); if (place) return place; }
  return null;
}

const byReading = (a: Place, b: Place) => a.y - b.y || a.x - b.x;
/** How far a card goes from `from` to `to`, in cells; into the place the card in hand came from is nearer than it looks,
 * so two cards change places instead of one wandering off. */
function distance(board: Board, from: Place, to: Place, origin: Place | undefined) {
  // Both boards are 1 : 2, so a column is about as wide as a row is high.
  const far = Math.abs(from.x - to.x) + Math.abs(from.y - to.y) + (from.x !== to.x && from.y !== to.y ? .5 * board.factor : 0);
  return (origin && overlaps(to, origin) && inside(board, origin) ? far * .55 : far) * Math.sqrt(from.w * from.h);
}

/** Steps the searches below took so far. What a question may cost is counted in them and not in time, so the same question
 * ends at the same point on every PC. */
let effort = 0;
/** All the steps until now, for a question that looks for room more than once (gridDrop.ts). */
export const spent = () => effort;
/** What one question about a card in hand may cost (about 5 ms on a usual PC): then it ends with what it has. */
export interface Patience { left: number }
export const patience = (): Patience => ({ left: 24_000 });

/** What a card costs at a place: the way there, and in the open (not against the top or another card) a little more, because
 * one step nearer it looks forgotten there. */
function costAt(board: Board, cells: Cells, card: Place, place: Place, origin: Place | undefined) {
  const open = place.y > 0 && (place.x !== card.x || place.y !== card.y) && cells.free({ x: place.x, y: place.y - 1, w: card.w, h: 1 });
  return distance(board, card, place, origin) + (open ? 1.2 * board.factor * Math.sqrt(card.w * card.h) : 0);
}
/** The cheapest places for `cards` around what `cells` holds, below `most`; null when `limit` steps find none. */
function settle(board: Board, cells: Cells, cards: readonly Box[], origin: Place | undefined, limit: number, most = Infinity): Box[] | null {
  const options = cards.map((card) => {
    const list: { place: Place; cost: number }[] = [];
    for (let y = 0; y + card.h <= board.rows; y++)
      for (let x = 0; x + card.w <= board.cols; x++) {
        const place = { x, y, w: card.w, h: card.h };
        if (cells.free(place)) list.push({ place, cost: costAt(board, cells, card, place, origin) });
      }
    return list.sort((a, b) => a.cost - b.cost || byReading(a.place, b.place));
  });
  if (options.some((list) => !list.length)) return null;
  // What the cards from each one on cost at least: every one at its best place.
  const rest = [...options, null].map(() => 0);
  for (let i = options.length - 1; i >= 0; i--) rest[i] = rest[i + 1] + options[i][0].cost;
  let best: Place[] | null = null, least = most, steps = 0;
  const chosen: Place[] = [];
  const visit = (index: number, cost: number) => {
    if (index === cards.length) { best = [...chosen]; least = cost; return; }
    for (const option of options[index]) {
      if (cost + option.cost + rest[index + 1] >= least || steps++ > limit) return;
      if (!cells.free(option.place)) continue;
      cells.take(option.place); chosen[index] = option.place;
      visit(index + 1, cost + option.cost);
      cells.give(option.place);
    }
  };
  visit(0, 0);
  effort += steps / 3;
  return best && (best as Place[]).map((place, i) => ({ id: cards[i].id, ...place }));
}

/** By the length of a run of free cells: how many of them stay free whatever lies there. Bit n of `sums`: some of the
 * cards are n long together. */
function unusable(sums: number, longest: number): number[] {
  const out = [0];
  for (let n = 1, best = 0; n <= longest; n++) { if (sums & (1 << n)) best = n; out.push(n - best); }
  return out;
}
/** All cards at their sizes around `held`, each about where it was. Null: there is no such arrangement, everything was
 * tried. Undefined: the search ended before it knew.
 *
 * Line by line along the short side of the board, the next free cell gets the corner of a card or stays free. Only as many
 * can stay free as the cards leave over, and a run of free cells no card fits into shows early that a start leads nowhere:
 * a full page takes a few dozen steps. */
export function packAround(board: Board, cards: readonly Box[], held: Place | null): Box[] | null | undefined {
  const lying = board.cols > board.rows, turn = <T extends Place>(p: T): T => (lying ? { ...p, x: p.y, y: p.x, w: p.h, h: p.w } : p);
  const cols = Math.min(board.cols, board.rows), rows = Math.max(board.cols, board.rows), whole = (1 << cols) - 1;
  // `taken`: cards and cells that stay free; `solid`: cards only.
  const taken = new Int32Array(rows), solid = new Int32Array(rows), starts = new Int8Array(cols), placed: Box[] = [];
  const put = (p: Place, there: boolean) => {
    const mask = ((1 << p.w) - 1) << p.x;
    for (let y = p.y; y < p.y + p.h; y++) if (there) { taken[y] |= mask; solid[y] |= mask; } else { taken[y] &= ~mask; solid[y] &= ~mask; }
  };
  if (held) put(turn(held), true);
  // Cards of one size are alike: `weight` makes one number out of how many of each are left.
  const kinds: { w: number; h: number; open: Box[]; weight: number }[] = [];
  for (const card of cards.map(turn)) { const kind = kinds.find((k) => k.w === card.w && k.h === card.h); if (kind) kind.open.push(card); else kinds.push({ w: card.w, h: card.h, open: [card], weight: 0 }); }
  let left = 0, base = 1;
  for (const kind of kinds) { kind.weight = base; base *= kind.open.length + 1; left += kind.weight * kind.open.length; }
  const known = new Map<number, { across: number[]; down: number[] }>();
  const unusableNow = () => {
    let lengths = known.get(left);
    if (!lengths) {
      let across = 1, down = 1;
      for (const kind of kinds) for (let n = kind.open.length; n > 0; n--) { across |= across << kind.w; down |= down << kind.h; }
      known.set(left, lengths = { across: unusable(across, cols), down: unusable(down, rows) });
    }
    return lengths;
  };
  const hopeless = (spare: number) => {
    const { across, down } = unusableNow();
    let lost = 0;
    for (let y = 0; y < rows; y++) for (let free = whole & ~taken[y]; free;) {
      const first = free & -free, run = free & ~(free + first);
      lost += across[Math.clz32(first) - Math.clz32(run) + 1];
      free ^= run;
    }
    if (lost > spare) return true;
    lost = 0;
    for (let y = 0, above = 0; y <= rows; y++) {
      const free = y < rows ? whole & ~taken[y] : 0;
      for (let ends = above & ~free; ends; ends &= ends - 1) lost += down[y - starts[31 - Math.clz32(ends & -ends)]];
      for (let begins = free & ~above; begins; begins &= begins - 1) starts[31 - Math.clz32(begins & -begins)] = y;
      above = free;
    }
    return lost > spare;
  };
  let steps = 0, limit = 1200, largeFirst = false;
  const visit = (line: number, count: number, spare: number): boolean => {
    if (!count) return true;
    if (steps++ > limit || hopeless(spare)) return false;
    let y = line;
    while (taken[y] === whole) y++;
    const cell = ~taken[y] & -~taken[y], x = 31 - Math.clz32(cell), fits: { kind: (typeof kinds)[number]; at: number; rank: number }[] = [];
    for (const kind of kinds) {
      if (!kind.open.length || x + kind.w > cols || y + kind.h > rows) continue;
      const mask = ((1 << kind.w) - 1) << x;
      // With nothing above it the card could lie one line higher: that arrangement is tried as well.
      if (y > 0 && !(solid[y - 1] & mask)) continue;
      let free = true;
      for (let r = y; free && r < y + kind.h; r++) free = !(taken[r] & mask);
      if (!free) continue;
      // The one that comes from nearest by; with it the cards tend to stay in their order.
      let at = 0, far = Infinity;
      kind.open.forEach((card, i) => { const way = Math.abs(card.x - x) + Math.abs(card.y - y); if (way < far) { far = way; at = i; } });
      fits.push({ kind, at, rank: largeFirst ? -kind.w * kind.h : far * Math.sqrt(kind.w * kind.h) });
    }
    fits.sort((a, b) => a.rank - b.rank);
    for (const { kind, at } of fits) {
      const [card] = kind.open.splice(at, 1), box = { id: card.id, x, y, w: kind.w, h: kind.h };
      put(box, true); placed.push(box); left -= kind.weight;
      if (visit(y, count - 1, spare)) return true;
      put(box, false); placed.pop(); left += kind.weight; kind.open.splice(at, 0, card);
      if (steps > limit) return false;
    }
    if (!spare) return false;
    taken[y] |= cell;
    if (visit(y, count, spare - 1)) return true;
    taken[y] &= ~cell;
    return false;
  };
  const spare = cards.reduce((n, card) => n - card.w * card.h, cols * rows - (held ? held.w * held.h : 0));
  let found = spare >= 0 && visit(0, cards.length, spare);
  effort += steps;
  if (!found && steps > limit) {
    // No answer yet: large cards first finds another arrangement where the calm one takes too long.
    steps = 0; limit = 400; largeFirst = true;
    found = visit(0, cards.length, spare);
    effort += steps;
  }
  return found ? placed.map(turn) : steps > limit ? undefined : null;
}
/** False: a card of this size has no room beside these others, wherever all of them lie. */
export const mayFit = (board: Board, others: readonly Box[], size: Size) => packAround(board, [...others, { id: "", x: 0, y: 0, ...size }], null) !== null;

const bySize = (a: Place, b: Place) => b.w * b.h - a.w * a.h;
/** New places for the cards `held` covers, the others stay. */
export const placesForCovered = (board: Board, others: readonly Box[], held: Place, origin: Place | undefined) =>
  settle(board, new Cells(board, [held, ...others.filter((o) => !overlaps(o, held))]), others.filter((o) => overlaps(o, held)).sort(bySize), origin, 2500);
/** The other cards after one of them moved, in their old order. `anew`: only a search over the whole page found this, so
 * any card may lie somewhere else. */
export interface Room { others: Box[]; anew: boolean }
/** The other cards after `held` took its place, with new places where needed. Null when they cannot all stay on the page.
 * `origin`: where the card in hand came from. */
export function findRoom(board: Board, others: readonly Box[], held: Place, origin?: Place): Room | null {
  if (!inside(board, held)) return null;
  const covered = others.filter((o) => overlaps(o, held));
  if (!covered.length) return { others: [...others], anew: false };
  // Most answers are "no", and that is known soonest.
  const packed = packAround(board, others, held);
  if (packed === null) return null;
  const merge = (moved: readonly Box[]) => { const map = new Map(moved.map((b) => [b.id, b])); return others.map((o) => map.get(o.id) ?? o); };
  const near = placesForCovered(board, others, held, origin);
  if (near) return { others: merge(near), anew: false };
  // Any card may move: the covered ones and the large ones choose first. Without an arrangement known there is hardly one.
  const cells = new Cells(board, [held]), first = new Set(covered.map((o) => o.id)), anew = packed && merge(packed), limit = anew ? 9000 : 1500;
  const most = anew ? anew.reduce((sum, place, i) => sum + costAt(board, cells, others[i], place, origin), 0) : Infinity;
  const moved = settle(board, cells, [...others].sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)) || bySize(a, b)), origin, limit, most)
    ?? settle(board, cells, [...others].sort(bySize), origin, limit, most);
  return moved ? { others: merge(moved), anew: false } : anew ? { others: anew, anew: true } : null;
}
/** findRoom for a place that is wanted whatever it costs the others. */
export const makeRoom = (board: Board, others: readonly Box[], held: Place, origin?: Place): Box[] | null => findRoom(board, others, held, origin)?.others ?? null;

/** How far (coarse cells) a card held over free space goes to a gap that takes it whole, instead of pushing others away. */
const GAP_REACH = 4;
/** The free place of the card's size nearest to where it is held, within reach. */
export function nearestGap(board: Board, others: readonly Box[], at: Place): Place | null {
  const cells = new Cells(board, others);
  let best: Place | null = null, near = (GAP_REACH * board.factor) ** 2;
  for (let y = 0; y + at.h <= board.rows; y++)
    for (let x = 0; x + at.w <= board.cols; x++) {
      const place = { x, y, w: at.w, h: at.h }, far = (x - at.x) ** 2 + (y - at.y) ** 2;
      if (far < near && cells.free(place)) { best = place; near = far; }
    }
  return best;
}

/** Whether the middle of the held card is over free space, so it is not aimed at another card. */
export function overOpen(others: readonly Box[], at: Place) {
  const x = at.x + at.w / 2, y = at.y + at.h / 2;
  return !others.some((o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h);
}

/** Free cells between the cards. What stays free at the end is none: the lines behind the last card (rows on an upright
 * board, columns on a lying one) and one area in the corner beside it. */
export function gaps(board: Board, boxes: readonly Place[]): number {
  const lying = board.cols > board.rows, cells = new Cells(board, boxes);
  const w = lying ? Math.max(0, ...boxes.map((b) => b.x + b.w)) : board.cols, h = lying ? board.rows : Math.max(0, ...boxes.map((b) => b.y + b.h));
  let corner = 0;
  for (let x = w - 1, high = h; x >= 0 && high > 0; x--) {
    let n = 0;
    while (n < high && cells.free({ x, y: h - 1 - n, w: 1, h: 1 })) n++;
    high = n;
    corner = Math.max(corner, (w - x) * high);
  }
  return w * h - boxes.reduce((sum, b) => sum + b.w * b.h, 0) - corner;
}

/** Answers of findRoom by place and what they cost, kept for one gesture over one page (model.ts). */
export type KnownRoom = Map<string, { room: Room | null; effort: number }>;
export interface Landing { place: Place; others: Box[] }
/** How far from the hand a place is looked for, in coarse cells squared: right beside it, or up to three cells off. */
const NEAR = 2.3;
export const FAR = 9;
/** Where a card held at `raw` (cells, not rounded) lands: the cell under it, or one right beside it that disturbs the
 * others less. Held over free space (its middle over no card) it goes into the nearest gap that takes it whole: only
 * aiming at a card makes that card move. The page is arranged anew for it only where nothing calmer is in reach. `reach`:
 * where nothing that near works, the nearest place further off. Null: no room for this size. */
export function land(board: Board, others: readonly Box[], raw: Place, origin?: Place, known?: KnownRoom, purse = patience(), reach = NEAR): Landing | null {
  const at = clampPlace(board, raw), unit = board.factor;
  if (overOpen(others, at)) {
    const gap = nearestGap(board, others, at);
    if (gap) return { place: gap, others: [...others] };
  }
  const look = (beyond: number, within: number): Landing | null => {
    const span = Math.sqrt(within) * unit, candidates: { place: Place; far: number }[] = [];
    for (let y = Math.ceil(at.y - span); y <= at.y + span; y++)
      for (let x = Math.ceil(at.x - span); x <= at.x + span; x++) {
        const place = { x, y, w: at.w, h: at.h };
        const far = ((x - at.x) ** 2 + (y - at.y) ** 2) / unit ** 2;
        if (far > beyond && far <= within && inside(board, place)) candidates.push({ place, far });
      }
    candidates.sort((a, b) => a.far - b.far);
    let best: (Landing & { cost: number }) | null = null;
    for (const { place, far } of candidates) {
      if ((best && far >= best.cost) || purse.left < 0) break;
      const key = `${place.x},${place.y},${place.w},${place.h}`;
      let answer = known?.get(key);
      if (!answer) { const before = effort, room = findRoom(board, others, place, origin); answer = { room, effort: effort - before }; known?.set(key, answer); }
      // One already known counts the same: what was asked before makes no difference.
      purse.left -= answer.effort;
      const { room } = answer;
      if (!room) continue;
      const shifted = room.others.reduce((sum, card, i) => sum + (samePlace(card, others[i]) ? 0 : 1), 0);
      const cost = far + (room.anew ? 3 : Math.min(.45, shifted * .16));
      if (!best || cost < best.cost) best = { place, others: room.others, cost };
    }
    return best && { place: best.place, others: best.others };
  };
  return look(-1, NEAR) ?? (reach > NEAR ? look(NEAR, reach) : null);
}

/** One edge of a card moves down to `held`: the cards below slide along into the free space behind them, and where that
 * is not enough they get lower, the nearest first, each down to its smallest height. Null: not even that is enough. */
function pushDown(rows: number, others: readonly Box[], held: Place, least: (box: Box) => number): Box[] | null {
  const beside = (a: Place, b: Place) => a.x < b.x + b.w && b.x < a.x + a.w;
  const below = others.filter((o) => o.y + o.h > held.y).sort((a, b) => a.y - b.y || a.x - b.x);
  // The lowest a card's bottom may go while everything behind it keeps its height.
  const lowest = new Map<string, number>();
  for (const card of [...below].reverse())
    lowest.set(card.id, below.reduce((least, o) => (o.y >= card.y + card.h && beside(o, card) ? Math.min(least, lowest.get(o.id)! - o.h) : least), rows));
  const placed: Place[] = [held], out = new Map<string, Box>();
  for (const card of below) {
    const y = placed.reduce((top, p) => (beside(p, card) ? Math.max(top, p.y + p.h) : top), card.y);
    const next = y === card.y ? card : { ...card, y, h: Math.max(Math.min(card.h, least(card)), Math.min(card.h, lowest.get(card.id)! - y)) };
    if (next.y + next.h > rows) return null;
    placed.push(next); out.set(card.id, next);
  }
  return others.map((o) => out.get(o.id) ?? o);
}
/** pushDown for any of the four edges: the board turned or mirrored so that the edge points down. */
function pushEdge(board: Board, others: readonly Box[], held: Place, edge: "left" | "right" | "up" | "down", min: (box: Box) => Size): Box[] | null {
  const sideways = edge === "left" || edge === "right", back = edge === "left" || edge === "up", depth = sideways ? board.cols : board.rows;
  const turn = <T extends Place>(p: T): T => {
    const q = sideways ? { ...p, x: p.y, y: p.x, w: p.h, h: p.w } : { ...p };
    return back ? { ...q, y: depth - q.y - q.h } : q;
  };
  const undo = <T extends Place>(p: T): T => {
    const q = back ? { ...p, y: depth - p.y - p.h } : { ...p };
    return sideways ? { ...q, x: q.y, y: q.x, w: q.h, h: q.w } : q;
  };
  const moved = pushDown(depth, others.map(turn), turn(held), (box) => { const own = min(undo(box)); return sideways ? own.w : own.h; });
  return moved && moved.map((box, i) => { const place = undo(box); return samePlace(place, others[i]) ? others[i] : place; });
}
/** How much an arrangement differs from the one before: cells lost count most, then how far cards went. */
const change = (before: readonly Box[], after: readonly Box[]) => after.reduce((sum, b, i) => {
  const a = before[i];
  return sum + 2 * (a.w * a.h - b.w * b.h) + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}, 0);
/** The others when a card grows from `start` to `held`: they give way in the direction of the moved edges and get smaller
 * where nothing is free behind them, as the border between two windows side by side moves. Null: they cannot. */
export function giveWay(board: Board, others: readonly Box[], start: Place, held: Place, min: (box: Box) => Size): Box[] | null {
  if (!inside(board, held)) return null;
  let best: Box[] | null = null;
  for (const wideFirst of [false, true]) {
    let now: Place = start, all: readonly Box[] | null = others;
    for (const wide of [wideFirst, !wideFirst]) {
      const next: Place = wide ? { ...now, x: held.x, w: held.w } : { ...now, y: held.y, h: held.h };
      if (all && (wide ? next.x < now.x : next.y < now.y)) all = pushEdge(board, all, next, wide ? "left" : "up", min);
      if (all && (wide ? next.x + next.w > now.x + now.w : next.y + next.h > now.y + now.h)) all = pushEdge(board, all, next, wide ? "right" : "down", min);
      now = next;
    }
    if (all && !all.some((o) => overlaps(o, held)) && (!best || change(others, all) < change(others, best))) best = [...all];
  }
  return best;
}

/** Cards that got smaller grow line by line into the free cells beside them, each at most to the cells it had (`before`). */
function regrow(board: Board, held: Place, boxes: readonly Box[], before: readonly Box[]): Box[] {
  const cells = new Cells(board, [held, ...boxes]), out = boxes.map((box) => ({ ...box }));
  for (let changed = true; changed;) {
    changed = false;
    out.forEach((own, i) => {
      const was = before[i], wider = own.w * was.h < was.w * own.h;
      for (const wide of [wider, !wider]) {
        if ((own.w + Number(wide)) * (own.h + Number(!wide)) > was.w * was.h) continue;
        const behind = wide ? { ...own, x: own.x + own.w, w: 1 } : { ...own, y: own.y + own.h, h: 1 }, ahead = wide ? { ...own, x: own.x - 1, w: 1 } : { ...own, y: own.y - 1, h: 1 };
        const line = [behind, ahead].find((cell) => cells.free(cell));
        if (!line) continue;
        cells.take(line);
        Object.assign(own, wide ? { x: Math.min(own.x, line.x), w: own.w + 1 } : { y: Math.min(own.y, line.y), h: own.h + 1 });
        changed = true;
      }
    });
  }
  return out;
}
/** The others arranged anew around a held card, smaller where they have to be. `cost`: how far that is from what they were. */
export type Around = (held: Place) => { others: Box[]; cost: number } | null;
const smallest = (others: readonly Box[], least: (box: Box) => Size) => others.map((box): Box => ({ ...box, ...least(box) }));
/** The same for boards no such arrangement is known for: packed at their smallest sizes, then they grow again. */
function squeezeAround(board: Board, others: readonly Box[], held: Place, least: (box: Box) => Size, around?: Around): Box[] | null {
  const found = around?.(held)?.others ?? packAround(board, smallest(others, least), held);
  return found ? regrow(board, held, others.map((box) => found.find((own) => own.id === box.id)!), others) : null;
}
/** What a coarse cell costs a card on its way to a place where the others look better around it. */
const AWAY = .08;
/** A card of this size somewhere on the page, not far from `at`, with the others arranged anew around it. Null: there is no
 * room for it, however small the others get. */
export function anywhere(board: Board, others: readonly Box[], at: Place, least: (box: Box) => Size, around: Around): Landing | null {
  const packed = packAround(board, [...smallest(others, least), { ...at, id: "" }], null), unit = board.factor, places: { place: Place; far: number }[] = [];
  if (packed === null) return null;
  for (let y = 0; y + at.h <= board.rows; y++) for (let x = 0; x + at.w <= board.cols; x++) {
    // On a fine page whole cells do, and the ends of the page.
    if ((x % unit && x !== at.x && x + at.w < board.cols) || (y % unit && y !== at.y && y + at.h < board.rows)) continue;
    places.push({ place: { x, y, w: at.w, h: at.h }, far: (Math.abs(x - at.x) + Math.abs(y - at.y)) / unit });
  }
  places.sort((a, b) => a.far - b.far);
  let best: { place: Place; others: Box[]; cost: number } | null = null;
  for (const { place, far } of places) {
    if (best && far * AWAY >= best.cost) break;
    const found = around(place);
    if (found && found.cost + far * AWAY < (best?.cost ?? Infinity)) best = { place, others: found.others, cost: found.cost + far * AWAY };
  }
  if (best) return { place: best.place, others: regrow(board, best.place, best.others, others) };
  for (let left = patience().left, i = 0; left > 0 && i < places.length; i++) {
    const before = effort, moved = squeezeAround(board, others, places[i].place, least);
    if (moved) return { place: places[i].place, others: moved };
    left -= effort - before;
  }
  const own = packed?.find((box) => !box.id), place = own && { x: own.x, y: own.y, w: own.w, h: own.h };
  return packed && place ? { place, others: regrow(board, place, others.map((box) => packed.find(({ id }) => id === box.id)!), others) } : null;
}

/** The size nearest to `want` that has room with the top left corner (or another fixed corner) where `want` puts it. The
 * cards in the way slide along and get smaller down to `least`, else they go where there is room (makeRoom), else both.
 * Where the page has room for a larger one nearer to it only with the card at another place, it goes there. `limited`: it
 * is not the size asked for. */
export function stretch(board: Board, others: readonly Box[], start: Place, want: Place, min: Size, least: (box: Box) => Size, around: Around = () => null): Landing & { limited: boolean } {
  const fixedRight = want.x !== start.x, fixedBottom = want.y !== start.y;
  const right = start.x + start.w, bottom = start.y + start.h;
  const at = (w: number, h: number): Place => ({ x: fixedRight ? right - w : start.x, y: fixedBottom ? bottom - h : start.y, w, h });
  const maxW = fixedRight ? right : board.cols - start.x, maxH = fixedBottom ? bottom : board.rows - start.y;
  const w = Math.min(maxW, Math.max(min.w, want.w)), h = Math.min(maxH, Math.max(min.h, want.h));
  const purse = patience(), small = smallest(others, least);
  const asked = <T>(question: () => T): T => { const before = effort, answer = question(); purse.left -= effort - before; return answer; };
  const fits = (place: Place) => !!giveWay(board, others, start, place, least) || (purse.left >= 0 && asked(() => {
    const room = packAround(board, small, place);
    return room !== undefined ? !!room : !!placesForCovered(board, others, place, start);
  }));
  // Smaller than wanted only where the card grows. What does not fit does not fit larger either: from the widest one on,
  // the height that fits can only get larger as the width gets smaller, so the way along this border finds the nearest size.
  const narrower = Math.max(0, w - start.w), lower = Math.max(0, h - start.h);
  const cells = ({ less, low }: { less: number; low: number }) => (w - less) * (h - low);
  let best = { less: narrower, low: lower };
  if (fits(at(w, h))) best = { less: 0, low: 0 };
  else for (let less = 0, low = lower + 1; less <= narrower; less++) {
    while (low > 0 && less + low - 1 > 0 && fits(at(w - less, h - low + 1))) low--;
    // Of two equally near the larger one, so the card does not change its shape while the hand goes on.
    const nearer = best.less + best.low - less - low;
    if (low <= lower && (nearer > 0 || (!nearer && cells({ less, low }) > cells(best)))) best = { less, low };
  }
  const reached = ({ place, others }: Landing) => ({ place, others, limited: place.w !== want.w || place.h !== want.h });
  const larger: (typeof best)[] = [];
  for (let less = 0; less <= narrower; less++) for (let low = 0; low <= lower && less + low < best.less + best.low; low++) if (cells({ less, low }) > cells(best)) larger.push({ less, low });
  for (const { less, low } of larger.sort((a, b) => a.less + a.low - b.less - b.low || cells(b) - cells(a))) {
    const size = at(w - less, h - low);
    if (purse.left < 0) break;
    const found = asked(() => mayFit(board, small, size)) ? anywhere(board, others, size, least, around) : null;
    if (found) return reached(found);
  }
  const place = at(w - best.less, h - best.low);
  const moved = giveWay(board, others, start, place, least) ?? makeRoom(board, others, place, start) ?? squeezeAround(board, others, place, least, around);
  return moved ? reached({ place, others: moved }) : { place: start, others: [...others], limited: true };
}
