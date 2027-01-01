// How the mixer and the audio devices use a card's size on a phone or tablet (MixerDirect.tsx and AudioDevicesDirect.tsx draw it).
// Pure: `em` says how wide a text is. The cards measure it in the device's own font (direct/cardRoom.ts textEm); without
// it the letters' mean widths do (evenRow.ts), so tests can ask for every size. The volume card: fader/volumeForm.ts.
import { nameWidth } from "../evenRow";
import { COLUMN_LEAST, columnMost } from "../mixer";
import type { LevelAxis } from "./fader/useLevel";

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

/** The width of a text in em, in the tiles' letters. */
export type Measure = (text: string) => number;
/** A card's room for tiles (px) and its text size; `titled`: the card shows its title line, where "+N" costs no place. */
export interface TileRoom { width: number; height: number; scale: number; titled: boolean; em?: Measure }
/** `buttons`: every channel has a mute button of its own – where that changes nothing else, or always, as "asked" for. */
export interface MixRoom extends TileRoom { buttons: boolean | "asked" }
/** Sizes in px, the same for every tile of a card: the name's letters and its lines, the symbol (0: no room for one), left
 * and right of the content and between its parts. `cut`: names that do not fit whole even so. */
interface Face { name: number; lines: number; cut: number; symbol: number; side: number; space: number }
/** Every channel is a fader (fader/Fader.tsx): upright (`axis` "y") with symbol and name at its foot, or lying ("x") with both at
 * its beginning. `gap`: between the channels and around them; `capped`: they are not
 * wider than on the PC (mixer.ts columnMost), what is left stays free before the microphone. `more`: where "+N" stands – in the title
 * line, beside the channels, in a place of its own, or with one channel only on its surface, in the "corner" or "after" the rest. */
export interface MixShape {
  axis: LevelAxis; buttons: boolean; gap: number; cols: number; rows: number; capped: boolean; shown: number; hidden: number; more?: "title" | "beside" | "cell" | "corner" | "after";
  /** The letters of the names (0: no room for them), how many lines they may have, how many do not fit whole, and the symbol. */
  name: number; lines: number; cut: number; symbol: number;
}

/** A finger, the smallest letters and the smallest symbol (an app's letter in it has 12 px). */
const FINGER = 44, LETTERS = 12, SIGN = 18;
/** Lower than that an upright channel has symbol and name beside each other (fader.css). */
const FLAT = 58;
/** One of several lies as soon as it is longer than high (rows below each other), one beside others only where it is clearly longer. */
const axisOf = (w: number, h: number, cols: number): LevelAxis => (w >= 130 && w >= (cols > 1 ? 1.5 : 1.1) * h ? "x" : "y");
/** How far a tile's proportions (width : height) are from the ones that suit it. */
const off = (low: number, shape: number, high: number) => Math.abs(Math.log(shape / between(low, shape, high)));
/** Between a card's tiles and around them (px): what suits its size, or as little as on the smallest card – so a larger one
 * always has room for what a smaller one shows. */
const gapsOf = ({ width, height }: TileRoom) => [...new Set([Math.round(between(NARROW, Math.min(width, height) * .03, 8)), NARROW])];
const NARROW = 3;
/** How much wider a tile is for large letters (a little larger than usual ones, and a small card's, fit as they are). */
const larger = (scale: number) => (scale > 1.2 ? 1.1 : 1);
/** (evenRow.ts leaves room for any font; these names are drawn a little closer.) */
const mean: Measure = (text) => nameWidth(text, 1) * .955;
/** What never breaks: a word, also up to its hyphen or a place of mixer.ts loose. */
export const parts = (name: string): string[] => name.match(/[^\s\u200b-]*-+|[^\s\u200b-]+/g) ?? [name];
/** A name as its parts: each one's width and the space after it (em). */
type Name = readonly (readonly [wide: number, space: number])[];
const nameOf = (name: string, em: Measure = mean): Name => parts(name).map((part) => [em(part), part.endsWith("-") || !/\s/.test(name) ? 0 : .28]);
/** Lines a name takes in `room` em. */
function linesOf(name: Name, room: number): number {
  let lines = 1, used = 0;
  for (const [wide, space] of name) {
    if (used && used + wide > room) { lines++; used = 0; }
    used += wide + space;
  }
  return lines;
}
/** The largest letters up to `want` px with which every name fits `wide` px and `lines` lines. */
function fitNames(names: readonly Name[], wide: number, want: number, lines: number): Pick<Face, "name" | "lines" | "cut"> {
  const longest = Math.max(...names.flatMap((n) => n.map(([part]) => part)));
  let name = Math.max(LETTERS, Math.min(want, wide / longest));
  const most = () => Math.max(...names.map((n) => linesOf(n, wide / name)));
  while (name > LETTERS && most() > lines) name = Math.max(LETTERS, name - .5);
  return { name, lines: Math.min(lines, most()), cut: names.filter((n) => linesOf(n, wide / name) > lines || n.some(([part]) => part * name > wide + .5)).length };
}

/** What an upright channel of `w` × `h` px says; its parts have the sizes fader.css gives them. `share`: its part of the card, which the
 * letters suit also where the channel does not take all of it. */
function uprightFace(w: number, h: number, names: readonly Name[], scale: number, buttons: boolean, share = w): Pick<MixShape, "name" | "lines" | "cut" | "symbol"> {
  const high = h - (buttons ? FINGER + 6 : 0), symbol = between(SIGN, Math.min(8 + .13 * high, .42 * w), 40), want = between(13, 10.5 + .025 * Math.min(share, h), 20) * scale;
  // Lower than a finger is wide: beside each other, on a narrow one the symbol alone.
  if (high < FLAT && w >= 96) return { ...fitNames(names, w - symbol - 18, want, 1), symbol };
  if (high < 46) return { name: 0, lines: 1, cut: 0, symbol };
  const left = high - between(4, .065 * high, 12) - between(1, .035 * high, 9) - symbol - 2;
  // Two or three lines come before small letters, and those before a name that is cut.
  let best: Pick<Face, "name" | "lines" | "cut"> | null = null, least = Infinity;
  for (const [lines, letters] of [[1, want], [2, want], [3, want], [1, LETTERS], [2, LETTERS], [3, LETTERS]]) {
    if (lines * 1.2 * letters > left && lines > 1) continue;
    const text = fitNames(names, w - 8, Math.min(letters, left / 1.2 / lines), lines), cost = 100 * text.cut + 8 * Math.max(0, Math.log(want / text.name) - .12) + (lines - 1);
    if (cost < least) { least = cost; best = text; }
  }
  return { ...best!, symbol };
}
/** And a lying one. */
function lyingFace(w: number, h: number, names: readonly Name[], scale: number, buttons: boolean): Pick<MixShape, "name" | "lines" | "cut" | "symbol"> {
  const want = Math.min(between(13, 9.5 + .085 * h, 24) * scale, (h - 4) / 1.2), rows = h - 6 >= 2 * LETTERS * 1.2 ? 2 : 1;
  let best: Pick<MixShape, "name" | "lines" | "cut" | "symbol"> | null = null, least = Infinity;
  for (const [i, symbol] of [between(SIGN, 8 + .26 * h, 40), SIGN].entries()) {
    const wide = w - 2 * between(8, .04 * w, 18) - symbol - between(6, .03 * w, 14) - (buttons ? FINGER + 6 : 0), one = fitNames(names, wide, want, 1);
    const text = one.cut || one.name < 13 * Math.min(scale, 1.2) ? fitNames(names, wide, Math.min(want, (h - 6) / 2.4), rows) : one, cost = 100 * text.cut + 4 * Math.max(0, Math.log(want / text.name) - .1) + .5 * i;
    if (cost < least) { least = cost; best = { ...text, symbol }; }
  }
  return best!;
}

/** Columns and rows for the channels `names` (the first ones stay longest): as many whole ones as the card holds, upright beside
 * each other wherever they fit, lying one below the other on a high card, and "+N" for the rest. */
export function mixerShape(names: readonly string[], room: MixRoom): MixShape {
  const plain = room.buttons !== "asked" && shapeOf(names, room, false), full = !!room.buttons && shapeOf(names, room, true);
  return !plain || (full && full.axis === plain.axis && full.hidden <= plain.hidden && full.cut <= plain.cut) ? full as MixShape : plain;
}
function shapeOf(names: readonly string[], room: MixRoom, buttons: boolean): MixShape {
  const { scale, titled } = room, count = names.length, text = larger(scale), broadest = columnMost(scale), all = names.map((name) => nameOf(name, room.em));
  const wide = room.width >= 1.4 * room.height, tall = room.height > 1.1 * room.width, letters = between(13, 10 + .02 * Math.min(room.width, room.height), 18);
  let best: MixShape | null = null, least = Infinity;
  if (count > 1 && !titled && !buttons && room.width > 0 && room.height > 0) {
    // One channel alone, the whole card its surface, where two or more have no room for their names; "+N" is a round button on it.
    const axis = axisOf(room.width, room.height, 2), corner = axis === "y" && room.height >= FINGER + 44, w = room.width - (corner ? 0 : FINGER), face = (axis === "y" ? uprightFace : lyingFace)(w, room.height, [all[0]], scale, false);
    least = 10 * (count - 1) + 70;
    best = { axis, buttons, gap: 0, cols: 1, rows: 1, capped: false, shown: 1, hidden: count - 1, more: corner ? "corner" : "after", ...face, ...(face.cut && { name: 0, cut: 0 }) };
  }
  for (const [tighter, gap] of gapsOf(room).entries()) for (let cols = 1; cols <= count; cols++) {
    const width = room.width - 2 * gap, height = room.height - 2 * gap, whole = (width + gap) / cols - gap, low = buttons ? (whole >= 168 ? 50 : 112) : whole >= 130 ? FINGER : 62;
    // One row alone may be lower: then it is as high as the card.
    const most = Math.max(1, Math.floor((height + gap) / (low + gap) + .01)), places = cols * most, over = count > places;
    const more = !over ? undefined : titled ? "title" : most === 1 ? "beside" : "cell";
    const shown = over ? (more === "cell" ? places - 1 : places) : count, rows = over ? most : Math.ceil(count / cols);
    const w = (width - (more === "beside" ? FINGER + gap : 0) + gap) / cols - gap, h = (height + gap) / rows - gap, axis = rows > 1 || cols > 1 ? axisOf(w, h, cols) : axisOf(w, h, 2), x = axis === "x";
    if (cols > 1 && w < COLUMN_LEAST * text) break;
    if (shown < (best && more ? 2 : 1) || w <= 0 || h <= 0 || (buttons && (x ? w < 168 : h < 100))) continue;
    // (A flat one has its name beside the symbol and needs the width.)
    const capped = !x && rows === 1 && w > broadest && h >= FLAT, face = x ? lyingFace(w, h, all.slice(0, shown), scale, buttons) : uprightFace(capped ? broadest : w, h, all.slice(0, shown), scale, buttons, w);
    // Rather a few more channels behind "+N" than a name cut off, and rather an empty place before the microphone than a channel
    // less; then one row or one column before several, and shapes that suit a level less. Lying ones are for high cards.
    const cost = 10 * (count - shown) + 65 * face.cut + (face.name ? Math.max(0, Math.log(letters * scale / face.name)) : 8) + .5 * tighter + (over ? 0 : 9 * (cols * rows - count) / cols) + (x ? off(2.2, w / h, 8) : 2 * off(.2, w / h, 1.3))
      + (cols > 1 && rows > 1 ? 1.6 : 0) + (wide && rows > 1 ? .6 : tall && cols > 1 ? .4 : 0) + (x && !tall ? .9 : 0);
    if (cost < least) { least = cost; best = { axis, buttons, gap, cols, rows, capped, shown, hidden: count - shown, more, ...face }; }
  }
  // Not laid out yet: every channel below the other, so the first frame is never empty.
  return best ?? { axis: "x", buttons, gap: NARROW, cols: 1, rows: count, capped: false, shown: count, hidden: 0, name: 14, lines: 1, symbol: 20, cut: 0 };
}

/** What a device's tile says: its name and, where all of them fit whole, the hardware it belongs to. */
export interface DeviceText { name: string; detail?: string | null }
/** The same measured: the name's parts and the detail's width (em). */
interface Tile { name: Name; detail: number }
/** `check`: the mark of the active one (0: no room, its colour says it), `small`: the letters of the line under the name (0: no
 * room), `detail`: that line holds the hardware's names. */
interface DeviceFace extends Face { check: number; small: number; detail: boolean }
/** Tiles of one size (`tile`: their height in px) for the outputs, `shown` of them in `cols` columns, and for the microphones
 * "below" or "beside" them, both groups under a heading then; without `inputs` there is no room for them. `hidden`: all that
 * is not on the card, microphones too; without a title line that always has its "+N": in the last place, beside all tiles, or
 * on the "card" when there is room for one tile only. */
export interface DeviceShape extends DeviceFace {
  look: "row" | "stack"; gap: number; cols: number; tile: number; shown: number; hidden: number; more?: "title" | "beside" | "cell" | "card"; inputs?: "below" | "beside"; inCols: number;
}
/** A group's heading with the gap under it (px at text size 1), up to this text size. */
export const HEADING = 26, HEADING_TEXT = 1.3;
/** The longest heading ("Microphone") in the smallest letters: no group beside the other one is narrower. */
const HEADED = 68;
/** The smallest check mark, and the space from the tile's edge to it and on to the symbol. */
const MARK = 14, APART = 7;

/** Symbol, name, a small line and the check mark (or, on a card's only tile, what a tap does) in a tile of `w` × `h` px. */
function deviceFace(row: boolean, w: number, h: number, tiles: readonly Tile[], scale: number, only: boolean): DeviceFace {
  const names = tiles.map((tile) => tile.name), details = Math.max(0, ...tiles.map((tile) => tile.detail)), high = h - 2 * between(3, h * .05, 15);
  const want = Math.min(between(13, row ? 10 + .075 * h : 9 + .055 * Math.min(w, h), 26) * scale, high / 1.2);
  const mark = Math.max(only ? 22 : MARK, Math.min(h * (row ? .26 : .16), 24)), sign = between(16, h * .42, 52);
  const side = row ? between(6, Math.min(h * .17, w * .07), 26) : between(5, w * .05, 15), space = between(6, h * .12, 16);
  const face = (symbol: number, check: number): DeviceFace => {
    const wide = w - 2 - 2 * side - (symbol && symbol + space) - (row && check ? check + 6 : 0), tall = high - (row ? 0 : 18);
    // One line in good letters, else two or three where the height has them (one below the other: with the symbol, which a
    // third line only takes the place of when a name would be cut off).
    let text = fitNames(names, wide, want, 1);
    for (const lines of [2, 3]) if ((text.cut || text.name < Math.min(want, 14)) && tall >= 1.2 * LETTERS * lines) {
      const more = fitNames(names, wide, Math.min(want, tall / 1.2 / lines), lines);
      if (more.cut < text.cut || (more.cut === text.cut && more.name > text.name && (row || lines < 3 || high - 3.6 * more.name >= 18))) text = more;
    }
    const least = Math.max(LETTERS, Math.min(text.name * .8, 17 * scale)), left = high - text.lines * text.name * 1.2;
    const small = left >= 1.3 * least + (row ? 0 : 24) ? least : 0, rest = left - 1.3 * small, icon = row ? symbol : rest < 18 ? 0 : between(16, Math.min(w * .4, rest * .8), 88);
    // On an upright tile the mark stands in the corner, beside the symbol.
    const corner = Math.min(check, (w - icon) / 2 - APART);
    return { ...text, symbol: icon, check: row || only ? check : icon && corner >= MARK ? corner : 0, small, detail: small > 0 && details > 0 && details * small <= wide, side, space };
  };
  if (!row) return face(0, mark);
  // In a row symbol and mark get smaller, then the mark goes, then the symbol, before a name would be cut off.
  let best: DeviceFace | null = null;
  for (const [symbol, check] of [[sign, mark], [Math.max(16, sign * .8), only ? mark : MARK], ...(only ? [] : [[sign * .9, 0]]), [0, only ? mark : 0]]) {
    const next = face(symbol, check);
    if (!best || next.cut < best.cut) best = next;
    if (!best.cut) break;
  }
  return best!;
}

/** The tiles for `outputs` and `inputs`: as many outputs as fit with their whole names, as rows or upright tiles, and the
 * microphones as soon as there is room for both groups. */
export function deviceShape(outputs: readonly DeviceText[], inputs: readonly DeviceText[], room: TileRoom): DeviceShape {
  const { scale, titled, em = mean } = room, count = outputs.length, text = larger(scale), heading = HEADING * Math.min(scale, HEADING_TEXT), wide = room.width >= 1.4 * room.height;
  const [outs, ins] = [outputs, inputs].map((devices) => devices.map(({ name, detail }): Tile => ({ name: nameOf(name, em), detail: detail ? em(detail) : 0 })));
  // Letters that suit the card, and whether it may show the microphones: one alone is no choice, only good to know, and no
  // small card has it.
  const letters = between(13, 11 + .03 * Math.min(room.width, room.height), 24) * Math.min(scale, 1.2), both = inputs.length > 1 || (inputs.length === 1 && (titled || room.height >= 240));
  // Places the microphones' "+N" takes where they are not on the card (none in the title line).
  const rest = inputs.length && !titled ? 1 : 0;
  let best: DeviceShape | null = null, least = Infinity;
  for (const [tighter, gap] of gapsOf(room).entries()) for (const row of [true, false]) {
    const low = row ? FINGER : 62, narrow = row ? 90 : 62 * text, width = room.width - 2 * gap, height = room.height - 2 * gap;
    const offer = (cols: number, w: number, h: number, shown: number, holes: number, how: Pick<DeviceShape, "more" | "inputs"> & { inCols?: number }) => {
      if (w <= 0 || (h < low - .05 && (how.inputs || h < height - .05))) return;
      // The card's only tile is the whole card. For two outputs a tap switches between them, so it has room for both names.
      const only = how.more === "card" || (count === 1 && !how.inputs), pair = how.more === "card" && count === 2, margin = only ? 0 : gap;
      if (only) { w = room.width; h = room.height; }
      const face = deviceFace(row, w, h, how.inputs ? [...outs, ...ins] : pair ? outs : outs.slice(0, shown), scale, how.more === "card");
      // A name cut off is the worst; then every hidden output, then the microphones, letters too small for the card, empty
      // places, tiles of an odd shape.
      const cost = 100 * face.cut + (pair ? 4 : 10 * (count - shown)) + .5 * tighter + (how.inputs ? 0 : 4) + 3 * Math.max(0, Math.log(letters / face.name)) + 2 * holes
        + (row ? off(2.4, w / h, 7) + (count + inputs.length === 1 && h >= 84 ? 1 : 0) + (face.symbol ? 0 : .5) : off(.8, w / h, 1.9))
        + (cols > 1 && shown > cols ? .4 : 0) + (wide === (cols > 1) ? 0 : .3) + (how.inputs === "below" ? 1.5 * Math.max(0, Math.log(cols / 2 / how.inCols!)) : 0);
      if (cost < least) { least = cost; best = { look: row ? "row" : "stack", gap: margin, cols, tile: h, shown, hidden: (pair ? 0 : count - shown) + (how.inputs ? 0 : inputs.length), inCols: 1, ...how, ...face }; }
    };
    if (!titled && count + rest > 1) offer(1, width, height, 1, 0, { more: "card" });
    for (let cols = 1; cols <= count; cols++) {
      const w = (width + gap) / cols - gap;
      if (cols > 1 && w < narrow) break;
      const most = Math.max(1, Math.floor((height + gap) / (low + gap) + .01)), places = cols * most, need = Math.ceil(count / cols), all = Math.ceil((count + rest) / cols), slim = (width - FINGER) / cols - gap;
      // (With one output beside "+N" the whole card is that output's.)
      if (count + rest <= places) { if (count > 1 || !rest) offer(cols, w, (height + gap) / all - gap, count, all - (count + rest) / cols, rest ? { more: "cell" } : {}); }
      else if (titled) offer(cols, w, (height + gap) / most - gap, places, 0, { more: "title" });
      else if (most > 1 && places > 2) offer(cols, w, (height + gap) / most - gap, places - 1, 0, { more: "cell" });
      if (!titled && slim >= narrow && (count > places ? most === 1 && cols > 1 : rest && count > 1 && (need === 1 || room.width >= room.height)))
        offer(cols, slim, (height + gap) / Math.min(need, most) - gap, Math.min(count, places), Math.max(0, need - count / cols), { more: "beside" });
      if (!both) continue;
      const inRows = Math.ceil(inputs.length / cols), beside = Math.ceil(inputs.length / need), w2 = (width + gap) / (cols + beside) - gap;
      offer(cols, w, (height - 2 * heading + gap) / (need + inRows) - gap, count, need - count / cols, { inputs: "below", inCols: Math.ceil(inputs.length / inRows) });
      if (w2 >= Math.max(narrow, HEADED)) offer(cols, w2, (height - heading + gap) / need - gap, count, need - count / cols + 1 - inputs.length / (beside * need), { inputs: "beside", inCols: beside });
    }
  }
  // Not laid out yet: every output below the other, so the first frame is never empty.
  return best ?? { look: "row", gap: NARROW, cols: 1, tile: FINGER, shown: count, hidden: inputs.length, inCols: 1, name: 14, lines: 1, cut: 0, symbol: 20, check: 0, small: 0, detail: false, side: 8, space: 6 };
}
