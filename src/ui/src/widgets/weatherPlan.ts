// How the weather fills its card, on the dashboard as on a phone or tablet: what is shown, where it stands and how large it
// is. A card can have any size from 94 × 58 px up to the whole page, and only the texts' real widths say what fits:
// container queries know neither them nor the person's text size nor the language. Everything is shown whole or not at
// all – as many hours and days as fit, a condition or a place only where it can be read to its end. Pure: WeatherCard.tsx
// measures the card and the fonts and draws the plan.
//
// The card has up to three zones: the weather now, the coming hours and the days. They stand in one to three columns
// (`shapes`). planWeather tries the shapes the card's form allows with every wording of "now", takes the richest one that
// keeps the temperature large, and gives the room that is left to the zones.

/** The least font sizes: of the temperature, of the condition and the place, of a time and its temperature, of a day, and of
 * the note about old weather. `days`: the card is so large that the days belong on it, if need be in one line. */
export interface LeastSizes { temp: number; label: number; time: number; hour: number; day: number; note: number; days: boolean }
/** The card in CSS pixels and the person's text size (--font-scale). `corner`: the side of a square in its top right
 * corner that belongs to another control (the media card's button over its weather side). `title`: a title row stands above,
 * its texts begin this far from the card's sides. `least`: dashboardSizes. */
export interface CardBox { width: number; height: number; scale: number; corner?: number; title?: number; least?: LeastSizes }
/** Width of a text per pixel of its font size, in the font it is drawn with: "value" stands out, "text" is plain. */
export type Em = (text: string, kind?: "text" | "value") => number;

export interface WeatherTexts {
  temp: string;
  /** The condition ("Teils bewölkt"). */
  label: string;
  place: string;
  /** Today's highest and lowest temperature, if the answer has them. */
  range: { high: string; low: string } | null;
  /** The coming hours. */
  hours: readonly { time: string; temp: string; label: string }[];
  /** The days, today first. */
  days: readonly { name: string; low: string; high: string; label: string }[];
  /** Kept weather after a failed refresh: how old it is, the most complete wording first. Empty while it is current. */
  notes: readonly string[];
  source: string;
}

export type NowLine = "place" | "label" | "high" | "low" | "range" | "note";
export interface NowPlan {
  temp: number; icon: number;
  /** The symbol above the temperature instead of before it. */
  column: boolean;
  /** The texts beside the temperature instead of below it. */
  beside: boolean;
  lines: readonly { key: NowLine; text: string; size: number }[];
  /** Between symbol and temperature, and between the temperature and the texts. */
  near: number; gap: number;
  width: number; height: number;
}
export interface HoursPlan {
  form: "columns" | "rows"; count: number;
  /** Font sizes of the time and the temperature, the symbol (0: none) and the gap between them. */
  time: number; temp: number; icon: number; gap: number;
  /** Height the line through the temperatures may rise and fall in; 0: they stand in one row. */
  curve: number;
  /** A row's height; for columns the width of one column. */
  cell: number;
  /** In rows the widths of the time's, the condition's (0: not shown) and the temperature's column, and the condition's size. */
  name: number; label: number; value: number; small: number;
  height: number;
}
export interface DaysPlan {
  /** Below each other, or beside each other in one line: only their names and temperatures. */
  form: "rows" | "line";
  /** Which day comes first (0 today, 1 tomorrow: today stands in "now" already) and how many follow. */
  from: number; count: number;
  text: number; icon: number; row: number;
  /** Widths of the name's, the condition's (0: not shown) and one temperature's column, of the bar that shows the span where
   * it has room (0: none), and the condition's size. */
  name: number; label: number; temp: number; bar: number; small: number;
  gap: number; height: number;
}
export type ZoneName = "now" | "hours" | "days";
export interface WeatherPlan {
  /** The card's inner edges: left and right, bottom, and top (none below a title row). */
  x: number; y: number; top: number;
  columns: readonly { zones: readonly ZoneName[]; width: number; gap: number }[];
  /** Between two columns, with the line in the middle. */
  between: number;
  now: NowPlan; hours: HoursPlan | null; days: DaysPlan | null;
  /** The last line: how old the weather is (on a flat card one of the texts beside the temperature), or on a roomy card its
   * source. `source`: the source's size at the end of a note's line or below it (0: not there); `height`: with the gap above. */
  foot: { text: string; note: boolean; size: number; gap: number; source: number; height: number } | null;
  /** The mark that a tap opens more, in the card's edge beside the texts: on every card with one column but the small and
   * the narrow ones. */
  cue: boolean;
}

const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Nothing is written smaller (DESIGN_SYSTEM.md). */
export const smallestText = 12;
/** Line height of the texts. */
export const textLine = 1.25;
/** An arrow before the day's highest and lowest temperature, with its gap, in text sizes. */
export const arrowWide = .95;
/** Between highest and lowest on one line. */
export const rangeGap = .5;
/** Between a note and the source behind it, in the note's text sizes. */
export const noteGap = 1.4;
/** A card narrower than this has no room for the mark beside a large temperature. */
const markWide = 140;
/** Fewer hours or days than this are no forecast. */
const fewest = 3;

/** The size a temperature should have on a card: it grows with the shorter side, as long as the font's whole line stays
 * inside the card's edge. */
export const wantedTemp = (box: CardBox) => Math.max(box.least?.temp ?? 0, clamp(34, 24 + .155 * Math.min(box.width, box.height), 132));

/** The least sizes on the dashboard, which is read from farther away than a phone, by the whole card with its title row.
 * `scale`: --font-scale, which grows with the window; `text`: only the person's text size (--card-text). */
export function dashboardSizes(width: number, height: number, scale: number, text: number): LeastSizes {
  const flat = height < 150, tall = height > 300;
  return {
    temp: Math.min(clamp(30, width * .13, 72) * scale, height * (height < 236 ? (flat ? .29 : .17) * text : .18)),
    label: clamp(12, width * .034, flat || tall ? 18 : 14) * scale,
    time: clamp(12, Math.min(width * .03, height * .068), 16) * scale,
    hour: clamp(15, width * (tall ? .046 : .0505), tall ? 26 : 17) * scale,
    day: clamp(12, width * .03, tall ? 16 : 12) * scale,
    note: Math.max(smallestText, 10 * scale),
    days: tall || width >= 338 && height > 204,
  };
}

/** The columns of a card and the zones in each of them; `rows`: the hours below each other; `line`: the days in one line.
 * `fits`: the forms of cards it is for, by the room's width and height in text sizes. */
interface Shape { columns: readonly (readonly ZoneName[])[]; rows?: boolean; line?: boolean; fits: (w: number, h: number) => boolean }
/** Hours below each other: on a card too narrow for them side by side, or so tall that they would leave it empty. */
const rowsFit = (w: number, h: number) => w < 12.5 || h > w * 2;
const shapes: readonly Shape[] = [
  { columns: [["now"]], fits: () => true },
  { columns: [["now", "hours"]], fits: (w, h) => h > 5 && w < h * 6 },
  { columns: [["now", "hours"]], rows: true, fits: (w, h) => rowsFit(w, h) && h > 9 },
  { columns: [["now", "hours", "days"]], fits: (w, h) => h > 11 && w < h * (w > 28 ? 1.75 : 3) },
  { columns: [["now", "hours", "days"]], rows: true, fits: (w, h) => rowsFit(w, h) && h > 15 },
  { columns: [["now", "hours", "days"]], line: true, fits: (_, h) => h > 6 },
  { columns: [["now"], ["hours"]], fits: (w, h) => w > h * 1.9 && w > 13 },
  { columns: [["now", "hours"], ["days"]], fits: (w, h) => w > h * 1.3 && w > 26 && h > 7 },
  { columns: [["now"], ["hours"], ["days"]], fits: (w, h) => w > h * 2.6 && w > 34 && h > 5.5 },
];

/** A way to write "now": its lines, their width per text size, and what it is worth. */
interface Wording { beside: boolean; column: boolean; lines: { key: NowLine; text: string; wide: number; size: number }[]; worth: number }

/** A text on two lines, broken at the space that leaves the shorter longest line; null when it has none. */
export function twoLines(text: string): [string, string] | null {
  let best: [string, string] | null = null;
  for (let at = text.indexOf(" "); at > 0; at = text.indexOf(" ", at + 1)) {
    const parts: [string, string] = [text.slice(0, at), text.slice(at + 1)];
    if (!best || Math.max(parts[0].length, parts[1].length) < Math.max(best[0].length, best[1].length)) best = parts;
  }
  return best;
}

/** `noted`: with the age of kept weather among the texts beside the temperature. `alone`: the condition may stand beside
 * the temperature on its own. */
function wordings({ label, place, range, notes }: WeatherTexts, em: Em, tall: boolean, noted: boolean, alone: boolean): Wording[] {
  const one = (key: NowLine, text: string, wide: number, size = 1) => ({ key, text, wide, size });
  const whole = [one("label", label, em(label, "value"))], broken = twoLines(label)?.map((part) => one("label", part, em(part, "value")));
  const high = range ? em(range.high, "value") + arrowWide : 0, low = range ? em(range.low, "value") + arrowWide : 0;
  const line = range ? [one("range", `${range.high} ${range.low}`, high + low + rangeGap)] : [];
  const stacked = range ? [one("high", range.high, high), one("low", range.low, low)] : [];
  const name = place ? [one("place", place, em(place), .94)] : [];
  const both = range ? .26 : 0;
  if (noted) {
    const text = notes[Math.max(0, notes.length - 2)], note = one("note", text, em(text));
    return [{ beside: true, column: false, lines: [note], worth: 0 }, { beside: true, column: false, lines: [...whole, note], worth: .3 }, ...(range ? [{ beside: true, column: false, lines: [...line, note], worth: .24 }] : [])];
  }
  const list: Wording[] = [{ beside: false, column: false, lines: [], worth: 0 }];
  for (const beside of [true, false]) {
    for (const [part, worth] of [[whole, .3], [broken, beside ? .14 : .22]] as const) if (part) {
      if (line.length) list.push({ beside, column: false, lines: [...part, ...line], worth: worth + both });
      if (name.length && part === whole) list.push({ beside, column: false, lines: [...name, ...part, ...line], worth: worth + both + (beside ? .06 : .03) });
      if (!beside || !line.length || alone) list.push({ beside, column: false, lines: part, worth });
    }
    if (line.length) list.push({ beside, column: false, lines: beside ? stacked : line, worth: .24 });
  }
  // A card much taller than wide: the symbol above the temperature.
  return tall ? [...list, ...list.filter((way) => !way.beside).map((way) => ({ ...way, column: true, worth: way.worth - .02 }))] : list;
}

/** Everything measured once: widths per text size, and the least sizes. */
interface Widths { temp: number; time: number; hourTemp: number; hourLabel: number; name: number; dayTemp: number; dayLabel: number; least: LeastSizes }
const anySize: LeastSizes = { temp: 0, label: smallestText, time: smallestText, hour: smallestText, day: smallestText, note: smallestText, days: false };

/** The symbol beside the temperature, and the gap between the two, per temperature size. */
const symbolWide = 1.08, symbolGap = .16;
/** The symbol's size per temperature size, and the most of their height that the texts below the two may add: the temperature
 * stays the largest thing. */
const symbolSize = (way: Wording) => way.column ? 1.16 : symbolWide, mainHeight = (way: Wording) => way.column ? 1 + symbolSize(way) : symbolSize(way), textShare = .85;
/** The smallest temperature that `way`'s texts may stand below. */
const leastTemp = (way: Wording, text: number, { temp, label }: LeastSizes) => way.beside ? temp : Math.max(temp, way.lines.reduce((sum, x) => sum + Math.max(label, text * x.size) * textLine, 0) / (textShare * mainHeight(way)));
/** "Now" at a temperature's size, within `room`; null when a text would be too small. */
function layNow(way: Wording, temp: number, text: number, { temp: tempWide, least: { label } }: Widths, room: number): NowPlan | null {
  const icon = temp * symbolSize(way), near = way.column ? 0 : temp * symbolGap;
  const main = way.column ? { w: Math.max(icon, tempWide * temp), h: icon + temp } : { w: icon + near + tempWide * temp, h: icon };
  if (main.w > room) return null;
  if (!way.lines.length) return { temp, icon, column: way.column, beside: false, lines: [], near, gap: 0, width: main.w, height: main.h };
  const gap = way.beside ? clamp(7, temp * .22, 26) : clamp(1, temp * .06, 8), across = way.beside ? room - main.w - gap : room;
  // Beside a large temperature small print would look lost; below it a long text may be as wide as the card.
  // A long place gets smaller on its own, down to the smallest size.
  const wanted = Math.max(label, clamp(text, temp * .215, 27)), size = way.lines.reduce((least, x) => x.key === "place" ? least : Math.min(least, across / (x.wide * x.size)), wanted);
  if (size < Math.max(label, text * .9, temp * .165)) return null;
  const lines = way.lines.map((x) => ({ key: x.key, text: x.text, size: Math.max(label, x.key === "place" ? Math.min(size * x.size, across / x.wide) : size * x.size) }));
  let wide = 0, high = 0;
  for (const [i, x] of way.lines.entries()) { wide = Math.max(wide, x.wide * lines[i].size); high += lines[i].size * textLine; }
  if (wide > across + .01) return null;
  if (!way.beside && high > main.h * textShare + .01) return null;
  return { temp, icon, column: way.column, beside: way.beside, lines, near, gap, width: way.beside ? main.w + gap + wide : Math.max(main.w, wide), height: way.beside ? Math.max(main.h, high) : main.h + gap + high };
}

/** The hours beside each other: the smallest they can be, and how many. `sky`: the symbols' least size per size of the time. */
function layHours(room: number, text: number, icons: boolean, wide: Widths, available: number, sky: number): HoursPlan | null {
  const time = Math.max(wide.least.time, text * .92), temp = Math.max(wide.least.hour, text * 1.06), icon = icons ? Math.max(text * 1.5, time * sky) : 0;
  const cell = Math.max(wide.time * time, wide.hourTemp * temp, icon), least = Math.max(8, text * .7);
  const count = Math.min(available, Math.floor((room + least) / (cell + least)));
  if (count < fewest) return null;
  const gap = text * .16;
  return { form: "columns", count, time, temp, icon, gap, curve: 0, cell, name: 0, label: 0, value: 0, small: 0, height: time * textLine + temp * 1.2 + (icons ? icon + 2 * gap : gap) };
}
/** Rows: the size of a time and of a condition, and the gap between two columns in text sizes. */
const rowTime = (text: number, { time }: LeastSizes) => Math.max(time, text * .94), rowLabel = (text: number) => Math.max(smallestText, text * .88), rowGap = .5;
/** One hour as a row, with its condition where there is room. `lead`: the first column's least width, the same for hours and days. */
function layHourRow(room: number, text: number, icons: boolean, wide: Widths, lead: number): HoursPlan | null {
  const time = rowTime(text, wide.least), temp = Math.max(wide.least.hour, text * 1.04), icon = icons ? text * 1.45 : 0, gap = text * rowGap, small = rowLabel(text);
  const name = Math.max(lead, wide.time * time), value = wide.hourTemp * temp, label = wide.hourLabel * small, need = name + value + (icons ? icon + 2 * gap : 1.4 * gap);
  if (need > room) return null;
  return { form: "rows", count: 0, time, temp, icon, gap, curve: 0, cell: Math.max(text * 1.6, temp * 1.3), name, label: icons && label > 0 && need + label + gap <= room ? label : 0, value, small, height: 0 };
}
/** In a line of days: between a day's name and its temperatures. */
const dayGap = .35;
/** One day as a row: what its parts take, the least it needs, and the widths that give it a bar for its span (`barFrom`) and
 * its condition as well (`labelFrom`). */
function dayParts(text: number, icons: boolean, wide: Widths, lead: number) {
  const icon = icons ? text * 1.45 : 0, gap = text * rowGap, small = rowLabel(text), name = Math.max(lead, wide.name * text), temp = wide.dayTemp * text * 1.02, label = icons ? wide.dayLabel * small : 0;
  const need = name + 2 * temp + (icons ? icon + 3 * gap : 2 * gap);
  return { icon, gap, small, name, temp, label, need, barFrom: need + gap + text * 2.4, labelFrom: label ? need + label + 2 * gap + text * 4.8 : Infinity };
}
function layDayRow(room: number, text: number, icons: boolean, wide: Widths, lead: number): DaysPlan | null {
  const { icon, gap, small, name, temp, label, need, barFrom, labelFrom } = dayParts(text, icons, wide, lead);
  if (need > room) return null;
  const shown = room >= labelFrom ? label : 0;
  return { form: "rows", from: 1, count: 0, text, icon, row: text * 1.62, name, label: shown, temp, bar: room >= barFrom ? room - need - gap - (shown && shown + gap) : 0, small, gap, height: 0 };
}
/** Days beside each other; `list`: the width of each per text size. */
function layDayLine(room: number, text: number, list: readonly number[], from: number): DaysPlan | null {
  if ((list.reduce((sum, w) => sum + w, 0) + (list.length - 1) * .9) * text > room) return null;
  return { form: "line", from, count: list.length, text, icon: 0, row: text * textLine, name: 0, label: 0, temp: 0, bar: 0, small: 0, gap: text * dayGap, height: text * textLine };
}
/** The width of a column for the days alone: a share of the room, a little more where that gives them their bars or conditions. */
function daysColumn(room: number, share: number, text: number, wide: Widths): number {
  const { barFrom, labelFrom } = dayParts(text, true, wide, 0);
  return [barFrom, labelFrom].reduce((width, from) => from > width && from <= room * (share + .08) ? from : width, clamp(text * 11.5, room * share, text * 26));
}

const many = (count: number, worth: number, soon: number) => worth * (1 - Math.exp(-count / soon));

interface Found {
  score: number; now: NowPlan; hours: HoursPlan | null; days: DaysPlan | null;
  columns: { zones: readonly ZoneName[]; width: number; used: number }[]; between: number; gap: number;
}

export function planWeather(box: CardBox, texts: WeatherTexts, em: Em): WeatherPlan {
  const side = Math.min(box.width, box.height), y = clamp(6, side * .08, 16), top = box.title === undefined ? y : 0, x = box.title ?? clamp(y, box.width * .035 + 4, 18), corner = box.corner ?? 0;
  const inner = { w: box.width - 2 * x, h: box.height - top - y }, tempWide = em(texts.temp, "value");
  // Symbol and temperature beside each other are never larger than the card is wide.
  const wholeTemp = inner.w / (symbolWide + symbolGap + tempWide), least = box.least ? { ...box.least, temp: Math.min(box.least.temp, wholeTemp) } : anySize;
  const base = clamp(smallestText, 10.4 + side * .018, 25), wanted = base * box.scale, wantedNow = wantedTemp({ ...box, least });
  const widest = (list: readonly string[], kind: "text" | "value") => list.reduce((w, text) => Math.max(w, em(text, kind)), 0);
  const wide: Widths = {
    temp: tempWide, time: widest(texts.hours.map((h) => h.time), "text"), hourTemp: widest(texts.hours.map((h) => h.temp), "value"), hourLabel: widest(texts.hours.map((h) => h.label), "text"),
    name: widest(texts.days.map((d) => d.name), "text"), dayTemp: widest(texts.days.flatMap((d) => [d.low, d.high]), "value"), dayLabel: widest(texts.days.map((d) => d.label), "text"), least,
  };
  const dayWide = texts.days.map((d) => em(d.name) + (em(d.low) + em(d.high, "value")) * 1.02 + 2 * dayGap);
  // Beside a forecast the temperature may be a little smaller than wanted, a long one ("-13°") a little more.
  const leastGrown = clamp(.72, .84 - .2 * (wide.temp - 1.5), .84);
  const ways = wordings(texts, em, inner.h > inner.w * 1.15, false, !!box.least);
  // On a flat card a line of its own for the note would take the room of everything else.
  const flatCard = inner.h < 64, notedWays = texts.notes.length && flatCard ? wordings(texts, em, false, true, !!box.least) : null;

  // A phone's small cards name the source in their sheet; the dashboard has none. A little smaller where that lets it in.
  const sourced = box.height >= (box.title === undefined ? 300 : 256) && (!!box.least || box.width >= 260) && inner.w >= em(texts.source) * smallestText;

  let best: Found | null = null, foot: WeatherPlan["foot"] = null;
  // The days in one line (a large text size on the dashboard) only where nothing else has room for them.
  for (const line of least.days ? [false, true] : [false]) {
    if (line && best?.days) break;
    for (let text = wanted; ; text = Math.max(smallestText, text * .9)) {
      const last = lastLine(text), found = search(ways, inner.h - (last?.height ?? 0), text, line), beside = notedWays && search(notedWays, inner.h, text, line);
      if (found && (!best || found.score > best.score)) { best = found; foot = last; }
      if (beside && (!best || beside.score > best.score)) { best = beside; foot = null; }
      if (text <= smallestText) break;
    }
  }
  return finish(best ?? smallest());

  /** The last line with texts of one size. The note about old weather is always there, in the longest wording that fits, a
   * little smaller where that keeps it; the source stands at the end of its line, or on the dashboard below it. */
  function lastLine(text: number): WeatherPlan["foot"] {
    const { notes, source } = texts, fit = (words: string) => inner.w / em(words), small = sourced ? Math.max(smallestText, Math.min(fit(source), Math.max(least.time * .84, text * .8))) : 0;
    if (!notes.length) return small ? { text: source, note: false, size: small, gap: small * .3, source: 0, height: small * (textLine + .3) } : null;
    // On a flat card the temperature needs the height.
    const usual = flatCard ? smallestText : Math.max(smallestText, least.time * .84, text * .92), found = notes.find((words) => fit(words) >= (flatCard ? usual : Math.max(least.note, usual * .85)));
    const words = found ?? notes[notes.length - 1], size = found ? Math.min(usual, fit(found)) : smallestText, gap = found && !flatCard ? size * .3 : 2;
    const beside = em(words) * size + size * noteGap + em(source) * small <= inner.w, below = small > 0 && !beside && !!box.least;
    return { text: words, note: true, size, gap, source: beside || below ? small : 0, height: size * textLine + gap + (below ? small * textLine : 0) };
  }

  /** The best arrangement with texts of one size. */
  function search(ways: readonly Wording[], h: number, text: number, line: boolean): Found | null {
    let top: Found | null = null;
    // Texts a little smaller than the person's size for more to see, but never the forecast at the price of a chosen large text.
    // (On the dashboard the least sizes see to that.)
    const plain = box.least ? -.5 * (1 - text / wanted) : -.75 * (1 - text / wanted) - 2.5 * Math.max(0, .85 - text / wanted);
    for (const shape of shapes) {
      if (!!shape.line !== line || !shape.fits(inner.w / text, h / text)) continue;
      const hours = shape.columns.some((c) => c.includes("hours")), days = shape.columns.some((c) => c.includes("days"));
      for (let count = days ? texts.days.length : 0; count >= (line ? 2 : days ? fewest : 0); count--) for (const icons of hours ? [true, false] : [true]) for (const way of ways) {
        // Without a symbol only where no room is left for one.
        const found = arrange(shape, way, icons, h, text, count);
        if (found && (found.score += plain) > (top?.score ?? -9) + 1e-6) top = found;
      }
    }
    return top;
  }

  /** One shape with one wording and a number of days, at the largest temperature that leaves room for the rest. */
  function arrange(shape: Shape, way: Wording, icons: boolean, h: number, text: number, count: number): Found | null {
    const { columns: list } = shape, first = list[0], split = list.length > 1, alone = split && first.length === 1, solo = !split && first.length === 1;
    // The other control's corner: a strip of its own beside several columns, a small and a flat card, else "now" makes room for it.
    const strip = corner && (split || solo || h < corner * 2) ? corner : 0, w = inner.w - strip, room = corner && !strip ? corner : 0;
    const gap = clamp(5, text * .55, 14), between = split ? 2 * clamp(9, box.width * .022, 26) + 1 : 0;
    const dayText = Math.max(least.day, text), lead = shape.rows && list[0].includes("days") ? Math.max(wide.time * rowTime(text, least), wide.name * dayText) : 0;
    let daysRoom = split && list[list.length - 1][0] === "days" ? daysColumn(w, alone ? .28 : .37, dayText, wide) : 0, sky = 0;
    const at = (temp: number): Found | null => {
      const now = layNow(way, temp, text, wide, (split && !alone ? w - daysRoom - between : w) - room);
      if (!now || now.height > h) return null;
      let hours: HoursPlan | null = null, days: DaysPlan | null = null;
      const columns: Found["columns"] = [];
      for (const zones of list) {
        const width = zones[0] === "days" ? daysRoom : zones[0] === "hours" ? w - now.width - between * (list.length - 1) - daysRoom : alone ? now.width : split ? w - daysRoom - between : w;
        let used = (zones.length - 1) * gap;
        if (zones.includes("now")) used += Math.max(now.height, room && zones.length > 1 ? room - top : 0);
        if (zones.includes("days")) {
          // Today stands in "now" already.
          const from = shape.line ? Number(way.lines.some((x) => x.key === "range" || x.key === "high")) : count === texts.days.length ? 0 : 1;
          if (from + count > texts.days.length) return null;
          days = shape.line ? layDayLine(width, dayText, dayWide.slice(from, from + count), from) : layDayRow(width, dayText, true, wide, lead) ?? layDayRow(width, dayText, false, wide, 0);
          if (!days) return null;
          if (!shape.line) days = { ...days, from, count, height: count * days.row };
          used += days.height;
        }
        if (zones.includes("hours")) {
          hours = shape.rows ? layHourRow(width, text, icons, wide, lead) : layHours(width, text, icons, wide, texts.hours.length, sky);
          if (hours && shape.rows) { const rows = Math.min(texts.hours.length, Math.floor((h - used) / hours.cell)); hours = rows < fewest ? null : { ...hours, count: rows, height: rows * hours.cell }; }
          if (!hours) return null;
          used += hours.height;
        }
        if (used > h + .01) return null;
        columns.push({ zones, width, used });
      }
      return { score: 0, now, hours, days, columns, between, gap };
    };
    const highest = Math.min(h, wantedNow * (solo ? 1.35 : alone ? 1.2 : 1.04)), lowest = Math.min(highest, Math.max(wantedNow * (solo ? .6 : leastGrown), leastTemp(way, text, least)));
    const largest = (): Found | null => {
      let found = at(lowest), low = lowest, high = highest;
      if (!found) return null;
      const most = at(high);
      if (most) return most;
      while (high - low > .4) { const middle = (low + high) / 2, next = at(middle); if (next) { found = next; low = middle; } else high = middle; }
      return found;
    };
    let found = largest();
    // On the dashboard the letters cannot get smaller: a column just wide enough for the days, without their bars, may leave
    // the room the hours need.
    if (!found && daysRoom && box.least) { daysRoom = dayParts(dayText, true, wide, 0).need; found = largest(); }
    if (!found) return null;
    found.score = value(found, way, w, h);
    // Beside large letters the hours' symbols would look lost: larger ones are worth a slightly smaller temperature, as long as
    // it stands out from the hours', and more than the place. (Only on the dashboard, where the letters have a least size.)
    for (sky = 1.25; sky > 1 && found.hours?.icon && found.hours.icon < found.hours.time * sky; sky -= .08) { const clearer = largest(); if (clearer && clearer.now.temp >= clearer.hours!.temp * 1.5) found = { ...clearer, score: found.score }; }
    if (found.hours?.icon && found.hours.icon < found.hours.time && way.lines[0]?.key === "place") found.score -= .1;
    return found;
  }

  /** What an arrangement is worth: what it says, how large the temperature is and how much of the card stays empty. */
  function value(f: Found, way: Wording, w: number, h: number): number {
    const grown = f.now.temp / wantedNow, flat = w > h * 3;
    let score = way.worth - 1.35 * Math.max(0, 1 - grown) + .4 * clamp(0, grown - 1, .4);
    if (f.hours) score += many(f.hours.count, .9, 4) * (f.hours.icon ? 1 : .6) + (flat ? .3 : 0);
    if (f.days) score += many(f.days.count, .55, 2.5) * (f.days.form === "line" ? .7 : f.days.icon ? 1 : .8) + (f.days.bar ? .05 : 0);
    else if (least.days) score -= .3;
    // Today's highest and lowest temperature may stand among the days alone.
    if (box.least && f.days?.from === 0 && texts.range && !way.lines.some((x) => x.key === "range" || x.key === "high")) score += .2;
    let used = 0;
    for (const { zones, width, used: tall } of f.columns) {
      const more = zones.reduce((sum, zone) => sum + (zone === "now" ? h * .06 : zone === "days" ? (f.days!.form === "rows" ? f.days!.height * .6 : 0) : f.hours!.form === "rows" ? f.hours!.height * .45 : f.hours!.count > 3 ? Math.min(h, width) * .5 : f.hours!.temp * 1.5), 0);
      used += (zones.length === 1 && zones[0] === "now" ? f.now.width : width) * (tall + Math.min(h - tall, more));
      // "Now" in a row of its own leaves the end of that row empty.
      if (zones[0] === "now" && zones.length > 1) used -= Math.max(0, width - f.now.width) * f.now.height;
    }
    return score - 1.3 * Math.max(0, .85 - used / (w * h));
  }

  /** Not even the shortest form fits (a card far below the grid's smallest): symbol and temperature as large as they go. */
  function smallest(): Found {
    foot = texts.notes.length ? lastLine(smallestText) : null;
    const temp = Math.max(10, Math.min((inner.h - (foot?.height ?? 0)) / 1.1, wholeTemp));
    const now = layNow({ beside: false, column: false, lines: [], worth: 0 }, temp, smallestText, wide, Infinity)!;
    return { score: 0, now, hours: null, days: null, between: 0, gap: 0, columns: [{ zones: ["now"], width: inner.w, used: now.height }] };
  }

  /** The room that is left goes to the zones: rows and symbols first, then the line through the hours, then the gaps. */
  function finish(f: Found): WeatherPlan {
    const h = inner.h - (foot?.height ?? 0);
    let { hours, days } = f;
    const columns = f.columns.map(({ zones, width, used }) => {
      let left = Math.max(0, h - used), gap = f.gap;
      const take = (most: number) => { const part = Math.min(left, Math.max(0, most)); left -= part; return part; };
      const joints = zones.length - 1, grow = (each: number) => { if (zones.includes("days") && days?.form === "rows") { const more = take(days.count * days.text * each); days = { ...days, row: days.row + more / days.count, height: days.height + more }; } };
      const bend = (most: number) => { if (zones.includes("hours") && hours) { const more = take(most); hours = { ...hours, curve: hours.curve + more, height: hours.height + more }; } };
      grow(.45);
      if (zones.includes("hours") && hours) {
        if (hours.form === "rows") { const more = take(hours.count * hours.temp * .7); hours = { ...hours, cell: hours.cell + more / hours.count, height: hours.height + more }; }
        else {
          const air = take(hours.temp * .9), icon = hours.icon ? Math.min(hours.temp * .5, air * .5) : 0, spread = (air - icon) / (hours.icon ? 2 : 1);
          hours = { ...hours, icon: hours.icon + icon, gap: hours.gap + spread, height: hours.height + air };
          if (joints) gap += take(joints * hours.temp * .4) / joints;
          if (hours.count > 3 && left >= hours.temp * 1.5) bend(Math.min(width * .3, hours.temp * 9));
        }
      }
      // Days in a column of their own fill it.
      grow(joints ? 1 : 3);
      if (joints) gap += take(joints * 16) / joints;
      // A whole page: a little more of everything.
      grow(.8);
      if (hours?.curve) bend(hours.temp * 4);
      if (joints) gap += take(joints * 30) / joints;
      return { zones, width, gap };
    });
    return { x, y, top, columns, between: f.between, now: f.now, hours, days, foot, cue: !corner && box.width >= markWide && f.columns.length === 1 && f.columns[0].zones.length > 1 };
  }
}