// One side of a page arranged from the other one (Page.follow): the person arranges the page upright or turned, and the
// other side always shows the same widgets in the same order, large ones large and small ones small, filled without holes
// (arrange.ts). Cards beside each other upright lie above each other turned and the other way round.
import { portraitLayout } from "../../portrait";
import { unitOf } from "../../gridUnit";
import type { Page, Widget, WidgetKind } from "../../types";
import { arrange, arrangeAround, canShare, type Card, type Lying } from "./arrange";
import { samePlace, type Around } from "./reflow";
import { presetOf, sizePresets } from "./sizes";
import { areaOf, boardOf, otherSide, type Box, type Form, type Place, type Side, type Size } from "./types";

const placeOnly = ({ x, y, w, h }: Place): Place => ({ x, y, w, h });
/** Upright places as the device draws them: stored ones, the others from portrait.ts (one page is asked many times). */
const upright = new WeakMap<Page, Map<string, Place>>();
function uprightPlaces(page: Page): Map<string, Place> {
  let places = upright.get(page);
  if (!places) { places = portraitLayout(page.widgets, unitOf(page)); upright.set(page, places); }
  return places;
}
/** Where a widget lies on one side of its page; null: that side has no room for it. */
export const placeOf = (page: Page, widget: Widget, side: Side): Place | null => (side === "landscape" ? placeOnly(widget) : uprightPlaces(page).get(widget.id) ?? null);
/** What lies on a page on one side (without the widget `skip`). */
export const boxesOf = (page: Page, side: Side, skip?: string): Box[] =>
  page.widgets.flatMap((w) => { const place = w.id === skip ? null : placeOf(page, w, side); return place ? [{ id: w.id, ...place }] : []; });
/** The cards a page has no place for on one side; the device leaves them out there. Only upright, on a page arranged there by
 * hand before every card got its place on both sides: it is full without them. */
export const unplaced = (page: Page, side: Side): Widget[] => page.widgets.filter((w) => !placeOf(page, w, side));
/** The page with these places on one side; every upright place is written down, so the page no longer depends on how
 * portrait.ts would fill it. */
export function withPlaces(page: Page, side: Side, boxes: readonly Box[]): Page {
  const given = new Map(boxes.map((box) => [box.id, box])), now = uprightPlaces(page);
  return { ...page, widgets: page.widgets.map((w) => {
    const place = given.get(w.id), standing = side === "portrait" && place ? place : now.get(w.id);
    const lying = side === "landscape" && place ? place : w;
    if (samePlace(lying, w) && (samePlace(standing, w.portrait) || (!standing && !w.portrait))) return w;
    const { portrait: _portrait, ...rest } = w;
    return { ...rest, ...placeOnly(lying), ...(standing ? { portrait: placeOnly(standing) } : {}) };
  }) };
}

/* ---------- the order ---------- */
interface Ordered { id: string; bond: number }
/** The boxes as one reads them, group by group: rows first; where a card stands beside several rows, columns. `bond`: how
 * deep inside a group a card follows the one before it. A pattern no line can divide is read by rows. */
export function orderOf(boxes: readonly Box[], depth = 0): Ordered[] {
  if (boxes.length < 2) return boxes.map(({ id }) => ({ id, bond: depth }));
  for (const [start, size] of [["y", "h"], ["x", "w"]] as const) {
    const sorted = [...boxes].sort((a, b) => a[start] - b[start]), groups: Box[][] = [];
    let end = -1;
    for (const box of sorted) {
      if (!groups.length || box[start] >= end) groups.push([box]); else groups[groups.length - 1].push(box);
      end = Math.max(end, box[start] + box[size]);
    }
    if (groups.length > 1) return groups.flatMap((group) => orderOf(group, depth + 1).map((item, i) => (i ? item : { ...item, bond: depth })));
  }
  return [...boxes].sort((a, b) => a.y - b.y || a.x - b.x).map(({ id }) => ({ id, bond: depth }));
}
const byRows = (boxes: readonly Box[]): Ordered[] => [...boxes].sort((a, b) => a.y - b.y || a.x - b.x).map(({ id }) => ({ id, bond: 0 }));

/** The cells a widget wants on the other side when it has `size` (coarse cells) on `side`: "Klein" stays "Klein", "Mittel"
 * stays "Mittel", and anything between them lies between them there too. */
export function wishAcross(kind: WidgetKind, form: Form, side: Side, size: Size): number {
  const other = otherSide(side), known = sizePresets(kind, form).map((p) => ({ from: Math.log(areaOf(p[side])), to: Math.log(areaOf(p[other])) }));
  const at = Math.log(Math.max(1, areaOf(size)));
  if (at <= known[0].from) return Math.exp(known[0].to);
  for (let i = 1; i < known.length; i++) {
    const a = known[i - 1], b = known[i];
    if (at <= b.from) return Math.exp(a.to + (b.to - a.to) * (b.from - a.from > .01 ? (at - a.from) / (b.from - a.from) : 1));
  }
  const last = known[known.length - 1];
  return Math.exp(last.to + at - last.from);
}

/* ---------- the other side ---------- */
const scaled = (box: Box, factor: number): Box => ({ id: box.id, x: box.x * factor, y: box.y * factor, w: box.w * factor, h: box.h * factor });
interface Special {
  /** A card that has no place there yet: the size it would like on `side`, and which one of the order it is (without it the
   * last). */
  fresh?: { id: string; want: Size; at?: number };
}
/** All widgets of the page on `side`, arranged from the places they have on `from` (the other side, or the same one to
 * make it anew). Null: they cannot all have their smallest size there. */
export function arrangedFrom(page: Page, form: Form, side: Side, from: Side, { fresh }: Special = {}): Box[] | null {
  const board = boardOf(page, from), boxes = boxesOf(page, from, fresh?.id), taken = boxes.reduce((sum, b) => sum + b.w * b.h, 0) / board.factor ** 2;
  const sizes = new Map(boxes.map((b) => [b.id, { w: b.w / board.factor, h: b.h / board.factor }])), byId = new Map(page.widgets.map((w) => [w.id, w]));
  const card = ({ id, bond }: Ordered): Card => {
    const { kind } = byId.get(id)!, size = sizes.get(id);
    if (fresh?.id === id) return { id, kind, bond, wish: areaOf(fresh.want) / board.factor ** 2 };
    return { id, kind, bond, wish: !size ? areaOf(presetOf(kind, form, "medium")[side]) : side === from ? areaOf(size) : wishAcross(kind, form, from, size) };
  };
  // A widget without a place there comes last.
  const missing = page.widgets.filter((w) => !sizes.has(w.id)).map((w): Ordered => ({ id: w.id, bond: 0 }));
  const best = orderOf(boxes), rows = byRows(boxes);
  const orders = [best, ...(rows.some((item, i) => item.id !== best[i].id) ? [rows] : [])].map((order) => {
    const all = [...order, ...missing];
    if (fresh?.at !== undefined) {
      const own = all.splice(all.findIndex((item) => item.id === fresh.id), 1)[0];
      // It belongs to the group it comes into.
      all.splice(fresh.at, 0, { ...own, bond: all[fresh.at]?.bond ?? 0 });
    }
    return all.map(card);
  });
  const wanted = fresh ? areaOf(fresh.want) / board.factor ** 2 : 0;
  return arrange(orders, form, side, Math.max(0, 72 - taken - wanted), side !== from)?.map((box) => scaled(box, board.factor)) ?? null;
}
/** The other cards of a page around one of them held at a place, each about as large as it is now, in their order. */
export function arrangedAround(page: Page, form: Form, side: Side, id: string): Around {
  const { factor } = boardOf(page, side), boxes = boxesOf(page, side, id), kinds = new Map(page.widgets.map((w) => [w.id, w.kind])), places = new Map(boxes.map((box) => [box.id, scaled(box, 1 / factor)]));
  const best = orderOf(boxes), rows = byRows(boxes), orders = [best, ...(rows.some((item, i) => item.id !== best[i].id) ? [rows] : [])];
  const around = arrangeAround(orders.map((order) => order.map((own): Lying => { const at = places.get(own.id)!; return { ...own, kind: kinds.get(own.id)!, wish: areaOf(at), at }; })), form, side);
  return (held) => {
    // Half cells of a fine page: the whole ones they lie in.
    const x = Math.floor(held.x / factor), y = Math.floor(held.y / factor), found = around({ x, y, w: Math.ceil((held.x + held.w) / factor) - x, h: Math.ceil((held.y + held.h) / factor) - y });
    return found && { others: boxes.map((box) => scaled(found.boxes.find((own) => own.id === box.id)!, factor)), cost: found.cost };
  };
}
/** The page with `side` arranged from the other one, and so from now on. Null: its widgets cannot share this side. */
export function letFollow(page: Page, form: Form, side: Side): Page | null {
  const boxes = arrangedFrom(page, form, side, otherSide(side));
  return boxes && { ...withPlaces(page, side, boxes), follow: side };
}
/** Both sides by hand from now on: nothing arranges itself. */
export function byHand(page: Page): Page {
  if (!page.follow) return page;
  const { follow: _follow, ...rest } = page;
  return rest;
}
/** Whether this side arranges itself from the other one (a page nobody has arranged yet: both). */
export const arrangesItself = (page: Page | undefined, side: Side): boolean => page?.follow === side || page?.follow === "both";

/** Whether a page has room for one more widget of a kind on both sides when everything may move. */
export const roomFor = (page: Page, kind: WidgetKind, form: Form): boolean => {
  const kinds = [...page.widgets.map((w) => w.kind), kind];
  return canShare(kinds, form, "portrait") && canShare(kinds, form, "landscape");
};
