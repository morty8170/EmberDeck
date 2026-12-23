// Where a widget goes while it is dragged on a page of the PC, and what the others do meanwhile. Pure geometry in cells of
// the raster shown: no React, no GridStack (gridDrag.ts shows the answer, Grid.tsx saves it).
//
// What lies under the pointer decides, not the corner of the card in hand:
// - The middle of another card: the two change places and sizes, nothing else moves. Where one of them would get smaller
//   than it may be, both keep their size: the card in hand comes in there, and the others make room for that.
// - The edge of a card: the card in hand comes in there at its own size. The others make room, at their sizes where that
//   is possible, else somewhat smaller, never below their smallest size.
// - Free cells, and the place it came from: it lands there and nothing else moves.
// Always worked out from the page as it was when the drag began: the same spot gives the same answer, and the others are
// back where they were as soon as the pointer moves on. What is not possible says why and changes nothing.
import { clampPlace, findRoom, gaps, inside, overlaps, placesForCovered, samePlace, spent } from "./devices/layout/reflow";
import type { Board, Box, Place, Size } from "./devices/layout/types";

/** The page when the drag began. */
export interface Start {
  board: Board;
  /** The card in hand. */
  card: Box;
  others: readonly Box[];
  /** The smallest size of a card. */
  least: (id: string) => Size;
}
export interface Point { x: number; y: number }
export type Edge = "left" | "right" | "top" | "bottom";
/** What lies under the pointer. "open": free cells or the card's own place. "away": beside the page. */
export type Aim = { at: "open" | "away" } | { at: "middle"; id: string } | { at: "edge"; id: string; edge: Edge };
export interface Plan {
  /** "small": they cannot change places, because `id` would get smaller than it may be, and there is no room for both at
   * their size either. "full": no room there. */
  kind: "stay" | "move" | "swap" | "insert" | "small" | "full";
  /** Every place if the card is let go now; for "stay", "small" and "full" those of the start. */
  card: Place;
  others: readonly Box[];
  /** The place aimed at: where the card lands, or what is marked where nothing is possible. */
  target: Place;
  /** "swap": the other card. "small": the card that needs more room. */
  id?: string;
}

/* ---------- what lies under the pointer ---------- */
/** The strip along a card's edge, in px: about a fifth of the side, and the middle always keeps half of it. */
export const stripOf = (length: number) => Math.min(44, length / 4, Math.max(14, length * .22));
/** How far (px) the pointer may leave what it aims at before something else counts: a resting hand trembles. */
const SLACK = 6;
/** How far (px) beside the page the pointer still counts as over it. */
export const BESIDE = 40;

const holds = (p: Place, at: Point, x = 0, y = 0) => at.x >= p.x - x && at.x < p.x + p.w + x && at.y >= p.y - y && at.y < p.y + p.h + y;

/** `cell`: px of one cell. `last`: what counted so far. */
export function aimAt({ board, others }: Start, cell: Size, point: Point, last?: Aim | null): Aim {
  if (!holds({ x: 0, y: 0, w: board.cols, h: board.rows }, point, BESIDE / cell.w, BESIDE / cell.h)) return { at: "away" };
  const at = { x: Math.min(board.cols - 1e-6, Math.max(0, point.x)), y: Math.min(board.rows - 1e-6, Math.max(0, point.y)) };
  const known = last && "id" in last ? last : null, before = known && others.find((box) => box.id === known.id && holds(box, at, SLACK / cell.w, SLACK / cell.h));
  const box = before || others.find((other) => holds(other, at));
  if (!box) return { at: "open" };
  const across = stripOf(box.w * cell.w), down = stripOf(box.h * cell.h);
  // How deep in each strip: 0 at the edge, 1 where the middle begins.
  const depths: Record<Edge, number> = {
    left: (at.x - box.x) * cell.w / across, right: (box.x + box.w - at.x) * cell.w / across,
    top: (at.y - box.y) * cell.h / down, bottom: (box.y + box.h - at.y) * cell.h / down,
  };
  const edge = (Object.keys(depths) as Edge[]).reduce((best, next) => (depths[next] < depths[best] ? next : best));
  if (known?.id === box.id) {
    const slack = (side: Edge) => Math.min(.4, SLACK / (side === "left" || side === "right" ? across : down));
    if (known.at === "middle" && depths[edge] > 1 - slack(edge)) return known;
    if (known.at === "edge" && depths[known.edge] < 1 + slack(known.edge) && depths[known.edge] < depths[edge] + .3) return known;
  }
  return depths[edge] < 1 ? { at: "edge", id: box.id, edge } : { at: "middle", id: box.id };
}

/* ---------- the others make room ---------- */
const areaOf = (size: Size) => size.w * size.h;
const turn = <T extends Place>(p: T): T => ({ ...p, x: p.y, y: p.x, w: p.h, h: p.w });
interface Room { card: Place; others: Box[]; cost: number }

/** How much the others are disturbed: a card that moves counts by its size and its way, a lost cell most. */
function unrest(board: Board, before: readonly Box[], after: readonly Box[]) {
  const unit = board.factor;
  return after.reduce((sum, to, i) => {
    const from = before[i];
    if (samePlace(from, to)) return sum;
    const way = Math.abs(from.x + from.w / 2 - to.x - to.w / 2) + Math.abs(from.y + from.h / 2 - to.y - to.h / 2);
    return sum + (.6 + way / unit) * Math.sqrt(areaOf(from)) / unit + 3 * (areaOf(from) - areaOf(to)) / unit ** 2;
  }, 0);
}

/** A card of `size` comes in at the upright `line`, on the rows from `y` on. The cards on both sides of it keep their order
 * and slide apart, only as far as they have to; `least`: they may get narrower down to that, the ones in the way all by
 * about the same part. Null: not even that is enough. */
function slide(board: Board, others: readonly Box[], size: Size, line: number, y: number, least: ((id: string) => number) | null, cost: (card: Place, others: Box[]) => number): Room | null {
  // From left to right: cards that share rows never share columns, so their middles stand in that order.
  const list = others.map((box, i) => ({ box, i, w: box.w, mid: box.x + box.w / 2 })).sort((a, b) => a.mid - b.mid);
  const at = list.filter((one) => one.mid < line).length, held: Box = { id: "", x: 0, y, ...size };
  const all = [...list.slice(0, at), { box: held, i: -1, w: size.w, mid: line }, ...list.slice(at)];
  const beside = (a: Place, b: Place) => a.y < b.y + b.h && b.y < a.y + a.h;
  const before = all.map((one, k) => all.slice(0, k).flatMap((other, j) => (beside(one.box, other.box) ? [j] : [])));
  const behind = all.map((_, k) => all.flatMap((_other, j) => (before[j].includes(k) ? [j] : [])));
  // The first and the last column each card can begin at.
  const first: number[] = [], last: number[] = [];
  const measure = () => {
    all.forEach((_, k) => { first[k] = Math.max(0, ...before[k].map((j) => first[j] + all[j].w)); });
    for (let k = all.length - 1; k >= 0; k--) last[k] = Math.min(board.cols, ...behind[k].map((j) => last[j])) - all[k].w;
  };
  measure();
  while (first[at] > last[at]) {
    if (!least) return null;
    // The row of cards that is too long: from the card in hand to both ends of the board.
    const row: number[] = [];
    for (let k: number | undefined = at; (k = before[k].find((j) => first[j] + all[j].w === first[k!])) !== undefined;) row.push(k);
    for (let k: number | undefined = at; (k = behind[k].find((j) => last[j] === last[k!] + all[k!].w)) !== undefined;) row.push(k);
    const part = (k: number) => (all[k].w - 1) / all[k].box.w;
    const next = row.filter((k) => all[k].w > least(all[k].box.id)).reduce<number | null>((best, k) => (best === null || part(k) > part(best) ? k : best), null);
    if (next === null) return null;
    all[next].w--;
    measure();
  }
  let best: Room | null = null;
  for (let x = first[at]; x <= last[at]; x++) {
    const to: number[] = [];
    to[at] = x;
    for (let k = at - 1; k >= 0; k--) to[k] = Math.min(all[k].box.x, ...behind[k].filter((j) => j <= at).map((j) => to[j] - all[k].w));
    for (let k = at + 1; k < all.length; k++) to[k] = Math.max(all[k].box.x + all[k].box.w - all[k].w, ...before[k].filter((j) => j >= at).map((j) => to[j] + all[j].w));
    const card: Place = { x, y, ...size }, moved = [...others];
    all.forEach(({ box, i, w }, k) => { if (i >= 0 && (to[k] !== box.x || w !== box.w)) moved[i] = { ...box, x: to[k], w }; });
    const own = cost(card, moved);
    if (!best || own < best.cost - 1e-9) best = { card, others: moved, cost: own };
  }
  return best;
}

const shared = (a: Place, b: Place) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** Where a page would fall apart rather than make room: a card that loses more than a third of its size, many that get
 * smaller, or holes. Only the place the card in hand came from may stay free, all of it. */
function tooMuch(held: Place, card: Place, before: readonly Box[], after: readonly Box[]) {
  const smaller = after.filter((to, i) => areaOf(to) < areaOf(before[i])), lost = after.reduce((sum, to, i) => sum + areaOf(before[i]) - areaOf(to), 0);
  const left = areaOf(card) - shared(held, card), open = after.reduce((sum, to) => sum - shared(to, card), left);
  return smaller.length > 3 || (lost > areaOf(card) / 8 && (open < left || lost > left)) || after.some((to, i) => areaOf(to) * 3 < areaOf(before[i]) * 2);
}
/** More cards than this never look for new places one by one for a card that comes in. */
const MOVES = 4;
/** On a page with more cards only those in the way look for room: moving any card would take too long, and too many. */
const MANY = 14;
/** What looking for room may have cost (steps, reflow.ts) before the next place is still tried. */
const PURSE = 8000;
/** The calmest look of one arrangement: cards of one size keep their order, as if they moved together, and a card that comes
 * to lie a cell beside its old column or row goes back in line where that is free. */
function inOrder(board: Board, before: readonly Box[], after: readonly Box[], held: Place): Box[] {
  const out = [...after], way = (i: number, to: Place) => (before[i].x - to.x) ** 2 + (before[i].y - to.y) ** 2, moving = out.flatMap((to, i) => (samePlace(to, before[i]) ? [] : [i]));
  for (let again = true; again;) {
    again = false;
    for (const i of moving) for (const j of moving) {
      const a = out[i], b = out[j];
      if (i >= j || a.w !== b.w || a.h !== b.h || way(i, b) + way(j, a) >= way(i, a) + way(j, b)) continue;
      out[i] = { ...b, id: a.id }; out[j] = { ...a, id: b.id }; again = true;
    }
  }
  for (const i of moving) for (const line of ["x", "y"] as const) {
    const to = { ...out[i], [line]: before[i][line] };
    if (Math.abs(out[i][line] - to[line]) <= board.factor && inside(board, to) && !overlaps(to, held) && !out.some((other, j) => j !== i && overlaps(other, to))) out[i] = to;
  }
  return out;
}

/** The others with `card` at `place`. Cards that lie there side by side change sides with it as one block; else each goes to
 * where there is room, first the place the card leaves. Null: that is not possible, or moves too many. */
function giveRoom(board: Board, others: readonly Box[], place: Place, card: Place): Box[] | null {
  const covered = others.filter((box) => overlaps(box, place));
  if (!overlaps(place, card) && covered.every((box) => shared(box, place) === areaOf(box)))
    return others.map((box) => (overlaps(box, place) ? { ...box, x: box.x - place.x + card.x, y: box.y - place.y + card.y } : box));
  if (covered.length > MOVES) return null;
  const near = placesForCovered(board, others, place, card), map = new Map(near?.map((box) => [box.id, box]));
  const room = near ? others.map((box) => map.get(box.id) ?? box) : others.length > MANY ? null : findRoom(board, others, place, card)?.others, after = room && inOrder(board, others, room, place);
  return after && after.filter((box, i) => !samePlace(box, others[i])).length <= MOVES ? after : null;
}

/** The card in hand comes in at a line: beside a card (`next`), or through free cells too small for it. `beside`: what it
 * should be in line with; without `next` the first one is the place it is held over. */
function insertAt(start: Start, axis: "x" | "y", line: number, point: Point, corner: Point, beside: readonly Box[], next: { id: string; after: boolean } | null): Room | null {
  const flip = axis === "y" ? turn : <T extends Place>(p: T): T => p, unit = start.board.factor;
  const board: Board = axis === "y" ? { ...start.board, cols: start.board.rows, rows: start.board.cols } : start.board;
  const card = flip(start.card), others = start.others.map(flip), size: Size = { w: card.w, h: card.h }, along = axis === "y" ? corner.x : corner.y, pointer = axis === "y" ? point.x : point.y;
  const least = (id: string) => (axis === "y" ? start.least(id).h : start.least(id).w), weight = Math.sqrt(areaOf(size)) / unit;
  const cost = (place: Place, after: Box[]) => {
    // Right beside the card aimed at, near the hand, and no hole where it came from if there is a choice.
    const own = next && after.find((box) => box.id === next.id), apart = own ? Math.abs(next!.after ? own.x - place.x - place.w : place.x - own.x - own.w) : 0;
    return unrest(board, others, after) + weight * (1.2 * apart + .4 * Math.abs(place.y - along)) / unit + .3 * gaps(board, [place, ...after]) / unit ** 2;
  };
  // In line with a card beside it: under the pointer if there is a choice.
  const lines = [...new Set(beside.map(flip).flatMap((box) => [box.y, box.y + box.h - size.h]).map((y) => Math.min(board.rows - size.h, Math.max(0, y))))];
  const sides = !next ? [flip(beside[0]).x] : next.after ? [line - size.w, line] : [line, line - size.w];
  const under = (y: number) => pointer >= y && pointer <= y + size.h, choices = [lines.filter(under), lines.filter((y) => !under(y))];
  const began = spent();
  let best: Room | null = null;
  const take = (room: Room | null) => { if (room && (!best || room.cost < best.cost - 1e-9)) best = room; };
  for (const rows of choices) {
    if (!best) for (const y of rows) take(slide(board, others, size, line, y, null, cost));
    // At their sizes there is no way along the line: it lies on one side of it or the other, and the cards there go elsewhere.
    for (const x of sides) if (!best) for (const y of rows) {
      if (spent() - began > PURSE) break;
      const place = clampPlace(board, { x, y, ...size }), after = giveRoom(board, others, place, card);
      if (after) take({ card: place, others: after, cost: cost(place, after) });
    }
  }
  for (const rows of choices) if (!best) for (const y of rows) {
    const room = slide(board, others, size, line, y, least, cost);
    if (room && !tooMuch(room.card, card, others, room.others)) take(room);
  }
  const found = best as Room | null;
  return found && { card: flip(found.card), others: found.others.map((box, i) => (samePlace(box, others[i]) ? start.others[i] : flip(box))), cost: found.cost };
}

/* ---------- the answer ---------- */
const placeOnly = ({ x, y, w, h }: Place): Place => ({ x, y, w, h });
const stays = ({ card, others }: Start, target: Place = card): Plan => ({ kind: "stay", card: placeOnly(card), others, target: placeOnly(target) });
const fits = (size: Size, least: Size) => size.w >= least.w && size.h >= least.h;

/** Two cards change places and sizes. The id of the one that would get too small, or null: both fit. */
export function swapBlocked(a: Box, b: Box, least: (id: string) => Size): string | null {
  return !fits(b, least(a.id)) ? a.id : !fits(a, least(b.id)) ? b.id : null;
}
function swap(start: Start, id: string): Plan {
  const { card, others, least } = start, other = others.find((box) => box.id === id)!, small = swapBlocked(card, other, least);
  if (small !== null) return { ...stays(start, other), kind: "small", id: small };
  return { kind: "swap", card: placeOnly(other), target: placeOnly(other), id, others: others.map((box) => (box === other ? { id, ...placeOnly(card) } : box)) };
}

/** They cannot change sizes: the card in hand comes in at its own size, all inside the other one or all over it, in line with
 * the cards around it or right under the hand. The other one and the rest go where there is room, at their sizes too. */
function takeOver(start: Start, other: Box, corner: Point): Room | null {
  const { board, card, others } = start, unit = board.factor, weight = Math.sqrt(areaOf(card)) / unit;
  const along = (from: number, length: number, size: number, all: number, hand: number, lines: number[]) => {
    const low = Math.max(0, Math.min(from, from + length - size)), high = Math.min(all - size, Math.max(from, from + length - size));
    return [...new Set([low, high, Math.min(high, Math.max(low, Math.round(hand))), ...lines.flatMap((at) => [at, at - size])])].filter((at) => at >= low && at <= high);
  };
  const xs = along(other.x, other.w, card.w, board.cols, corner.x, others.flatMap((box) => [box.x, box.x + box.w]));
  const ys = along(other.y, other.h, card.h, board.rows, corner.y, others.flatMap((box) => [box.y, box.y + box.h]));
  const far = (place: Place) => Math.abs(place.x - corner.x) + Math.abs(place.y - corner.y);
  const spots = ys.flatMap((y) => xs.map((x): Place => ({ x, y, w: card.w, h: card.h }))).filter((place) => overlaps(place, other)).sort((a, b) => far(a) - far(b));
  const began = spent();
  let best: Room | null = null;
  for (const place of spots) {
    if (spent() - began > PURSE) break;
    const after = giveRoom(board, others, place, card);
    if (!after) continue;
    const cost = unrest(board, others, after) + .4 * weight * far(place) / unit + .3 * gaps(board, [place, ...after]) / unit ** 2;
    if (!best || cost < best.cost - 1e-9) best = { card: place, others: after, cost };
  }
  return best;
}

/** The free place under the pointer nearest to where the card is held. */
function openPlace({ board, card, others }: Start, point: Point, corner: Point): Place | null {
  let best: Place | null = null, near = Infinity;
  const from = (at: number, size: number) => Math.max(0, Math.ceil(at - size - .5)), to = (at: number, size: number, all: number) => Math.min(all - size, Math.floor(at + .5));
  for (let y = from(point.y, card.h); y <= to(point.y, card.h, board.rows); y++) for (let x = from(point.x, card.w); x <= to(point.x, card.w, board.cols); x++) {
    const place = { x, y, w: card.w, h: card.h }, far = (x - corner.x) ** 2 + (y - corner.y) ** 2;
    if (far < near && !others.some((box) => overlaps(box, place))) { best = place; near = far; }
  }
  return best;
}

const asInsert = (start: Start, room: Room | null, target: Place): Plan => {
  if (!room) return { ...stays(start, target), kind: "full" };
  const still = samePlace(room.card, start.card) && room.others.every((box, i) => box === start.others[i]);
  return still ? stays(start) : { kind: room.others.every((box, i) => box === start.others[i]) ? "move" : "insert", card: placeOnly(room.card), others: room.others, target: placeOnly(room.card) };
};

/** What letting go would do. `point`: the pointer, `corner`: the upper left corner of the card in hand, both in cells from
 * the corner of the page (parts of a cell count). */
export function planAt(start: Start, aim: Aim, point: Point, corner: Point): Plan {
  const { board, card, others } = start;
  if (aim.at === "away") return stays(start);
  if (aim.at === "middle") {
    const plan = swap(start, aim.id), room = plan.kind === "small" ? takeOver(start, others.find((box) => box.id === aim.id)!, corner) : null;
    return room ? asInsert(start, room, plan.target) : plan;
  }
  if (aim.at === "edge") {
    // Two cards too long for the page one after the other lie the other way round: above it instead of on its left.
    const own = others.find((box) => box.id === aim.id)!, sideways = aim.edge === "left" || aim.edge === "right";
    const axis = (sideways ? own.w + card.w <= board.cols : own.h + card.h > board.rows) ? "x" : "y";
    const after = (axis === "x") === sideways ? aim.edge === "left" || aim.edge === "top" : axis === "x" ? point.x < own.x + own.w / 2 : point.y < own.y + own.h / 2;
    const line = axis === "x" ? own.x + (after ? 0 : own.w) : own.y + (after ? 0 : own.h), step = after ? -.5 : .5;
    // The card across the line, too: the place between two cards is the same from both sides.
    const across = others.find((box) => holds(box, axis === "x" ? { x: line + step, y: point.y } : { x: point.x, y: line + step }));
    const target = clampPlace(board, axis === "x" ? { x: after ? line : line - card.w, y: own.y, w: card.w, h: card.h } : { x: own.x, y: after ? line : line - card.h, w: card.w, h: card.h });
    return asInsert(start, insertAt(start, axis, line, point, corner, across ? [own, across] : [own], { id: own.id, after }), target);
  }
  const free = openPlace(start, point, corner);
  if (free) return samePlace(free, card) ? stays(start) : { kind: "move", card: free, others, target: free };
  // The free cells are too few for it: the cards around them make room.
  const target = clampPlace(board, { x: Math.round(corner.x), y: Math.round(corner.y), w: card.w, h: card.h });
  const rooms = (["x", "y"] as const).flatMap((axis) => insertAt(start, axis, axis === "x" ? point.x : point.y, point, corner, [{ id: "", ...target }, ...others.filter((box) => overlaps(box, target))], null) ?? []);
  return asInsert(start, rooms.reduce<Room | null>((best, room) => (!best || room.cost < best.cost ? room : best), null), target);
}

/** Every card on the page, on cells of its own and not below its smallest size (one that was smaller already may stay so). */
export function sound({ board, card, others, least }: Start, plan: Pick<Plan, "card" | "others">): boolean {
  const before = new Map([card, ...others].map((box) => [box.id, box])), all: Box[] = [{ id: card.id, ...plan.card }, ...plan.others];
  return all.length === before.size && all.every((box, i) => {
    const own = before.get(box.id), min = least(box.id);
    return !!own && inside(board, box) && box.w >= Math.min(own.w, min.w) && box.h >= Math.min(own.h, min.h) && !all.some((other, j) => j > i && (other.id === box.id || overlaps(box, other)));
  });
}
