// How the volume card, the mixer and the audio devices use a card's size on a phone or tablet (VolumeDirect.tsx,
// MixerDirect.tsx and AudioDevicesDirect.tsx draw it).
// Pure: `em` says how wide a text is. The cards measure it in the device's own font (direct/cardRoom.ts textEm); without
// it the letters' mean widths do (evenRow.ts), so tests can ask for every size.
import { nameWidth } from "../evenRow";

/** Which way a level runs: up and down, or sideways. */
export type LevelAxis = "x" | "y";
/** Along the card's longer side, once it is clearly longer and long enough for a finger. */
export const levelAxis = (width: number, height: number): LevelAxis => width >= 130 && width >= 1.5 * height ? "x" : "y";

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

/** The volume card. `row`: symbol and number beside each other (a flat card). `under`: the room (px, 0: none) for the text
 * under the number, on the flattest card after it (the output's name; muted: the level), and its `lines`; `more`: the
 * mixer's own button, `words`: with its name. `hint`: room for the one-time hint. */
export function volumeForm(width: number, height: number, buttons: boolean) {
  const axis = levelAxis(width, height), flat = height < 84, row = !buttons && (flat || (axis === "x" && height < 130));
  const more = buttons ? width >= 220 : axis === "x" ? width >= 260 : height >= 240;
  // In a row the symbol (and on the flattest card the number) stands beside the text, as large as audioLevel.css draws it.
  const beside = row ? (flat ? 3.4 : .8) * Math.min(height * (flat ? .52 : .46), width / 3.3 - 4, 72) + (more ? 52 : 0) : 0;
  const side = between(6, Math.min(width, height) * .05, 20);
  return { axis, row, more, under: height >= (buttons ? 150 : row ? 0 : 96) ? Math.max(0, width - 2 * side - beside) : 0, lines: row || height < 130 ? 1 : 2,
    words: more && !buttons && width >= 180 && height >= 300, hint: !buttons && (row ? width >= 300 : width >= 140 && height >= 140) };
}

/** The width of a text in em, in the tiles' letters. */
export type Measure = (text: string) => number;
/** A card's room for tiles (px) and its text size; `titled`: the card shows its title line, where "+N" costs no place. */
export interface TileRoom { width: number; height: number; scale: number; titled: boolean; em?: Measure }
/** `buttons`: every channel has a mute button of its own – where that changes nothing else, or always, as "asked" for. */
export interface MixRoom extends TileRoom { buttons: boolean | "asked" }
/** Sizes in px, the same for every tile of a card: the name's letters and its lines, the symbol (0: no room for one), left
 * and right of the content and between its parts. `cut`: names that do not fit whole even so. */
interface Face { name: number; lines: number; cut: number; symbol: number; side: number; space: number }
/** `value`: the letters of the number; `icon`: a program's icon beside the mute button, where that costs nothing else. */
export interface MixFace extends Face { value: number; icon?: number }
/** "row": symbol, name and value beside each other; "stack": one below the other. `gap`: between the channels and around
 * them. `more`: where "+N" stands – in the title line, beside the channels, in the last place, or with one channel only on
 * its surface, "under" the rest or "after" it. */
export interface MixShape extends MixFace {
  look: "row" | "stack"; axis: LevelAxis; buttons: boolean; gap: number; cols: number; rows: number; shown: number; hidden: number; more?: "title" | "beside" | "cell" | "under" | "after";
}

/** A finger, the smallest letters, the smallest symbol (an app's letter in it has 12 px), the narrowest row with a symbol
 * beside name and number, the proportions from which a channel is a row, and the width of "100 %" in its own letters. */
const FINGER = 44, LETTERS = 12, SIGN = 18, SIGNED = 170, WIDE = 1.7, VALUE = 2.5;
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
/** A program's name of one word, as Windows has it ("RocketLeague", "ts3client_win64"), with places to break: before a
 * capital or a number inside it and after "_". */
export const loose = (name: string) => (/\s/.test(name) ? name : name.replace(/\p{Ll}(?=[\p{Lu}\d])|_(?=.)/gu, "$&\u200b"));
/** What never breaks: a word, also up to its hyphen or such a place. */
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

/** The largest number that stands topmost in `room` px (its letters are higher than its line, and nothing is cut off). */
const topmost = (room: number) => (room - 2) / 1.4;

/** Symbol, value and name one below the other (and the mute button) in `w` × `h` px. */
function stackFace(w: number, h: number, names: readonly Name[], scale: number, buttons: boolean): MixFace {
  const side = between(5, w * .05, 15), whole = h - (buttons ? FINGER + 6 : 0), high = whole - 2 * between(4, h * .05, 15), tall = whole > 1.6 * w ? 3 : 2;
  // (A long fader has room for larger letters in more lines.)
  const want = between(LETTERS, 9 + .05 * Math.min(w, h) + .012 * Math.max(0, h - 1.5 * w), 22) * scale;
  let best: MixFace | null = null, least = Infinity;
  // Two lines where there is room, then one; smaller letters come before a name nearly as large as the value, the smallest
  // letters and margins before a name cut off.
  for (const [order, [lines, letters, edge]] of ([[tall, want, side], [1, want, side], [tall, want * .8, side], [1, want * .8, side], [tall, LETTERS, 3], [1, LETTERS, 3]] as const).entries()) {
    const wide = w - 2 * edge, text = fitNames(names, wide, letters, lines), room = high - text.lines * text.name * 1.2;
    // The value is the largest thing: the symbol only where it hardly gets smaller for it.
    const bare = Math.min(wide / VALUE, high * .36, topmost(whole - text.lines * text.name * 1.2), 110), signed = Math.min(bare, room / 1.76, (room - SIGN) / 1.14);
    const symbol = !buttons && signed >= Math.max(17, bare * .9), value = symbol ? signed : bare, cost = 100 * text.cut + (value < 15 ? 50 : 0) + 6 * Math.max(0, 1.3 * text.name - value) + 8 * Math.max(0, Math.log(want / text.name) - .2) + order;
    if (cost < least) { least = cost; best = { ...text, value: Math.max(value, 13), symbol: symbol ? Math.max(SIGN, value * .62) : 0, side: edge, space: 0, ...(buttons && signed >= bare && { icon: Math.max(SIGN, value * .62) }) }; }
    if (cost === order) break;
  }
  return best!;
}

/** Symbol (or mute button), name and value beside each other. */
function rowFace(w: number, h: number, names: readonly Name[], scale: number, buttons: boolean): MixFace {
  const want = Math.min(between(13, 10 + .075 * h, 26) * scale, (h - 4) / 1.2), lines = h - 4 >= 2 * LETTERS * 1.2 ? 2 : 1;
  const full = { value: between(15, Math.min(h * .36 * Math.min(scale, 1.3), w * .15), 64), sign: between(SIGN, h * .4, 48), side: between(6, Math.min(h * .17, w * .07), 26), space: between(6, Math.min(h * .12, w * .05), 16) };
  let best: MixFace | null = null, least = Infinity;
  // Before a name is cut off or gets small letters the symbol and the margins shrink, then the number with them, then the
  // symbol goes (a narrow row has none at all), then the number shrinks alone. All as small as it may be is only for a name that would be cut off otherwise: a
  // high row wants large names, which must never cost it its number.
  for (const [value, sign, room, price] of [[1, 1, 1, 0], [.9, .75, .8, .5], [.7, .6, .5, 3], [1, 0, 1, 8], [.85, 0, .8, 8.5], [.7, 0, .5, 10], [.55, 0, .3, 12], [0, 0, 0, 40]]) {
    if (sign && !buttons && w < SIGNED * larger(scale)) continue;
    const face = { value: Math.max(15, full.value * value), symbol: buttons ? FINGER : sign && Math.max(SIGN, full.sign * sign), side: Math.max(5, full.side * room), space: Math.max(5, full.space * room) };
    const wide = w - 2 - 2 * face.side - face.space - face.value * VALUE - (face.symbol && face.symbol + face.space), letters = Math.min(want, face.value * .9), good = Math.min(letters, Math.max(14, face.value * .5)), one = fitNames(names, wide, letters, 1);
    // One line in good letters, else two lines that fit the height; never as large as the value.
    const text = one.cut || one.name < good ? fitNames(names, wide, Math.min(letters, (h - 4) / 2.4), lines) : one, cost = 100 * text.cut + Math.max(0, good - text.name) + price;
    const icon = between(SIGN, h * .34, 34), beside = buttons && fitNames(names, wide - icon - face.space, text.name, text.lines);
    if (cost < least) { least = cost; best = { ...text, ...face, ...(beside && !beside.cut && beside.name >= text.name && { icon }) }; }
  }
  return best!;
}

/** The one channel of a small card: the whole card (`w` × `h` px) is its surface, as on the volume card, and "+N" a round
 * button on it. The name goes (0) before it is cut off. */
function soloFace(w: number, h: number, name: Name, scale: number): MixFace & Pick<MixShape, "more"> {
  const face = (more: "under" | "after", side: number, wide: number, high: number, most: number) => {
    const text = fitNames([name], wide, between(LETTERS, 9 + .05 * Math.min(w, h), 22) * scale, 1), line = text.cut ? 0 : text.name;
    const value = Math.min(wide / VALUE, topmost(high + 4 - line * 1.2), most, 110), left = high - line * 1.2 - value * 1.1;
    return { name: line, lines: 1, cut: 0, value, symbol: left >= SIGN + 2 ? Math.min(Math.max(SIGN, value * .62), left - 2) : 0, side, space: 0, more };
  };
  const side = between(4, w * .05, 15), under = face("under", side, w - 2 * side, h - FINGER - 10, h * .34), after = face("after", 1, w - FINGER - 3, h - 8, h * .5);
  return under.value >= after.value ? under : after;
}

/** Columns, rows and the look for the channels `names` (the first ones stay longest): as many whole ones as the card holds,
 * side by side on a wide card, one below the other on a high one, and "+N" for the rest. High and square tiles are stacks,
 * wide ones rows: so each look has its way for the finger, only stacks on a flat card run sideways as well. */
export function mixerShape(names: readonly string[], room: MixRoom): MixShape {
  const plain = room.buttons !== "asked" && shapeOf(names, room, false), full = !!room.buttons && shapeOf(names, room, true);
  return !plain || (full && full.look === plain.look && full.hidden <= plain.hidden && full.cut <= plain.cut) ? full as MixShape : plain;
}
function shapeOf(names: readonly string[], room: MixRoom, buttons: boolean): MixShape {
  const { scale, titled } = room, count = names.length, text = larger(scale), all = names.map((name) => nameOf(name, room.em));
  // A wide card likes its channels side by side, a high one below each other.
  const wide = room.width >= 1.4 * room.height, tall = room.height > room.width, letters = between(13, 10 + .03 * Math.min(room.width, room.height), 22);
  let best: MixShape | null = null, least = Infinity;
  if (count > 1 && !titled && !buttons && room.width > 0 && room.height > 0) {
    // One channel alone, where two or more have no room for their names.
    least = 10 * (count - 1) + 70;
    best = { look: "stack", axis: levelAxis(room.width, room.height), buttons, gap: 0, cols: 1, rows: 1, shown: 1, hidden: count - 1, ...soloFace(room.width, room.height, all[0], scale) };
  }
  for (const [tighter, gap] of gapsOf(room).entries()) for (const look of ["stack", "row"] as const) for (let cols = 1; cols <= count; cols++) {
    const stack = look === "stack", low = stack ? (buttons ? 112 : 64) : buttons ? 50 : FINGER, width = room.width - 2 * gap, height = room.height - 2 * gap;
    // One row alone may be lower: then it is as high as the card.
    const most = Math.max(1, Math.floor((height + gap) / (low + gap) + .01)), places = cols * most, over = count > places;
    const more = !over ? undefined : titled ? "title" : most === 1 ? "beside" : "cell";
    const shown = over ? (more === "cell" ? places - 1 : places) : count, rows = over ? most : Math.ceil(count / cols);
    const w = (width - (more === "beside" ? FINGER + gap : 0) + gap) / cols - gap, h = (height + gap) / rows - gap;
    if (cols > 1 && w < (stack ? 62 * text : buttons ? 168 : 130)) break;
    // (A mute button does not fit under the number of a flat card.)
    if (shown < (best && more ? 2 : 1) || w <= 0 || h <= 0 || (buttons && stack && h < 100)) continue;
    const face = (stack ? stackFace : rowFace)(w, h, all.slice(0, shown), scale, buttons);
    // Rather a few more channels behind "+N" than a name cut off (in a row there is least of it left); then empty places and
    // shapes that suit a level less.
    const cost = 10 * (count - shown) + (stack ? 60 : 70) * face.cut + Math.max(0, Math.log(letters / face.name)) + .5 * tighter + (over ? 0 : 2 * (cols * rows - count) / cols) + (stack ? off(.35, w / h, w / h) + 4 * off(0, w / h, WIDE) + (w > WIDE * h ? .5 : 0) : off(2.4, w / h, 8))
      + (cols > 1 && rows > 1 ? .7 : 0) + (wide && rows > 1 ? .6 : tall && cols > 1 ? .4 : 0) + (stack ? 0 : (cols > 1 ? .3 : 0) + (w < 130 ? 3 : 0));
    if (cost < least) { least = cost; best = { look, axis: w > (stack ? WIDE : 1.5) * h ? "x" : "y", buttons, gap, cols, rows, shown, hidden: count - shown, more, ...face }; }
  }
  // Not laid out yet: every channel below the other, so the first frame is never empty.
  return best ?? { look: "row", axis: "x", buttons, gap: NARROW, cols: 1, rows: count, shown: count, hidden: 0, name: 14, lines: 1, value: 16, symbol: 20, side: 8, space: 6, cut: 0 };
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
      if (w2 >= narrow) offer(cols, w2, (height - heading + gap) / need - gap, count, need - count / cols + 1 - inputs.length / (beside * need), { inputs: "beside", inCols: beside });
    }
  }
  // Not laid out yet: every output below the other, so the first frame is never empty.
  return best ?? { look: "row", gap: NARROW, cols: 1, tile: FINGER, shown: count, hidden: inputs.length, inCols: 1, name: 14, lines: 1, cut: 0, symbol: 20, check: 0, small: 0, detail: false, side: 8, space: 6 };
}
