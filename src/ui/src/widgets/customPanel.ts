// How the blocks of a built widget share a card on the PC (CustomWidget.tsx draws them, styles/own-widget.css gives them their
// look). The arrangement made in the editor stays as long as every block reads in it; a card too flat or too narrow for it
// gets the rows in which they read best, in the same order. The sizes are worked out here and not in the stylesheet because
// they depend on the words. Pure: no page.
//
// A larger card never shows less than a smaller one. That holds by the way it is built:
// 1. For one arrangement, whether a block can be read asks only for the least sizes of its words, so more room never takes it
//    away. How large it then is, is decided afterwards.
// 2. What a block looks like comes in steps, each only when the one before is complete: first every name and value, then the
//    bars, then the rings, then the curves; the symbols of buttons and the look of switches count last.
// 3. Of all arrangements the one that shows the most wins, step by step; how even and how large it is only decides between
//    those that show the same.
import type { BlockType, CustomWidget } from "../custom";
import { nameWidth } from "../evenRow";

/** A block as the arrangement sees it. `text`: a value at the widest it will soon be ("888" for "9"), so nothing jumps
 * while it changes, or with `words` a text that may take several lines; for a button or switch its name. `note`: what a
 * button shows under its name. `alone`: the only block, which has the card for itself (set here). `sign`: a button with a
 * symbol, which stands above its name where both have room; a text that gives way to a sign where it would be cut (one of a
 * later version). `tap`: a value with an action, which has a surface of its own. */
export interface Part { type: BlockType; size?: "s" | "m" | "l"; label?: string; text: string; unit?: string; words?: boolean; note?: string; alone?: boolean; sign?: boolean; tap?: boolean }
/** How a block is drawn, sizes in px at the normal text size. "stack": caption above the value, or below its ring, a switch
 * above its name; "side": the ring (with its number in it) or the switch beside the words; "sign": a small ring in front of
 * caption and value; "line": caption at the left, value at the right, a switch only as the colour of its surface. `mark`: a
 * ring's diameter, the height of a bar, a graph, a switch or a button's symbol (0: no room), or the side of a sign in place of
 * a text. `under`: the unit stands below its number. `rows`: lines kept free for the caption below a ring, `wide`: width kept
 * for the one beside it, so rings of one row or column stand in one line. `bare`: without its unit, note or (over a sign)
 * caption, which has no room. `whole`: nothing of it is cut; `read`: the same, but that a name far longer than usual may end
 * in "…"; `good`: how well it reads. */
export interface Face { look: "stack" | "side" | "sign" | "line"; label: number; font: number; lines: number; mark: number; under?: boolean; rows?: number; wide?: number; bare?: boolean; whole: boolean; read: boolean; good: number }
/** `tracks`: columns of the raster in which each block takes its `spans`; null: one row or column, as built. `gap`: between
 * blocks beside and below each other; `pad`: the margin inside a surface, at its sides and above and below; what stands on the
 * card itself keeps half of it. Each follows its own side of the card only: a higher card never makes a column narrower.
 * `lost`: what has no room. `rows`: the heights of the rows where they are not equal. */
export interface PanelPlan { tracks: number | null; rows?: readonly number[]; spans: number[]; gap: readonly [number, number]; pad: readonly [number, number]; faces: Face[]; lost: Lost }
/** `target`: the least side of a button (a finger's 44 px where the PC has a touch screen). */
export interface PanelRoom { width: number; height: number; target?: number }

const LINE = 1.28, NUMBER = 1.14, UNIT = 1.2, SPACE = .29;
/** The least letters of a caption and of a value. */
const LEAST = 12, VALUE = 13;
/** A word longer than this many em may end in "…": one name of the person's own must not cost all others their place. The same
 * for a value in words (a song), which is a new one every few minutes. */
const LONG = 10, SONG = 7;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const known = new Map<string, number>();
/** Bold letters are a little wider than the mean widths. */
function em(text: string) {
  let width = known.get(text);
  if (width === undefined) { if (known.size > 500) known.clear(); known.set(text, width = nameWidth(text, 1) * 1.05); }
  return width;
}
const pressed = (p: Part) => p.type === "button" || p.type === "toggle";
/** Shows a value, however it looks. */
const valued = (p: Part) => p.type === "value" || p.type === "ring" || p.type === "bar" || p.type === "graph";
const weight = (p: Part) => ({ s: .6, m: 1, l: 1.8 })[p.size ?? "m"];

/** Lines of `room` em a text takes, broken only between words (`long`: one of them is wider). No word counts for more than
 * `most` em. */
function wrap(text: string, room: number, most = Infinity) {
  let lines = 1, used = 0, long = false;
  for (const word of text.trim().split(/\s+/)) {
    const width = Math.min(em(word), most);
    if (width > room) long = true;
    if (used && used + SPACE + width > room) { lines++; used = width; } else used += (used && SPACE) + width;
  }
  return { lines, long };
}
interface Words { font: number; lines: number; whole: boolean }
const linesIn = (height: number, font: number) => Math.floor(height / (font * LINE) + .04);
/** The largest letters from `most` down to `least` in which a text stands whole in `w` × `h`; a little smaller where that
 * saves a line. */
function wordsFit(text: string, w: number, h: number, most: number, least: number): Words {
  for (let font = Math.max(least, most); ; font = Math.max(least, font * .95)) {
    const { lines, long } = wrap(text, w / font), room = linesIn(h, font), whole = !long && lines <= room;
    if (!whole && font > least) continue;
    if (whole && lines > 1) for (let less = font; less >= Math.max(least, .8 * font); less *= .97) if (wrap(text, w / less).lines < lines) return { font: less, lines: lines - 1, whole };
    return { font, lines: clamp(1, lines, Math.max(1, room)), whole };
  }
}
/** The same, and whether a text far longer than usual at least shows as much as others do: two lines, no word above `long`. */
function said(text: string, w: number, h: number, most: number, least: number, long: number): Words & { read: boolean } {
  const fit = wordsFit(text, w, h, most, least);
  if (fit.whole) return { ...fit, read: true };
  const fair = wrap(text, w / least, long);
  return { ...fit, read: !fair.long && Math.min(2, fair.lines) <= linesIn(h, least) };
}

/** Width of a value with its unit beside it; the unit is half as large but never below 12 px. */
const across = (p: Part, font: number) => em(p.text) * font + (p.unit ? 2 + em(p.unit) * Math.max(LEAST, font * .5) : 0);
/** A percent sign belongs to its number; every other unit may stand below it. */
const drops = (p: Part) => !!p.unit && p.unit !== "%";
/** The largest number from `most` down in `w` × `h` px, calm beside its margins; a small one may use all of the width.
 * `under`: with its unit below it. */
function digits(p: Part, w: number, h: number, most: number, under: boolean) {
  const below = under && drops(p), wide = (font: number) => (below ? Math.max(em(p.text) * font, em(p.unit!) * Math.max(LEAST, font * .5)) : across(p, font)), high = (font: number) => font * NUMBER + (below ? Math.max(LEAST, font * .5) * UNIT : 0);
  let font = Math.max(VALUE, most);
  while (font > VALUE && (wide(font) > (font > 18 ? .8 * w : w) || high(font) > h)) font = Math.max(VALUE, font * .96);
  return { font, tall: high(font), under: below, ok: wide(font) <= w && high(font) <= h + .1 };
}

const goodOf = (font: number, read: boolean) => Math.min(font / 18, 1.6) - (read ? 0 : 1);
const face = (part: Partial<Face> & Pick<Face, "font" | "whole" | "read">): Face => ({ look: "stack", label: LEAST, lines: 1, mark: 0, ...part, good: part.good ?? goodOf(part.font, part.read) });
/** The largest letters of a caption that are calm in a block. */
const captionOf = (p: Part, w: number, h: number) => clamp(LEAST, Math.min(8.6 + .04 * w, 10 + (p.alone ? .045 : .03) * h), p.alone ? 30 : 20);

/** The caption above a value or below a ring, which needs at least `rest` px of the height: as large as is calm there, else in
 * the smallest letters and all the lines it needs. `tall`: what it takes. */
function head(p: Part, w: number, h: number, rest: number) {
  if (!p.label) return { font: LEAST, lines: 0, whole: true, read: true, tall: 0 };
  const room = h - rest - 2, calm = wordsFit(p.label, w, Math.min(room, Math.max(16, .3 * h)), captionOf(p, w, h), LEAST), words = calm.whole ? { ...calm, read: true } : said(p.label, w, room, LEAST, LEAST, LONG);
  // One that does not stand whole ends in one line.
  const lines = words.whole ? words.lines : 1;
  return { ...words, lines, tall: lines * words.font * LINE + 2 };
}

/* ---------- a value without anything around it ---------- */
/** The largest number a block has room for, whatever its height. */
const top = (p: Part) => (p.alone ? 220 : p.size === "l" ? 168 : 120);
function stack(p: Part, w: number, h: number, under: boolean): Face {
  if (p.words) {
    const lines = Math.min(2, wrap(p.text, w / VALUE, SONG).lines), title = head(p, w, h, lines * VALUE * LINE);
    const words = said(p.text, w, h - title.tall, Math.min((p.alone ? .6 : .46) * h, 10 + .1 * w, p.alone ? 90 : 44), VALUE, SONG);
    return face({ label: title.font, rows: title.lines, font: words.font, lines: words.lines, whole: title.whole && words.whole, read: title.read && words.read });
  }
  const below = under && drops(p), title = head(p, w, h, VALUE * NUMBER + (below ? LEAST * UNIT : 0)), number = digits(p, w, h - title.tall, Math.min((p.alone ? .5 : below ? .32 : .4) * h, top(p)), under);
  return face({ label: title.font, rows: title.lines, font: number.font, under: number.under, whole: title.whole && number.ok, read: title.read && number.ok });
}
/** One line: caption at the left, value at the right. */
function line(p: Part, w: number, h: number, small = clamp(LEAST, .4 * h, 17)): Face {
  const name = p.label ? em(p.label) : 0, least = Math.min(name, LONG);
  if (small > LEAST && name * small > .5 * w) return line(p, w, h, LEAST);
  const room = w - (least && least * small + 10), number = p.words ? null : digits(p, room, h, Math.min(h / NUMBER, p.alone ? 60 : 34), false), words = p.words ? said(p.text, room, h, Math.min(h / NUMBER, 22), VALUE, SONG) : null;
  const read = room > 0 && h >= LEAST * LINE && (number?.ok ?? words!.read);
  // A higher block has larger captions, but never at the price of its value or its unit.
  if (!read && small > LEAST) return line(p, w, h, LEAST);
  return face({ look: "line", label: small, font: (number ?? words!).font, lines: words?.lines ?? 1, whole: read && (words?.whole ?? true) && (!name || name * small + 10 + (number ? across(p, number.font) : 0) <= w + .5), read });
}
/** What a block has no room to show whole: its caption goes first, then its unit; its number last. The caption keeps what is
 * left of the line, or one line above the number. */
function scraps(p: Part, w: number, h: number): Face {
  const number = digits(p, w, h, Math.min(.5 * h, 24), false), alone = number.ok ? number : digits({ ...p, unit: undefined }, w, h, Math.min(.5 * h, 24), false);
  return face({ look: h < LEAST * LINE + VALUE * NUMBER + 2 ? "line" : "stack", rows: 1, font: clamp(VALUE, (h - LEAST * LINE - 2) / NUMBER, alone.font), bare: !!p.unit && !number.ok, whole: false, read: false });
}

/* ---------- with its ring, bar or curve ---------- */
/** The ring at its smallest with the number still in it. */
const least = (p: Part) => Math.max(LEAST / .27, across(p, LEAST) / .68);
const inRing = (p: Part, mark: number) => { let font = Math.max(LEAST, .27 * mark); while (font > LEAST && across(p, font) > .68 * mark) font = Math.max(LEAST, font * .97); return font; };
const ringed = (p: Part, look: "stack" | "side", mark: number, title: Words & { read: boolean }): Face =>
  face({ look, label: title.font, rows: title.lines, font: inRing(p, mark), mark, whole: title.whole, read: title.read, good: Math.min(mark / 60, 1.6) });
/** The ring with its caption below it. */
function dial(p: Part, w: number, h: number): Face | null {
  const title = head(p, w, h, least(p)), mark = Math.min(w, h - title.tall, p.alone ? 460 : 340);
  return title.read && mark >= least(p) ? ringed(p, "stack", mark, title) : null;
}
/** The caption beside it, on a flat block. */
function aside(p: Part, w: number, h: number): Face | null {
  const lines = Math.min(2, linesIn(h, LEAST));
  if (!p.label || !lines) return null;
  let need = Math.max(...p.label.trim().split(/\s+/).map((word) => Math.min(em(word), LONG)));
  while (wrap(p.label, need, LONG).lines > lines && need < 2 * LONG + 1) need += .25;
  const mark = Math.min(h, w - 14 - need * LEAST - .1, p.alone ? 460 : 300);
  if (mark < least(p)) return null;
  const title = said(p.label, w - mark - 14, h, clamp(LEAST, .17 * h, 30), LEAST, LONG);
  return title.read ? ringed(p, "side", mark, title) : null;
}
/** A small one in front of caption and value. */
function sign(p: Part, w: number, h: number): Face | null {
  const title = p.label ? LEAST * LINE + 2 : 0, need = Math.max(p.label ? Math.min(em(p.label), LONG) * LEAST : 0, across(p, VALUE)), mark = Math.min(clamp(14, h, 60), w - 10 - need);
  if (p.words || mark < 14 || h < 14) return null;
  const room = w - mark - 10, number = digits(p, room, h - title, Math.min(.5 * h, 40), false);
  return number.ok ? face({ look: "sign", font: number.font, mark, whole: !p.label || em(p.label) * LEAST <= room + .1, read: true, good: Math.min(mark / 60, 1) }) : null;
}
/** A bar below caption and value: in one line, or on a high block below each other. */
function bar(p: Part, w: number, h: number, under: boolean): Face | null {
  // The bar and the space above it, which is .6 of it.
  const most = (own: number) => Math.min(clamp(4, .1 * h, 14), (h - own) / 1.6);
  if (h >= 64 && w < 3 * h) for (const below of under ? [true, false] : [false]) {
    const mark = most(42), high = mark >= 4 && stack(p, w, h - 1.6 * mark, below);
    if (high && high.read) return { ...high, mark };
  }
  const mark = most(LEAST * LINE), flat = mark >= 4 && line(p, w, h - 1.6 * mark);
  return flat && flat.read ? { ...flat, mark } : null;
}
/** The curve keeps the lower part of a block for itself, no number stands on it; in a line it lies between caption and value. */
function curve(p: Part, w: number, h: number, under: boolean): Face | null {
  if (p.words) return null;
  for (const below of under ? [true, false] : [false]) {
    const unit = below && drops(p) ? LEAST * UNIT : 0, title = head(p, w, h, VALUE * NUMBER + unit + 24);
    if (!title.read) continue;
    const number = digits(p, w, h - title.tall - 24, Math.min((unit ? .27 : .3) * h, top(p)), below);
    if (number.ok) return face({ label: title.font, rows: title.lines, font: number.font, under: number.under, mark: h - title.tall - number.tall - 4, whole: title.whole, read: true });
  }
  if (h < 20) return null;
  for (const small of [undefined, LEAST]) for (const font of [undefined, VALUE]) {
    const flat = line(p, w, h, small), own = p.label ? Math.min(em(p.label), LONG) * flat.label + 10 : 0;
    if (flat.read && w - own - across(p, font ?? flat.font) - 14 >= 36) return { ...flat, font: font ?? flat.font, mark: Math.min(.8 * h, 40) };
  }
  return null;
}

/* ---------- texts, buttons, switches ---------- */
function text(p: Part, w: number, h: number): Face {
  const story = p.text.length > 24, below = (title: Words | null) => {
    const rest = h - (title ? title.lines * title.font * LINE + 2 : 0), titled = title?.whole ?? true;
    const words = said(p.text, w, rest, story ? clamp(14, 9 + .045 * Math.min(w, h * 2), 26) : Math.min(.5 * rest, 10 + .11 * w, p.alone ? 110 : p.size === "l" ? 64 : 48), VALUE, SONG), whole = words.whole && titled;
    return { rest, titled, all: face({ ...words, label: title?.font ?? LEAST, whole, read: words.read && titled, good: Math.min(words.font / 16, 1.4) - (whole ? 0 : 1) }) };
  };
  const named = (most: number, room: number) => (p.label ? wordsFit(p.label, w, room, most, LEAST) : null), first = below(named(captionOf(p, w, h), Math.max(16, h * .3)));
  if (first.all.whole) return first.all;
  // Before the sentence gives way, the caption takes the smallest letters in all the lines it needs.
  const { rest, titled, all } = p.label ? below(named(LEAST, .6 * h)) : first;
  if (!p.sign) return all.read && !first.all.read ? all : first.all;
  const bare = !titled || rest < 16, alone = below(null).all;
  // The name goes before the sentence does: that one says why the block shows nothing.
  return all.whole ? all : alone.whole ? { ...alone, bare: true } : { ...all, bare, mark: Math.min(26, w, bare ? h : rest) };
}
/** What a button or switch is called, in `room` × `high` of its part, and how it is drawn with that. */
const naming = (p: Part, w: number, h: number) => (room: number, high: number) => said(p.text, room, high, clamp(13, Math.max(Math.min(.42 * h, 24), 9 + .1 * Math.min(w, 1.6 * h)), 34), LEAST, LONG);
const control = (w: number, h: number, look: Face["look"], name: Words & { read: boolean }, mark = 0, bare = false): Face =>
  face({ look, ...name, mark, bare, good: Math.min(name.font / 16, 1.5) - (name.read ? 0 : 1) - Math.max(0, .4 * Math.log(h / w / 1.4)) });
/** A name with a symbol or switch beside it is no worse off than `alone`. */
const stays = (name: Words & { read: boolean }, alone: Words) => name.whole || (name.read && !alone.whole);
function button(p: Part, w: number, h: number): Face {
  const note = p.note ? Math.max(12, Math.min(16, .14 * h)) * LINE : 0, words = naming(p, w, h);
  const mark = clamp(18, .3 * (h - note), 44), rest = h - note - mark - 6, signed = p.sign && rest >= LEAST * LINE ? words(w, rest) : null, name = words(w, h - note);
  if (signed && stays(signed, name)) return control(w, h, "stack", signed, mark);
  return name.read || !note ? control(w, h, "stack", name) : control(w, h, "stack", words(w, h), 0, true);
}
/** A switch is 1.77 times as wide as high. */
const SWITCH = 1.77;
/** A switch above its name (never wider than two thirds of its part), or beside it, as large as is calm there and smaller before
 * its name would be cut. Null: also the least one has no room. */
function toggle(p: Part, w: number, h: number, look: "stack" | "side"): Face | null {
  const above = look === "stack", least = above ? 16 : 14, words = naming(p, w, h), alone = words(w, h);
  for (let mark = above ? clamp(least, Math.min(.26 * h, .37 * w), 44) : clamp(least, h < 44 ? .4 * h : .3 * h, 34); ; mark = Math.max(least, .92 * mark)) {
    const name = above ? words(w, h - mark - 5) : words(w - mark * SWITCH - Math.min(.4 * mark, 10), h);
    if (stays(name, alone) && (!above || mark * SWITCH <= w)) return control(w, h, look, name, mark);
    if (mark === least) return null;
  }
}

/* ---------- all blocks of an arrangement ---------- */
/** How many blocks of an arrangement lack something, the most important first: a number that is cut or a button far too small to
 * hit (each counts more than all numbers in lines a little too low); a name, value or unit that is cut; the room a button should have; its bar; its ring; its curve; the
 * symbol of a button or the look of a switch. */
export type Lost = readonly [gone: number, cut: number, small: number, bars: number, rings: number, curves: number, symbols: number];
const fewer = (a: Lost, b: Lost) => { for (const [i, own] of a.entries()) if (own !== b[i]) return own - b[i]!; return 0; };
const ranks = ["s", "m", "l"] as const;

/** All faces for the places of an arrangement; blocks of one rank get one size. */
function draw(parts: readonly Part[], places: readonly PanelRoom[], [sides, ends]: PanelPlan["pad"], target: number): { faces: Face[]; lost: Lost } {
  // What has no surface stands on the card itself and needs less of a margin.
  const inside = (i: number) => { const part = parts[i]!, k = pressed(part) || part.tap ? 1 : .5; return [Math.max(1, places[i]!.width - 2 * k * sides), Math.max(1, places[i]!.height - 2 * k * ends)] as const; };
  const of = (test: (p: Part) => boolean) => parts.flatMap((p, i) => (test(p) ? [i] : [])), values = of(valued);
  const faces = parts.map((p, i) => (p.type === "button" ? button(p, ...inside(i)) : p.type === "text" ? text(p, ...inside(i)) : face({ font: 13, whole: true, read: true, good: 1.2 })));
  const read = (list: readonly Face[]) => list.every((one) => one.read), size = (list: readonly Face[]) => Math.min(...list.map((one) => one.font)), high = values.every((i) => places[i]!.height >= 44);
  // All switches stand the same way: above their names where those get clearly larger letters, else beside them. Without room for
  // that the surface alone says that one is on.
  const switches = of((p) => p.type === "toggle"), stood = (look: "stack" | "side") => { const made = switches.map((i) => toggle(parts[i]!, ...inside(i), look)); return made.every((one) => one) ? made as Face[] : null; };
  const above = stood("stack"), beside = stood("side"), stands = above && (!beside || size(above) > 1.45 * size(beside)) ? above : beside;
  switches.forEach((i, n) => { const [w, h] = inside(i); faces[i] = stands?.[n] ?? control(w, h, "line", naming(parts[i]!, w, h)(w, h)); });
  // So do all values where they can: below their caption with the unit under or beside the number, or in one line.
  const under = values.map((i) => stack(parts[i]!, ...inside(i), true)), next = values.map((i) => stack(parts[i]!, ...inside(i), false)), flat = values.map((i) => line(parts[i]!, ...inside(i)));
  const below = read(under) && (!read(next) || 1.12 * size(under) >= size(next)), all = (high || !read(flat)) && (below || read(next)) ? (below ? under : next) : read(flat) ? flat : null;
  values.forEach((i, n) => { faces[i] = all?.[n] ?? [next[n]!, under[n]!, flat[n]!].find((one) => one.read) ?? scraps(parts[i]!, ...inside(i)); });
  // Rings of one size are one rank: all of them with their unit, or none.
  for (const rank of ranks) { const own = values.filter((i) => parts[i]!.type === "ring" && parts[i]!.unit && (parts[i]!.size ?? "m") === rank); if (own.some((i) => faces[i]!.bare)) for (const i of own) faces[i] = { ...faces[i]!, bare: true, under: false }; }

  const reach = (i: number) => (pressed(parts[i]!) ? Math.min(places[i]!.width, places[i]!.height) / target : 1);
  // Half of its digits is a wrong number: one such block weighs more than all whose line is only a little low.
  const gone = sum(parts.map((p, i) => { const [w, h] = inside(i), number = valued(p) && !p.words; return reach(i) < .8 || (number && (em(p.text) * VALUE > w || h < .8 * VALUE)) ? parts.length + 1 : number && h < VALUE * NUMBER - .4 ? 1 : 0; }));
  const cut = faces.filter((one) => !one.read || one.bare).length, small = parts.filter((_, i) => reach(i) < 1).length, plain = gone + cut + small > 0;
  const bars = of((p) => p.type === "bar"), rings = of((p) => p.type === "ring"), curves = of((p) => p.type === "graph"), lost: [number, number, number] = [bars.length, rings.length, curves.length];
  const put = (list: readonly number[], made: readonly (Face | null)[]) => { list.forEach((i, n) => { if (made[n]) faces[i] = made[n]; }); return made.filter((one) => !one).length; };
  if (!plain) lost[0] = put(bars, bars.map((i) => bar(parts[i]!, ...inside(i), below)));
  // And all of them a ring in the same place, or none.
  if (!plain && !lost[0]) lost[1] = sum(ranks.map((rank) => {
    const own = rings.filter((i) => (parts[i]!.size ?? "m") === rank), wide = own.every((i) => { const [w, h] = inside(i); return w > 1.9 * h; });
    const ways = own.length ? [dial, aside, sign].flatMap((way) => { const made = own.map((i) => way(parts[i]!, ...inside(i))); return made.every((one) => one) ? [made as Face[]] : []; }) : [];
    // Beside a ring the caption belongs on a flat block; a small sign only where no number stands in a ring.
    const worth = (list: Face[]) => Math.min(...list.map((one) => one.mark)) * (list[0]!.look === "sign" ? .2 : list[0]!.look === "side" && !wide ? .7 : 1);
    return put(own, ways.length ? ways.reduce((a, b) => (worth(b) > worth(a) ? b : a)) : own.map(() => null));
  }));
  if (!plain && !lost[0] && !lost[1]) lost[2] = put(curves, curves.map((i) => curve(parts[i]!, ...inside(i), below)));
  // Buttons show their symbols all or none (below), too.
  const signed = of((p) => p.type === "button" && !!p.sign), symbols = (signed.some((i) => !faces[i]!.mark) ? signed.length : 0) + (stands ? 0 : switches.length);

  const level = (list: Face[], key: "font" | "label" | "mark") => { const lowest = Math.min(...list.map((one) => one[key])); for (const one of list) one[key] = lowest; };
  const among = (test: (p: Part, one: Face) => boolean) => faces.filter((one, i) => test(parts[i]!, one)), round = (p: Part, one: Face) => p.type === "ring" && one.mark > 0 && one.look !== "sign";
  for (const side of [true, false]) level(among((p, one) => !pressed(p) && !!p.label && (one.look === "side") === side), "label");
  level(among(pressed), "font");
  level(among((p) => p.type === "toggle"), "mark");
  level(among((p) => p.type === "button" && !!p.sign), "mark");
  for (const rank of ranks) for (const ring of [true, false]) level(among((p, one) => (p.size ?? "m") === rank && valued(p) && !p.words && round(p, one) === ring), "font");
  for (const rank of ranks) level(among((p, one) => p.type === "ring" && one.mark > 0 && (p.size ?? "m") === rank), "mark");
  // Rings beside each other have captions of one height, rings below each other names of one width: then they stand in a line.
  const dials = among((p, one) => round(p, one) && one.look === "stack"), rows = Math.max(0, ...dials.map((one) => one.rows ?? 0));
  for (const one of dials) one.rows = rows;
  const sided = rings.filter((i) => faces[i]!.look === "side"), widest = Math.min(Math.max(0, ...sided.map((i) => em(parts[i]!.label!) * faces[i]!.label + 1)), ...sided.map((i) => inside(i)[0] - faces[i]!.mark - 14));
  for (const i of sided) faces[i]!.wide = widest;
  // Where every part has an equal place a small one alone in its rank would get the largest letters.
  for (const [i, one] of faces.entries()) if (parts[i]!.size === "s") for (const [j, usual] of faces.entries()) if ((parts[j]!.size ?? "m") === "m" && parts[j]!.type === parts[i]!.type && usual.look === one.look && !pressed(parts[j]!) && !parts[i]!.words && !parts[j]!.words) one.font = Math.min(one.font, usual.font);
  return { faces, lost: [gone, cut, small, ...lost, symbols] };
}

interface Raster { tracks: number; rows: number; spans: number[] }
/** The person's own raster: a large block takes two of its columns. */
function built(parts: readonly Part[], tracks: number): Raster {
  const spans = parts.map((p) => (p.size === "l" ? Math.min(2, tracks) : 1));
  let rows = 1, used = 0;
  for (const span of spans) { if (used + span > tracks) { rows++; used = 0; } used += span; }
  return { tracks, rows, spans };
}
/** Rows of `cols` blocks, a shorter last one filled. */
function filled(count: number, cols: number): Raster {
  const last = count % cols || cols;
  let tracks = cols;
  while (tracks % last) tracks += cols;
  return { tracks, rows: Math.ceil(count / cols), spans: Array.from({ length: count }, (_, i) => tracks / (i < count - last ? cols : last)) };
}

/** `raised` px for each row with a button, the others share the rest of `height` (without the gaps). Null where equal rows are as
 * high anyway, or where a number would not stand in the others. */
function raise(parts: readonly Part[], { tracks, rows, spans }: Raster, height: number, raised: number): number[] | null {
  if (height / rows >= raised) return null;
  const taps = Array.from({ length: rows }, () => false);
  let row = 0, used = 0;
  spans.forEach((span, i) => { if (used + span > tracks) { row++; used = 0; } used += span; if (pressed(parts[i]!)) taps[row] = true; });
  const high = taps.filter(Boolean).length, rest = (height - high * raised) / (rows - high);
  return high && high < rows && rest >= .8 * VALUE ? taps.map((tap) => (tap ? raised : rest)) : null;
}

/** The blocks' places and sizes on a card with `room` px for them (at the normal text size: with larger letters a card is
 * arranged like a smaller one). Before it is measured: as it was built. */
export function panelPlan(blocks: readonly Part[], wish: Pick<CustomWidget, "layout" | "columns">, room: PanelRoom): PanelPlan {
  const count = blocks.length, parts = count === 1 ? blocks.map((block) => ({ ...block, alone: true })) : blocks, target = room.target ?? 32, measured = room.width > 0 && room.height > 0, { width, height } = measured ? room : { width: 320, height: 200 };
  const gap = [clamp(4, .0215 * width, 14), clamp(4, 2 + .04 * height, 14)] as const, [beside, below] = gap, buttons = parts.every(pressed);
  const judge = (places: PanelRoom[]) => {
    const smallest = { width: Math.min(...places.map((place) => place.width)), height: Math.min(...places.map((place) => place.height)) };
    const pad = [clamp(3, .06 * smallest.width, 14), clamp(2, .09 * smallest.height, 14)] as const, { faces, lost } = draw(parts, places, pad, target);
    // A strip far higher than wide, or wider than the eye follows, reads worse than its letters say.
    const strip = Math.max(...places.map((place) => Math.max(place.height / place.width / (buttons ? 2.4 : 3.4), place.width / 860))), good = faces.map((one) => one.good);
    return { pad, faces, lost, strip, score: Math.min(...good) + .2 * sum(good) / count - (strip > 1 ? .5 * Math.log(strip) + .1 : 0) };
  };
  if (!count) return { tracks: null, spans: [], gap, pad: [6, 6], faces: [], lost: [0, 0, 0, 0, 0, 0, 0] };
  const inRaster = ({ tracks, rows, spans }: Raster, heights?: readonly number[]) => {
    let row = 0, used = 0;
    return spans.map((span) => {
      if (used + span > tracks) { row++; used = 0; }
      used += span;
      return { width: (width - beside * (tracks - 1)) / tracks * span + beside * (span - 1), height: heights?.[row] ?? (height - below * (rows - 1)) / rows };
    });
  };
  /** A raster with equal rows, and with higher ones for its buttons where those would be too low: for a symbol and the name, for a
   * finger, at least for hitting it. */
  const ways = (raster: Raster) => [undefined, ...[Math.max(52, target), target, .82 * target].flatMap((raised) => { const rows = raise(parts, raster, height - below * (raster.rows - 1), raised); return rows ? [rows] : []; })].map((rows) => ({ rows, ...judge(inRaster(raster, rows)) }));
  const raster = wish.layout === "grid" ? built(parts, wish.columns ?? 2) : null, total = sum(parts.map(weight));
  const own: ReturnType<typeof judge> & { rows?: readonly number[] } = raster ? ways(raster).reduce((a, b) => (fewer(b.lost, a.lost) < 0 ? b : a)) : judge(parts.map((p) => (wish.layout === "row" ? { width: (width - beside * (count - 1)) * weight(p) / total, height } : { width, height: (height - below * (count - 1)) * weight(p) / total })));
  const kept: PanelPlan = { tracks: raster?.tracks ?? null, ...(own.rows ? { rows: own.rows } : {}), spans: raster?.spans ?? [], gap, pad: own.pad, faces: own.faces, lost: own.lost };
  if (!measured || count < 2 || (own.strip <= 1 && !own.lost.some(Boolean) && !own.faces.some((one) => one.look === "sign"))) return kept;
  let best: { plan: PanelPlan; score: number } | null = null;
  for (let cols = 1; cols <= count; cols++) {
    // A last row with fewer, wider blocks looks less even; most of all buttons, which should be equal.
    const other = filled(count, cols), { tracks, spans } = other;
    for (const { rows, pad, faces, lost, score: made } of ways(other)) {
      const score = made - (new Set(spans).size > 1 ? (buttons ? .3 : .12) : 0) - (rows ? .12 : 0), more = best ? fewer(lost, best.plan.lost) : -1;
      if (more < 0 || (!more && score > best!.score + 1e-6)) best = { plan: { tracks, ...(rows ? { rows } : {}), spans, gap, pad, faces, lost }, score };
    }
  }
  const more = fewer(best!.plan.lost, own.lost);
  return more < 0 || (!more && best!.score > own.score + .1) ? best!.plan : kept;
}
