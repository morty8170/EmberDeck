// The plan of the weather card on a phone or tablet and on the dashboard: at every size, text size and in both languages
// everything stands inside the card and is shown whole. Invented data; text widths by letter, about those of the
// interface's font.
import { describe, expect, it } from "vitest";
import { arrowWide, dashboardSizes, noteGap, planWeather, rangeGap, smallestText, textLine, twoLines, wantedTemp, type CardBox, type Em, type WeatherPlan, type WeatherTexts } from "./weatherPlan";

const em: Em = (text, kind = "text") => [...text].reduce((sum, ch) => sum + (/\d/.test(ch) ? .54 : /[:.,·' ]/.test(ch) ? .25 : ch === "°" ? .36 : /[ilt|]/.test(ch) ? .29 : /[MWmw]/.test(ch) ? .86 : /[A-ZÄÖÜ−]/.test(ch) ? .65 : .54), 0) * (kind === "value" ? 1.07 : 1);
const degrees = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n)}°`;
interface Case { label?: string; place?: string; add?: number; hour12?: boolean; english?: boolean; notes?: string[] }
const say = ({ label = "Teils bewölkt", place = "Musterstadt", add = 0, hour12 = false, english = false, notes = [] }: Case = {}): WeatherTexts => ({
  temp: degrees(6 + add), label, place, range: { high: degrees(9 + add), low: degrees(2 + add) }, notes, source: "Open-Meteo · CC BY 4.0",
  hours: Array.from({ length: 24 }, (_, i) => ({ time: hour12 ? `${(15 + i) % 12 || 12} ${(15 + i) % 24 < 12 ? "AM" : "PM"}` : `${String((15 + i) % 24).padStart(2, "0")}:00`, temp: degrees(3 + i % 7 + add), label })),
  days: (english ? ["Today", "Mon", "Tue", "Wed", "Thu"] : ["Heute", "Mo", "Di", "Mi", "Do"]).map((name, i) => ({ name, low: degrees(i - 3 + add), high: degrees(9 - i + add), label })),
});
const cases: [string, Case][] = [
  ["German", {}],
  ["German, long texts and frost", { label: "Gefrierender Regen", place: "Bad Musterstadt an der langen Saale", add: -21 }],
  ["English, AM/PM, Fahrenheit", { label: "Thunderstorm", place: "Sampletown", add: 98, hour12: true, english: true }],
  ["English, kept from before", { label: "Partly cloudy", english: true, notes: ["As of 14:05 · update failed", "As of 14:05 · not updated", "As of 14:05", "14:05"] }],
];
const widths = [94, 106, 119, 147, 165, 185, 200, 224, 253, 283, 306, 342, 359, 412, 518, 624, 786, 958, 1152], heights = [58, 70, 82, 111, 129, 152, 176, 193, 223, 234, 270, 317, 364, 458, 552, 780, 1180];
const plan = (width: number, height: number, texts = say(), more: Partial<CardBox> = {}) => planWeather({ width, height, scale: 1.06, ...more }, texts, em);

/** Says how old the weather is. */
const dated = (p: WeatherPlan) => !!p.foot?.note || p.now.lines.some((l) => l.key === "note");
/** What is wrong with a plan: everything it draws, measured again. */
function faults(p: WeatherPlan, box: CardBox, texts: WeatherTexts): string[] {
  const list: string[] = [], check = (ok: boolean, what: string) => { if (!ok) list.push(what); }, inner = { w: box.width - 2 * p.x, h: box.height - p.top - p.y }, near = .02;
  check(p.x >= 6 && p.y >= 6 && (box.title === undefined ? p.top === p.y : p.top === 0 && p.x === box.title), "edge");
  check(p.columns.reduce((sum, c) => sum + c.width, 0) + p.between * (p.columns.length - 1) <= inner.w + near, "columns wider than the card");
  const foot = p.foot?.height ?? 0;
  if (p.foot) {
    const { text, size, gap, source, height } = p.foot, own = em(text) * size, behind = em(texts.source) * source, below = source > 0 && own + behind + noteGap * size > inner.w;
    check(size >= smallestText && (!source || source >= smallestText) && Math.max(own, behind) <= inner.w + near, "last line");
    check(height >= (size + (below ? source : 0)) * textLine + gap - near, "last line's height");
  }
  for (const c of p.columns) check(c.zones.reduce((sum, z) => sum + (z === "now" ? p.now : z === "hours" ? p.hours! : p.days!).height, 0) + c.gap * (c.zones.length - 1) + foot <= inner.h + near, `${c.zones.join("+")} higher than the card`);
  const room = p.columns.find((c) => c.zones.includes("now"))!.width, main = p.now.column ? Math.max(p.now.icon, em(texts.temp, "value") * p.now.temp) : p.now.icon + p.now.near + em(texts.temp, "value") * p.now.temp;
  const line = (l: WeatherPlan["now"]["lines"][number]) => l.size * (l.key === "range" ? em(texts.range!.high, "value") + em(texts.range!.low, "value") + 2 * arrowWide + rangeGap : l.key === "high" || l.key === "low" ? em(l.text, "value") + arrowWide : em(l.text, l.key === "label" ? "value" : "text"));
  check(Math.max(0, ...p.now.lines.map(line)) + (p.now.beside ? main + p.now.gap : 0) <= room + near && main <= room + near, "now wider than its column");
  for (const l of p.now.lines) check(l.size >= smallestText, `small ${l.key}`);
  const said = p.now.lines.filter((l) => l.key === "label").map((l) => l.text).join(" ");
  check(said === "" || said === texts.label, `label cut: ${said}`);
  if (p.hours) {
    const { form, count, time, temp, icon, cell, gap, name, value, label, small } = p.hours, width = p.columns.find((c) => c.zones.includes("hours"))!.width, t = Math.max(...texts.hours.map((h) => em(h.time))) * time, v = Math.max(...texts.hours.map((h) => em(h.temp, "value"))) * temp;
    check(time >= smallestText && temp >= smallestText, "small hours");
    check(count >= 3 && count <= 24, `${count} hours`);
    if (form === "rows") {
      check(name >= t - near && value >= v - near && name + value + (icon ? icon + 2 * gap : 6) + (label ? label + gap : 0) <= width + near && cell >= temp * 1.25, "hour row");
      if (label) check(small >= smallestText && label >= Math.max(...texts.hours.map((h) => em(h.label))) * small - near, "hour's condition");
    } else check(cell >= Math.max(t, v, icon) - near && count * cell + (count - 1) * 7.9 <= width + near, "hour columns");
  }
  if (p.days?.form === "line") {
    const { from, count, text, gap, height } = p.days, wide = texts.days.slice(from, from + count).reduce((sum, d) => sum + (em(d.name) + (em(d.low) + em(d.high, "value")) * 1.02) * text + 2 * gap, (count - 1) * text * .85);
    check(text >= smallestText && height >= text * textLine - near && count >= 2 && from + count <= texts.days.length && wide <= inner.w + near, "line of days");
  } else if (p.days) {
    const { from, count, text, icon, row, name, label, small, temp, gap, bar } = p.days, width = p.columns.find((c) => c.zones.includes("days"))!.width;
    check(text >= smallestText && row >= text * 1.25, "small days");
    check(count >= 3 && from + count <= texts.days.length, `${from}+${count} days`);
    check(name >= Math.max(...texts.days.map((d) => em(d.name))) * text - near && temp >= Math.max(...texts.days.flatMap((d) => [em(d.low, "value"), em(d.high, "value")])) * text - near, "day texts");
    if (label) check(small >= smallestText && label >= Math.max(...texts.days.map((d) => em(d.label))) * small - near, "day's condition");
    check(name + 2 * temp + (icon ? icon + gap : 0) + (label ? label + gap : 0) + 2 * gap + (bar ? bar + gap : 0) <= width + near && (!bar || bar >= text * 2.3), "day row");
  }
  return list;
}

/** A card of the dashboard below its title row. `grid`: the pitch of its columns and rows and --font-scale in a window;
 * `size`: the person's text size, which small cards take only in part (design/cardText.css). */
const windows = { "1540 x 720": [126, 102.67, 1.272], "800 x 480": [64.33, 62, 1.06], "1920 x 1040": [157.67, 156, 1.378] } as const;
function dashboard(columns: number, rows: number, [column, row, scale]: (typeof windows)[keyof typeof windows], size = 1) {
  const width = Math.round(columns * column) - 14, card = Math.round(rows * row) - 14, bar = card < 141 ? 29 : card < 175 ? 33 : card < 230 ? 40 : 44;
  const text = Math.min(size, width < 190 || card < 130 ? 1.08 : width < 260 || card < 180 ? 1.2 : size);
  return { width, height: card - bar, scale: scale * size, title: width < 226 ? 9 : 16, least: dashboardSizes(width, card, scale * size, text) };
}

describe("the weather card's plan", () => {
  it.each(cases)("%s: everything whole and inside, at every size and text size", (_, one) => {
    const texts = say(one), wrong: string[] = [];
    for (const width of widths) for (const height of heights) for (const scale of [1.06, 1.484]) for (const corner of [0, 48]) {
      const box = { width, height, scale, corner };
      for (const fault of faults(planWeather(box, texts, em), box, texts)) wrong.push(`${width}x${height} at ${scale}${corner ? " with a corner" : ""}: ${fault}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("small cards: symbol and temperature, as large as they go", () => {
    for (const [w, h] of [[94, 58], [94, 70], [106, 82]] as const) {
      const p = plan(w, h);
      expect(p.now.temp).toBeGreaterThanOrEqual(33.5);
      expect(p.now.lines.length).toBeLessThanOrEqual(2);
      expect([p.hours, p.days]).toEqual([null, null]);
    }
  });

  it("a little more room adds the condition or the day's highest and lowest temperature", () => {
    expect(plan(165, 82).now.lines.map((l) => l.key)).toEqual(["high", "low"]);
    expect(plan(224, 82).now.lines.map((l) => l.key)).toEqual(expect.arrayContaining(["label", "range"]));
  });

  it("wide and flat: now on the left, beside it as many hours as fit", () => {
    const counts = [306, 412, 518, 624].map((w) => { const p = plan(w, 70); expect(p.columns.map((c) => c.zones.join())).toEqual(["now", "hours"]); return p.hours!.count; });
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[0]).toBeGreaterThanOrEqual(3);
    expect(counts[3]).toBeGreaterThanOrEqual(8);
  });

  it("tall and narrow: now on top, below it the hours and the days as rows", () => {
    const p = plan(106, 552);
    expect(p.columns.map((c) => c.zones.join())).toEqual(["now,hours,days"]);
    expect(p.hours!.form).toBe("rows");
    expect(p.hours!.count).toBeGreaterThanOrEqual(8);
    expect(p.days!.count).toBe(5);
  });

  it("large: now, the hours, the days with their span, and the source", () => {
    for (const [w, h] of [[342, 364], [342, 552], [786, 1180]] as const) {
      const p = plan(w, h);
      expect(p.columns.map((c) => c.zones.join())).toEqual(["now,hours,days"]);
      expect(p.now.lines.map((l) => l.key)).toEqual(["place", "label", "range"]);
      expect(p.hours!.form).toBe("columns");
      // Today stands in "now" already and is the first to go.
      expect([p.days!.from + p.days!.count, p.days!.count >= (h < 400 ? 4 : 5), p.days!.bar > 0]).toEqual([5, true, true]);
      expect(p.foot).toMatchObject({ note: false });
    }
    // Large and wide: the days stand beside, and the hours take the height with their line.
    const turned = plan(1152, 528);
    expect(turned.columns.map((c) => c.zones.join())).toEqual(["now,hours", "days"]);
    expect(turned.hours!.curve).toBeGreaterThan(40);
  });

  it("fills the card: little of a height stays empty", () => {
    for (const w of widths) for (const h of heights) {
      const p = plan(w, h), foot = p.foot?.height ?? 0;
      if (p.columns.length === 1 && p.columns[0].zones.length === 1) continue;
      const used = Math.max(...p.columns.map((c) => c.zones.reduce((sum, z) => sum + (z === "now" ? p.now : z === "hours" ? p.hours! : p.days!).height, 0) + c.gap * (c.zones.length - 1)));
      expect({ w, h, full: used / (h - 2 * p.y - foot) > .74 }).toEqual({ w, h, full: true });
    }
  });

  it("the temperature stays near its wanted size, so it does not jump from one size to the next", () => {
    for (const w of widths) for (const h of heights) {
      const box = { width: w, height: h, scale: 1.06 }, grown = plan(w, h).now.temp / wantedTemp(box);
      expect({ w, h, ok: grown > .8 && grown <= 1.4 }).toEqual({ w, h, ok: true });
      // A long one ("-21°") may be smaller, but never small.
      expect({ w, h, ok: plan(w, h, say(cases[1][1])).now.temp >= Math.min(24, w * .2) }).toEqual({ w, h, ok: true });
    }
  });

  it("weather kept from before always says how old it is, in the longest wording that fits", () => {
    const texts = say(cases[3][1]);
    expect(plan(624, 111, texts).foot).toMatchObject({ note: true, text: "As of 14:05 · update failed" });
    // On a flat card beside the temperature, so the hours keep their room.
    expect(plan(624, 58, texts).now.lines.map((l) => l.text)).toContain("As of 14:05");
    expect(plan(624, 58, texts).hours!.count).toBeGreaterThanOrEqual(8);
    for (const w of widths) for (const h of heights) for (const scale of [1.06, 1.484]) expect([w, h, scale, dated(plan(w, h, texts, { scale }))]).toEqual([w, h, scale, true]);
  });

  it("leaves the corner to the media card's button", () => {
    // (A media card is never smaller than three by three cells: 147 px wide.)
    for (const w of widths.slice(3)) for (const h of heights.slice(2)) {
      const p = plan(w, h, say(), { corner: 48 }), wide = p.columns.reduce((sum, c) => sum + c.width, 0) + p.between * (p.columns.length - 1), top = p.columns[0];
      // "Now" on top starts at the left, everything else ends before the corner.
      const right = p.x + (p.columns.length === 1 && top.zones.length > 1 ? p.now.width : wide);
      expect({ w, h, free: right <= w - 48 + .01 }).toEqual({ w, h, free: true });
      expect(p.cue).toBe(false);
    }
  });

  it("shows that a tap opens more on every card with one column but the small and the narrow ones", () => {
    for (const [w, h] of [[165, 176], [224, 176], [283, 176], [342, 223], [342, 364]] as const) expect([w, plan(w, h).cue]).toEqual([w, true]);
    for (const [w, h] of [[94, 70], [147, 70], [106, 317], [624, 70]] as const) expect([w, plan(w, h).cue]).toEqual([w, false]);
  });

  it.each(cases)("%s: whole and inside on the dashboard too, and never in letters too small to read from a desk", (_, one) => {
    const texts = say(one), wrong: string[] = [];
    for (const [name, grid] of Object.entries(windows)) for (const columns of [2, 2.5, 3, 4, 5, 6, 8, 12]) for (const rows of [1.5, 2, 2.5, 3, 4, 5, 6]) for (const size of [1, 1.4]) {
      const box = dashboard(columns, rows, grid, size), { least } = box, p = planWeather(box, texts, em), found = faults(p, box, texts), check = (ok: boolean, what: string) => { if (!ok) found.push(what); };
      check(p.now.temp >= Math.min(least.temp, box.width * .2), "small temperature");
      check(p.now.lines.every((l) => l.size >= least.label), "small text beside the temperature");
      check(!p.hours || p.hours.time >= least.time && p.hours.temp >= least.hour, "small hours");
      check(!p.days || p.days.text >= least.day, "small days");
      check(!texts.notes.length || dated(p), "does not say how old it is");
      check(!p.foot?.note || p.foot.size >= least.note || box.height < 72, "small note");
      // Its licence asks for the source's name; the smallest cards have it as their tooltip.
      check(!!p.foot || box.height < 256 || box.width < 200, "no source");
      for (const fault of found) wrong.push(`${columns} x ${rows} in ${name} at ${size}: ${fault}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("on the dashboard fills the largest card: hours with their line, beside them every day", () => {
    const box = dashboard(12, 6, windows["1540 x 720"]), p = planWeather(box, say(), em);
    expect(p.columns.map((c) => c.zones.join())).toEqual(["now,hours", "days"]);
    expect(p.now.temp).toBeGreaterThan(100);
    expect(p.hours!.count).toBeGreaterThanOrEqual(8);
    expect(p.hours!.curve).toBeGreaterThan(100);
    expect([p.days!.count, p.days!.bar > 0]).toEqual([5, true]);
  });

  it("on the dashboard keeps the days with large letters, in one line where nothing else fits", () => {
    const grid = windows["1540 x 720"], at = (columns: number, rows: number, size: number) => planWeather(dashboard(columns, rows, grid, size), say(), em);
    for (const [columns, rows] of [[3, 2.5], [3, 3], [4, 3], [4, 4], [5, 4], [12, 6]] as const) for (const size of [1, 1.2, 1.4]) {
      const p = at(columns, rows, size);
      expect({ columns, rows, size, days: (p.days?.count ?? 0) >= 3, hours: (p.hours?.count ?? 0) >= 3 }).toEqual({ columns, rows, size, days: true, hours: true });
    }
    const line = at(3, 3, 1.4);
    // Today stands in "now" already.
    expect([line.days!.form, line.days!.from, line.now.lines.some((l) => l.key === "range")]).toEqual(["line", 1, true]);
    for (const columns of [2, 3, 4, 6, 12]) for (const rows of [2, 3, 4, 6]) expect([columns, rows, at(columns, rows, 1).days?.form ?? "rows"]).toEqual([columns, rows, "rows"]);
  });

  it("on the dashboard keeps the hours' symbols clear beside large letters: the place and a little of the temperature go first", () => {
    const at = (name: keyof typeof windows, columns: number, rows: number, size: number) => planWeather(dashboard(columns, rows, windows[name], size), say(), em);
    for (const [name, columns, rows, size] of [["1920 x 1040", 3, 3, 1.4], ["1920 x 1040", 4, 3, 1.2], ["1540 x 720", 4, 4, 1.2], ["800 x 480", 5, 3, 1.4], ["800 x 480", 3, 6, 1.4]] as const) {
      const { hours, now } = at(name, columns, rows, size);
      expect([name, columns, rows, hours!.icon >= hours!.time * 1.2, now.temp >= hours!.temp * 1.5]).toEqual([name, columns, rows, true, true]);
    }
    expect(at("1920 x 1040", 3, 3, 1.4).now.lines.map((l) => l.key)).toEqual(["label", "range"]);
    // Everywhere else they are hardly smaller than the times.
    for (const name of Object.keys(windows) as (keyof typeof windows)[]) for (const columns of [2, 3, 4, 6, 12]) for (const rows of [1.5, 2, 3, 4, 6]) for (const size of [1, 1.2, 1.4]) {
      const { hours } = at(name, columns, rows, size);
      if (hours?.icon) expect([name, columns, rows, size, hours.icon > hours.time * .8]).toEqual([name, columns, rows, size, true]);
    }
  });

  it("names the source beside the note about old weather: at the end of its line, or on the dashboard below it", () => {
    const texts = say(cases[3][1]), grid = windows["1540 x 720"], large = planWeather(dashboard(12, 6, grid), texts, em).foot!, tall = planWeather(dashboard(2, 5, grid), texts, em).foot!;
    expect([large.note, large.source > 0, large.height < large.size * 1.6]).toEqual([true, true, true]);
    expect([tall.note, tall.source > 0, tall.height > (tall.size + tall.source) * textLine]).toEqual([true, true, true]);
    // A phone names it only where the line has room; a tap opens it there.
    expect([plan(786, 552, texts).foot!.source > 0, plan(224, 552, texts).foot!.source]).toEqual([true, 0]);
  });

  it("breaks a condition only between its words", () => {
    expect(twoLines("Gefrierender Regen")).toEqual(["Gefrierender", "Regen"]);
    expect(twoLines("Freezing rain")).toEqual(["Freezing", "rain"]);
    expect(twoLines("Thunderstorm")).toBeNull();
  });
});
