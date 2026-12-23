// How the calendar's card on a phone or tablet is divided: the next appointment as large as its words allow, the further
// ones in a list below it or, on a wide card, beside it – first as many of them as the card holds, then larger: room for
// the day's leaf at the next one and, on a tablet's large card, all of it. Pure geometry in CSS px at text size 1;
// CalendarDirect.tsx measures the card and its letters and draws, direct/FitList.tsx fills the list with whole entries.
import type { CardSize } from "./direct/controlStyle";

/** The width of a text in em, in letters of a weight (QUIET without one). */
export type LetterEm = (text: string, weight?: number) => number;
/** The next one's title and every time, a further one's title, the lines around them (calendarDirect.css, direct/fitList.css). */
export const BOLD = 650, TITLED = 620, QUIET = 400;
/** The same words are asked for at every size that is tried: each is measured once. */
function remembered(em: LetterEm): LetterEm {
  const weights = new Map<number, Map<string, number>>();
  return (text, weight = QUIET) => {
    const known = weights.get(weight) ?? new Map<string, number>(), found = known.get(text);
    if (found !== undefined) return found;
    const width = em(text, weight);
    weights.set(weight, known.set(text, width));
    return width;
  };
}

const clamp = (least: number, value: number, most: number) => Math.min(Math.max(least, value), most);

// ---- The next appointment ----

/** Line heights, and what the title keeps below its last line for letters that reach under it (calendarDirect.css has the same). */
const WHEN_LINE = 1.3, TITLE_LINE = 1.2, TITLE_FOOT = .08, PLACE_LINE = 1.3;
/** The smallest letters of a title and of the lines around it, the largest title, its share of the room's width and height. */
const TITLE = 13, SMALL = 12, LARGEST = 44, ACROSS = .16, HIGH = .27;
/** The day's leaf: its least and greatest side, the side from which it always stands above the words, the room between it
 * and them, the width from which it may stand before them. */
const LEAF = 56, LARGE_LEAF = 120, TALL_LEAF = 90, AIR = 12, BEFORE = 260;

/** The lines that words of these widths take, with `space` between them, in a line of `width` (all in em); Infinity when a
 * word is wider than the line. */
function linesFor(words: readonly number[], space: number, width: number): number {
  let lines = 1, used = 0;
  for (const need of words) {
    if (need > width) return Infinity;
    if (used && used + space + need > width) { lines++; used = need; } else used += (used ? space : 0) + need;
  }
  return lines;
}
/** The lines a text takes in letters of `size` px, broken at its spaces. */
export const linesOf = (text: string, size: number, width: number, em: LetterEm, weight = BOLD) =>
  linesFor(text.split(/\s+/).map((word) => em(word, weight)), em(" ", weight), width / size);

/** A text for lines of a width: the end of a word that is wider than one gives way to "…", no word is broken in two. */
export function wordsCut(text: string, size: number, width: number, em: LetterEm, weight = BOLD): string {
  return text.split(/\s+/).map((word) => {
    if (em(word, weight) * size <= width) return word;
    const letters = [...word.replace(/…$/, "")];
    while (letters.length > 1 && em(`${letters.join("")}…`, weight) * size > width) letters.pop();
    return `${letters.join("")}…`;
  }).join(" ");
}
/** The first words of a text that stand in so many lines, "…" after the last of them: never in the middle of a word. */
function wordsFor(text: string, lines: number, size: number, width: number, em: LetterEm): string {
  const words = text.split(" ");
  let shown = text;
  for (let count = words.length - 1; count > 0 && linesOf(shown, size, width, em) > lines; count--) shown = `${words.slice(0, count).join(" ").replace(/…$/, "")}…`;
  return wordsCut(shown, size, width, em);
}

/** What is said about the next appointment: when and where in several wordings, the longest first. `mark`: the width of a
 * sign before its time (em). */
export interface NextWords { when: readonly string[]; title: string; where: readonly string[]; mark?: number }
/** `cut`: even the shortest wording is longer than the room, it ends in "…". */
export interface Line { text: string; size: number; lines: number; cut?: boolean }
/** `cut`: a word of the title is too long for its line, or its last lines have no room; without it all of the title shows.
 * `leaf`: the side of the day's leaf (0: none) and where it stands. */
export interface NextFace { when: Line; title: { text: string; size: number; lines: number; cut?: "word" | "lines" }; where: Line | null; height: number; leaf: number; side: "top" | "start" }

/** The longest wording that fits in letters of `most` px or little less; the shortest one in letters down to the least. `wide`:
 * the width of each (em). */
function wording(options: readonly string[], wide: readonly number[], width: number, most: number): Line {
  const least = Math.max(SMALL, most * .85), found = wide.findIndex((em) => em * least <= width), i = found < 0 ? options.length - 1 : found;
  const size = clamp(SMALL, width / wide[i], most);
  return { text: options[i], size, lines: 1, cut: wide[i] * size > width + .01 };
}

/** The words of the next appointment in their room: the title as large as it stays whole in a few lines, its time above
 * and its place below it in proportion, in two lines where one would cut it. Where the room is too low the letters get
 * smaller, then the place has one line, then none, then the title ends after its last whole line: it always has one, a
 * time alone says nothing. A word too long for its line in the smallest letters ends in "…". `corner`: the width "+N" takes
 * at the end of the first line. */
function wordsIn(room: CardSize, words: NextWords, em: LetterEm, corner: number): NextFace {
  const text = wordsCut(words.title, TITLE, room.width - 1, em), cut = text === words.title.split(/\s+/).join(" ") ? undefined : "word" as const;
  const title = text.split(" ").map((word) => em(word, BOLD)), space = em(" ", BOLD);
  const whens = words.when.map((said) => em(said, BOLD) + (words.mark ?? 0)), wheres = words.where.map((said) => em(said));
  const face = (size: number, place: number): NextFace => {
    const when = wording(words.when, whens, room.width - corner, clamp(13, size * .7, 24));
    const line = place && words.where.length ? wording(words.where, wheres, room.width, clamp(SMALL, size * .62, 20)) : null;
    const where = line?.cut && place > 1 && linesOf(line.text, line.size, room.width, em, QUIET) <= 2 ? { ...line, lines: 2, cut: false } : line;
    const lines = linesFor(title, space, room.width / size);
    return { when, title: { text, size, lines, cut }, where, leaf: 0, side: "top", height: when.size * WHEN_LINE + (lines * TITLE_LINE + TITLE_FOOT) * size + (where ? where.lines * where.size * PLACE_LINE : 0) };
  };
  // A narrow column reads well in more lines than a wide one, and a high card fills better with one more.
  const most = clamp(16, Math.min(room.width * ACROSS, room.height * HIGH), LARGEST), few = room.width < 180 ? 5 : room.width < 260 || room.height > room.width * 1.5 ? 4 : 3;
  for (const place of [2, 1, 0]) for (let size = most; size >= TITLE; size = size > TITLE ? Math.max(TITLE, size - .5) : 0) {
    const found = face(size, place);
    if ((found.title.lines <= few || size < 15) && found.height <= room.height) return found;
  }
  const { when } = face(TITLE, 0), high = room.height - when.size * WHEN_LINE, lines = Math.max(1, Math.floor((high / TITLE - TITLE_FOOT) / TITLE_LINE));
  const size = clamp(TITLE, Math.min(high / (lines * TITLE_LINE + TITLE_FOOT), ...title.map((word) => room.width / word)), 15);
  return { when, title: { text: wordsFor(text, lines, size, room.width, em), size, lines, cut: "lines" }, where: null, leaf: 0, side: "top", height: when.size * WHEN_LINE + (lines * TITLE_LINE + TITLE_FOOT) * size };
}

/** The next appointment in its room (above). Room its words leave goes to the day's leaf: above them, or before them where
 * the room is low and wide and the letters stay as large; then to more of its place, in two lines. */
export function nextFace(room: CardSize, words: NextWords, em: LetterEm, corner = 0): NextFace {
  let face = wordsIn(room, words, em, corner), { width } = room;
  const before = Math.min(room.height, LARGE_LEAF), above = Math.min(room.height - face.height - AIR, room.width * .6, LARGE_LEAF);
  const beside = above < TALL_LEAF && before >= LEAF && width >= BEFORE && width > room.height * 1.2 ? wordsIn({ width: width - before - AIR, height: room.height }, words, em, corner) : null;
  if (beside && !beside.title.cut && beside.title.size >= face.title.size * .9 && !beside.where === !face.where) {
    face = { ...beside, leaf: clamp(LEAF, beside.height, before), side: "start" };
    width -= before + AIR;
  } else if (above >= LEAF) face = { ...face, leaf: above, height: face.height + above + AIR };
  const { where } = face, more = where && words.where.find((text) => linesOf(text, where.size, width, em, QUIET) <= 2);
  if (where?.lines === 1 && more && (where.cut || more !== where.text) && face.height + where.size * PLACE_LINE <= room.height)
    face = { ...face, where: { text: more, size: where.size, lines: 2, cut: false }, height: face.height + where.size * PLACE_LINE };
  return face;
}

// ---- The further ones ----

/** A further appointment has its time in front of it from this width on, else below its title; the narrowest one in several
 * columns; between the rows (FitList.tsx has the same) and between the next one and the list; a row's greatest height. */
export const TIME_IN_FRONT = 280, COLUMN = 170, GAP = 6, APART = 12, ROW = 92;
/** The lowest next one above one further row and above several (less where its letters need less), the narrowest part
 * beside another, the line about an outage, "+N" with its gap and the width from which it stands beside an entry
 * (FitList.tsx has the same), and what the browser rounds. */
const FIRST = 50, LEAD = 60, NARROW = 132, STATUS = 18, SLACK = 1;
export const CHIP = 54, BESIDE = 160;
/** A card larger than a phone's screen is wide, how far everything grows on it, and a title clearly larger than a row's. */
const PHONE = 320, LARGE = 1.6, CLEAR = 22;

/** The room a further one's title has in a row of `width` px. `time`: the column with the times (em of its 14 px), where it
 * stands in `front`; `zoom`: how much larger all of it is drawn, but not the row's margins. */
export const titleRoom = (width: number, time: number, zoom = 1, front = width >= TIME_IN_FRONT) => width - 2 * clamp(8 / zoom, width * .055, 14 / zoom) - (front ? (time + .7) * 14 : 0);
/** A row's least height: its title in one line, in up to `lines` where it needs them. Where a word is longer than its line the
 * letters of the list get a little smaller (direct/FitList.tsx). */
export const rowNeed = (width: number, title: string, em: LetterEm, time: number, zoom = 1, lines = 2) => ROW_REST + ROW_LINE * Math.min(lines, rowTitle(width, title, em, time, zoom));
/** A line of a row's title, and what the row has besides it: its last line and its margins. */
const ROW_LINE = 18, ROW_REST = 26;
/** The lines a further one's title needs in a row of a width. */
function rowTitle(width: number, title: string, em: LetterEm, time: number, zoom: number): number {
  const room = titleRoom(width, time, zoom), at = (size: number, text = title) => linesOf(text, size, room, em, TITLED), normal = at(14);
  return normal < Infinity ? normal : at(13, wordsCut(title, 13, room, em, TITLED));
}

/** `one`: only the next appointment ("+N" says how many follow). `below`, `beside`: with the further ones. `next`: the room
 * the next one takes; the list has at most `cols` columns and is at most `most` px high, a title in it takes up to `lines`;
 * `whole`: none of them needs more. */
interface Division { form: "one" | "below" | "beside"; next: CardSize; cols: number; most: number; shown: number; lines: number; whole: boolean }
/** `zoom`: all of it is drawn so many times larger than at text size 1, its lengths count that much. */
export interface AgendaPlan extends Division { zoom: number }
interface Asks { titled?: boolean; status?: boolean; time?: number }

/** `rest`: the titles of the further ones. `titled`: the card shows its title line, which has room for "+N". `status`: a
 * line about an outage stands under them. `time`: the column with the times (em). `text`: the person's text size. */
export function agendaPlan(card: CardSize, words: NextWords, rest: readonly string[], letters: LetterEm, { text = 1, ...asks }: Asks & { text?: number } = {}): AgendaPlan {
  const em = remembered(letters);
  const at = (zoom: number): AgendaPlan => ({ ...divide({ width: card.width / zoom, height: card.height / zoom }, words, rest, em, asks, zoom), zoom });
  const title = ({ next }: AgendaPlan) => nextFace(next, words, em).title;
  let calm = at(text);
  // Letters larger than normal give way a little where that shows a further appointment at all, or twice as many, or all of
  // the next one's title, or of those in the list.
  if (text > 1) for (const less of [.94, .88]) {
    const smaller = at(Math.max(1, text * less)), cut = title(smaller).cut;
    if (smaller.shown > calm.shown ? smaller.shown >= 2 * calm.shown : smaller.shown === calm.shown && !cut && (title(calm).cut || (smaller.whole && !calm.whole))) calm = smaller;
  }
  // On a large card all of it gets larger, as far as that hides no appointment and the next one stays clearly the largest.
  const least = Math.min(title(calm).size, CLEAR);
  for (let more = Math.min(LARGE, Math.min(card.width, card.height) / text / PHONE); more > 1; more -= .1) {
    const larger = at(text * more), { size, cut } = title(larger);
    if (larger.shown >= calm.shown && size >= least && (!cut || title(calm).cut) && (larger.whole || !calm.whole)) return larger;
  }
  return calm;
}

function divide(card: CardSize, words: NextWords, rest: readonly string[], em: LetterEm, { titled = true, status = false, time = 3 }: Asks, zoom: number): Division {
  const { width } = card, low = status ? STATUS : 0, height = card.height - low;
  let best: Division = { form: "one", next: { width, height }, cols: 1, most: 0, shown: 0, lines: 2, whole: true };
  if (!rest.length || !(width > 0) || !(height > 0)) return best;
  /** How well the next one reads: its size (more than clearly larger than the rows says little), its place, nothing cut. */
  const reads = ({ title, where }: NextFace) => Math.log(Math.min(title.size, 24) / 15) + .35 * Math.log(Math.max(title.size, 24) / 24) + (where ? .35 : 0) - (title.cut === "lines" ? 1 : title.cut ? .6 : 0);
  /** One more entry counts less the more there are; none left counts by itself, and so does an empty part of the card. */
  const worth = (shown: number, face: NextFace, empty: number) =>
    2.8 * (1 - Math.exp(-shown / 2)) + .1 * shown + (shown === rest.length ? .5 : 0) + reads(face) - 1.2 * Math.max(0, empty - .12);
  const known = new Map<number, number[]>();
  /** The lines that the title `i` needs in rows of `w` px. */
  const linesIn = (w: number, i: number) => {
    const all = known.get(w) ?? [];
    known.set(w, all);
    return all[i] ??= rowTitle(w, rest[i], em, time, zoom);
  };
  /** The height the first one, two, three … rows of a list need, its titles in up to `lines` lines, and the most they take. */
  const needs = (cols: number, w: number, lines = 2) => {
    const sums: number[] = [];
    for (let i = 0; i < rest.length && (sums.at(-1) ?? 0) < height; i += cols)
      sums.push((sums.at(-1) ?? -GAP) + GAP + ROW_REST + ROW_LINE * Math.min(lines, Math.max(...rest.slice(i, i + cols).map((_, n) => linesIn(w, i + n)))));
    return sums;
  };
  const tallest = (rows: number) => rows * (ROW + GAP) - GAP;
  /** The entries that `rows` rows show: without a title line "+N" takes some of an only row's width, or a place. */
  const held = (cols: number, rows: number, w: number) => {
    const places = cols * rows;
    if (places >= rest.length) return rest.length;
    if (titled || places === 1) return places;
    return rows === 1 ? (w - CHIP / cols < COLUMN ? 0 : places) : places - (w < BESIDE ? 1 : 0);
  };
  const alone = nextFace(card, words, em, titled ? 0 : BADGE);
  let value = worth(0, alone, 1 - alone.height / height);
  /** `w`: the rows' width; very long rows and ones without room for the time in front read less well. */
  const consider = (plan: Omit<Division, "lines" | "whole">, face: NextFace, empty: number, w: number, rows: number) => {
    const found = worth(plan.shown, face, empty) - (w < TIME_IN_FRONT ? .15 : .8 * Math.max(0, Math.log(w / 560))) + (plan.form === "beside" && width > height * 1.5 ? .2 : 0);
    if (!plan.shown || found <= value) return;
    value = found;
    // What the rows have beyond their least height is first for a third line of their titles.
    const room = plan.form === "below" ? height - APART - plan.next.height - SLACK : height, lines = needs(plan.cols, w, 3)[rows - 1] <= room ? 3 : 2;
    best = { ...plan, most: plan.most + low, lines, whole: rest.slice(0, plan.shown).every((_, i) => linesIn(w, i) <= lines) };
  };

  // Below: with every row the next one gets less; past what its largest letters need the rows grow, then there is room for
  // the leaf, then the group stands in the middle.
  const largest = wordsIn({ width, height: Math.min(400, height * .5) }, words, em, 0), enough = Math.max(largest.height * 1.15, largest.title.size / HIGH);
  for (let cols = 1; cols <= 3; cols++) {
    const w = (width + GAP) / cols - GAP;
    if (cols > 1 && w < COLUMN) break;
    for (const [i, need] of needs(cols, w).entries()) {
      const rows = i + 1, shown = held(cols, rows, w), most = tallest(rows);
      let size = Math.min(enough, height - APART - need - SLACK);
      const face = wordsIn({ width, height: size }, words, em, 0);
      if (size < Math.min(i ? LEAD : FIRST, largest.height) || face.title.cut === "lines" || (words.where.length && !face.where)) break;
      const spare = height - APART - most - size;
      if (spare >= LEAF + AIR) size += Math.min(spare, LARGE_LEAF + AIR);
      consider({ form: "below", next: { width, height: size }, cols, most, shown }, face, 1 - (size + APART + Math.min(most, height - APART - size)) / height, w, rows);
    }
  }
  // Beside: the next one as wide as it reads well, the list as wide as its rows like it (on a very wide one in columns).
  for (const share of [.28, .36, .42, .5]) {
    const size = share === .5 ? (width - APART) / 2 : Math.min(420, Math.max(width * share, NARROW)), list = width - APART - size;
    if (Math.min(size, list) < NARROW) continue;
    const next = { width: size, height }, face = nextFace(next, words, em);
    for (let cols = 1; cols <= 3; cols++) {
      const w = (list + GAP) / cols - GAP;
      if (cols > 1 && w < COLUMN) break;
      const rows = needs(cols, w).filter((need) => need <= height).length, most = tallest(rows);
      if (rows) consider({ form: "beside", next, cols, most, shown: held(cols, rows, w) }, face, 1 - (Math.min(1, most / height) * .65 + Math.min(1, face.height / height) * .35), w, rows);
    }
  }
  return best;
}

/** The width of "+N" at the end of the next appointment's first line. */
export const BADGE = 34;
