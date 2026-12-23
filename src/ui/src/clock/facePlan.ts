// How a clock fills its card on a phone or tablet: what it shows, where it stands and how large it is. A card there can
// have any size from about 93 × 58 px up to the whole page, and only the texts' real widths say what fits: container
// queries cannot see them.
//
// What a card shows goes in steps (faceSteps): the time, then its place, AM/PM, the date, the calendar week, the seconds,
// the whole date. Every step has all of the steps before it, and a card takes the last one with which the time still is
// large enough (`min`) and the texts leave it its room (`most`). Whatever fits a card this way also fits every larger one,
// so a larger card never shows less. Within a step the forms compete – the time as a row or, in a tall card, hours above
// minutes, the texts below the time or beside it – and the largest time wins.
// Pure: the faces measure their card and their fonts (useFacePlan.tsx) and draw the plan (ClockFace.tsx, designs.tsx).
// The PC keeps the stylesheet's sizes.
import type { DateStep } from "./clockTime";

/** The card in CSS pixels, and the person's text size (--font-scale). */
export interface FaceBox { width: number; height: number; scale: number }
export interface Size { w: number; h: number }
/** Width of a text per pixel of font size, in the font it is drawn with: the face's digits, a time as a text, the place's
 * name, the texts in the LCD's housing, every other text. */
export type Em = (text: string, kind?: "text" | "place" | "strip" | "strong" | "digits") => number;

/** A text beside or below the time. `size`: its font size against the plan's text size; `offset`: drawn dimmed behind the
 * place's name. */
export interface FaceText {
  key: "zone" | "time" | "date" | "line" | "sun" | "dots" | "strip"; lines: readonly string[]; size?: number; offset?: string;
  /** Its width per pixel of the plan's text size where not just its lines are drawn. */
  wide?: number;
  /** A time in digits that only repeats what the clock's hands say. */
  again?: boolean;
}
export interface FaceCandidate {
  /** Which form of the design this is; the face draws by it. */
  name: string;
  /** The time's size at a unit (font size, card height, ring …), or null where the unit cannot be. */
  block: (unit: number) => Size | null;
  /** Lines of the time (hours above minutes: 2). Texts below it are written against one of them. */
  rows?: number;
  /** How much it shows (0 = the least); each step has everything of the steps before it. */
  step?: number;
  /** Room a font's box needs above and below the time's own (tight) lines, per unit: it must stay inside the card. */
  bleed?: number;
  /** Narrows the time's own strip of texts by this much per unit (the LCD's housing). */
  inset?: number;
  /** The least unit (px): a card too small for it shows a lower step. */
  min?: number;
  max?: number;
  /** The most of the card its texts may take at their smallest: of its width beside the time, of its height below it. */
  most?: Partial<Size>;
  texts?: readonly FaceText[];
  beside?: boolean;
  /** Draws the date itself, inside its block. */
  dated?: boolean;
  /** Its texts keep the person's text size (12 px × --font-scale at least) instead of only 12 px. */
  full?: boolean;
  /** Size of its texts against the time's height; 1 = as beside large digits. */
  write?: number;
  /** What this form is worth against the others of its step at the same unit: 0.7 = taken only when it is 1.43 times as large. */
  value: number;
}
/** The card's inner edge: left and right (x), above and below (y). */
export interface Edge { x: number; y: number }
export interface FacePlan { name: string; beside: boolean; unit: number; text: number; texts: readonly FaceText[]; pad: Edge; gap: number }

const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Nothing is written smaller (DESIGN_SYSTEM.md), and no text beside or below the time larger. */
export const smallestText = 12, largestText = 44;
/** Line height of the texts beside and below the time. */
export const textLine = 1.22;
/** Each edge grows with its own side: a wider card never has less height for its face. On a flat card every pixel above and
 * below makes the time larger, and what stands there is in the middle, away from the round corners. */
export const facePad = (box: FaceBox): Edge => ({ x: clamp(7, box.width * .06, 16), y: clamp(5, box.height * .07, 16) });
/** The room inside it. */
export const faceRoom = (box: FaceBox): Size => { const pad = facePad(box); return { w: Math.min(box.width - 2 * pad.x, box.width * .88), h: box.height - 2 * pad.y }; };

/** The largest unit up to `high` a condition holds for (it holds for every smaller one), in quarters of a pixel; 0 when none
 * does. */
export function largest(high: number, holds: (unit: number) => boolean): number {
  let low = 0, above = Math.floor(high * 4) + 1;
  while (above - low > 1) { const middle = (low + above) >> 1; if (holds(middle / 4)) low = middle; else above = middle; }
  return low / 4;
}

/** A card too small for its time inside the usual edge has the time alone, close to its sides. */
const closeEdge: Edge = { x: 4, y: 3 };
/** The best candidate for a card, each at its largest unit: of the last step that has one that fits. Null when none does. */
export function planFace(box: FaceBox, candidates: readonly FaceCandidate[], em: Em, edge?: Edge): FacePlan | null {
  const pad = edge ?? facePad(box), inner = edge ? { w: box.width - 2 * edge.x, h: box.height - 2 * edge.y } : faceRoom(box);
  if (inner.w <= 0 || inner.h <= 0) return null;
  /** The texts' room: what a flat card has more of by its narrow edge is for the time alone. */
  const high = edge ? inner.h : Math.min(inner.h, box.height - 14);
  /** A candidate at its largest unit, or null. `tight`: its texts as small as they must be. */
  const fit = (c: FaceCandidate, tight: boolean) => {
    const texts = c.texts ?? [], small = smallestText * (c.full ? Math.max(1, box.scale) : 1);
    const tall = texts.reduce((sum, x) => sum + x.lines.length * (x.size ?? 1), 0) * textLine;
    // Below the time: the place stands above it, the others under it.
    const gaps = c.beside ? 1 : new Set(texts.map((x) => x.key === "zone")).size;
    const kind = (x: FaceText) => x.key === "time" ? "strong" : x.key === "zone" ? "place" : x.key === "strip" ? "strip" : "text";
    const wide = texts.map((x) => ({ inset: x.key === "strip" ? c.inset ?? 0 : 0, w: x.wide ?? Math.max(...x.lines.map((line) => em(line, kind(x)))) * (x.size ?? 1) }));
    // What the texts take from the time; a time written as a text among them is the clock itself, unless it has hands.
    const beyond = texts.flatMap((x, i) => (x.key === "time" && !x.again ? [] : [{ w: wide[i].w, h: x.lines.length * (x.size ?? 1) * textLine }])), { w: across = 1, h: down = 1 } = c.most ?? {};
    if (beyond.length && (c.beside ? Math.max(...beyond.map((x) => x.w)) * small + 10 > across * inner.w
      : beyond.reduce((sum, x) => sum + x.h, 0) * small + 3 * gaps > down * high)) return null;
    /** Text size and gap at a unit, or null when something does not fit. */
    const at = (unit: number) => {
      const main = c.block(unit), bleed = (c.bleed ?? 0) * unit;
      if (!main || main.w > inner.w || main.h > Math.min(inner.h, box.height - 2 * bleed)) return null;
      if (!tall) return { text: 0, gap: 0, share: 1 };
      const gap = c.beside ? clamp(10, main.h * .2, 34) : clamp(3, main.h * .09, 22);
      const room = c.beside ? inner.w - main.w - gap : inner.w, across = Math.min(...wide.map((x) => (room - (c.beside ? 0 : x.inset * unit)) / x.w));
      const down = (c.beside ? high : Math.min(inner.h, box.height - 2 * bleed) - main.h - gaps * gap) / tall;
      // Large print (--font-scale) grows with the time as well: a small one stays the largest thing on its card.
      const by = (height: number) => Math.min(clamp(13 * box.scale, height * (c.beside ? .27 : .2) * (c.write ?? 1), largestText), Math.max(small, 13, height * .55));
      // Below hours above minutes the texts are as large as below one line of them, or larger where the card has the room.
      const line = c.beside ? main.h : main.h / (c.rows ?? 1), wanted = by(line), text = Math.min(Math.max(wanted, Math.min(by(main.h), down * .6)), across, down);
      // A long date below the time may be as wide as the card; small print by a large time would look lost.
      const least = c.beside ? wanted * (tight ? .5 : .8) : Math.max(tight ? 0 : Math.min(wanted, across), Math.min(line * (tight ? .05 : .08), largestText));
      return text >= Math.max(small, least) ? { text, gap, share: text / wanted } : null;
    };
    const unit = largest(Math.min(c.max ?? Infinity, 2 * Math.max(box.width, box.height)), (u) => at(u) !== null);
    const found = unit > 0 && unit >= (c.min ?? 0) ? at(unit) : null;
    if (!found || !tall) return found && { unit, ...found };
    // The time stays the largest thing on the card (a picture of the time has it as a text): beside it the texts are at
    // most half as high, and below it they never are more than the clock itself.
    const { h } = c.block(unit)!;
    if (!c.beside) return tall * small <= 1.35 * h ? { unit, ...found } : null;
    const text = texts.some((x) => x.key === "time") ? found.text : Math.min(found.text, h / Math.max(2.1, tall * .62));
    return text >= small ? { ...found, unit, text } : null;
  };
  const step = (c: FaceCandidate) => c.step ?? 0;
  let best: (FacePlan & { step: number; score: number }) | null = null;
  for (const c of [...candidates].sort((a, b) => step(b) - step(a))) {
    if (best && step(c) < best.step) break;
    for (const tight of c.texts?.length ? [false, true] : [false]) {
      // Of two forms with about the same time the one with the larger texts.
      const found = fit(c, tight), score = found ? found.unit * c.value * (tight ? .85 : 1) * found.share ** .15 : 0;
      if (found && (!best || score > best.score * 1.0001))
        best = { name: c.name, beside: !!c.beside, unit: found.unit, text: Math.floor(found.text * 4) / 4, texts: c.texts ?? [], pad, gap: Math.round(found.gap), step: step(c), score };
    }
  }
  if (!best) return edge ? null : planFace(box, candidates.filter((c) => !c.step), em, closeEdge);
  const { score: _, step: __, ...plan } = best;
  return plan;
}

/** The place's line on a card: its name with the offset, on a narrow card the name alone. A name of one's own can be longer
 * than the card, then it ends early. */
export function placeText(box: FaceBox, name: string, offset: string, em: Em): FaceText[] {
  if (!name) return [];
  const most = faceRoom(box).w / smallestText, whole = em(offset ? `${name} ${offset}` : name, "place");
  return [{ key: "zone", lines: [name], ...(whole <= most ? { offset, wide: whole } : { wide: Math.min(em(name, "place"), most) }) }];
}

/** What a step adds to the one before it, and what its forms show of the time: AM/PM (with 12 h) and the seconds (when
 * chosen) from their own step on. */
export interface FaceStep { part: "time" | "place" | "ampm" | "least" | "brief" | "week" | "seconds" | "whole"; ampm: boolean; seconds: boolean; date?: DateStep }
/** The room the texts of a step may take (FaceCandidate.most): the date's short form is worth more of it than the long one.
 * Beside a round picture of the time, which cannot use a wide card anyway, a form may give them more. */
const textShare: Record<FaceStep["part"], Size> = { time: { w: 1, h: 1 }, place: { w: .7, h: .62 }, ampm: { w: .7, h: .62 }, least: { w: .55, h: .5 }, brief: { w: .5, h: .5 }, week: { w: .46, h: .46 }, seconds: { w: .46, h: .46 }, whole: { w: .44, h: .41 } };
/** The candidates of a face, step by step. AM/PM belongs to the time: only a card too small for it has the time and its
 * place alone. `forms`: the design's forms for a step with their least size; the place, the form's own texts and the
 * date's ways of writing stand below the time or, unless the form says where, beside it. */
export function faceSteps(o: { hour12: boolean; seconds: boolean }, place: readonly FaceText[], dates: readonly DateStep[], forms: (step: FaceStep) => readonly FaceCandidate[]): FaceCandidate[] {
  const steps: FaceCandidate[][] = [], dateOf = (part: DateStep["part"]) => dates.find((x) => x.part === part);
  const add = (part: FaceStep["part"], date?: DateStep, seconds = false) => {
    steps.push(forms({ part, ampm: o.hour12 && part !== "time" && part !== "place", seconds, date }).flatMap((form) => (date && !form.dated ? date.lines : [null]).flatMap((lines, i) => {
      const texts = [...(part === "time" ? [] : place), ...(form.texts ?? []), ...(lines ? [{ key: "date" as const, lines }] : [])];
      const one = { ...form, most: { ...textShare[part], ...form.most }, texts, step: steps.length, value: form.value * (1 - .02 * i) };
      return texts.length && form.beside === undefined ? [one, { ...one, beside: true, value: one.value * .95 }] : [one];
    })));
  };
  const least = dateOf("least"), brief = dateOf("brief"), week = dateOf("week"), whole = dateOf("whole");
  add("time");
  if (place.length) add("place");
  if (o.hour12) add("ampm");
  if (least) add("least", least);
  if (brief) add("brief", brief);
  if (week) add("week", week);
  if (o.seconds) add("seconds", week ?? brief ?? least, true);
  if (whole) add("whole", whole, o.seconds);
  return steps.flat();
}

/** A time whose size grows evenly with its unit. */
export const even = (w: number, h: number) => (unit: number) => ({ w: unit * w, h: unit * h });
/** Font size of a small text behind the digits: a share of the unit, never under 12 px. */
export const smallSize = (unit: number, share: number) => Math.max(smallestText, unit * share);
/** Width of a small text behind the digits at a unit: its font is a share of it, the gap before it `gap` of its own size. */
export const behind = (em: Em, text: string, share: number, gap = .4) => { const w = em(text, "strong") + gap; return (unit: number) => smallSize(unit, share) * w; };

/** The forms of a time made of digits: a row, and hours above minutes for a tall card. */
export interface DigitForms {
  /** Size per unit: the row, hours above minutes, and the height of a digit. */
  row: Size; tower: Size; tall: number;
  /** Width of the seconds and of AM/PM at a unit, with the gap before them; `shared`: they stand one above the other.
   * `side`: of a smaller AM/PM behind the minutes of a tower, which leaves the digits their width. */
  seconds: (unit: number) => number; ampm: (unit: number) => number; side?: (unit: number) => number; shared?: boolean;
  /** Height of the seconds' line under a tower, per unit. */
  extra: number;
  /** The unit from which on AM/PM has room inside a tower's hours (the Flip's card). */
  corner?: number;
  bleed?: number;
  /** Hours above minutes are what this design is: only a flat card has them side by side. */
  stands?: boolean;
  /** The share of a card's width its texts may take beside the time, where they are written wider than usual. */
  wide?: number;
}
/** The digits' height (px) from which on a card shows more than the time: what is not the time or the date comes only to
 * digits that stay large, above all in a tower, whose digits could stand in a row. */
const digitFrom: Record<FaceStep["part"], number> = { time: 0, place: 11, ampm: 12, least: 12, brief: 12, week: 20, seconds: 21, whole: 21 };
/** Below this height (px) two rows of digits would be too small to read from a distance. */
export const flatCard = 80;
/** Seconds and AM/PM stand behind a row; under a tower the seconds have a line of their own (with AM/PM behind them), while
 * AM/PM alone stands behind the minutes, or inside the hours ("corner"): never on a line by itself. */
export function digitForms(d: DigitForms, { part, ampm, seconds }: FaceStep, box: FaceBox): FaceCandidate[] {
  const after = (unit: number) => { const s = seconds ? d.seconds(unit) : 0, a = ampm ? d.ampm(unit) : 0; return d.shared ? Math.max(s, a) : s + a; };
  const under = (unit: number, half: boolean) => d.seconds(unit) + (half ? d.ampm(unit) : 0);
  const name = `${seconds ? " seconds" : ""}${ampm ? " ampm" : ""}`, more = part === "week" || part === "seconds" || part === "whole";
  // Hours above minutes are narrow: beside them the texts may have more of the card.
  const one = { bleed: d.bleed, min: digitFrom[part] / d.tall, full: more, ...(d.stands || d.wide ? { most: { w: d.wide ?? .6 } } : {}) };
  // A row is what a clock looks like; the taller a card is against its width, the more it is for hours above minutes.
  const stacked = .68 + .2 * clamp(0, (box.height / box.width - 1) * 6, 1);
  const tower = (name: string, half: boolean, min = 0): FaceCandidate => ({ ...one, name, rows: 2, min: Math.max(min, one.min * (!more ? 1 : d.stands ? 1.15 : 1.2)), value: min ? stacked * 1.1 : stacked,
    block: seconds ? (u) => ({ w: Math.max(d.tower.w * u, under(u, half)), h: (d.tower.h + d.extra) * u }) : (u) => ({ w: d.tower.w * u + (half ? (d.side ?? d.ampm)(u) : 0), h: d.tower.h * u }) });
  const row = { ...one, name: `row${name}`, block: (u: number) => ({ w: d.row.w * u + after(u), h: d.row.h * u }), value: 1 };
  const towers = [tower(`tower${name}`, ampm), ...(ampm && d.corner ? [tower(`tower corner${name}`, false, d.corner)] : [])];
  return box.height < flatCard ? [row] : d.stands ? towers : [row, ...towers];
}

/** The ways a sentence can stand on lines, each with its least width, from one word on a line up to all on one. `words`:
 * their widths (ems). */
export function sentenceShapes(words: readonly number[], space: number): { lines: number; w: number }[] {
  const run = (from: number, to: number) => words.slice(from, to).reduce((sum, word) => sum + space + word, -space);
  const linesIn = (width: number) => { let lines = 1, from = 0; for (let to = 1; to <= words.length; to++) if (run(from, to) > width) { lines++; from = to - 1; } return lines; };
  const widths = words.flatMap((_, from) => words.slice(from).map((_, i) => run(from, from + i + 1))).filter((w) => w >= Math.max(...words)).sort((a, b) => a - b);
  const shapes = new Map<number, number>();
  for (const w of widths) { const lines = linesIn(w); if (!shapes.has(lines)) shapes.set(lines, w); }
  return [...shapes].map(([lines, w]) => ({ lines, w }));
}

/** A text on at most `count` lines, broken between words so that the longest line is as short as possible. */
export function splitLines(text: string, count: number): string[] {
  const words = text.split(" ");
  for (let limit = Math.max(...words.map((word) => word.length)); ; limit++) {
    const lines = [""];
    for (const word of words) { const last = lines[lines.length - 1]; if (!last) lines[lines.length - 1] = word; else if (last.length + 1 + word.length <= limit) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); }
    if (lines.length <= count) return lines;
  }
}

/** The font size (px) of a time in the middle of a ring over the date's lines, as large as all of them stay inside the free
 * circle of `radius` px; 0 when the lines alone do not. `time`: its width at a font size; `lines`: their widths, `line`:
 * their height with the gap between them. */
export const ringText = (radius: number, time: (size: number) => number, lines: readonly number[] = [], line = 0): number => largest(radius, (size) => {
  const bottom = (size + lines.length * line) / 2, inside = (y: number, w: number) => y < radius && w / 2 <= Math.sqrt(radius * radius - y * y);
  // The digits fill about 72 % of their line's height.
  return inside(bottom - size * .14, time(size)) && lines.every((w, i) => inside(Math.abs(bottom - (lines.length - 1 - i) * line), w));
});

/** How the world clock's places stand: beside each other, two by two, as rows with the name before the time (also in two
 * columns: pairs), or as rows with the name above it. */
export type WorldForm = "columns" | "grid" | "rows" | "pairs" | "stack";
/** A place as it is written: name, time, AM/PM ("" with 24 h), day and offset ("" for a single place). */
export interface WorldPlace { name: string; time: string; half: string; meta: string }
export interface WorldPlan {
  form: WorldForm; time: number; text: number; half: boolean; meta: boolean; pad: Edge;
  /** Name and time only fit side by side in closer letters (`closer`, designs.css data-tight). */
  tight?: boolean;
}
/** AM/PM behind a time of `unit` px. */
export const halfSize = (unit: number) => smallSize(unit, .38);
/** The largest times at which every place shows its name whole, in steps as the other faces: with AM/PM, then with day and
 * offset, as soon as the times stay large enough. On the smallest cards the rows stand close, and only a name longer than
 * the room beside its time ends early. */
export function planWorld(box: FaceBox, places: readonly WorldPlace[], em: Em): WorldPlan {
  const n = places.length, usual = facePad(box), small: Edge = { x: box.width < 120 ? 5 : usual.x, y: 4 }, closer = .02;
  const widest = (texts: readonly string[], kind: "text" | "place" | "strong", by = 0) => Math.max(...texts.map((x) => em(x, kind) - by * x.length));
  /** Rows on a wide card: names and times stay near each other, in its middle. `used`: their width with the gap. */
  const near = (used: number, least: number) => Math.max(least, (box.width - used * 1.25 - 16) / 2);
  // At ten o'clock nothing changes its place: every time has the room of a long one.
  const time = em("00:00", "strong"), halves = widest(places.map((x) => x.half), "strong"), name = widest(places.map((x) => x.name), "place"), extra = widest(places.map((x) => x.meta), "text");
  const forms = [["columns", 1], ...(n > 3 ? [["grid", 1], ["pairs", .9]] : []), ["rows", .97], ["stack", .92]] as [WorldForm, number][];
  const steps = [...(extra ? [{ half: halves > 0, meta: true, min: 30 }] : []), ...(halves ? [{ half: true, meta: false, min: smallestText }] : []), { half: false, meta: false, min: smallestText }];
  // Close rows stand off the sides as far as the longest name leaves room, 3 px of it for a font a little wider in small
  // print than measured (the closest rows have only these between name and time), and above and below as far as the first
  // and the last of them clear the card's round corners.
  const closeWidth = (half: boolean, by = 0) => (widest(places.map((x) => x.name), "place", by) + time - 5 * by + (half ? halves + .1 : 0)) * smallestText + (by ? 3 : 6);
  const close = (half: boolean): WorldPlan => {
    const tight = closeWidth(half) > box.width - 2 * small.x, used = closeWidth(half, tight ? closer : 0), free = Math.max(0, box.height - n * smallestText);
    return { form: "rows", time: smallestText, text: smallestText, half, meta: false, tight, pad: { x: near(used, clamp(3, (box.width - used - (tight ? 0 : 3)) / 2, 10)), y: clamp(Math.min(4, free / 2), (free - n * .75) / 2, 7) } };
  };
  for (const { half, meta, min } of steps) {
    // AM/PM comes before room between the rows.
    if (halves && !half && closeWidth(true, closer) <= box.width - 6) return close(true);
    let best: (WorldPlan & { score: number }) | null = null;
    const timeAt = (unit: number) => time * unit + (half ? halfSize(unit) * halves + unit * .1 : 0), wide = meta ? Math.max(name, extra) : name, lines = (meta ? 2 : 1) * textLine;
    // Name and time alone also stand close together, and close to the card's edge, where they do not fit otherwise.
    for (const [form, worth, air, pad] of forms.flatMap(([form, worth]) => [[form, worth, .18, usual], ...(meta ? [] : [[form, worth * .5, .08, small]])] as [WorldForm, number, number, Edge][])) {
      const w = Math.min(box.width - 2 * pad.x, box.width * .9), h = box.height - 2 * pad.y;
      const across = form === "columns" ? n : form === "grid" || form === "pairs" ? 2 : 1, down = Math.ceil(n / across), row = form === "rows" || form === "pairs";
      const cell = { w: w / across - (form === "pairs" ? 12 : across > 1 ? 14 : 0), h: h / down - (down > 1 ? clamp(2, h / down * air, 10) : 0) };
      /** The texts' size with times of `unit` px, or 0 when something does not fit. */
      const textAt = (unit: number) => {
        const high = row ? unit : unit * 1.05, share = Math.min(unit * .36, 40);
        // The digits' font is higher than their line, and none of it may leave the card.
        const over = h / down + 2 * pad.y - unit * 1.33;
        if (timeAt(unit) > cell.w || high > cell.h || over < 0) return 0;
        const text = Math.min(Math.max(13 * box.scale, share), (row ? cell.w - timeAt(unit) - 8 : cell.w) / wide, (row ? cell.h : meta ? cell.h - high : Math.min(cell.h - high, over)) / lines);
        // A name in small print beside or above a large time would look lost.
        return text >= Math.max(smallestText, share * .8) ? text : 0;
      };
      const unit = largest(box.height, (u) => textAt(u) > 0), text = textAt(unit);
      // Rows leave much of a wide card empty.
      const used = timeAt(unit) + wide * text, empty = form === "rows" ? Math.max(0, 1 - used / w - .35) : 0, score = unit * (worth - empty * .5);
      if (text && unit >= min && (!best || score > best.score)) best = { form, time: unit, text: Math.floor(text * 4) / 4, half, meta, pad: form === "rows" ? { ...pad, x: near(used + 8, pad.x) } : pad, score };
    }
    if (best) { const { score: _, ...plan } = best; return plan; }
  }
  return close(false);
}
