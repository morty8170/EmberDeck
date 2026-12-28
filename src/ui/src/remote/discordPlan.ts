// The Discord card of a phone or tablet (DiscordCard.tsx draws it): where its head line, its people (or the favourites) and
// its three buttons go, and how large everything is. Pure, so tests can ask for every size. The places come from the card,
// not from how many are in the call or whether there is one: no button moves away from under a finger. Every card has a head
// line: it is the way into the Discord menu, in a call too.

import { halved } from "../widgets/direct/soloFace";

export interface Box { width: number; height: number }
/** "bar": all in one line; "side": the head line above, the people and the buttons beside each other (without people: the
 * buttons beside the head line); "top": the buttons beside the head line, the people below; "stack": one below the other. */
export interface DiscordPlan {
  form: "bar" | "side" | "top" | "stack";
  /** The margins above and below and at the sides, the space between two buttons and between the parts (px). */
  pad: number; side: number; gap: number; space: number;
  /** How far the buttons reach up under the head line (px, 0: they do not). That part of them is not drawn: on the lowest card a
   * finger's target and a whole line of letters are higher than the card, so they share the feet of the letters. */
  lap: number;
  /** One of the three buttons, null: this device may only look. */
  button: Box | null;
  /** The room for the channel and how many are there (`lines`: below each other or in one line), `font`: the channel's name. */
  head: Box & { lines: 1 | 2; font: number };
  /** What is left for the people or the favourites, null: too little for one of them. */
  main: Box | null;
}

/** A finger's target; the lowest button with a word below its symbol; the height of a line of text and of two lines, name and
 * smaller text (em of the name). */
export const FINGER = 44, WORDED = 48;
export const LINE = 1.25, TWO_LINES = 2.24;
/** The smallest text of a name (px), how far the words stay from the card's sides, and how wide the „›“ is behind the name of a
 * card that opens the menu (widgets/InfoCover.tsx). */
export const NAME_LEAST = 13, EDGE = 8, CUE = 14;
/** The height of a name and of a line below it, whose letters are never smaller than 12 px. */
const twoLines = (font: number) => Math.max(font * TWO_LINES, font * LINE + 13.9);
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

/** `buttons`: this device may control Discord. `title`: how wide the channel's name is, `word`: the longest word on a button, in
 * or outside a call (em). */
export function discordPlan({ width: w, height: h, scale }: Box & { scale: number }, buttons: boolean, title = 0, word = 0): DiscordPlan {
  // Room for something readable beside three buttons, whatever the height.
  const wide = w - 3 * FINGER >= 130;
  const small = Math.min(w, h), pad = between(4, Math.min(small * .05, (w - 3 * FINGER - 4) / 2), 16), side = wide || !buttons ? Math.max(pad, EDGE) : pad;
  const W = w - 2 * side, H = h - 2 * pad, gap = between(2, W * .014, 10), space = between(4, small * .045, 16);
  const wish = Math.max(NAME_LEAST, between(14, 12 + Math.min(w, h * 1.6) * .022, 22) * scale);
  const three = (width: number) => buttons ? 3 * width + 2 * gap + space : 0, cue = buttons ? CUE : 0;
  const plan = { pad, side, gap, space, lap: 0 }, button = (width: number, height: number) => buttons ? { width, height } : null;
  // The buttons are high enough for their words wherever these fit and no row of people goes for it (`left`: the people's
  // height), so the words do not come and go with the card's size.
  const worded = (width: number, high: number, left: (high: number) => number) =>
    high < WORDED && sayable(width, word) && left(WORDED) >= 0 && peopleRows(left(WORDED)) === peopleRows(left(high)) ? WORDED : high;

  if (buttons && !wide && h < 88) {
    // Three buttons as low as a finger allows, and above them all the rest is the head line's: a name in one line, where the
    // finger opens the menu. The margins give way first, down to nearly none on the lowest card; what is still
    // missing there (a small phone turned in a browser: 56 px) is the part of the buttons under the letters.
    const font = between(NAME_LEAST, (h - FINGER - 6) / LINE, wish), free = h - FINGER - font * LINE, edge = between(.4, free * .3, 4), apart = between(.2, free * .1, 3);
    const lap = Math.max(0, font * LINE + FINGER + 2 * edge + apart - h);
    const share = (W - 2 * gap) / 3, left = h - 2 * edge - apart + lap, high = sayable(share, word) && left - WORDED >= font * LINE ? WORDED : FINGER;
    return { form: "stack", pad: edge, side, gap, space: apart, lap, button: button(share, high), head: { width: w - 2 * EDGE, height: left - high, lines: 1, font }, main: null };
  }
  if (h < 88) {
    const font = Math.min(wish, H / TWO_LINES);
    // The people stand between the name and the buttons where at least three of them (or two and "+N") do. A long name gets
    // what whole places for people leave of theirs.
    const high = between(FINGER, H * .88, 60), slim = between(FINGER, W * .1, high), name = between(92, W * .24, 180);
    const rest = W - three(slim) - name - space, spare = title * NAME_LEAST > name - cue ? (rest + RING + APART) % (FINGER + APART) : 0;
    const main = rest >= 3 * FINGER ? { width: rest - spare, height: H } : null, each = main ? slim : between(FINGER, W * .15, high * 1.25);
    return { ...plan, form: "bar", button: button(each, high), head: { width: main ? name + spare : W - three(each), height: H, lines: 2, font }, main };
  }
  if (buttons && wide && h < 122) {
    const font = Math.min(wish, (H - FINGER - 3) / LINE), left = H - font * LINE - 3;
    const high = between(FINGER, H * .62, 60), low = Math.min(high, left), each = between(FINGER, W * .14, low * 1.25), rest = W - three(each) - space;
    // One person and "+N" say less than the channel in large letters.
    if (font >= NAME_LEAST && rest >= 3 * FINGER) return { ...plan, form: "side", button: button(each, low), head: { width: W, height: font * LINE, lines: 1, font }, main: { width: rest, height: left } };
    const large = between(FINGER, W * .17, high);
    return { ...plan, form: "side", button: button(large, high), head: { width: W - three(large) - space, height: H, lines: 2, font: Math.min(wish, H / TWO_LINES) }, main: null };
  }
  // (On a high card too narrow for the channel beside the buttons they are below the people.)
  if (buttons && wide && (w >= h * 1.8 || h < 290 && (h < 200 || W - three(FINGER) >= 120))) {
    // The name keeps nearly half of the line before the buttons grow.
    const each = between(FINGER, Math.min(W * .16, (W - Math.min(W * .46, 240) - 2 * gap - space) / 3), 88), left = (high: number) => H - high - space;
    const high = worded(each, between(FINGER, h * .25, Math.min(each, 64)), left), font = Math.min(wish, high / TWO_LINES);
    return { ...plan, form: "top", button: button(each, high), head: { width: W - three(each), height: high, lines: 2, font }, main: left(high) >= FINGER ? { width: W, height: left(high) } : null };
  }
  // Three parts share the height, so the margins and the letters come from it: a wider card never has less of it for the people.
  const edge = Math.min(pad, between(4, h * .036, 16)), apart = between(3, (h - 100) * .045, 16), wide3 = w - 2 * edge, high3 = h - 2 * edge, words = w - 2 * Math.max(edge, EDGE);
  const stack = { pad: edge, side: edge, gap, space: apart, lap: 0, form: "stack" as const }, share = (wide3 - 2 * gap) / 3, row = (high: number) => buttons ? high + apart : 0;
  const roomy = h >= 290, font = Math.min(wish, Math.max(NAME_LEAST, Math.max(14, h * .06) * scale), (high3 - row(FINGER)) / LINE);
  // A long name has two lines where there is room for them, from the people, never from the buttons.
  const long = roomy && title * Math.max(NAME_LEAST, font * .8) > words - cue ? font * LINE : 0, head = roomy ? twoLines(font) : font * LINE;
  const left = (high: number) => high3 - head - apart - row(high), high = worded(share, between(FINGER, h * .15, 64), left);
  if (left(high) - long >= FINGER) return { ...stack, button: button(Math.min(share, high * 1.9), high),
    head: { width: words, height: head + long, lines: roomy ? 2 : 1, font }, main: { width: wide3, height: left(high) - long } };
  // Too low for people: how many are there gets a line of its own where the buttons keep room for a word, they take the rest.
  const lines = high3 - twoLines(font) - (buttons ? apart + WORDED : 0) >= 0 ? 2 : 1, name = lines > 1 ? twoLines(font) : font * LINE, most = high3 - name - apart;
  const tall = worded(share, between(FINGER, Math.min(most, share * 1.06), 72), (high) => most - high);
  return { ...stack, button: button(Math.min(share, tall * 1.9), tall), head: { width: words, height: name, lines, font }, main: null };
}

/** How the people stand in their room: everybody, or as many as fit and "+N" in the last place. `cols`: how many beside each
 * other, `cell`: one person with the name below, `row`: the space between two rows (px). `names`: what each one's name says
 * (null: no names shown). */
export interface PeoplePlan { avatar: number; cols: number; cell: Box; row: number; font: number; shown: number; more: number; names: string[] | null }

/** The space between two people and for the green ring around one who speaks; the largest avatar; the smallest one with its
 * name below; a cell wide enough to read a name that ends in "…". */
export const APART = 2, RING = 6;
const LARGEST = 132, NAMED = 28, READABLE = 48;
/** The size of one of `n` places in a line, and how many of one size there are; a third of a px less than wanted is still enough. */
const place = (size: number, n: number) => (size - (n - 1) * APART) / n;
const places = (size: number, each: number) => Math.max(0, Math.floor((size + APART) / (each + APART)));
const SLACK = .3;
/** How many rows of people a height holds, without and with their names below them (to compare two heights; below a finger's
 * size there is no room for people at all). */
const peopleRows = (height: number) => height < FINGER ? "none" : `${places(height, FINGER - SLACK)} ${places(height, RING + NAMED + 12 * LINE + 3)}`;

/** A name for `room` px: whole, else without its last words (never ending in "of" or "von"); null when even its first word
 * is wider. */
function shorter(name: string, room: number, px: (text: string) => number): string | null {
  const words = name.trim().split(/\s+/);
  for (let n = words.length; n; n--) {
    if (n > 1 && n < words.length && !/^[\p{Lu}\p{N}]/u.test(words[n - 1])) continue;
    const text = words.slice(0, n).join(" ");
    if (px(text) <= room) return text;
  }
  return null;
}

/** Everybody where they fit, otherwise as many people as fit in places of a finger's size and "+N"; their names below them
 * where that takes none away (or only one of four: three with names say more than four without); then the largest avatars.
 * So a larger room never shows less. (The avatars stand at the room's edges, the space for their rings outside.) `least`:
 * the smallest place for a person (px), `em`: how wide a name is. */
export function peoplePlan({ width: room, height }: Box, scale: number, people: readonly string[], least: number, em: (text: string) => number): PeoplePlan {
  const count = people.length, width = room + RING;
  let best: PeoplePlan = { avatar: 0, cols: 1, cell: { width, height }, row: APART, font: 12, shown: 0, more: 0, names: null }, says = 0, looks = 0;
  const consider = (cols: number, rows: number, shown: number, floor: number) => {
    const w = place(width, cols), h = place(height, rows);
    if (shown < 1 || Math.min(w, h) < floor - SLACK) return;
    const bare = Math.min(w, h, LARGEST + RING) - RING, below = (size: number) => size * LINE + 3, above = (label: number) => Math.min(w, h - label, LARGEST + RING) - RING;
    // The letters go with the avatar above them, and step back where a first name then stays whole or the avatar large enough.
    const letters = (avatar: number) => between(12, (8 + avatar * .1) * scale, 20), whole = people.slice(0, shown).map((name) => (w - 2) / em(name.trim().split(/\s+/)[0]));
    const font = Math.min(letters(above(below(letters(bare)))), Math.max(12, (h - RING - NAMED - 3) / LINE), ...whole.filter((size) => size >= 12)), label = below(font), named = above(label);
    const names = people.slice(0, shown).map((name) => shorter(name, w - 2, (text) => em(text) * font - .01));
    const show = named >= NAMED && (w >= READABLE || names.every((name) => name !== null)), avatar = Math.floor(show ? named : bare);
    // Rows that are nearly full look calmer than one lonely avatar below eleven.
    const say = shown * (show ? 1.35 : 1), look = avatar * (1 - .12 * Math.max(0, cols * rows - count) / cols);
    if (say < says || say === says && look <= looks) return;
    const high = Math.min(h, Math.max(floor, avatar + RING + (show ? label : 0))), widest = show ? Math.max(...names.map((name, i) => em(name ?? people[i]) * font)) + 4 : 0;
    says = say; looks = look;
    // Few people stand together in the middle instead of far apart.
    best = { avatar, cols, cell: { width: Math.min(w, Math.max(floor, avatar * 1.3 + RING, widest)), height: high }, row: between(APART, (height - rows * high) / (rows + 1), 20),
      font, shown, more: count - shown, names: show ? names.map((name, i) => name ?? people[i]) : null };
  };
  for (let cols = 1; cols <= count; cols++) consider(cols, Math.ceil(count / cols), count, least);
  if (!best.shown) {
    // "+N" opens the list of all: its place is a finger's.
    const most = (size: number) => places(size, FINGER - SLACK);
    for (let rows = most(height); rows > 0; rows--) for (let cols = most(width); cols > 0; cols--) consider(cols, rows, Math.min(count, cols * rows) - 1, FINGER);
  }
  return best;
}

/** The largest letters with which a word of `widest` em stays inside a button (px), and whether they can be read. */
const wordFont = (width: number, widest: number) => (width - 8) / widest;
const sayable = (width: number, widest: number) => widest > 0 && wordFont(width, widest) >= 12;
/** The word below each button's symbol, one size for all three (px); null where one of them does not fit. `widest`: em. */
export function keyWord({ width, height }: Box, scale: number, widest: number): number | null {
  return height >= WORDED && sayable(width, widest) ? Math.min(Math.max(12, Math.min(12.5 * scale, height * .25, 16)), wordFont(width, widest)) : null;
}

/** A name for two lines of `room` em, ended with "…". */
function ended(name: string, room: number, em: (text: string) => number): string {
  const letters = [...name], cut = (n: number) => `${letters.slice(0, n).join("").trimEnd()}…`;
  let low = 1, high = letters.length;
  while (low < high) {
    const n = Math.ceil((low + high) / 2), text = cut(n);
    if (Math.min(em(text), halved(text, em)) <= room) low = n; else high = n - 1;
  }
  return cut(low);
}

/** What the head line says: the channel's name on one or two lines at `font` px, below it the first `note` that fits
 * whole, else (`count`) a symbol and how many are there; on a head of one line only that, at its end. `logo`: the size of
 * the picture in front (px, 0: none). */
export interface HeadText { name: string; font: number; rows: 1 | 2; note: string | null; small: number; count: boolean; logo: number }

/** `names`: wordings of the name, the longest first; the last one may end in "…". `count`: the width of the symbol and the
 * number (em), 0: none. `alone`: no people are shown, so the count never gives way to a long name. `cue`: what stands behind
 * the name (px, the „›“); the line below has the whole width. */
export function headText({ width, height, lines, font }: DiscordPlan["head"], { names, notes, count, alone, cue = 0 }:
  { names: readonly string[]; notes: readonly string[]; count: number; alone: boolean; cue?: number }, em: (text: string, light?: boolean) => number): HeadText {
  const says = (room: number, logo: number): HeadText & { whole: boolean } => {
    const least = Math.max(NAME_LEAST, font * .8), end = (size: number) => (count + .7) * Math.max(12, size * .8);
    const text = (name: string, size: number, rows: 1 | 2, whole: boolean) => {
      const most = Math.max(12, size * .8), below = lines > 1 && height - rows * size * LINE >= most * 1.15;
      const fits = (letters: number) => notes.find((each) => em(each, true) * letters <= room);
      const note = below ? fits(most) ?? fits(12) ?? null : null, small = note ? Math.min(most, room / em(note, true)) : most;
      const beside = lines === 1 && (alone || em(name) * size + cue + end(size) <= room);
      return { name, font: size, rows, note, small, count: count > 0 && !note && (below || beside), logo, whole };
    };
    const own = room - cue, line = lines === 1 && alone && count ? own - end(font) : own;
    for (const name of names) if (line / em(name) >= least) return text(name, Math.min(font, line / em(name)), 1, true);
    // Small letters say more of a long name: whole on two lines or on one, whichever has the larger ones, else with "…".
    const name = names[names.length - 1], high = lines > 1 ? height / (2 * LINE) : 0, one = line / em(name), two = Math.min(font, high, own / halved(name, em));
    if (Math.max(one, two) >= NAME_LEAST) return two > one ? text(name, two, 2, true) : text(name, one, 1, true);
    const size = Math.max(NAME_LEAST, font * .65);
    if (high < NAME_LEAST) return text(name, size, 1, false);
    // (One endless word stays on one line, the second is the note's.)
    const small = Math.min(high, size), part = ended(name, (own - .5) / small, em);
    return text(part, small, em(part) * small < own ? 1 : 2, false);
  };
  const plain = says(width, 0), logo = lines > 1 ? Math.min(height, font * 2.1, 44) : font * 1.2;
  // The picture is there where it takes nothing from the words.
  const dressed = says(width - logo * 1.3, logo);
  return width >= 190 && dressed.whole && dressed.font >= plain.font && dressed.rows === plain.rows && dressed.note === plain.note ? dressed : plain;
}