// Prices on a phone's or tablet's card, in the shared list (direct/FitList.tsx). pricePlan arranges a cell by its size – a
// tile (name, price, change, the course below them), a wide cell with the course beside them, a low one of two lines – and
// says how large it writes: the same in every cell, so letters do not jump from one price to the next. A price is never
// cut: where it does not fit it has fewer digits (priceTexts); a long name takes a second line or gives way to its ticker.
// Up and down have their sign, not only a colour. A tap shows all of it and where the price comes from. Loaded only where a
// card shows it (infoDirectParts.ts).
import type { CSSProperties } from "react";
import { ArrowDownRight, ArrowUpRight, ChartCandlestick, TriangleAlert } from "lucide-react";
import { seriesChange, sparkline } from "../featureConfig";
import { locale, t } from "../i18n";
import { percentChange } from "../numberFormat";
import { timeOfDay } from "../calendarTime";
import { money, quoteTime, type Quote, type QuoteResult } from "../InfoWidgets";
import { emWidth } from "../textWidth";
import { FitList, type DirectDetail, type DirectStatus, type FitCell, type FitEntry, type FitSpec } from "./direct/FitList";
import "../locales/en-cards-info";
import "./infoDirect.css";
import "./marketsDirect.css";

/** One watched symbol and its quote, as the markets widget pairs them. */
export interface PriceRow { s: { id: string; symbol: string; name?: string }; q?: Quote }

/** What the panel's footer says about old or missing prices (`failed`: the last refresh got no answer, the prices are the
 * previous ones): a failed refresh, values of an unreachable provider and the provider's errors are warnings; a closed
 * exchange is a note, which a card too low for it (`low`) leaves to the price's details. `footer`: what a large card says
 * when there is nothing else: the time, then the sources. */
export function marketsStatus(result: QuoteResult, failed: boolean, footer: string[] = [], low = false): DirectStatus {
  /** "Stand 16:35", for a narrow card the time alone, at last without "PM". */
  const times = (said: string) => [...new Set([said, said.replace(/^\D+/, ""), said.replace(/[^\d:.]/g, "")])];
  const warnings = [failed ? t("Aktualisierung fehlgeschlagen") : null,
    result.stale ? t("Anbieter nicht erreichbar, Werte von {time}", { time: timeOfDay(result.stale) }) : null].filter((s): s is string => !!s);
  const closed = !low && result.quotes.some(isClosed);
  const errors = result.errors.map((e) => t(e));
  const lines = [...warnings, ...(closed ? [t("Börse geschlossen")] : []), ...errors], warn = warnings.length + errors.length > 0;
  const age = warnings.length > 0 ? times(t("Stand {time}", { time: timeOfDay(result.stale ?? result.at) })) : [], gaps = errors.length > 0 ? t("Kurse unvollständig") : "";
  const without = result.quotes.filter((q) => q.error || q.price == null).length, missing = without === 0 ? [] : [without === 1 ? t("1 fehlt") : t("{n} fehlen", { n: without })];
  return { lines: lines.length ? lines : footer, warn, short: warn ? (age.length ? [...(gaps ? [`${age[0]} · ${gaps}`] : []), ...age] : [gaps, ...missing]) : closed ? [t("Börse zu")] : footer.slice(0, 1).flatMap(times) };
}
const isClosed = (q?: Quote) => q?.kind === "stock" && q.marketOpen === false;

/** A price in its whole length, then with fewer digits for a narrow place: "0,000012 €", "1,23 Mio. €". */
export function priceTexts(value: number | null | undefined, currency?: string | null): string[] {
  const texts = [money(value, currency)], size = Math.abs(value ?? 0);
  const write = (options: Intl.NumberFormatOptions) => {
    try { texts.push(value!.toLocaleString(locale(), { ...(currency ? { style: "currency", currency } : {}), ...options })); }
    catch { /* A currency the browser does not know: the whole price stays the only one. */ }
  };
  if (size > 0 && size < .01) for (const maximumSignificantDigits of [3, 2]) write({ maximumSignificantDigits });
  else if (size >= 1_000_000) for (const maximumSignificantDigits of [4, 3]) write({ notation: "compact", maximumSignificantDigits });
  return texts;
}

const between = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
/** A cell's padding beside and above its texts (CSS px at text size 1, the same as in marketsDirect.css): little in a small
 * one, and above none that two lines need. */
const beside = (width: number) => between(5, .07 * width, 9), above = (height: number) => between(between(0, (height - 31) / 2, 2), .35 * (height - 46), 9);
/** The smallest letters a price is written in before it takes fewer digits; the room a measured text needs to be safe; the
 * arrow of a change with its gap (in its letters); "+N" in the first line. */
const SMALLEST = 14.5, SAFE = 1.03, ARROW = .9, BADGE = 30;

export interface Price { name: string; ticker: string; texts: string[]; said: string; error?: string; course: number[] }
/** How a price stands in its cell. `price`: its letters, `line`: those all prices have in common (one that is much longer has
 * smaller ones of its own), `small`: those of name and change (px); `text`: the price in the wording that fits; `name`: the
 * name or the ticker, in `lines` lines of `named` px; `change`: how it shows, with an arrow, without one, as an arrow alone
 * (`sign`) or not at all; `room`: for a word in the price's place; `column`: the width of the texts beside a course;
 * `course`: its width beside texts, its greatest height below them, else 0. */
export interface PriceShape { kind: "tile" | "wide" | "pair"; price: number; line: number; small: number; text: string; name: string; lines: number; named: number; change: "arrow" | "plain" | "sign" | null; room: number; column: number; course: number }

/** The letters of a price where name, price and change have `high` px: the small ones are half as large, 12 to 19 px. */
const three = (high: number) => (high < 57.6 ? (high - 30) / 1.15 : high < 91.2 ? high / 2.4 : (high - 47.5) / 1.15);
const smaller = (line: number) => between(12, line / 2, 19);
/** How good letters of this size look: from 26 px on larger ones win little, a course beside or below them counts like a third more. */
const worth = (line: number, course: boolean) => (Math.min(line, 26) + .3 * Math.max(0, line - 26)) * (course ? 1.35 : 1);

/** What these prices need, and how each stands in its cell. `em` measures their texts (textWidth.ts). */
export function pricePlan(prices: readonly Price[], em: (text: string) => number): { spec: FitSpec; shape: (price: Price, cell: FitCell) => PriceShape } {
  /** The wording of a price for a room of `room` px. */
  const wording = ({ texts }: Price, room: number) => texts.find((text) => em(text) * SMALLEST * SAFE <= room) ?? texts.at(-1)!;
  /** The widest price as written in this room, in em; one much longer than the usual ones does not count. */
  const widest = (of: readonly Price[], room: number) => {
    const widths = of.filter((price) => !price.error).map((price) => em(wording(price, room))).sort((a, b) => a - b);
    return Math.max(2, ...widths.filter((width) => width <= 1.25 * widths[widths.length >> 1])) * SAFE;
  };
  const widestChange = (of: readonly Price[]) => Math.max(0, ...of.map(({ said }) => em(said))) * SAFE;
  /** Whether every ticker has room beside a change of `wide` em, in the first of two lines. */
  const twoLines = (of: readonly Price[], room: number, small: number, wide: number) => of.every(({ ticker }) => em(ticker) * SAFE * small <= room - small * wide - 8);
  /** A name's lines in this room, at most `most`; 0: it does not fit. */
  const linesOf = (name: string, small: number, room: number, most: number) => {
    const words = name.split(" "), wide = (from: number, to?: number) => em(words.slice(from, to).join(" ")) * SAFE * small;
    return wide(0) <= room ? 1 : most > 1 && words.some((_, i) => i > 0 && Math.max(wide(0, i), wide(i)) <= room) ? 2 : 0;
  };

  /** The best arrangement for these prices in a cell (worth), in letters of at most `most` px. `own`: the price's room. */
  const arrange = (of: readonly Price[], { width, height, alone, badge }: FitCell, most = alone ? 60 : 44) => {
    const w = width - (alone ? 0 : 2 * beside(width)), h = height - (alone ? 0 : 2 * above(height));
    const courses = of.some((price) => price.course.length > 1), change = widestChange(of), big = Math.max(20, .34 * height);
    const letters = (room: number, high: number) => between(12, Math.min(high, room / widest(of, room)), most);
    const found: (Omit<PriceShape, "price" | "text" | "name"> & { own: number; worth: number })[] = [];
    /** With an arrow where it fits. */
    const said = (small: number, room: number) => (small * (change + ARROW) <= room ? "arrow" : "plain");
    // One below the other: name, price, change and the course where it is at least 20 px high. The cell's height alone says
    // whether it is worth its room: a wider card never loses it.
    for (const below of courses ? [Math.max(20, .22 * h) + 5, 0] : [0]) {
      const line = letters(w, Math.min(three(h - below), big)), small = smaller(line), left = h - 2.5 * small - 1.15 * line;
      if (below && (left < below - .5 || worth(Math.min(three(h - below), big), true) < worth(Math.min(three(h), big), false))) continue;
      found.push({ kind: "tile", line, small, own: w, room: w, named: w - (badge ? BADGE : 0), lines: left - below >= 1.25 * small ? 2 : 1, change: said(small, w), column: w, course: below && Math.min(.7 * w, left - 5), worth: worth(line, below > 0) });
    }
    // The course beside them ("+N" has its own place at the end).
    if (courses) {
      const open = w - (badge ? 34 : 0), value = open - 14 - Math.max(44, .3 * open), line = letters(value, Math.min(three(h), big)), small = smaller(line), left = h - 2.5 * small - 1.15 * line;
      if (value >= small * change && left > -.5) {
        const lines = left >= 1.25 * small ? 2 : 1, names = of.map(({ name }) => em(name) * SAFE * small).filter((width) => width <= value);
        const column = Math.max(line * widest(of, value), small * change, ...names);
        const texts = Math.min(value, Math.max(column, small * (change + ARROW)));
        found.push({ kind: "wide", line, small, own: texts, room: texts, named: texts, lines, change: said(small, value), column: texts, course: open - 14 - texts, worth: worth(line, true) });
      }
    }
    // A low cell: name and change in one line, the price and the course in the next; a single price only where three lines
    // have no room (a warning takes one of them). There the change gives way to the name on a narrow card: its arrow stays,
    // on the narrowest not even that.
    const small = between(12, .27 * h, 14), tight = h < 44, open = w - (badge ? BADGE : 0);
    const [kept, wide] = twoLines(of, open, small, change) ? ["plain" as const, change] : twoLines(of, open, small, ARROW) ? ["sign" as const, ARROW] : [null, 0];
    if (tight) found.length = 0;
    if (tight || (!alone && kept === "plain")) for (const aside of courses ? [Math.max(44, .25 * w) + 12, 0] : [0]) {
      const line = letters(w - aside, Math.min((h - 1.25 * small) / 1.15, alone ? h : .5 * h, 26));
      if (aside && (line < 20 || 1.25 * small + 1.15 * line > h + .5)) continue;
      const own = aside ? line * widest(of, w - aside) : w;
      found.push({ kind: "pair", line, small, own, room: w, named: open - (kept ? small * wide + 8 : 0), lines: 1, change: kept, column: own, course: aside && w - 12 - own, worth: worth(line, aside > 0) });
    }
    return found.reduce((best, next) => (next.worth > best.worth ? next : best));
  };

  return {
    spec: { alone: true, top: true, cols: 6, width: Math.max(84, widest(prices, 0) * SMALLEST + 14), height: (width) => (twoLines(prices, width - 2 * beside(width), 12, widestChange(prices)) ? 46 : 52),
      worth: (width, height) => 3 * Math.log(arrange(prices, { width, height }).worth) },
    shape: (price, cell) => {
      const of = cell.alone ? [price] : prices, column = Math.min(cell.width, cell.column ?? cell.width);
      let found = arrange(of, { ...cell, width: column });
      // The last one may widen over two columns: more room for its course, in the letters of the others.
      if (cell.width > column) found = arrange(of, cell, found.line);
      const { own, worth: _, ...best } = found, text = wording(price, own);
      const fits = (name: string) => linesOf(name, best.small, best.named, best.lines);
      // Names where nearly all of them fit; else the tickers, so the list speaks one language. In the sheet they stand whole.
      const name = cell.sheet || (fits(price.name) && of.filter((other) => fits(other.name)).length >= .75 * of.length) ? price.name : price.ticker;
      return { ...best, price: between(12, own / em(text) / SAFE, best.line), text, name, lines: Math.max(1, fits(name)) };
    },
  };
}

/** A change with its sign, from a hundred per cent on without decimals. (Without `said`: the arrow alone.) */
const sayChange = (value: number) => percentChange(value, Math.abs(value) < 100 ? 2 : 0);
function Change({ change, said, arrow = true }: { change: number | null; said?: string; arrow?: boolean }) {
  const Arrow = !change || !arrow ? null : change > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={`price-change market-change${!change ? "" : change > 0 ? " up" : " down"}`}>{Arrow && <Arrow aria-hidden="true" />}{said && <span>{said}</span>}</span>;
}
/** The course as a line over a quiet area of its colour. */
function Course({ points, change }: { points: number[]; change: number | null }) {
  const line = sparkline(points);
  return <span className="price-course">{line && <svg className={`market-spark ${(change ?? 0) >= 0 ? "up" : "down"}`} viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
    <polygon points={`0,32 ${line} 100,32`} /><polyline points={line} /></svg>}</span>;
}

/** The prices. `footer`: time and sources, on a card with room for them; `low`: one that has none for a note. */
export function MarketsDirect({ rows, result, failed, footer, low }: { rows: PriceRow[]; result: QuoteResult; failed: boolean; footer?: string[]; low: boolean }) {
  const all = rows.map(({ s, q }) => {
    const change = q?.changePercent ?? (q?.chart ? seriesChange(q.chart)?.pct : null) ?? null, ticker = q?.ticker ?? s.symbol;
    const error = q?.error ? t(q.error) : q?.price == null ? t("Kein Kurs") : undefined;
    return { key: s.id, name: s.name ?? ticker, ticker, exchange: q?.exchange, texts: priceTexts(q?.price, q?.currency), change, said: change == null ? "" : sayChange(change), error, course: q?.chart ?? [],
      meta: error ?? [ticker, q?.exchange].filter(Boolean).join(" · "),
      facts: [q?.updated ? t("Stand {time}", { time: quoteTime(q.updated) }) : null, isClosed(q) ? t("Börse geschlossen") : null, q?.source ?? null].filter((f): f is string => !!f) };
  });
  const em = emWidth(650, 18), plan = pricePlan(all, em);
  const entries = all.map((e): FitEntry => ({ key: e.key, label: `${e.name}: ${e.error ? "" : `${[e.texts[0], e.said].filter(Boolean).join(", ")}. `}${e.meta}`,
    content: (cell) => {
      const { kind, price, line, small, text, name, lines, named, change, room, column, course } = plan.shape(e, cell), none = t("Kein Kurs");
      /** Whether these words stand in the price's place, with their sign or without. */
      const has = (words: string, sign = 20) => em(words) * 13 + sign <= room;
      return <span className="price" data-shape={kind} data-course={course > 0 || undefined}
        style={Object.fromEntries(Object.entries({ price, line, small, named, column, course }).map(([key, value]) => [`--${key}`, value.toFixed(1)])) as CSSProperties}>
        <strong className="price-name" data-text={lines}>{name}</strong>
        {e.error ? <span className="price-none">{has(none) && <TriangleAlert aria-hidden="true" />}<span>{has(e.error) ? e.error : none}</span></span> : <>
          <strong className="price-value" data-text="whole">{text}</strong>
          {e.said && change && <Change change={e.change} said={change === "sign" ? undefined : e.said} arrow={change !== "plain"} />}</>}
        {course > 0 && <Course points={e.course} change={e.change} />}
      </span>;
    } }));
  const detail = (key: string): DirectDetail | null => {
    const e = all.find((x) => x.key === key);
    return e ? { title: e.name, subtitle: e.meta, body: <div className="info-detail price-detail">
      {!e.error && <strong className="info-detail-big">{e.texts[0]}</strong>}
      {e.said && <Change change={e.change} said={e.said} />}
      {e.course.length > 1 && <Course points={e.course} change={e.change} />}
      {e.facts.length > 0 && <ul className="info-detail-facts-list">{e.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
    </div> } : null;
  };
  return <FitList kind="markets" entries={entries} spec={plan.spec} title={t("Kurse")} icon={<ChartCandlestick size={20} />} detail={detail} status={marketsStatus(result, failed, footer, low)} atLeast={1}
    count={all.length === 1 ? t("1 Kurs") : t("{n} Kurse", { n: all.length })} />;
}
