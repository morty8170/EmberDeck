// Prices on a phone's or tablet's card (widgets/MarketsDirect.tsx): how they are written, and how pricePlan arranges them in
// a cell of every size. The widths are the tests' estimate (evenRow.ts nameWidth), a little wider than a real font. The
// widget around them: infoDirect.test.tsx. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nameWidth } from "./evenRow";
import { setLanguage } from "./i18n";
import { percent, type QuoteResult } from "./InfoWidgets";
import { cssRules } from "./test/cssRules";
import { cleanup, click, getByRole, render } from "./test/dom";
import { listFit, type FitCell } from "./widgets/direct/FitList";
import { MarketsDirect, pricePlan, priceTexts, type Price, type PriceRow } from "./widgets/MarketsDirect";

const widths = new Map<string, number>();
const em = (text: string) => { if (!widths.has(text)) widths.set(text, nameWidth(text.replace(/ /g, "\u00a0"))); return widths.get(text)!; };
const plain = (texts: string[]) => texts.map((text) => text.replace(/\s/g, " "));
const price = (name: string, ticker: string, value: number, change: number, course = true): Price =>
  ({ name, ticker, texts: priceTexts(value, "EUR"), said: percent(change), course: course ? [1, 2, 3, 2, 4] : [] });
/** Prices from a fraction of a cent to six digits, names from four letters to seven words. */
const all = () => [price("Bitcoin", "BTC", 98_765, 2.41), price("Ethereum", "ETH", 3187.42, -1.12), price("Demo Motoren AG", "DMO", 143.2, .84), price("Tide", "TIDE", .000_012_34, -4.4),
  price("Beispiel Index 50", "IDX50", 4987.13, 0), price("Demo Core Global Equity Index Fund", "DMX", 98.54, .38), price("Spark Token", "SPK", 123_456, 12.34), price("Sample Corp", "SMPL", 187.26, 1.07)];

afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("the price in words", () => {
  it("writes six digits and the smallest coin whole first, then with fewer digits, as each language does", () => {
    expect(plain(priceTexts(123_456, "EUR"))).toEqual(["123.456 €"]);
    expect(plain(priceTexts(98_765.4, "EUR"))).toEqual(["98.765 €"]);
    expect(plain(priceTexts(.000_012_34, "EUR"))).toEqual(["0,00001234 €", "0,0000123 €", "0,000012 €"]);
    expect(plain(priceTexts(1_234_567, "EUR"))).toEqual(["1.234.567 €", "1,235 Mio. €", "1,23 Mio. €"]);
    expect(plain([percent(2.41), percent(-1.1), percent(0)])).toEqual(["+2,41 %", "-1,10 %", "0,00 %"]);
    setLanguage("en");
    expect(plain(priceTexts(123_456, "EUR"))).toEqual(["€123,456"]);
    expect(plain(priceTexts(.000_012_34, "EUR"))).toEqual(["€0.00001234", "€0.0000123", "€0.000012"]);
    expect(plain(priceTexts(1_234_567, "EUR"))).toEqual(["€1,234,567", "€1.235M", "€1.23M"]);
    expect([percent(2.41), percent(-1.1), percent(0)]).toEqual(["+2.41%", "-1.10%", "0.00%"]);
  });
  it("keeps the whole price where the browser does not know its currency, and says when there is none", () => {
    expect(plain(priceTexts(.000_012_34, "?!"))).toEqual(["0,00001234 ?!"]);
    expect(priceTexts(null, "EUR")).toEqual(["—"]);
  });
});

/** A phone's cards upright and turned, a tablet's: the list's room in cards of these columns and rows. */
const cards: [column: number, row: number, wide: number[], high: number[]][] = [
  [58, 56.3, [2, 3, 4, 5, 6], [2, 3, 4, 5, 6, 8]], [52.3, 38.4, [2, 3, 5, 8, 12], [2, 3, 4, 6]], [131, 94.5, [2, 3, 4, 6], [2, 4, 8]],
];
const between = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
/** The room for a cell's texts: without its padding (marketsDirect.css). */
const inside = ({ width, height, alone }: FitCell) => (alone ? { w: width, h: height } : { w: width - 2 * between(5, .07 * width, 9), h: height - 2 * between(between(0, (height - 31) / 2, 2), .35 * (height - 46), 9) });

describe("how the prices stand in a cell (pricePlan)", () => {
  it.each(["de", "en"] as const)("cuts nothing, writes all prices in the same letters, and a larger card never shows less (%s)", (language) => {
    setLanguage(language);
    for (const [column, row, wide, high] of cards) for (const count of [1, 2, 3, 8]) {
      const prices = all().slice(0, count), plan = pricePlan(prices, em), seen: { m: number; n: number; shown: number; course: boolean }[] = [];
      for (const n of high) for (const m of wide) {
        const card = { width: column * m - 12, height: row * n - 12 }, low = card.height <= 124, at = `${count} prices, ${m} x ${n} of ${row}`;
        const fit = listFit({ width: card.width - (low ? 28 : 24), height: card.height - (low ? 16 : 42) }, count, plan.spec, 1, !low);
        const usual: FitCell = { width: fit.width - (fit.more === "beside" ? 54 : 0), height: fit.height, column: fit.width, alone: fit.shown === 1 && fit.more !== "cell", badge: fit.more === "card" };
        const shapes = prices.slice(0, fit.shown).map((own, i) => {
          // Three prices in two columns: the last one has the empty place, too.
          const cell = i === fit.shown - 1 && fit.cols === 2 && fit.shown % 2 && !fit.more ? { ...usual, width: 2 * fit.width + 6 } : usual;
          const shape = plan.shape(own, cell), { w, h } = inside(cell), { kind, small, line, lines, column: texts, course } = shape;
          expect(shape.price, at).toBeGreaterThanOrEqual(12);
          expect(em(shape.text) * shape.price, `${at}: ${shape.text}`).toBeLessThanOrEqual((kind === "wide" ? texts : kind === "pair" && course ? w - course - 8 : w) + .5);
          expect(em(own.said) * small, `${at}: ${own.said}`).toBeLessThanOrEqual((kind === "wide" ? texts : w) + .5);
          expect(kind === "pair" ? 1.25 * small + 1.15 * line : 1.25 * small * (lines + 1) + 1.15 * line + (kind === "tile" && course ? 20 : 0), at).toBeLessThanOrEqual(h + 1);
          return shape;
        });
        expect(new Set(shapes.map(({ line, small }) => `${line} ${small}`)).size, at).toBe(1);
        const now = { m, n, shown: fit.shown, course: shapes[0].course > 0 };
        for (const before of seen) if (before.m <= m && before.n <= n) {
          expect(now.shown, at).toBeGreaterThanOrEqual(before.shown);
          if (before.shown === now.shown && before.course) expect(now.course, `${at}, course of ${before.m} x ${before.n}`).toBe(true);
        }
        seen.push(now);
      }
    }
  });

  const shape = (own: Price, width: number, height: number, more: Partial<FitCell> = {}, of = [own]) => pricePlan(of, em).shape(own, { width, height, ...more });
  it("puts the course below a tile, beside the texts of a wide cell, and leaves it out where the price would be small for it", () => {
    const [first] = all();
    expect(shape(first, 142, 139)).toMatchObject({ kind: "tile", text: first.texts[0], name: "Bitcoin", change: "arrow" });
    expect(shape(first, 142, 139).course).toBeGreaterThan(20);
    const wide = shape(first, 312, 91);
    expect(wide.kind).toBe("wide");
    expect(wide.course).toBeGreaterThan(100);
    expect(shape(first, 97, 53).course).toBe(0);
    expect(shape({ ...first, course: [] }, 312, 139).course).toBe(0);
  });
  it("writes a price that is much longer than the others in smaller letters or with fewer digits, and moves nothing", () => {
    const prices = all().slice(0, 4), tiny = prices[3], plan = pricePlan(prices, em);
    const usual = plan.shape(prices[0], { width: 260, height: 90 }), long = plan.shape(tiny, { width: 260, height: 90 });
    expect(long).toMatchObject({ kind: usual.kind, line: usual.line, small: usual.small, column: usual.column, course: usual.course });
    expect(long.price).toBeLessThan(usual.price);
    expect(tiny.texts).toContain(long.text);
  });
  it("says a name in two lines where it has the room, else all of them as tickers", () => {
    const prices = all().slice(4, 8), plan = pricePlan(prices, em);
    // (One name far longer than the others is its ticker.)
    expect(prices.map((own) => plan.shape(own, { width: 312, height: 70 }).name)).toEqual(["Beispiel Index 50", "DMX", "Spark Token", "Sample Corp"]);
    expect(prices.map((own) => plan.shape(own, { width: 97, height: 53 }).name)).toEqual(["IDX50", "DMX", "SPK", "SMPL"]);
    expect(plan.shape(prices[0], { width: 97, height: 139 })).toMatchObject({ name: "Beispiel Index 50", lines: 2 });
    // The sheet has room for the whole name of each.
    expect(prices.map((own) => plan.shape(own, { width: 320, height: 64, sheet: true }).name)).toEqual(prices.map((own) => own.name));
  });
  it("keeps name and price whole in a cell that an outage made low, where the change stands beside the name or leaves it its arrow", () => {
    const [first] = all();
    // What the status line leaves of a phone's lowest card (58 px, turned) and, at a small card's largest letters, of one 65 px high.
    for (const height of [29, 30.5, 33.6, 42]) for (const width of [84, 150, 260]) {
      const low = shape(first, width, height), { w, h } = inside({ width, height });
      expect(low.kind).toBe("pair");
      expect(1.25 * low.small + 1.15 * low.line, `${width} x ${height}`).toBeLessThanOrEqual(h + .5);
      expect([low.name, low.change]).toEqual(["Bitcoin", width < 100 ? "sign" : "plain"]);
      expect(em(low.text) * low.price).toBeLessThanOrEqual(w);
      expect(low.price).toBeGreaterThanOrEqual(12);
    }
  });
  it("shows up or down in every cell of a flat card that has no place for the change itself", () => {
    const prices = all().slice(0, 4), plan = pricePlan(prices, em), cell: FitCell = { width: 84, height: 42 }, { w } = inside(cell);
    for (const own of prices) {
      const low = plan.shape(own, cell);
      expect(low).toMatchObject({ kind: "pair", name: own.ticker, change: "sign" });
      // The name ends before the arrow, which is .8 of its letters wide.
      expect(em(low.name) * low.small).toBeLessThanOrEqual(low.named);
      expect(low.named + 8 + .8 * low.small).toBeLessThanOrEqual(w);
    }
  });
  it("gives a ticker the change's place, too, where the smallest card has none for a change", () => {
    const low = shape(price("Ember Coin", "EMB", 98_765, 3.42), 60, 31, { alone: true, badge: true });
    expect(low).toMatchObject({ kind: "pair", name: "EMB", change: null, named: 30 });
    expect(em("EMB") * low.small).toBeLessThanOrEqual(low.named);
  });
  it("leaves \"+N\" its place at the end of the first line: a long name takes two lines beside it", () => {
    const own = price("Ember Coin", "EMB", 98_765, 3.42, false);
    expect(shape(own, 76, 84, { alone: true })).toMatchObject({ kind: "tile", name: "Ember Coin", lines: 1, named: 76 });
    expect(shape(own, 76, 84, { alone: true, badge: true })).toMatchObject({ kind: "tile", name: "Ember Coin", lines: 2, named: 46 });
    // With a course below there is one line: its ticker.
    expect(shape({ ...own, course: [1, 2, 3] }, 76, 84, { alone: true, badge: true })).toMatchObject({ kind: "tile", name: "EMB", lines: 1, named: 46 });
    expect(shape(own, 180, 38, { alone: true, badge: true }).named).toBeLessThan(180 - 30 - em(own.said) * 12);
  });
  it("puts the course of a row in the sheet after the widest price, however wide the row is there", () => {
    const prices = all(), plan = pricePlan(prices, em), rows = prices.map((own) => plan.shape(own, { width: 320, height: 64, sheet: true }));
    for (const row of rows) {
      expect(row.kind).toBe("pair");
      expect(em(row.text) * row.price).toBeLessThanOrEqual(row.column);
      expect(row.column + 12 + row.course).toBeCloseTo(inside({ width: 320, height: 64 }).w);
    }
    expect(new Set(rows.map((row) => row.column)).size).toBe(1);
  });
  it("gives the last of three in two columns a course, in the letters of the others", () => {
    const prices = all().slice(0, 3), plan = pricePlan(prices, em), usual = { width: 97, height: 55, column: 97 };
    const beside = plan.shape(prices[0], usual), last = plan.shape(prices[2], { ...usual, width: 200 });
    expect(beside.course).toBe(0);
    expect(last.course).toBeGreaterThan(44);
    expect(last).toMatchObject({ line: beside.line, small: beside.small });
  });
});

describe("the stylesheet of a cell (marketsDirect.css)", () => {
  const rules = cssRules(readFileSync(join(__dirname, "widgets/marketsDirect.css"), "utf8"));
  const value = (selector: string, prop: string) => rules.filter((rule) => rule.selector === selector).flatMap((rule) => rule.declarations).find((d) => d.prop === prop)?.value ?? "";
  it("makes \"no price\" no higher than the price in its place would be, so the lowest cell shows it, too", () => {
    const price = /1\.15px \* var\(--line\) \* var\(--card-text\)/;
    expect(value(".price-value", "line-height")).toMatch(price);
    expect(value(".price-none", "line-height")).toMatch(price);
    expect(value(".price-none", "font-size")).toContain("var(--line)");
  });
  it("leaves the first line to the name where no change stands in it", () => {
    expect(value(".price[data-shape=pair]:not(:has( > .price-change)) > .price-name", "grid-column")).toBe("1 / -1");
  });
  it("writes nothing smaller than 12 px, whatever the device's text size", () => {
    for (const selector of [".price-name", ".price > .price-change", ".price-none"]) expect(value(selector, "font-size"), selector).toMatch(/^max\(12px,/);
  });
});

describe("the prices on a card", () => {
  const rows: PriceRow[] = [{ s: { id: "a", symbol: "DEMO", name: "Demo AG" }, q: { kind: "stock", symbol: "DEMO", ticker: "DEMO", price: 187.26, currency: "EUR", changePercent: -1.07, chart: [3, 2, 1], marketOpen: false, updated: Date.now(), source: "Demo-Kurse" } },
    { s: { id: "b", symbol: "nichts" }, q: { kind: "crypto", symbol: "nichts", error: "Ein langer Fehlertext des Anbieters, der auf keine Karte passt" } }];
  const show = async (width: number, height: number, footer?: string[]) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
    const result: QuoteResult = { at: Date.now(), errors: [], quotes: rows.map(({ q }) => q!) };
    await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><MarketsDirect rows={rows} result={result} failed={false} footer={footer} low={height < 90} /></div></div></div>);
  };
  it("shows down with its sign and an arrow, not only in a colour, and an unknown symbol in short words", async () => {
    await show(300, 200);
    const [first, second] = document.querySelectorAll(".fit-cell");
    expect(first.querySelector(".price-change")!.className).toContain("down");
    expect(first.querySelector(".price-change")!.textContent).toMatch(/^-1,07\s%$/);
    expect(first.querySelector(".price-change svg")).not.toBeNull();
    expect(second.querySelector(".price-none")!.textContent).toBe("Kein Kurs");
    expect(second.getAttribute("aria-label")).toBe("nichts: Ein langer Fehlertext des Anbieters, der auf keine Karte passt");
    expect(second.querySelector(".price-none svg")).not.toBeNull();
    // In a narrow cell the words alone: they never break into two lines.
    cleanup();
    await show(90, 200);
    const narrow = document.querySelectorAll(".fit-cell")[1].querySelector(".price-none")!;
    expect([narrow.textContent, narrow.querySelector("svg")]).toEqual(["Kein Kurs", null]);
  });
  it("shows the change's arrow alone in a cell with no place for its words, which its name says", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(190);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(45);
    const two = rows.map((row) => ({ ...rows[0], s: { ...rows[0].s, id: row.s.id } }));
    await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><MarketsDirect rows={two} result={{ at: Date.now(), errors: [], quotes: two.map(({ q }) => q!) }} failed={false} low /></div></div></div>);
    const cells = [...document.querySelectorAll(".fit-cell")];
    expect(cells).toHaveLength(2);
    for (const cell of cells) {
      expect(cell.querySelector(".price-change.down > svg")).not.toBeNull();
      expect(cell.querySelector(".price-change")!.textContent).toBe("");
      expect(cell.getAttribute("aria-label")).toMatch(/-1,07\s%/);
    }
  });
  it("says that the exchange is closed on a card with room for it, and always in the details of its price", async () => {
    await show(300, 200, ["Stand 12:00", "Demo-Kurse"]);
    expect(document.querySelector(".fit-status")!.textContent).toBe("Börse geschlossen");
    cleanup();
    await show(300, 56);
    expect(document.querySelector(".fit-status")).toBeNull();
    await click(getByRole("button", /^Demo AG/));
    const sheet = document.querySelector(".widget-sheet")!;
    expect([...sheet.querySelectorAll(".info-detail-facts-list li")].map((li) => li.textContent)).toEqual([expect.stringMatching(/^Stand /), "Börse geschlossen", "Demo-Kurse"]);
    expect(sheet.querySelector(".direct-status-full")).toBeNull();
  });
});
