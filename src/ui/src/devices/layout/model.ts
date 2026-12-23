// Everything the editor of a phone or tablet changes, as pure functions on the pages of one device: adding, moving,
// resizing, removing widgets, and the pages themselves. Every function gives new pages and leaves the old ones as they
// were (undo keeps them); what is not possible is null, never a card outside the page or below its smallest size.
//
// Two sides, one page (Page.follow): the side the person arranges leads, the other one arranges itself from it.
// - Something placed by hand on a side (dropped, moved, pulled larger): from now on this side is theirs. Where the other
//   side arranged itself, or neither was arranged yet, that one follows; a page arranged by hand on both keeps the other.
// - Something only added or removed: no side changes hands. It happens on the side that leads, the other one follows.
// - A page without the mark (arranged on both sides, every page from before it) only gets a place for a new card there.
import { maxDeviceLayoutPages, maxPageWidgets } from "../../deviceLayouts";
import { unitOf } from "../../gridUnit";
import { t } from "../../i18n";
import { newId } from "../../ids";
import { newWidget } from "../../profile";
import { withOwnEntries } from "../../sharedEntries";
import type { Page, Widget, WidgetConfig, WidgetKind } from "../../types";
import { arrangedAround, arrangedFrom, arrangesItself, boxesOf, byHand, letFollow, placeOf, roomFor, unplaced, withPlaces } from "./follow";
import { anywhere, clampPlace, FAR, findRoom, firstFit, firstFree, gaps, giveWay, inside, land, mayFit, nearestGap, overlaps, overOpen, patience, samePlace, stretch, type KnownRoom, type Landing } from "./reflow";
import { presetOf, sizePresets, smallestSize, type PresetId } from "./sizes";
import { areaOf, boardOf, otherSide, sides, type Board, type Box, type Form, type PageSet, type Place, type Side, type Size } from "./types";

/* ---------- looking ---------- */
export const pageOf = (set: PageSet, id: string): number => set.pages.findIndex((page) => page.widgets.some((w) => w.id === id));
export const widgetOf = (set: PageSet, id: string): Widget | undefined => set.pages.flatMap((page) => page.widgets).find((w) => w.id === id);
/** The side a change without a hand happens on: the one shown, unless that one arranges itself from the other. */
export const leadOf = (page: Page | undefined, side: Side): Side => (page?.follow === side ? otherSide(side) : side);
/** The smallest size of a card; one that is smaller already (an old layout) may stay so. */
const leastOf = (page: Page, form: Form) => (box: Box): Size => {
  const min = smallestSize(page.widgets.find((w) => w.id === box.id)!.kind, form, unitOf(page).fine);
  return { w: Math.min(min.w, box.w), h: Math.min(min.h, box.h) };
};

/* ---------- pages ---------- */
const automaticName = /^(Seite|Page) \d+$/;
/** Pages without a name of their own are called by their number, also after sorting. */
const numbered = (pages: readonly Page[]): Page[] => pages.map((page, i) => {
  const name = t("Seite {v}", { v: i + 1 });
  return automaticName.test(page.name) && page.name !== name ? { ...page, name } : page;
});
const withPage = (set: PageSet, index: number, page: Page): PageSet => ({ ...set, pages: set.pages.map((p, i) => (i === index ? page : p)) });
/** A new, empty page: nobody arranged it yet, so both of its sides do it by themselves. */
export const newPage = (index: number, fine: boolean): Page => ({ id: newId(), name: t("Seite {v}", { v: index + 1 }), widgets: [], follow: "both", ...(fine ? { fine: true as const } : {}) });
/** Null: a layout has at most twelve pages. */
export function addPage(set: PageSet, at = set.pages.length, fine = unitOf(set.pages[0]).fine): { set: PageSet; page: number } | null {
  if (set.pages.length >= maxDeviceLayoutPages) return null;
  const page = Math.min(set.pages.length, Math.max(0, at)), pages = [...set.pages];
  pages.splice(page, 0, newPage(page, fine));
  return { set: { ...set, pages: numbered(pages) }, page };
}
/** The last page stays (then it only loses its widgets). */
export const removePage = (set: PageSet, index: number): PageSet =>
  set.pages.length > 1 ? { ...set, pages: numbered(set.pages.filter((_, i) => i !== index)) } : withPage(set, 0, { ...newPage(0, unitOf(set.pages[0]).fine), id: set.pages[0].id });
export function movePage(set: PageSet, from: number, to: number): PageSet {
  const pages = [...set.pages], [page] = pages.splice(from, 1);
  if (page) pages.splice(Math.min(pages.length, Math.max(0, to)), 0, page);
  return page && from !== to ? { ...set, pages: numbered(pages) } : set;
}
/** An empty name goes back to the number. The same `set` when the page is called that already. */
export function renamePage(set: PageSet, index: number, name: string): PageSet {
  const page = set.pages[index], next = name.trim().slice(0, 40) || t("Seite {v}", { v: index + 1 });
  return !page || page.name === next ? set : withPage(set, index, { ...page, name: next });
}
const lieAlike = (a: Page, b: Page) => sides.every((side) => {
  const one = boxesOf(a, side), two = boxesOf(b, side);
  return one.length === two.length && one.every((box, i) => box.id === two[i].id && samePlace(box, two[i]));
});
/** This side of a page arranges itself from the other one again; the same `set` when it does so already. Null: its widgets
 * cannot all be on this side. */
export function letPageFollow(set: PageSet, index: number, side: Side): PageSet | null {
  const page = set.pages[index], next = letFollow(page, set.form, side);
  return next && (page.follow === side && lieAlike(page, next) ? set : withPage(set, index, next));
}
/** This side of a page stays as it lies and is arranged by hand from now on; of a page nobody arranged yet the other side
 * then follows it. */
export function holdPageSide(set: PageSet, index: number, side: Side): PageSet {
  const page = set.pages[index];
  if (!arrangesItself(page, side)) return set;
  return withPage(set, index, page.follow === "both" ? { ...page, follow: otherSide(side) } : byHand(page));
}
/** The side shown arranged anew without gaps between the cards, each about as large as it is ("Lücken schließen"). The
 * same `set` when there are none, or they cannot get fewer: a page arranged well is not turned over. Null: its widgets
 * cannot all be on this side. */
export function tidyPage(set: PageSet, index: number, side: Side): PageSet | null {
  const page = set.pages[index], board = boardOf(page, side), now = boxesOf(page, side);
  if (page.follow === side) return letPageFollow(set, index, side);
  const all = now.length === page.widgets.length, open = gaps(board, now);
  if (all && !open) return set;
  const boxes = arrangedFrom(page, set.form, side, side);
  if (boxes && all && gaps(board, boxes) >= open) return set;
  return boxes && withPage(set, index, finish(withPlaces(page, side, boxes), set.form, side, "itself")!);
}
/** The page whose side the person has just taken over: it arranged itself before and does no longer (one left empty does,
 * it is nobody's). */
export function takenOver(before: PageSet, after: PageSet, side: Side): number {
  const were = new Map(before.pages.map((page) => [page.id, page]));
  return after.pages.findIndex((page) => were.get(page.id)?.follow === side && !arrangesItself(page, side));
}

/* ---------- the other side after a change ---------- */
interface Fresh { id: string; want: Size }
/** A place for the new card on a side arranged by hand: a gap at its size or a smaller one, else all cards of that side
 * move together a little. */
function fitIn(page: Page, form: Form, side: Side, { id, want }: Fresh): Page | null {
  const { kind } = page.widgets.find((w) => w.id === id)!, others = boxesOf(page, side, id);
  const place = firstFit(boardOf(page, side), others, want, smallestSize(kind, form, unitOf(page).fine));
  const boxes = place ? [...others, { id, ...place }] : arrangedFrom(page, form, side, side, { fresh: { id, want } });
  return boxes && withPlaces(page, side, boxes);
}
/** The other side after `side` changed (see the head of this file). Null: the new card has no room there. */
function finish(page: Page, form: Form, side: Side, by: "hand" | "itself", fresh?: Fresh): Page | null {
  const other = otherSide(side), follows = arrangesItself(page, other);
  if (follows) {
    const next = letFollow(page, form, other);
    if (next) return by === "itself" && page.follow === "both" ? { ...next, follow: "both" } : next;
  }
  const mine = by === "hand" || follows ? byHand(page) : page;
  return fresh ? fitIn(mine, form, other, fresh) : mine;
}
/** A page without a card is nobody's, as a new one is: what comes there arranges itself on the other side. */
const nobodys = (page: Page): Page => (page.widgets.length || page.follow === "both" ? page : { ...page, follow: "both" });
/** The page after a widget left it. */
const emptied = (page: Page, form: Form, id: string, side: Side): Page => {
  const placed = withPlaces(page, side, boxesOf(page, side)), rest = { ...placed, widgets: placed.widgets.filter((w) => w.id !== id) };
  return rest.widgets.length ? finish(rest, form, leadOf(page, side), "itself") ?? rest : nobodys(rest);
};
/** Whether a landing still belongs to the page: its other cards, all of them, on the page and apart. One planned before
 * another change of the page would lay the card onto a new one. */
function holds(page: Page, side: Side, { place, others }: Landing, id?: string): boolean {
  const board = boardOf(page, side), all: Place[] = [place, ...others];
  return others.every((o) => o.id !== id && page.widgets.some((w) => w.id === o.id)) && boxesOf(page, side, id).every((box) => others.some((o) => o.id === box.id))
    && all.every((a, i) => inside(board, a) && !all.some((b, j) => j > i && overlaps(a, b)));
}

/* ---------- new widgets ---------- */
export interface NewWidget {
  kind: WidgetKind;
  /** Its settings; without them those a new widget starts with. */
  config?: WidgetConfig;
  /** "Klein", "Mittel" (without a choice) or "Groß". */
  preset?: PresetId;
  /** Cells of its own per side instead of a preset (a copy of a card); `fine`: half cells, it comes from a fine page. */
  size?: Readonly<Record<Side, Size>>;
  fine?: boolean;
}
export type Note = "smaller" | "other-page" | "new-page";
export interface Added { set: PageSet; id: string; page: number; /** It is smaller than asked for, or on another page. */ note: Note | null }
/** Where a card in hand would land: its place and the others', `smaller` than asked for, or `squeezed`: all cards of the
 * page get a little smaller for it. */
export interface Plan extends Landing { smaller: boolean; squeezed: boolean }

/** A card's size on a page of the other unit (a fine page counts half cells). */
function sizeOnto(size: Size, kind: WidgetKind, form: Form, from: boolean, to: boolean): Size {
  if (from === to) return { w: size.w, h: size.h };
  if (to) return { w: size.w * 2, h: size.h * 2 };
  const min = smallestSize(kind, form);
  return { w: Math.max(min.w, Math.round(size.w / 2)), h: Math.max(min.h, Math.round(size.h / 2)) };
}
function wantOf({ kind, preset, size, fine: from }: NewWidget, form: Form, side: Side, fine: boolean): Size {
  if (!size) return presetOf(kind, form, preset ?? "medium", fine)[side];
  // A copy of a card from before today's smallest sizes is not that small again.
  const own = sizeOnto(size[side], kind, form, !!from, fine), min = smallestSize(kind, form, fine);
  return { w: Math.max(min.w, own.w), h: Math.max(min.h, own.h) };
}
/** The sizes tried for a card that comes to a page: the wanted one, then smaller ones, the largest first, in the widths
 * its presets have (a wide card gets lower before it gets narrower), down to the smallest that works. */
export function sizesDown(kind: WidgetKind, form: Form, side: Side, want: Size, fine: boolean): Size[] {
  const min = smallestSize(kind, form, fine), out: Size[] = [];
  const widths = new Set([want.w, min.w, ...sizePresets(kind, form, fine).map((p) => p[side].w)]);
  for (const w of widths) if (w <= want.w && w >= min.w) for (let h = want.h; h >= min.h; h--) if (w !== want.w || h !== want.h) out.push({ w, h });
  return [want, ...out.sort((a, b) => b.w * b.h - a.w * a.h || b.w - a.w)];
}
/** Those of these sizes a card may have beside the others, wherever all of them lie. */
function sizesWithRoom(board: Board, others: readonly Box[], sizes: readonly Size[]): Size[] {
  const room: Size[] = [];
  return sizes.filter((size) => {
    if (room.some((one) => one.w >= size.w && one.h >= size.h)) return true;
    const fits = mayFit(board, others, size);
    if (fits) room.push(size);
    return fits;
  });
}
/** Smaller than this part of the wanted size a card rather goes to another page, or the others make room for it. */
const enough = (size: Size, want: Size) => areaOf(size) * 2 >= areaOf(want);

/** The page with a new widget at `place` on `side`, the others where `others` says, and the other side after it. */
function insert(page: Page, form: Form, widget: Widget, want: Size, side: Side, landing: Landing, by: "hand" | "itself"): Page | null {
  if (!holds(page, side, landing)) return null;
  const placed = withPlaces(nobodys(page), side, landing.others), { portrait: _portrait, ...rest } = widget;
  const lying = side === "landscape" ? landing.place : { x: 0, y: 0, ...want };
  const fresh: Widget = { ...rest, x: lying.x, y: lying.y, w: lying.w, h: lying.h, ...(side === "portrait" ? { portrait: { ...landing.place } } : {}) };
  return finish({ ...placed, widgets: [...placed.widgets, fresh] }, form, side, by, { id: widget.id, want });
}
const freshWidget = (widget: NewWidget, page: Page): Widget => {
  const made = newWidget(widget.kind, 0, 0, unitOf(page));
  return widget.config ? { ...made, config: structuredClone(widget.config) } : made;
};
/** The new widget in the first gap of a page (at least `least` large); on the side that leads there. */
function inGap(page: Page, form: Form, widget: NewWidget, side: Side, least: (want: Size) => Size): { page: Page; id: string; whole: boolean } | null {
  if (page.widgets.length >= maxPageWidgets) return null;
  const lead = leadOf(page, side), { fine } = unitOf(page), want = wantOf(widget, form, lead, fine), others = boxesOf(page, lead), floor = least(want);
  const min = smallestSize(widget.kind, form, fine);
  const place = firstFit(boardOf(page, lead), others, want, { w: Math.min(want.w, Math.max(min.w, floor.w)), h: Math.min(want.h, Math.max(min.h, floor.h)) });
  if (!place || areaOf(place) < areaOf(floor)) return null;
  const made = freshWidget(widget, page), next = insert(page, form, made, wantOf(widget, form, otherSide(lead), fine), lead, { place, others }, "itself");
  return next && { page: next, id: made.id, whole: place.w === want.w && place.h === want.h };
}
/** Adds a widget without a place given: the first gap of the page shown (somewhat smaller where its size has none), else
 * the next page with room, else a new page, and with twelve full pages wherever all cards can move together. */
export function addWidget(set: PageSet, page: number, widget: NewWidget, side: Side): Added | null {
  const { form } = set, whole = (want: Size) => want, half = (want: Size) => ({ w: 1, h: Math.ceil(want.h / 2) });
  const order = set.pages.map((_, i) => (page + i) % set.pages.length);
  for (const index of order) {
    const got = inGap(set.pages[index], form, widget, side, index === page ? half : whole);
    if (got && (got.whole || enough(sizeOn(got.page, got.id, leadOf(set.pages[index], side)), wantOf(widget, form, leadOf(set.pages[index], side), unitOf(got.page).fine))))
      return { set: withPage(set, index, got.page), id: got.id, page: index, note: index !== page ? "other-page" : got.whole ? null : "smaller" };
  }
  const grown = addPage(set);
  if (grown) {
    const got = inGap(grown.set.pages[grown.page], form, widget, side, whole);
    if (got) return { set: withPage(grown.set, grown.page, got.page), id: got.id, page: grown.page, note: "new-page" };
  }
  for (const index of order) {
    const got = togetherWith(set.pages[index], form, widget, side);
    if (got) return { set: withPage(set, index, got.page), id: got.id, page: index, note: index === page ? "smaller" : "other-page" };
  }
  return null;
}
/** The new widget on a page without a gap for it: all cards of the side that leads there move together. */
function togetherWith(page: Page, form: Form, widget: NewWidget, side: Side): { page: Page; id: string } | null {
  const lead = leadOf(page, side), { fine } = unitOf(page), plan = squeezed(page, form, lead, widget.kind, wantOf(widget, form, lead, fine)).at(-1);
  if (!plan) return null;
  const made = freshWidget(widget, page), next = insert(page, form, made, wantOf(widget, form, otherSide(lead), fine), lead, plan, "itself");
  return next && { page: next, id: made.id };
}
/** Adds a widget to this page and no other (let go on its picture; one past the last: a new page): the first gap, else all
 * cards move together. Null: the page is full. */
export function addToPage(set: PageSet, page: number, widget: NewWidget, side: Side): Added | null {
  const grown = page >= set.pages.length ? addPage(set)?.set : set, index = Math.min(page, (grown?.pages.length ?? 1) - 1), target = grown?.pages[index];
  if (!grown || !target) return null;
  const got = inGap(target, set.form, widget, side, (want) => ({ w: 1, h: Math.ceil(want.h / 2) })) ?? togetherWith(target, set.form, widget, side);
  return got && { set: withPage(grown, index, got.page), id: got.id, page: index, note: null };
}
const sizeOn = (page: Page, id: string, side: Side): Size => placeOf(page, page.widgets.find((w) => w.id === id)!, side)!;

/** What a gesture over one page found out already; a new one for every page and every gesture. `sizes`: those the card in
 * hand can have there. */
export interface Known { rooms: KnownRoom; sizes?: readonly Size[]; squeezed?: readonly Landing[] }
export const nothingKnown = (): Known => ({ rooms: new Map() });
const holding = "\u0000in-hand";
/** The page arranged anew with one more card, once for each position it can take among the others. */
function squeezed(page: Page, form: Form, side: Side, kind: WidgetKind, want: Size): Landing[] {
  if (page.widgets.length >= maxPageWidgets || !roomFor(page, kind, form)) return [];
  // Not everything at every position: a page of many cards tries every second, third … one.
  const count = page.widgets.length, step = Math.ceil((count + 1) / 9), found: Landing[] = [];
  const held = { ...page, widgets: [...withPlaces(page, side, []).widgets, { id: holding, kind, config: {}, x: 0, y: 0, ...want }] };
  for (let at = 0; at <= count; at = at < count ? Math.min(count, at + step) : count + 1) {
    const boxes = arrangedFrom(held, form, side, side, { fresh: { id: holding, want, at } });
    const own = boxes?.find((box) => box.id === holding);
    if (boxes && own) found.push({ place: { x: own.x, y: own.y, w: own.w, h: own.h }, others: boxes.filter((box) => box !== own) });
  }
  return found;
}
/** The one of these arrangements whose new card lies nearest to the hand. */
function nearest(found: readonly Landing[], raw: Place): Landing | null {
  const far = ({ place }: Landing) => (place.x + place.w / 2 - raw.x - raw.w / 2) ** 2 + (place.y + place.h / 2 - raw.y - raw.h / 2) ** 2;
  return found.length ? found.reduce((best, next) => (far(next) < far(best) - .01 ? next : best)) : null;
}
/** Where a card of `kind` that comes to `page` lands when held at `raw`: the free space or place under the hand, somewhat
 * smaller where that spares the others, else all cards move together for it, else a small one. Null: the page is full. */
function planIn(page: Page, form: Form, side: Side, kind: WidgetKind, want: Size, raw: { x: number; y: number }, known: Known, otherWant: Size): Plan | null {
  if (page.widgets.length >= maxPageWidgets) return null;
  const board = boardOf(page, side), { fine } = unitOf(page), boxes = boxesOf(page, side), sizes = known.sizes ??= sizesWithRoom(board, boxes, sizesDown(kind, form, side, want, fine));
  // The other side needs room for it too: by itself, or a gap as it is now.
  const other = otherSide(side), smallest = smallestSize(kind, form, fine), shares = roomFor(page, kind, form);
  if (!shares && !(firstFree(boardOf(page, other), boxesOf(page, other), smallest) && areaOf(otherWant) > 0)) return null;
  const under = (size: Size): Place => ({ x: raw.x + (want.w - size.w) / 2, y: raw.y + (want.h - size.h) / 2, ...size });
  const good = sizes.filter((size) => enough(size, want)), purse = patience();
  // Over free space a somewhat smaller card is better than all the others changing places.
  if (overOpen(boxes, { ...raw, ...want })) for (const size of good) {
    const place = nearestGap(board, boxes, under(size));
    if (place) return { place, others: boxes, smaller: size !== want, squeezed: false };
  }
  for (const size of good) {
    const landing = land(board, boxes, under(size), undefined, known.rooms, purse);
    if (landing) return { ...landing, smaller: size !== want, squeezed: false };
  }
  known.squeezed ??= squeezed(page, form, side, kind, want);
  const together = nearest(known.squeezed, { ...raw, ...want });
  if (together) return { ...together, smaller: areaOf(together.place) < areaOf(want), squeezed: true };
  const last = patience();
  for (const size of sizes.slice(good.length)) {
    const landing = land(board, boxes, under(size), undefined, known.rooms, last);
    if (landing) return { ...landing, smaller: true, squeezed: false };
  }
  return null;
}
const emptyPage = (set: PageSet, index: number): Page => set.pages[index] ?? newPage(index, unitOf(set.pages[0]).fine);
/** Where a new widget held at `raw` (cells of the page on this side, fractions allowed) lands on a page, and how the
 * others make room. `page` may be one past the last: a new page. */
export function planNew(set: PageSet, page: number, widget: NewWidget, side: Side, raw: { x: number; y: number }, known: Known = nothingKnown()): Plan | null {
  if (page >= maxDeviceLayoutPages) return null;
  const target = emptyPage(set, page), { fine } = unitOf(target);
  return planIn(target, set.form, side, widget.kind, wantOf(widget, set.form, side, fine), raw, known, wantOf(widget, set.form, otherSide(side), fine));
}
/** Adds a widget exactly at a planned landing. Null also when the page has changed since it was planned. */
export function dropNew(set: PageSet, page: number, widget: NewWidget, side: Side, plan: Landing): { set: PageSet; id: string } | null {
  const grown = page >= set.pages.length ? addPage(set)?.set : set, target = grown?.pages[Math.min(page, grown.pages.length - 1)];
  if (!grown || !target) return null;
  const made = freshWidget(widget, target), next = insert(target, set.form, made, wantOf(widget, set.form, otherSide(side), unitOf(target).fine), side, plan, "hand");
  return next && { set: withPage(grown, grown.pages.indexOf(target), next), id: made.id };
}

/* ---------- cards of the page ---------- */
/** Where a card held at `raw` lands on `page` (its own or another one, or one past the last: a new page). */
export function planMove(set: PageSet, id: string, page: number, side: Side, raw: { x: number; y: number }, known: Known = nothingKnown()): Plan | null {
  const from = pageOf(set, id), widget = widgetOf(set, id), own = widget && placeOf(set.pages[from], widget, side);
  if (!widget || !own || page >= maxDeviceLayoutPages) return null;
  if (from === page) {
    // It is on this page already, so there is a place for it: a full page just has few of them.
    const landing = land(boardOf(set.pages[page], side), boxesOf(set.pages[page], side, id), { ...raw, w: own.w, h: own.h }, own, known.rooms, patience(), FAR);
    return landing && { ...landing, smaller: false, squeezed: false };
  }
  const target = emptyPage(set, page), { fine } = unitOf(set.pages[from]), there = placeOf(set.pages[from], widget, otherSide(side)) ?? smallestSize(widget.kind, set.form, fine);
  const onto = (size: Size) => sizeOnto(size, widget.kind, set.form, fine, unitOf(target).fine);
  return planIn(target, set.form, side, widget.kind, onto(own), raw, known, onto(there));
}
/** The card leaves its page and comes to another one at `landing`. */
function carry(set: PageSet, id: string, page: number, side: Side, landing: Landing, by: "hand" | "itself", shown: Side): PageSet | null {
  const from = pageOf(set, id), grown = page >= set.pages.length ? addPage(set)?.set : set;
  if (from < 0 || !grown) return null;
  const source = grown.pages[from], widget = source.widgets.find((w) => w.id === id)!, at = Math.min(page, grown.pages.length - 1), target = grown.pages[at];
  const { fine } = unitOf(source), there = placeOf(source, widget, otherSide(side)) ?? smallestSize(widget.kind, set.form, fine);
  const next = insert(target, set.form, widget, sizeOnto(there, widget.kind, set.form, fine, unitOf(target).fine), side, landing, by);
  return next && withPage(withPage(grown, from, emptied(source, set.form, id, shown)), at, next);
}
/** Puts a card at a planned landing. The same `set` when everything lies there already: nothing was arranged, so no side
 * changes hands either. Null also when the page has changed since the landing was planned. */
export function dropMove(set: PageSet, id: string, page: number, side: Side, plan: Landing): PageSet | null {
  const from = pageOf(set, id);
  if (from < 0) return null;
  if (from !== page) return carry(set, id, page, side, plan, "hand", side);
  const target = set.pages[page], now = boxesOf(target, side), boxes = [...plan.others, { id, ...plan.place }];
  if (!holds(target, side, plan, id)) return null;
  if (now.length === boxes.length && now.every((box) => samePlace(box, boxes.find((b) => b.id === box.id)))) return set;
  return withPage(set, page, finish(withPlaces(target, side, boxes), set.form, side, "hand")!);
}
/** Moves a card by whole cells (keyboard): to the next place in that direction where the others can make room; the page is
 * arranged anew for it only where none is calmer. Null: nothing there (another page: moveToPage). */
export function moveBy(set: PageSet, id: string, side: Side, dx: number, dy: number): PageSet | null {
  const page = pageOf(set, id), widget = widgetOf(set, id), own = widget && placeOf(set.pages[page], widget, side);
  if (!own) return null;
  const board = boardOf(set.pages[page], side), others = boxesOf(set.pages[page], side, id);
  let anew: Landing | null = null;
  for (let n = 1; n <= Math.max(board.cols, board.rows); n++) {
    const place = { ...own, x: own.x + dx * n, y: own.y + dy * n };
    if (!inside(board, place)) break;
    const room = findRoom(board, others, place, own);
    if (room && !room.anew) return dropMove(set, id, page, side, { place, others: room.others });
    if (room) anew ??= { place, others: room.others };
  }
  return anew && dropMove(set, id, page, side, anew);
}
/** Moves a card to another page (a menu, the keyboard; one past the last: a new one): the first gap there, else all cards
 * of that page move together. Null: that page is full or not there. */
export function moveToPage(set: PageSet, id: string, page: number, side: Side): PageSet | null {
  const from = pageOf(set, id), widget = widgetOf(set, id);
  if (!widget || page < 0 || page > set.pages.length || page === from || page >= maxDeviceLayoutPages) return null;
  const target = emptyPage(set, page), lead = leadOf(target, side), { fine } = unitOf(target), was = unitOf(set.pages[from]).fine;
  if (target.widgets.length >= maxPageWidgets) return null;
  const want = sizeOnto(placeOf(set.pages[from], widget, lead) ?? smallestSize(widget.kind, set.form, was), widget.kind, set.form, was, fine);
  const others = boxesOf(target, lead), gap = firstFit(boardOf(target, lead), others, want, smallestSize(widget.kind, set.form, fine));
  const landing = gap && enough(gap, want) ? { place: gap, others } : squeezed(target, set.form, lead, widget.kind, want).at(-1) ?? (gap && { place: gap, others });
  return landing && carry(set, id, page, lead, landing, "itself", side);
}
/** The cards a page has no place for on one side go to a new page at the end, as large as they are on the other side; all of
 * them to the same one where they share it. Null: there are none, or no more pages. */
export function unplacedToNewPage(set: PageSet, index: number, side: Side): { set: PageSet; page: number } | null {
  const page = set.pages.length;
  let now = set;
  for (const { id } of unplaced(set.pages[index], side)) {
    const last = now.pages.length > page ? moveToPage(now, id, now.pages.length - 1, otherSide(side)) : null;
    const next = last ?? moveToPage(now, id, now.pages.length, otherSide(side));
    if (!next) return null;
    now = next;
  }
  return now === set ? null : { set: now, page };
}

/** The size nearest to `want` (cells; its x and y say which corner stays), with the others giving way. */
export function planResize(set: PageSet, id: string, side: Side, want: Place): (Landing & { limited: boolean }) | null {
  const page = set.pages[pageOf(set, id)], widget = widgetOf(set, id), own = widget && placeOf(page, widget, side);
  if (!own) return null;
  const least = leastOf(page, set.form);
  return stretch(boardOf(page, side), boxesOf(page, side, id), own, want, least({ id, ...own }), least, arrangedAround(page, set.form, side, id));
}
/** Gives a card this size at once (a size button, the keyboard): beside its place where the others keep their size, else
 * they give way and get smaller, last they are arranged anew around it. Null: no room for this size on the page. */
export function resizeTo(set: PageSet, id: string, side: Side, size: Size): PageSet | null {
  const index = pageOf(set, id), page = set.pages[index], widget = widgetOf(set, id), own = widget && placeOf(page, widget, side);
  if (!own) return null;
  const board = boardOf(page, side), least = leastOf(page, set.form), min = least({ id, ...own }), others = boxesOf(page, side, id);
  const next = { w: Math.min(board.cols, Math.max(size.w, min.w)), h: Math.min(board.rows, Math.max(size.h, min.h)) };
  const landing = mayFit(board, others, next) ? land(board, others, { x: own.x, y: own.y, ...next }, own) : null;
  if (landing) return dropMove(set, id, index, side, landing);
  let best: Landing | null = null, least2 = Infinity;
  for (const x of new Set([own.x, own.x + own.w - next.w])) for (const y of new Set([own.y, own.y + own.h - next.h])) {
    const place = { x: Math.min(board.cols - next.w, Math.max(0, x)), y: Math.min(board.rows - next.h, Math.max(0, y)), ...next };
    const moved = giveWay(board, others, own, place, least);
    const lost = moved ? others.reduce((sum, o, i) => sum + areaOf(o) - areaOf(moved[i]), 0) : Infinity;
    if (moved && lost < least2) { best = { place, others: moved }; least2 = lost; }
  }
  if (best) return dropMove(set, id, index, side, best);
  const anew = anywhere(board, others, clampPlace(board, { x: own.x, y: own.y, ...next }), least, arrangedAround(page, set.form, side, id));
  return anew && dropMove(set, id, index, side, anew);
}
/** Which of the three sizes still have room on the card's page. */
export function possiblePresets(set: PageSet, id: string, side: Side): Record<PresetId, boolean> {
  const widget = widgetOf(set, id), fine = unitOf(set.pages[pageOf(set, id)]).fine;
  const can = (preset: PresetId) => !!widget && !!resizeTo(set, id, side, presetOf(widget.kind, set.form, preset, fine)[side]);
  return { small: can("small"), medium: can("medium"), large: can("large") };
}

export function removeWidget(set: PageSet, id: string, side: Side): PageSet {
  const index = pageOf(set, id);
  return index < 0 ? set : withPage(set, index, emptied(set.pages[index], set.form, id, side));
}
export const updateConfig = (set: PageSet, id: string, config: WidgetConfig): PageSet =>
  ({ ...set, pages: set.pages.map((page) => (page.widgets.some((w) => w.id === id) ? { ...page, widgets: page.widgets.map((w) => (w.id === id ? { ...w, config } : w)) } : page)) });
/** A second card with the same settings and size, in the first gap of its page, else on another one. Its lists and notes are
 * copies of their own. */
export function duplicateWidget(set: PageSet, id: string, side: Side): Added | null {
  const index = pageOf(set, id), widget = widgetOf(set, id);
  if (!widget) return null;
  const { fine } = unitOf(set.pages[index]);
  const size = Object.fromEntries(sides.map((s) => { const p = placeOf(set.pages[index], widget, s) ?? smallestSize(widget.kind, set.form, fine); return [s, { w: p.w, h: p.h }]; })) as Record<Side, Size>;
  return addWidget(set, index, { kind: widget.kind, config: withOwnEntries(widget.config), size, fine }, side);
}
