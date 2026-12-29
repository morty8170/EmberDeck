// How "Vom Handy" uses its room (PhoneCard.tsx): the notifications as rows, the newest photos upright beside or below them, other
// files as short rows, and one quiet line that says how much is on the PC. Pure; sizes in px, tested in phonePlan.test.ts.
//
// A larger card never shows less than a smaller one. So what decides how many fit (the least height of a row, the least size of a
// photo) grows only with the card's height, slower than the height itself, and the width only decides how large the letters are.
import type { PhoneNotice } from "./phoneState";

export interface Size { width: number; height: number }
/** A finger; the smallest name and text; the height of a line of either (em). */
const FINGER = 44, NAME = 13, TEXT = 12, LINE = 1.22, WRAP = 1.28;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const fits = (room: number, one: number, gap: number) => Math.max(0, Math.floor((room + gap + .01) / (one + gap)));
/** Between the two parts, two rows, two photos. */
export const PARTS = 12, ROWS = 9, PHOTOS = 6;

/* ---------------- notifications ---------------- */

/** One row: a notification (`more`: further ones of its app that have no row of their own), or all the rest in one. */
export type NoticeRow = { notice: PhoneNotice; more: number } | { rest: number; apps: string[]; first: PhoneNotice };

/** What stands in `places` rows: one app's notifications together, the app with the newest one first. When not all fit, every app
 * has a row before one has two; apps without one share the last. */
export function noticeRows(items: readonly PhoneNotice[], places: number): NoticeRow[] {
  if (places < 1 || !items.length) return [];
  const apps = [...new Set(items.map(({ app }) => app))].map((app) => ({ items: items.filter((item) => item.app === app), shown: 1 }));
  if (items.length <= places) return apps.flatMap((app) => app.items).map((notice) => ({ notice, more: 0 }));
  if (places === 1) return [{ notice: items[0], more: items.length - 1 }];
  const own = apps.slice(0, apps.length > places ? places - 1 : places), rest = apps.slice(own.length);
  for (let free = places - own.length - (rest.length ? 1 : 0); free > 0; free--) {
    // The newest one that has no row yet.
    const next = own.filter((app) => app.shown < app.items.length).sort((a, b) => items.indexOf(a.items[a.shown]) - items.indexOf(b.items[b.shown]))[0];
    if (!next) break;
    next.shown++;
  }
  const rows: NoticeRow[] = own.flatMap(({ items: all, shown }) => all.slice(0, shown).map((notice, i) => ({ notice, more: i === shown - 1 ? all.length - shown : 0 })));
  if (rest.length) rows.push({ rest: rest.reduce((sum, app) => sum + app.items.length, 0), apps: rest.map((app) => app.items[0].app), first: rest[0].items[0] });
  return rows;
}

export interface RowsPlan {
  /** Rows shown, `rows` below each other in each of `across` columns, each `height` px high. */
  shown: number; across: number; rows: number; height: number;
  name: number; text: number; icon: number; side: number;
  /** The most lines of a notification's text. */
  lines: number;
  /** When it came has room beside it. */
  time: boolean;
  /** Width of the texts. */
  words: number;
}
/** The name as large as the height grants it, and the least height of a row with it. `full`: the height of the whole card. */
function rowOf(full: number, scale: number) {
  const name = Math.max(NAME, between(NAME, 10.5 + full * .045, 25) * scale), text = Math.max(TEXT, name * .85);
  return { name, least: Math.max(FINGER, name * LINE + text * WRAP + 10) };
}
/** The least width of a column, before a second one stands beside it. */
const COLUMN = 300;

export function rowsPlan({ width, height }: Size, count: number, scale: number, full = height): RowsPlan {
  const { name: most, least } = rowOf(full, scale), high = Math.max(1, fits(height, least, ROWS)), wide = Math.max(1, fits(width, COLUMN * scale, ROWS));
  const shown = Math.min(Math.max(1, count), high * wide), across = Math.ceil(shown / high), rows = Math.ceil(shown / across);
  const own = (width - (across - 1) * ROWS) / across, name = between(NAME, Math.min(most, (9 + own * .0245) * scale), 25 * scale), text = Math.max(TEXT, name * .85);
  // A few on a large card grow only as far as their text needs it.
  const tall = Math.min((height - (rows - 1) * ROWS) / rows, name * LINE + 4 * text * WRAP + 24);
  const icon = own < 150 * scale ? 0 : name * 1.53, side = between(8, own * .04, 18), time = own >= 215 * scale, gap = side * .9;
  return { shown, across, rows, height: tall, name, text, icon, side, lines: between(1, Math.floor((tall - 9 - name * LINE) / (text * WRAP)), 4), time, words: own - 2 * side - (icon && icon + gap) - (time ? text * 3.6 + gap : 0) };
}

/* ---------------- files ---------------- */

export interface FilesPlan {
  /** The photos: `photos` of them in `cols` columns, each `width` x `height` px. */
  photos: number; cols: number; width: number; height: number;
  /** Other files below them, each `row` px high. */
  others: number; row: number;
  /** Letters of the line that says how much is there and of a file's name, and the height of that line. */
  line: number; lineHeight: number;
}
/** The least width and height of a photo, and how high it stands at most. */
const PHOTO = { width: 54, height: 84, low: 60, upright: 1.62 };
/** A single photo may be so much wider than high. */
const WIDE = 1.4;
/** Letters of the line; its height with the space above it and that of a file's row, both by the card's height alone. */
function lineOf(width: number, scale: number, full: number) {
  const most = Math.max(TEXT, Math.min(9.4 + full * .034, 19) * scale);
  return { line: Math.max(TEXT, Math.min(most, (9 + width * .0235) * scale)), lineHeight: Math.max(26, most * 1.35 + 9), row: most * LINE + 12 };
}
export function filesPlan(size: Size, photos: number, others: number, scale: number, full = size.height): FilesPlan {
  const { width, height } = size, { line, lineHeight, row } = lineOf(width, scale, full), room = height - lineHeight;
  const none = { photos: 0, cols: 1, width: 0, height: 0, others: 0, row, line, lineHeight };
  // Photos first: a little more than half is theirs, more only when every other file has its row. Without photos the others have
  // everything.
  const least = photos && room >= PHOTO.low ? Math.max(PHOTO.low, room * .55) : 0, above = least && PHOTOS;
  const below = Math.min(others, fits(room - least - above, row, 4)), free = room - (below ? below * (row + 4) - 4 + above : 0);
  const across = fits(width, PHOTO.width, PHOTOS), high = Math.max(least ? 1 : 0, fits(least, PHOTO.height, PHOTOS), fits(room - (others && others * (row + 4) - 4 + above), PHOTO.height, PHOTOS));
  const shown = Math.min(photos, across * high);
  if (!shown) return { ...none, others: below };
  let best = none;
  for (let cols = 1; cols <= Math.min(across, shown); cols++) {
    const rows = Math.ceil(shown / cols);
    if (rows > high) continue;
    const cell = (width - (cols - 1) * PHOTOS) / cols, tall = Math.min((free - (rows - 1) * PHOTOS) / rows, cell * PHOTO.upright), wide = Math.min(cell, tall * (shown === 1 ? WIDE : .95));
    // A row that is not full leaves a hole beside its last photo: only when the photos are far larger for it.
    const full = shown % cols === 0 ? 1 : .4;
    if (wide * tall * full > best.width * best.height * (best.photos % best.cols === 0 ? 1 : .4)) best = { ...none, photos: shown, cols, width: wide, height: tall, others: below };
  }
  return best;
}

/* ---------------- both on one card ---------------- */

export interface CardPlan {
  way: "side" | "stack";
  /** Null: that part is not there, or has no room. */
  rows: RowsPlan | null; files: FilesPlan | null;
  /** Width of the files beside the notifications, or their height below them. */
  part: number;
}
/** Height the photos, the other files and their line really take, or would with photos `high`. */
const used = (plan: FilesPlan, high = plan.height) => (plan.photos ? Math.ceil(plan.photos / plan.cols) : 0) * (high + PHOTOS) + plan.others * (plan.row + 4) + plan.lineHeight;
const files = (plan: FilesPlan | null) => (plan ? 1 + plan.photos + plan.others : 0);

/** Beside each other or one above the other, whichever shows more. Below each other two notifications come first; beyond that both parts grow with the
 * card, and what the files do not need once all are there the notifications have. Where only one part has room, it is theirs. `count.notices` or
 * `count.files` 0: that part does not show. */
export function cardPlan({ width, height }: Size, count: { notices: number; files: number; photos: number; others: number }, scale: number): CardPlan {
  const rows = (size: Size) => rowsPlan(size, count.notices, scale, height), below = (size: Size) => filesPlan(size, count.photos, count.others, scale, height);
  if (!count.files) return { way: "stack", rows: rows({ width, height }), files: null, part: 0 };
  if (!count.notices) return { way: "stack", rows: null, files: below({ width, height }), part: height };
  // Three photos beside each other, wherever the notifications keep the room for their time.
  const three = 3 * PHOTO.width + 2 * PHOTOS + 2, beside = between(width - three - PARTS >= 215 * scale ? Math.max(three, 150 * scale) : 150 * scale, width * .37, 460 * scale), { least } = rowOf(height, scale), first = Math.min(count.notices, 2);
  const side: CardPlan | null = width - beside - PARTS >= 168 * scale ? { way: "side", rows: rows({ width: width - beside - PARTS, height }), files: below({ width: beside, height }), part: beside } : null;
  let stack: CardPlan = { way: "stack", rows: rows({ width, height }), files: null, part: 0 };
  const left = height - Math.max(first * least + (first - 1) * ROWS, height * .52) - PARTS;
  if (left >= FINGER) {
    const plan = below({ width, height: left }), all = count.notices * (least + ROWS) - ROWS;
    let part = left;
    if (plan.photos === count.photos && plan.others === count.others) {
      // All files are there: their photos give way until every notification has its row, down to their least height.
      const low = Math.min(plan.height, PHOTO.height), high = between(low, plan.height - Math.max(0, used(plan) - (height - PARTS - all)) / Math.max(1, Math.ceil(plan.photos / plan.cols)), plan.height);
      part = Math.min(left, Math.max(FINGER, used(plan, high)));
      Object.assign(plan, { height: high, width: Math.min(plan.width, high * (plan.photos === 1 ? WIDE : .95)) });
    }
    stack = { way: "stack", rows: rows({ width, height: height - part - PARTS }), files: plan, part };
  }
  if (!side) return stack;
  const more = side.rows!.shown + files(side.files) - stack.rows!.shown - files(stack.files);
  return more > 0 || (more === 0 && width > height * 1.6) ? side : stack;
}

/* ---------------- nothing to show ---------------- */

/** What the card says without content; `button`: the words of the way there. */
export interface EmptyTexts { title: string; detail: string; hint?: string; button?: string }
export interface EmptyPlan {
  /** What stands there; the rest is read out and in the tooltip. */
  title: boolean; detail: boolean; hint: boolean;
  /** Size of the symbol above them, 0: none. */
  icon: number;
  /** The button beside the texts, and its symbol. */
  beside: boolean; sign: boolean;
  /** Letters of the title, the sentences and the button. */
  name: number; text: number; letters: number;
}
const GAP = 4, APART = 10, SIDE = 16, BUTTON = 14;
/** Lines a text takes in a width, a word never broken; infinitely many when a word is wider. */
export function linesOf(text: string, px: number, width: number, em: (text: string) => number): number {
  let lines = 1, used = 0;
  for (const word of text.split(" ")) {
    const wide = em(word) * px, space = used ? em(" ") * px : 0;
    if (wide > width) return Infinity;
    if (used + space + wide > width) { lines++; used = wide; } else used += space + wide;
  }
  return lines;
}
/** The most that fits, letters as large as they can be with it: first every sentence, then without the last one, then the title and
 * the button, at last the button alone. The texts themselves are measured, with the person's text size, so nothing is cut. */
export function emptyPlan({ width, height }: Size, says: EmptyTexts, scale: number, em: (text: string) => number): EmptyPlan {
  const least = Math.max(NAME, NAME * scale), most = Math.max(least, between(NAME, 10.5 + height * .042, 21) * scale), { button } = says;
  const texts = [says.title, says.detail, ...(says.hint ? [says.hint] : [])];
  const plan = (shown: number, name: number, more: Partial<EmptyPlan>): EmptyPlan => ({ title: shown > 0, detail: shown > 1, hint: shown > 2, icon: 0, beside: false, sign: false, name, text: Math.max(TEXT, name * .87), letters: Math.max(NAME, name * .98), ...more });
  /** Height of the first texts in a width. */
  const high = (shown: number, { name, text }: EmptyPlan, room: number) => texts.slice(0, shown).reduce((sum, words, i) => sum + linesOf(words, i ? text : name, i ? Math.min(room, text * 34) : room, em) * (i ? text * 1.36 : name * LINE) + (i ? GAP : 0), 0);
  /** Width of the button on one line, with its symbol or without. */
  const wide = (letters: number, sign: boolean) => em(button!) * letters + 2 * BUTTON + (sign ? letters * 1.15 + 8 : 0);
  const mark = between(22, height * .11, 46), icon = (all: number) => (all + mark + 2 * GAP <= height * .86 ? mark : 0);
  for (let shown = texts.length; shown > 0; shown--) for (const part of [1, .85, .7, 0]) {
    const one = plan(shown, Math.max(least, most * part), {});
    // Rather smaller letters than a title in three lines.
    if (part && linesOf(says.title, one.name, width, em) > 2) continue;
    if (!button) {
      const all = high(shown, one, width);
      if (all <= height) return { ...one, icon: icon(all) };
      continue;
    }
    const sign = wide(one.letters, true) <= width;
    let lines = sign ? 1 : linesOf(button, one.letters, width - 2 * BUTTON, em);
    if (lines > 2) lines = linesOf(button, one.letters = least, width - 2 * BUTTON, em);
    const all = high(shown, one, width) + APART + Math.max(FINGER, lines * one.letters * 1.15 + 10);
    if (all <= height) return { ...one, sign, icon: icon(all) };
    // On a flat card the button stands beside them.
    const room = width - wide(one.letters, true) - SIDE;
    if (height >= FINGER && room >= 90 * scale && high(shown, one, room) <= height) return { ...one, sign: true, beside: true };
  }
  const letters = Math.max(NAME, Math.min(most, least * 1.2));
  return plan(0, least, { letters: button && wide(letters, false) <= width ? letters : least, sign: !!button && wide(letters, true) <= width });
}
