// How the blocks of a built widget share a card on the PC (CustomWidget.tsx draws them, styles/builder.css gives them their
// look). The arrangement made in the builder stays as long as every block reads in it; a card too flat or too narrow for it
// gets the rows in which they read best, in the same order. The sizes are worked out here and not in the stylesheet because
// they depend on the words: nothing is cut that has room in some way, and values of one rank have one size. Pure: no page.
import type { BlockType, CustomWidget } from "../custom";
import { nameWidth } from "../evenRow";

/** A block as the arrangement sees it. `text`: a value at the widest it will soon be ("888" for "9"), so nothing jumps
 * while it changes, or with `words` a text that may take several lines; for a button or switch its name. `note`: what a
 * button shows under its name. `alone`: the only block, which has the card for itself (set here). `sign`: a button with a
 * symbol, which stands above its name where both have room; a text that gives way to a sign where it would be cut (one of a
 * later version). */
export interface Part { type: BlockType; size?: "s" | "m" | "l"; label?: string; text: string; unit?: string; words?: boolean; note?: string; alone?: boolean; sign?: boolean }
/** How a block is drawn, sizes in px at the normal text size. "stack": caption above the value, a switch above its name;
 * "side": the ring (with its number in it) or the switch beside the words; "sign": a small ring in front of caption and
 * value; "line": caption at the left, value at the right, a switch only as the colour of its surface. `mark`: a ring's diameter,
 * the height of a bar, a graph, a switch or a button's symbol (0: no room), or the side of a sign in place of a text. `bare`: without its unit, note or (over a sign) caption, which has no room. `whole`: nothing of it
 * is cut; `good`: how well it reads. */
export interface Face { look: "stack" | "side" | "sign" | "line"; label: number; font: number; lines: number; mark: number; bare?: boolean; whole: boolean; good: number }
/** `tracks`: columns of the raster in which each block takes its `spans`; null: one row or column, as built. `pad`: the margin
 * inside a block, at its sides and above and below. */
export interface PanelPlan { tracks: number | null; spans: number[]; gap: number; pad: readonly [number, number]; faces: Face[] }
/** `target`: the least side of a button (a finger's 44 px where the PC has a touch screen). */
export interface PanelRoom { width: number; height: number; target?: number }

const LINE = 1.28, NUMBER = 1.14, SPACE = .29;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
/** Bold letters are a little wider than the mean widths. */
const em = (text: string) => nameWidth(text, 1) * 1.05;
const pressed = (p: Part) => p.type === "button" || p.type === "toggle";
const weight = (p: Part) => ({ s: .6, m: 1, l: 1.8 })[p.size ?? "m"];

/** Lines of `room` em a text takes, broken only between words (`long`: one of them is wider). */
function wrap(text: string, room: number) {
  let lines = 1, used = 0, long = false;
  for (const word of text.trim().split(/\s+/)) {
    const width = em(word);
    if (width > room) long = true;
    if (used && used + SPACE + width > room) { lines++; used = width; } else used += (used && SPACE) + width;
  }
  return { lines, long };
}
/** The largest letters from `most` down to `least` in which a text stands whole in `w` × `h`; a little smaller where that
 * saves a line. */
function wordsFit(text: string, w: number, h: number, most: number, least: number) {
  for (let font = Math.max(least, most); ; font = Math.max(least, font * .95)) {
    const { lines, long } = wrap(text, w / font), room = Math.floor(h / (font * LINE) + .04), whole = !long && lines <= room;
    if (!whole && font > least) continue;
    if (whole && lines > 1) for (let less = font; less >= Math.max(least, .8 * font); less *= .97) if (wrap(text, w / less).lines < lines) return { font: less, lines: lines - 1, whole };
    return { font, lines: clamp(1, lines, Math.max(1, room)), whole };
  }
}
/** Width of a value with its unit, which is half as large but never below 12 px. */
const across = (p: Part, font: number) => em(p.text) * font + (p.unit ? 2 + em(p.unit) * Math.max(12, font * .5) : 0);
/** The largest value from `most` down to `least` in `room` px. */
function valueFit(p: Part, room: number, most: number, least: number) {
  let font = Math.max(least, most);
  while (font > least && across(p, font) > room) font = Math.max(least, font * .96);
  return font;
}

/** A look asked for: that of a value; of a ring also "dial", the ring above or below its caption with the number in it, and
 * "side", the same with the caption beside it. "stack" and "line" are the number without its ring. */
type Look = Face["look"] | "dial";
/** A block that shows something, in `w` × `h` px inside its margin (`only`: in this look). Its unit goes before its value is
 * cut. */
function reading(p: Part, w: number, h: number, only?: Look): Face {
  const full = shown(p, w, h, only);
  return full.whole || !p.unit ? full : unitless(p, w, h, only);
}
function unitless(p: Part, w: number, h: number, only?: Look): Face {
  const bare = shown({ ...p, unit: undefined }, w, h, only);
  return { ...bare, bare: true, good: bare.good - .3 };
}
function shown(p: Part, w: number, h: number, only?: Look): Face {
  const caption = clamp(12, Math.min(8.6 + .04 * w, 10 + (p.alone ? .045 : .03) * h), p.alone ? 30 : 20), top = p.alone ? 220 : p.size === "l" ? 168 : 120, share = p.alone ? .6 : .46;
  const face = (part: Partial<Face> & Pick<Face, "font" | "whole">): Face => ({ look: "stack", label: 12, lines: 1, mark: 0, ...part, good: part.good ?? Math.min(part.font / 18, 1.6) - (part.whole ? 0 : 1) });
  if (p.type === "image") return face({ font: 13, whole: true, good: 1.2 });
  const label = p.label ? wordsFit(p.label, w, Math.max(16, h * .3), caption, 12) : null, head = label ? label.lines * label.font * LINE + 2 : 0, rest = h - head;
  const named = { label: label?.font ?? 12 }, titled = label?.whole ?? true;

  if (p.type === "text") {
    const story = p.text.length > 24, below = (title: typeof label) => {
      const rest = h - (title ? title.lines * title.font * LINE + 2 : 0), titled = title?.whole ?? true;
      const words = wordsFit(p.text, w, rest, story ? clamp(14, 9 + .045 * Math.min(w, h * 2), 26) : Math.min(.5 * rest, 10 + .11 * w, p.alone ? 110 : p.size === "l" ? 64 : 48), 13), whole = words.whole && titled;
      return { rest, titled, all: { ...words, label: title?.font ?? 12, whole, good: Math.min(words.font / 16, 1.4) - (whole ? 0 : 1) } };
    };
    const first = below(label);
    if (!p.sign || first.all.whole) return face(first.all);
    // Before the sentence gives way to its sign, the caption takes the smallest letters in all the lines it needs.
    const { rest, titled, all } = p.label ? below(wordsFit(p.label, w, .6 * h, 12, 12)) : first, bare = !titled || rest < 16, alone = below(null).all;
    // The name goes before the sentence does: that one says why the block shows nothing.
    return face(all.whole ? all : alone.whole ? { ...alone, bare: true } : { ...all, bare, mark: Math.min(26, w, bare ? h : rest) });
  }

  // One line: caption at the left, value at the right; a graph stands between them, a bar below.
  const line = (least = false): Face => {
    const bar = p.type === "bar" ? clamp(4, .1 * h, 16) : 0, tall = bar ? h - bar - clamp(3, .06 * h, 10) : h;
    let small = p.label && !least ? clamp(12, .4 * tall, p.type === "bar" ? caption : 17) : 12;
    if (p.label && em(p.label) * small > .55 * w) small = 12;
    const own = p.label ? em(p.label) * small + 10 : 0, most = Math.min(tall / NUMBER, p.type === "bar" ? 64 : 34);
    const words = p.words ? wordsFit(p.text, w - own, tall, Math.min(most, 22), 13) : null, font = words?.font ?? valueFit(p, w - own, most, 13);
    const whole = own < w && tall >= 12 * LINE && (words ? words.whole : own + across(p, font) <= w && font * 1.05 <= tall);
    // A higher block has larger captions, but never at the price of its value or its unit.
    if (!whole && small > 12) return line(true);
    const free = w - own - across(p, font) - 14;
    return face({ look: "line", label: small, font, lines: words?.lines ?? 1, mark: bar || (p.type === "graph" && free > 36 ? Math.min(.8 * h, 40) : 0), whole });
  };
  /** The value under its caption, as large as `most` and calm beside its margins; small ones may use all of the width. */
  const below = (most: number, room = w) => Math.max(valueFit(p, .76 * room, most, 1), valueFit(p, room, Math.min(most, 18), 13));

  if (p.type === "bar") {
    const flat = line();
    if (flat.whole) return flat;
    const mark = clamp(4, .1 * h, 16), font = below(Math.min(.4 * h, (rest - mark - 5) / NUMBER, 64));
    const whole = titled && across(p, font) <= w && head + font * NUMBER + 5 + mark <= h;
    return whole ? face({ ...named, font, mark, whole }) : flat;
  }
  if (p.type === "ring") {
    // On a flat block the ring takes the whole height and the caption stands beside it.
    const dial = !only || only === "dial" || only === "side", beside = !!p.label && (only ? only === "side" : w > 1.9 * h), mark = beside ? Math.min(h, p.alone ? 460 : 300) : Math.min(w, rest, p.alone ? 460 : 340);
    const font = valueFit(p, .68 * mark, .27 * mark, 1), side = beside ? wordsFit(p.label!, w - mark - 14, h, clamp(12, .17 * h, 30), 12) : null;
    const captioned = side?.whole ?? titled;
    if (dial && font >= (beside ? 16 : 12) && (captioned || only)) return face({ look: beside ? "side" : "stack", label: side?.font ?? named.label, font, mark, whole: captioned, good: Math.min(mark / 60, 1.6) - (captioned ? 0 : 1) });
    // Too small to hold its number it is a sign in front of it, or the number stands alone.
    const sign = clamp(14, h, 60), room = w - sign - 10, title = wordsFit(p.label || " ", room, 16, 12, 12), value = below(Math.min(.5 * h, (h - (p.label ? 17 : 0)) / NUMBER), room);
    if ((!only || only === "sign") && title.whole && value >= 13 && across(p, value) <= room && (p.label ? 17 : 0) + value * NUMBER <= h + .5) return face({ look: "sign", font: value, mark: sign, whole: true });
  }
  if (p.type === "graph") {
    // The curve keeps the lower part for itself, no number stands on it.
    const font = below(Math.min(.3 * h, top)), mark = rest - font * NUMBER - 4, whole = titled && across(p, font) <= w && mark >= Math.max(20, .28 * h);
    if (whole) return face({ ...named, font, mark, whole });
    // Without room for its curve it is a number like the others.
    const flat = line();
    if (flat.whole || only) return flat;
  }
  const words = p.words ? wordsFit(p.text, w, rest, Math.min(share * h, 10 + .1 * w, p.alone ? 90 : 44), 13) : null;
  const font = words?.font ?? below(Math.min(share * h, rest / NUMBER, top));
  const whole = titled && (words ? words.whole : across(p, font) <= w && head + font * NUMBER <= h + .5);
  const stack = face({ ...named, font, lines: words?.lines ?? 1, whole });
  // A look the block has no room for is none: its number would stand there without what was asked for.
  if (only && only !== "stack" && only !== "line") return { ...stack, whole: false };
  if (only ? only === "stack" : whole && h >= 44) return stack;
  const flat = line();
  return only || flat.whole || !whole ? flat : stack;
}

/** A button or switch (`only`: a switch in this look). */
function control(p: Part, w: number, h: number, only?: Face["look"]): Face {
  const most = clamp(13, Math.max(Math.min(.42 * h, 24), 9 + .1 * Math.min(w, 1.6 * h)), 34), note = p.note ? Math.max(12, Math.min(16, .14 * h)) * LINE : 0;
  const face = (look: Face["look"], words: { font: number; lines: number; whole: boolean }, mark = 0, bare = false): Face =>
    ({ look, label: 12, ...words, mark, bare, good: Math.min(words.font / 16, 1.5) - (words.whole ? 0 : 1) - Math.max(0, .4 * Math.log(h / w / 1.4)) });
  if (p.type === "button") {
    const sign = clamp(18, .3 * (h - note), 44), rest = h - note - sign - 6, signed = p.sign && rest >= 12 * LINE ? wordsFit(p.text, w, rest, most, 12) : null;
    if (signed?.whole) return face("stack", signed, sign);
    const words = wordsFit(p.text, w, h - note, most, 12);
    return words.whole || !note ? face("stack", words) : face("stack", wordsFit(p.text, w, h, most, 12), 0, true);
  }
  const beside = clamp(14, h < 44 ? .4 * h : .3 * h, 34), side = face("side", wordsFit(p.text, w - beside * 1.77 - Math.min(.4 * beside, 10), h, most, 12), beside);
  // Never wider than two thirds of its part: a switch is 1.77 times as wide as high.
  const high = clamp(16, Math.min(.26 * h, .37 * w), 44), over = wordsFit(p.text, w, h - high - 5, most, 12), stack = face("stack", high * 1.77 > w ? { ...over, whole: false } : over, high);
  if (only ? only === "stack" : stack.whole && (!side.whole || stack.font > 1.45 * side.font)) return stack;
  // Without room for a switch its surface alone says that it is on.
  return !only && side.whole ? side : face("line", wordsFit(p.text, w, h, most, 12));
}

/** All faces for the places of an arrangement; blocks of one rank get one size. */
function draw(parts: readonly Part[], places: readonly PanelRoom[], [sides, ends]: PanelPlan["pad"]): Face[] {
  const inside = (i: number) => [Math.max(1, places[i].width - 2 * sides), Math.max(1, places[i].height - 2 * ends)] as const;
  let faces = parts.map((p, i) => (pressed(p) ? control(p, ...inside(i)) : reading(p, ...inside(i))));
  // All switches stand the same way, and so do all values where they can.
  for (const type of ["toggle", "value"] as const) {
    const all = parts.flatMap((p, i) => (p.type === type ? [i] : []));
    if (new Set(all.map((i) => faces[i].look)).size <= 1) continue;
    for (const look of ["stack", "line"] as const) {
      const same = faces.map((face, i) => (all.includes(i) ? (type === "toggle" ? control : reading)(parts[i], ...inside(i), look) : face));
      if (all.every((i) => (same[i].whole && !same[i].bare) || !faces[i].whole) || (type === "toggle" && look === "line")) { faces = same; break; }
    }
  }
  // Rings of one size are one rank: all of them a ring in the same place, or none.
  const kind = (face: Face) => `${face.look} ${face.mark > 0} ${!!face.bare}`;
  for (const size of ["s", "m", "l"] as const) {
    const all = parts.flatMap((p, i) => (p.type === "ring" && (p.size ?? "m") === size ? [i] : []));
    if (new Set(all.map((i) => kind(faces[i]))).size <= 1) continue;
    let best: { faces: Face[]; lost: number } | null = null;
    for (const make of [reading, unitless]) for (const look of ["dial", "side", "sign", "stack", "line"] as const) {
      const same = all.map((i) => (make === reading ? shown : unitless)(parts[i], ...inside(i), look)), lost = same.filter((face) => !face.whole || face.bare).length;
      if (new Set(same.map(kind)).size === 1 && (!best || lost < best.lost)) best = { faces: same, lost };
    }
    if (best) all.forEach((i, n) => { faces[i] = best.faces[n]; });
  }
  const level = (list: Face[], key: "font" | "label" | "mark") => { const least = Math.min(...list.map((face) => face[key])); for (const face of list) face[key] = least; };
  const of = (test: (p: Part, face: Face) => boolean) => faces.filter((face, i) => test(parts[i], face));
  for (const side of [true, false]) level(of((p, face) => !pressed(p) && !!p.label && (face.look === "side") === side), "label");
  level(of(pressed), "font");
  level(of((p) => p.type === "toggle"), "mark");
  level(of((p) => !!p.sign), "mark");
  for (const size of ["s", "m", "l"] as const) {
    for (const ring of [true, false]) level(of((p, face) => (p.size ?? "m") === size && !p.words && !pressed(p) && p.type !== "text" && p.type !== "image" && (p.type === "ring" && (face.look === "side" || (face.look === "stack" && face.mark > 0))) === ring), "font");
  }
  // Where every part has an equal place a small one alone in its rank would get the largest letters.
  for (const [i, small] of faces.entries()) if (parts[i].size === "s") for (const [j, usual] of faces.entries()) if ((parts[j].size ?? "m") === "m" && parts[j].type === parts[i].type && usual.look === small.look && !pressed(parts[j]) && !parts[i].words && !parts[j].words) small.font = Math.min(small.font, usual.font);
  return faces;
}

interface Raster { tracks: number; rows: number; spans: number[] }
/** The builder's raster: a large block takes two of its columns. */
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

/** The blocks' places and sizes on a card with `room` px for them (at the normal text size: with larger letters a card is
 * arranged like a smaller one). Before it is measured: as in the builder. */
export function panelPlan(blocks: readonly Part[], wish: Pick<CustomWidget, "layout" | "columns">, room: PanelRoom): PanelPlan {
  const count = blocks.length, parts = count === 1 ? blocks.map((block) => ({ ...block, alone: true })) : blocks, target = room.target ?? 32, known = room.width > 0 && room.height > 0, { width, height } = known ? room : { width: 320, height: 200 };
  const gap = clamp(4, Math.min(.0215 * width, 2 + .04 * height), 14), buttons = parts.every(pressed), rings = parts.some((p) => p.type === "ring");
  // A ring that became a number has lost something, too; three of them more than one large ring whose caption is cut, but less
  // than a small one with a cut caption.
  const loss = (face: Face, i: number) => (face.whole && !face.bare ? 0 : parts[i].type !== "ring" || !face.mark || face.whole ? 1 : face.mark >= 70 ? .9 : 1.6) + (parts[i].type === "ring" && !face.mark ? .5 : 0);
  const judge = (places: PanelRoom[]) => {
    const least = { width: Math.min(...places.map((place) => place.width)), height: Math.min(...places.map((place) => place.height)) };
    const pad = [clamp(3, Math.min(.06 * least.width, .3 * least.height), 14), clamp(2, .09 * least.height, 14)] as const, faces = draw(parts, places, pad);
    // A strip far higher than wide, or wider than the eye follows, reads worse than its letters say.
    const strip = Math.max(...places.map((place) => Math.max(place.height / place.width / (buttons ? 2.4 : 3.4), place.width / 860)));
    const small = parts.some((p, i) => pressed(p) && Math.min(places[i].width, places[i].height) < target), good = faces.map((face) => face.good);
    // A number wider or higher than its block says nothing at all: worse than captions that are cut. A button far too small
    // to hit is worse than two names that are.
    const gone = parts.filter((p, i) => !pressed(p) && !p.words && !faces[i].whole && (em(p.text) * 13 > places[i].width - 2 * pad[0] || places[i].height < 13 * NUMBER)).length;
    const tiny = parts.some((p, i) => pressed(p) && Math.min(places[i].width, places[i].height) < .8 * target);
    return { pad, faces, strip, clean: !gone && !small && faces.every((face) => face.whole && !face.bare), lost: sum(faces.map(loss)) + 2 * gone + 2 * Number(small) + Number(tiny), score: Math.min(...good) + .2 * sum(good) / count - (strip > 1 ? .5 * Math.log(strip) + .1 : 0) - (small ? .6 : 0) };
  };
  if (!count) return { tracks: null, spans: [], gap, pad: [6, 6], faces: [] };
  const inRaster = ({ tracks, rows, spans }: Raster) => spans.map((span) => ({ width: (width - gap * (tracks - 1)) / tracks * span + gap * (span - 1), height: (height - gap * (rows - 1)) / rows }));
  const raster = wish.layout === "grid" ? built(parts, wish.columns ?? 2) : null, total = sum(parts.map(weight)), free = gap * (count - 1);
  const own = judge(raster ? inRaster(raster) : parts.map((p) => (wish.layout === "row" ? { width: (width - free) * weight(p) / total, height } : { width, height: (height - free) * weight(p) / total })));
  const kept: PanelPlan = { tracks: raster?.tracks ?? null, spans: raster?.spans ?? [], gap, pad: own.pad, faces: own.faces };
  if (!known || count < 2 || (own.clean && own.strip <= 1)) return kept;
  let best: { plan: PanelPlan; lost: number; cost: number; score: number } | null = null;
  for (let cols = 1; cols <= count; cols++) {
    const other = filled(count, cols), { tracks, spans } = other, tried = judge(inRaster(other));
    // A last row with fewer, wider blocks looks less even; most of all buttons, which should be equal. One more block that
    // reads whole is not worth it.
    const uneven = new Set(spans).size > 1, cost = tried.lost + (uneven ? (count <= 6 && rings ? .25 : 1.5) : 0), score = tried.score - (uneven ? (buttons ? .3 : .12) : 0);
    if (!best || cost < best.cost || (cost === best.cost && score > best.score + 1e-6)) best = { plan: { tracks, spans, gap, pad: tried.pad, faces: tried.faces }, lost: tried.lost, cost, score };
  }
  return best && (best.lost < own.lost || (best.lost === own.lost && best.score > own.score + .1)) ? best.plan : kept;
}
