// How drives, batteries and sensors chosen by hand share a card on a phone or tablet: every size, one to eight values, German
// and English, the normal and the largest text size. Pure numbers, no layout.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../../evenRow";
import { factLines, levelGrid, type LevelGrid, type LevelPicture, type LevelText } from "./levelGrid";

/** A phone's and a tablet's smallest and largest place on the board (px), upright and turned, with the board's size. */
const boards = [[52, 38.4, 12, 6], [73, 60, 12, 6], [58, 47, 6, 12], [70, 67, 6, 12], [170, 90, 6, 12], [97, 156, 12, 6]] as const;
/** The room of a card's cells; a small card holds back the person's text size (design/cardText.css). */
function card(width: number, high: number) {
  const most = width < 190 || high < 130 ? 1.08 : width < 260 || high < 180 ? 1.2 : 2;
  return { box: { width, height: high - 2 * Math.max(3, Math.min(high * .05, 14)) }, scale: (text: number) => Math.min(text, most) };
}
const cards = boards.flatMap(([cw, ch, cols, rows]) => Array.from({ length: cols - 1 }, (_, i) => (i + 2) * cw - 12)
  .flatMap((width) => Array.from({ length: rows - 1 }, (_, i) => card(width, (i + 2) * ch - 12))));
const words = {
  de: { full: "Fast voll", fills: "Wird voll", low: "Fast leer", charging: "Lädt", away: "Getrennt", free: "frei", of: "von", used: "belegt", healthy: "Gesund", speaker: "Lautsprecher", mouse: "Maus", dot: "," },
  en: { full: "Almost full", fills: "Filling up", low: "Low", charging: "Charging", away: "Offline", free: "free", of: "of", used: "used", healthy: "Healthy", speaker: "Speaker", mouse: "Mouse", dot: "." },
};
type Language = keyof typeof words;
const drives = (count: number, language: Language = "de"): LevelText[] => {
  const w = words[language];
  return ["318", "164", `2${w.dot}6`, "71", `4${w.dot}4`, "1"].slice(0, count).map((value, i) => ({ value, unit: i % 3 === 2 ? "TB" : "GB", tail: w.free, letter: `${"CDEFGH"[i]}:`, name: ["NVMe", "SSD", "HDD"][i % 3],
    state: i % 2 ? [w.fills, w.full][i % 3 ? 1 : 0] : undefined, facts: [`${w.of} ${i + 1} TB`, `${68 + i} % ${w.used}`, `${33 + i} °C`, `↓ 14${w.dot}2 MB/s`, `↑ 2${w.dot}9 MB/s`, w.healthy, ...i ? [] : ["Example Portable SSD 2TB"]] }));
};
const batteries = (count: number, language: Language = "de"): LevelText[] => {
  const w = words[language];
  return ["78", "54", "17", "92", "100", "35", "≈66", "—"].slice(0, count).map((value, i) => ({ value, unit: value === "—" ? undefined : "%", name: [w.mouse, "Headset", "Controller", w.speaker][i % 4],
    state: [undefined, undefined, w.low, w.charging, undefined, w.away, undefined, undefined][i], facts: [i ? "Bluetooth" : "USB"] }));
};
const rounds = (["de", "en"] as const).flatMap((language) => [...[1, 2, 3, 4, 6].map((n) => [drives(n, language), false] as const), ...[1, 2, 3, 4, 5, 8].map((n) => [batteries(n, language), true] as const)]);

/** Width of the widest line of a cell and height of all its lines, both at their least (px). */
function used(grid: LevelGrid, text: LevelText, symbol: boolean) {
  const em = (words = "") => nameWidth(words, 1);
  const value = em(text.value) * grid.value + (em(text.unit) + (grid.tail === "value" ? em(text.tail) : 0)) * Math.max(12, grid.value * .56);
  const mark = grid.marks && text.state ? Math.max(12, grid.name * .8) : 0;
  const head = (!symbol ? em(text.letter) * grid.name : grid.sign ? 0 : grid.icon) + em(grid.named ? text.name : grid.tail === "head" ? text.tail : "") * grid.name + mark;
  const note = grid.lines ? Math.max(0, ...factLines(text, grid).map((line) => em(line) * grid.note)) : 0;
  const under = grid.gap + grid.bar + grid.lines * (grid.gap + grid.note * 1.22);
  return { width: 2 * grid.pad + Math.max(note, grid.look === "stack" ? Math.max(head, value) : head + value),
    height: grid.look === "low" ? grid.value : grid.look === "tight" ? grid.value + under : grid.look === "row" ? grid.value * 1.1 + under : grid.sign + grid.name * 1.22 + grid.gap + grid.value * 1.1 + under };
}

describe("cells with a level", () => {
  it("shows every one of up to three drives and four batteries on every card, down to the smallest", () => {
    for (const { box, scale } of cards) for (const text of [1, 1.06, 1.48]) for (const [texts, symbol] of rounds) {
      if (texts.length > (symbol ? 4 : 3)) continue;
      expect([box, text, texts.length, levelGrid(box, texts, { symbol, scale: scale(text), text }).hidden]).toEqual([box, text, texts.length, 0]);
    }
  });

  it("cuts nothing: every line has its room, in letters one can read", () => {
    const wrong: unknown[] = [];
    for (const { box, scale } of cards) for (const text of [1.06, 1.48]) for (const note of [false, true]) for (const [texts, symbol] of rounds) {
      const grid = levelGrid(box, texts, { symbol, note, scale: scale(text), text });
      const fits = texts.every((one) => { const { width, height } = used(grid, one, symbol); return width <= box.width / grid.cols + .01 && height <= (box.height - grid.foot) / grid.rows + .01; });
      if (!fits || grid.shown < 1 || grid.shown + grid.hidden !== texts.length || Math.min(grid.value, grid.name, grid.lines ? grid.note : 12) < 12) wrong.push([box, text, note, texts.length, symbol, grid]);
    }
    expect(wrong).toEqual([]);
  });

  it("never says less on a larger card, in both languages and at every text size: only the last fact may give way to its values", () => {
    const wrong: unknown[] = [];
    for (const [cw, ch, cols, rows] of boards) for (const text of [1.06, 1.27, 1.48]) for (const [texts, symbol] of rounds) {
      const at = (c: number, r: number) => {
        const { box, scale } = card(c * cw - 12, r * ch - 12), grid = levelGrid(box, texts, { symbol, scale: scale(text), text });
        return { ...grid, facts: texts.map((one) => grid.lines ? factLines(one, grid).join(" · ") : "") };
      };
      const all = Array.from({ length: cols - 1 }, (_, c) => Array.from({ length: rows - 1 }, (_, r) => at(c + 2, r + 2)));
      all.forEach((column, c) => column.forEach((small, r) => [all[c + 1]?.[r], column[r + 1]].forEach((large) => {
        // More values come before what is said about each.
        if (!large || large.shown > small.shown) return;
        const less = { shown: large.shown < small.shown, state: small.marks && !large.marks, tail: small.tail && !large.tail, name: small.named && !large.named, facts: small.facts.some((facts, i) => !large.facts[i].startsWith(facts.split(" · ").slice(0, -1).join(" · "))) };
        if (Object.values(less).includes(true)) wrong.push([less, cw, ch, c + 2, r + 2, text, texts.length, symbol, small.facts, large.facts]);
      })));
    }
    expect(wrong).toEqual([]);
  });

  it("puts three into one row or one column, never two and one", () => {
    for (const { box, scale } of cards) for (const [texts, symbol] of rounds) {
      if (texts.length !== 3) continue;
      const { cols, rows } = levelGrid(box, texts, { symbol, scale: scale(1.06) });
      expect([1, 3]).toContain(cols);
      expect(cols * rows).toBe(3);
    }
  });

  it("is one button where a cell is smaller than a finger, else each cell is", () => {
    expect(levelGrid({ width: 94, height: 64 }, drives(3)).each).toBe(false);
    expect(levelGrid({ width: 200, height: 160 }, drives(3)).each).toBe(true);
  });

  it("counts what does not fit in a line below the cells, which an outage needs as well", () => {
    const small = levelGrid({ width: 94, height: 64 }, batteries(8), { symbol: true });
    expect([small.shown + small.hidden, small.hidden > 0, small.foot >= 12]).toEqual([8, true, true]);
    expect(levelGrid({ width: 300, height: 200 }, drives(2)).foot).toBe(0);
    expect(levelGrid({ width: 300, height: 200 }, drives(2), { note: true }).foot).toBeGreaterThanOrEqual(12);
  });

  it("keeps that line's letters at 12 px or more, also where the values get smaller ones to fit", () => {
    // (levelCells.css: the line is 1.26 times as high as its letters.)
    const many = Array.from({ length: 60 }, (_, i) => batteries(8)[i % 8]);
    for (const { box, scale } of cards) for (const text of [1, 1.48]) {
      const { hidden, foot } = levelGrid(box, many, { symbol: true, scale: scale(text), text });
      expect([box, text, hidden === 0 || foot / 1.26 > 11.99]).toEqual([box, text, true]);
    }
  });

  it("says a state with its symbol wherever a cell has room for one, and in a word where facts stand", () => {
    for (const { box, scale } of cards) {
      const grid = levelGrid(box, batteries(4), { symbol: true, scale: scale(1.06) });
      if (box.width / grid.cols >= 90 && box.height / grid.rows >= 44) expect([box, grid.marks]).toEqual([box, true]);
      if (grid.lines) expect(factLines(batteries(4)[2], grid)[0]).toMatch(/^Fast leer/);
    }
  });

  it("says \"free\" beside the letter where the value's line has no room for it", () => {
    expect(levelGrid({ width: 76, height: 58 }, drives(1))).toMatchObject({ look: "stack", tail: "head", named: false });
    expect(levelGrid({ width: 200, height: 58 }, drives(1))).toMatchObject({ tail: "value", named: true });
  });

  it("keeps the bar between name and value on the lowest rows and fills a high cell with the device's symbol, not with a drive's", () => {
    expect(levelGrid({ width: 144, height: 58 }, drives(3)).look).toBe("low");
    expect(levelGrid({ width: 200, height: 120 }, batteries(3), { symbol: true }).look).toBe("row");
    expect(levelGrid({ width: 240, height: 420 }, batteries(1), { symbol: true }).sign).toBeGreaterThan(40);
    for (const { box } of cards) expect(levelGrid(box, drives(3)).sign).toBe(0);
    expect(levelGrid({ width: 240, height: 420 }, drives(1)).sign).toBeGreaterThan(40);
  });

  it("shows everything before the card is laid out", () => {
    expect(levelGrid({ width: 0, height: 0 }, drives(6))).toMatchObject({ cols: 1, rows: 6, shown: 6, hidden: 0 });
  });
});

/** Sensors as widgets/SensorsDirect.tsx says them. */
const sensors = (count: number, language: Language = "de"): LevelText[] => {
  const [total, used, temperature, load] = language === "de" ? ["gesamt", "belegt", "Temperatur", "Last"] : ["total", "used", "Temperature", "Load"];
  return ([["CPU", total, "23", "%", load], ["CPU", "Package", "51", "°C", temperature], ["GPU", "Core", "38", "%", load], ["GPU", "Core", "54", "°C", temperature], ["Hot Spot", "GPU", "66", "°C", temperature],
    ["RAM", used, "47", "%", load], ["GPU", "Fan 1", language === "de" ? "1.180" : "1,180", "RPM", ""], ["SSD", "", "43", "°C", temperature]] as const).slice(0, count)
    .map(([letter, name, value, unit, kind]) => ({ letter, name: name || undefined, value, unit, widest: unit === "RPM" ? "8.888" : "888", facts: [kind, "Example 4070"].filter(Boolean) }));
};
describe("large values: sensors chosen by hand", () => {
  const pictures: LevelPicture[] = ["graph", "bar", "none"];
  // The hardware card starts at three columns (devices/layout/sizes.ts).
  const wide = cards.filter(({ box }) => box.width >= 140);
  const each = (counts: number[], check: (grid: LevelGrid, texts: LevelText[], picture: LevelPicture, box: { width: number; height: number }, text: number) => void) => {
    for (const { box: inner, scale } of wide) for (const text of [1.06, 1.48]) for (const language of ["de", "en"] as const) for (const count of counts) for (const picture of pictures) {
      const texts = sensors(count, language), box = picture === "graph" ? { ...inner, height: inner.height + 6 } : inner;
      check(levelGrid(box, texts, { scale: scale(text), text, picture, large: true }), texts, picture, box, text);
    }
  };

  it("cuts nothing: every line, graph and bar has its room, in letters one can read", () => {
    const wrong: unknown[] = [];
    each([1, 2, 4, 8], (grid, texts, picture, box, text) => {
      const under = picture === "none" ? grid.gap + grid.bar : 0;
      const fits = texts.every((one) => { const { width, height } = used(grid, { ...one, value: one.widest! }, false); return width <= box.width / grid.cols + .01 && height - under <= (box.height - grid.foot) / grid.rows + .01; });
      if (!fits || grid.shown + grid.hidden !== texts.length || Math.min(grid.value, grid.name, grid.lines ? grid.note : 12, grid.foot ? grid.foot / 1.26 + .001 : 12) < 12 || (picture === "graph" && grid.bar < 7)) wrong.push([box, text, picture, texts.length, grid]);
    });
    expect(wrong).toEqual([]);
  });

  it("shows all of up to four on every card, and never fewer of eight on a larger one", () => {
    const wrong: unknown[] = [];
    each([2, 4], (grid, texts, picture, box, text) => { if (grid.hidden) wrong.push([box, text, picture, texts.length, grid.hidden]); });
    for (const [cw, ch, cols, rows] of boards) for (const picture of pictures) {
      const shown = Array.from({ length: cols - 2 }, (_, c) => Array.from({ length: rows - 1 }, (_, r) => { const { box, scale } = card((c + 3) * cw - 12, (r + 2) * ch - 12); return levelGrid(box, sensors(8), { scale: scale(1.06), text: 1.06, picture, large: true }).shown; }));
      shown.forEach((column, c) => column.forEach((n, r) => { if (n < Math.max(shown[c - 1]?.[r] ?? 0, column[r - 1] ?? 0)) wrong.push([cw, ch, c + 3, r + 2, picture, n]); }));
    }
    expect(wrong).toEqual([]);
  });

  it("fills the card with a single value: well over a quarter of the height, as far as its width allows", () => {
    each([1], (grid, _, picture, box) => {
      if (box.height < 50) return;
      const wide = (nameWidth("888", 1) + .14) * grid.value + nameWidth("°C", 1) * Math.max(12, grid.value * .56);
      expect(grid.value >= box.height * .28 || grid.value >= 100 || wide >= box.width * .62, JSON.stringify([box, picture, grid.value])).toBe(true);
    });
  });

  it("puts the name below the value where it has no room beside its letter, and then never a fact in its place", () => {
    const under = levelGrid({ width: 300, height: 100 }, sensors(4), { picture: "graph", large: true });
    expect(under).toMatchObject({ cols: 4, named: false, under: true });
    expect(factLines(sensors(4)[1], under)[0]).toMatch(/^Package/);
    expect(levelGrid({ width: 500, height: 100 }, sensors(4), { picture: "graph", large: true })).toMatchObject({ cols: 4, named: true });
  });
});

describe("the facts under a bar", () => {
  const text = { value: "1", state: "Low", facts: ["USB", "Example", "last"] };
  it("stand in their order, the state first, each whole: what does not fit ends them", () => {
    expect(factLines(text, { lines: 1, wide: 99, most: 9 })).toEqual(["Low · USB · Example · last"]);
    expect(factLines(text, { lines: 2, wide: 6, most: 9 })).toEqual(["Low · USB", "Example"]);
    expect(factLines(text, { lines: 3, wide: 3.5, most: 9 })).toEqual(["Low", "USB"]);
    expect(factLines(text, { lines: 3, wide: 99, most: 2 })).toEqual(["Low · USB"]);
  });
});
