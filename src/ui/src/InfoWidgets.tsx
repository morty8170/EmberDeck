// News (own RSS/Atom feeds) and market prices. Both are fetched by the host only (the dashboard has no internet access)
// and only shown as plain text; links open in the browser.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Check, CheckCheck, ChartCandlestick, LoaderCircle, Newspaper, Plus, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";
import { MarketsSetup, NewsSetup } from "./WidgetSetup";
import { useDeckActions, useProfile } from "./DeckContext";
import { Empty } from "./widgets";
import type { Widget } from "./types";
import { claimMarketAlert, expiredMarketMarkers, seriesChange, sparkline, withImages } from "./featureConfig";
import { localWritesAllowed } from "./localWrites";
import { useElementSize, useMinuteTick, useStoredState, useWidgetEdit } from "./featureHooks";
import { locale, t } from "./i18n";
import { startPolling } from "./polling";
import { hostRole } from "./transport";
import { useWidgetArgs } from "./widgetContext";
import { useControlStyle } from "./widgets/direct/controlStyle";
// On a phone or tablet with direct controls: whole rows, "+N" and the details in a sheet (widgets/infoDirect.tsx).
import { MarketsDirect, NewsDirect } from "./widgets/infoDirectParts";

/** What the panel's lists need in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const newsNormalSize = { width: 338, height: 304 } as const, marketsNormalSize = { width: 285, height: 240 } as const;

/* ===================================== News ===================================== */
type NewsItem = { id: string; feedId: string; title: string; link?: string | null; summary?: string | null; image?: string | null; imagePending?: boolean; published: number };
type NewsFeedState = { id: string; title?: string | null; ok: boolean; error?: string | null; fetchedAt: number };
export type NewsResult = { feeds: NewsFeedState[]; items: NewsItem[] };

export function ago(ms: number, now = Date.now()): string {
  if (!ms || ms <= 0) return "";
  const minutes = Math.round((now - ms) / 60_000);
  if (minutes < 1) return t("gerade eben");
  if (minutes < 60) return t("vor {n} Min.", { n: minutes });
  if (minutes < 24 * 60) return t("vor {n} Std.", { n: Math.round(minutes / 60) });
  return new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "short" });
}
/** Opens a web page (http and https only): on the PC in its browser through the host; on a phone or tablet in that
 * device's own browser (the PC's browser is not the person's in front of the phone, and "shortcut.run" is never a
 * device's command); in the device centre's preview nothing opens. */
export function useOpenLink() {
  const { run } = useDeckActions();
  return (url?: string | null) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    const role = hostRole();
    if (role === "remote") { window.open(url, "_blank", "noopener,noreferrer"); return; }
    if (role === "preview") return;
    void run("shortcut.run", { type: "url", target: url });
  };
}

export function NewsWidget({ widget }: { widget: Widget }) {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  useMinuteTick();
  const open = useOpenLink();
  const c = widget.config;
  const edit = useWidgetEdit(widget.id);
  // Home network feeds from an imported profile: nothing is fetched until the person allows them here.
  const pending = (c.newsFeeds ?? []).filter((f) => f.confirm);
  const feeds = pending.length ? [] : c.newsFeeds ?? [];
  const [data, setData] = useState<NewsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState("");
  const [setup, setSetup] = useState(false);
  const [read, setRead] = useStoredState<string[]>(`emberdeck-news-read-${widget.id}`, []);
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const direct = useControlStyle("news", root, newsNormalSize) === "direct";
  const images = c.newsImages ?? true;
  const refresh = c.newsRefresh ?? 30;
  const feedKey = JSON.stringify(feeds.map((f) => [f.id, f.url]));
  const load = async (force = false) => {
    if (!feeds.length) return;
    setLoading(true);
    let result: NewsResult | undefined;
    try {
      result = await run("feeds.read", deviceArgs({ feeds: feeds.map((f) => ({ id: f.id, url: f.url })), refresh, images, force }));
      if (result) setData(result);
    } finally { setLoading(false); }
    // Headlines show at once; pictures the host does not know yet follow in a second step (a phone asks for at most 50;
    // the preview shows the pictures the host already has).
    const pending = (result?.items ?? []).filter((i) => i.imagePending).slice(0, hostRole() === "remote" ? 50 : 60).map((i) => i.id);
    if (pending.length && hostRole() !== "preview") {
      const pictures = await run("feeds.images", { ids: pending });
      if (pictures) setData((current) => current ? { ...current, items: withImages(current.items, pictures) } : current);
    }
  };
  useEffect(() => startPolling(() => void load(), refresh * 60_000), [feedKey, refresh, images]); // eslint-disable-line react-hooks/exhaustive-deps
  const readSet = useMemo(() => new Set(read), [read]);
  const markRead = (ids: string[]) => setRead([...new Set([...ids, ...read])].slice(0, 800));
  const categories = [...new Set(feeds.map((f) => f.category).filter((x): x is string => !!x))];
  const feedName = (id: string) => feeds.find((f) => f.id === id)?.title ?? data?.feeds.find((f) => f.id === id)?.title ?? "";
  const items = (data?.items ?? []).filter((i) => (!category || feeds.find((f) => f.id === i.feedId)?.category === category) && (!c.newsUnreadOnly || !readSet.has(i.id)));
  const failed = data?.feeds.filter((f) => !f.ok) ?? [];
  const ticker = c.newsLayout === "ticker" || (size.height > 0 && size.height < 90);
  const openItem = (item: NewsItem) => { markRead([item.id]); open(item.link); };
  const setupDialog = setup && <NewsSetup widget={widget} onClose={() => setSetup(false)} />;
  if (pending.length) return <div ref={root} className="news-widget"><Empty icon={ShieldAlert} title={t("Feed im Heimnetz aus einer importierten Datei")}
    detail={t("Wird erst nach deiner Bestätigung abgerufen: {urls}", { urls: pending.map((f) => f.url).join(", ") })}
    action={() => edit((config) => { for (const f of config.newsFeeds ?? []) delete f.confirm; })} actionLabel={t("Abrufen erlauben")} actionIcon={Check} />{setupDialog}</div>;
  if (!feeds.length) return <div ref={root} className="news-widget"><Empty icon={Newspaper} title={t("Noch keine Feeds")} detail={t("Die Adresse steht meist unter „RSS“ auf der Webseite.")}
    action={() => setSetup(true)} actionLabel={t("Feed hinzufügen")} actionIcon={Plus} />{setupDialog}</div>;
  if (!data) return <div ref={root} className="news-widget"><Empty icon={LoaderCircle} title={t("Nachrichten werden geladen …")} />{setupDialog}</div>;
  if (direct && items.length) return <div ref={root} className="news-widget info-direct">
    <NewsDirect items={items.slice(0, 60)} feedName={feedName} read={readSet} when={ago} onRead={markRead} onOpenLink={openItem} failed={failed} /></div>;
  if (ticker) return <div ref={root} className="news-widget ticker">
    <NewsTicker items={items.slice(0, 20)} name={feedName} onOpen={openItem} />
  </div>;
  const compact = size.width > 0 && (size.width < 300 || size.height < 180);
  const showImages = images && !compact;
  const cards = c.newsLayout === "cards" && !compact;
  return <div ref={root} className={`news-widget ${compact ? "compact" : ""}`}>
    {!compact && <div className="news-tools">
      {categories.length > 1 && <div className="news-categories" role="tablist" aria-label={t("Kategorien")}>
        <button role="tab" aria-selected={!category} className={!category ? "active" : ""} onClick={() => setCategory("")}>{t("Alle")}</button>
        {categories.map((cat) => <button key={cat} role="tab" aria-selected={category === cat} className={category === cat ? "active" : ""} onClick={() => setCategory(cat)}>{cat}</button>)}
      </div>}
      <span className="news-spacer" />
      {failed.length > 0 && <span className="news-failed" title={failed.map((f) => `${feedName(f.id) || f.id}: ${t(f.error ?? "")}`).join("\n")}><TriangleAlert size={15} />{failed.length}</span>}
      <button className="icon-button small" aria-label={t("Alle als gelesen markieren")} disabled={!items.some((i) => !readSet.has(i.id))} onClick={() => markRead(items.map((i) => i.id))}><CheckCheck size={17} /></button>
      {hostRole() === "panel" && <button className="icon-button small" aria-label={t("Feed hinzufügen")} onClick={() => setSetup(true)}><Plus size={17} /></button>}
      <button className="icon-button small" aria-label={t("Aktualisieren")} disabled={loading} onClick={() => void load(true)}><RefreshCw size={16} className={loading ? "spin" : ""} /></button>
    </div>}
    {setupDialog}
    {!items.length ? <p className="muted news-none">{c.newsUnreadOnly ? t("Alles gelesen.") : failed.length ? t("Feeds gerade nicht erreichbar.") : t("Keine Einträge.")}</p>
      : <div className={cards ? "news-cards" : "news-list"}>
        {items.slice(0, 60).map((item) => <button key={item.id} className={`news-item ${readSet.has(item.id) ? "read" : ""}`} onClick={() => openItem(item)}
          aria-label={`${item.title}. ${feedName(item.feedId)}, ${ago(item.published)}${readSet.has(item.id) ? "" : ", " + t("ungelesen")}`}>
          {showImages && item.image && <img className="news-image" src={item.image} alt="" draggable={false} />}
          <span className="news-text">
            <strong>{item.title}</strong>
            {!compact && item.summary && (cards || size.height > 320) && <span className="news-summary">{item.summary}</span>}
            <small>{!readSet.has(item.id) && <span className="news-dot" aria-hidden="true" />}{[feedName(item.feedId), ago(item.published)].filter(Boolean).join(" · ")}</small>
          </span>
        </button>)}
      </div>}
  </div>;
}

/** One line of headlines: moving slowly; with reduced motion one headline after another. */
function NewsTicker({ items, name, onOpen }: { items: NewsItem[]; name: (id: string) => string; onOpen: (item: NewsItem) => void }) {
  const profile = useProfile();
  const [index, setIndex] = useState(0);
  const reduced = profile.settings.reducedMotion;
  useEffect(() => {
    if (!reduced || items.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % items.length), 8000);
    return () => window.clearInterval(timer);
  }, [reduced, items.length]);
  if (!items.length) return <p className="muted">{t("Keine Einträge.")}</p>;
  if (reduced) { const item = items[index % items.length]; return <button className="ticker-item single" onClick={() => onOpen(item)}><Newspaper size={16} /><strong>{item.title}</strong><small>{name(item.feedId)}</small></button>; }
  const line = items.map((item) => <button key={item.id} className="ticker-item" onClick={() => onOpen(item)} tabIndex={0}><strong>{item.title}</strong><small>{name(item.feedId)} · {ago(item.published)}</small></button>);
  return <div className="ticker-track" style={{ ["--ticker-seconds" as string]: `${Math.max(30, items.length * 9)}s` }}>
    <div className="ticker-run">{line}</div>
    <div className="ticker-run" aria-hidden="true">{items.map((item) => <span key={item.id} className="ticker-item"><strong>{item.title}</strong><small>{name(item.feedId)}</small></span>)}</div>
  </div>;
}

/* ===================================== Markets ===================================== */
export type Quote = {
  kind: "crypto" | "stock"; symbol: string; name?: string | null; ticker?: string | null; price?: number | null; currency?: string | null; changePercent?: number | null;
  chart?: number[]; updated?: number | null; source?: string; delayed?: boolean; marketOpen?: boolean | null; exchange?: string | null; error?: string;
};
export type QuoteResult = { quotes: Quote[]; errors: string[]; at: number; usage?: { used: number; limit: number } | null; stale?: number | null };
export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
/** Time of a quote: the clock time today, otherwise the date (a closed exchange shows yesterday's close). */
export const quoteTime = (ms: number) => new Date(ms).toDateString() === new Date().toDateString() ? clockTime(ms) : new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "short" });
// Price alert markers in browser storage: those older than a week are removed once per start.
let markersCleaned = false;
function cleanMarketMarkers() {
  if (markersCleaned || !localWritesAllowed()) return;
  markersCleaned = true;
  try { for (const key of expiredMarketMarkers(Object.keys(localStorage), new Date())) localStorage.removeItem(key); } catch { /* storage unavailable */ }
}

export const money = (value: number | null | undefined, currency?: string | null) => {
  if (value == null) return "—";
  const digits = Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 1 ? 2 : Math.abs(value) >= 0.01 ? 4 : 6;
  try { return value.toLocaleString(locale(), { style: currency ? "currency" : "decimal", currency: currency ?? undefined, maximumFractionDigits: digits, minimumFractionDigits: Math.min(2, digits) }); }
  catch { return value.toLocaleString(locale(), { maximumFractionDigits: digits }) + (currency ? " " + currency : ""); }
};
export const percent = (value: number | null | undefined) => value == null ? "—" : `${value > 0 ? "+" : ""}${value.toLocaleString(locale(), { maximumFractionDigits: 2, minimumFractionDigits: 2 })} %`;

export function Spark({ points, up }: { points: number[]; up: boolean }) {
  const line = sparkline(points);
  if (!line) return <span className="market-spark empty" />;
  return <svg className={`market-spark ${up ? "up" : "down"}`} viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points={line} /></svg>;
}

export function MarketsWidget({ widget }: { widget: Widget }) {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  const c = widget.config;
  const symbols = c.marketSymbols ?? [];
  const currency = c.marketCurrency ?? "EUR";
  const range = c.marketRange ?? "7d";
  const [data, setData] = useState<QuoteResult | null>(null);
  // The last refresh failed (the host itself did not answer): the prices shown are the last ones, or there are none.
  const [failed, setFailed] = useState(false);
  const [setup, setSetup] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const direct = useControlStyle("markets", root, marketsNormalSize) === "direct";
  const key = JSON.stringify(symbols.map((s) => [s.kind, s.symbol])) + currency + range;
  useEffect(() => {
    if (!symbols.length) return;
    let live = true;
    // Every 5 minutes, quiet: the card shows a failure itself instead of a message each time.
    const load = () => void run("markets.quotes", deviceArgs({ symbols: symbols.map((s) => ({ kind: s.kind, symbol: s.symbol })), currency, range }), { quiet: true })
      .then((r) => { if (!live) return; setFailed(!r); if (r) setData(r); });
    const stop = startPolling(load, 300_000);
    return () => { live = false; stop(); };
  }, [key, run]); // eslint-disable-line react-hooks/exhaustive-deps
  // Price alerts: one notice per symbol, direction and day while the widget is shown.
  useEffect(() => {
    if (!data) return;
    cleanMarketMarkers();
    const day = new Date().toISOString().slice(0, 10);
    for (const s of symbols) {
      const q = data.quotes.find((x) => x.kind === s.kind && x.symbol === s.symbol);
      if (q?.price == null) continue;
      const hit = s.above != null && q.price >= s.above ? "above" : s.below != null && q.price <= s.below ? "below" : null;
      // The notice is the PC's (notification centre); a phone or the preview only shows the prices.
      if (!hit || hostRole() !== "panel") continue;
      const id = `market-${s.kind}-${s.symbol}-${hit}-${day}`;
      if (!claimMarketAlert(id)) continue;
      void run("notification.add", { id, source: "Kurse", title: t("Kurswarnung: {name}", { name: s.name ?? s.symbol }),
        message: hit === "above" ? t("Über {limit}: jetzt {price}.", { limit: money(s.above, q.currency), price: money(q.price, q.currency) }) : t("Unter {limit}: jetzt {price}.", { limit: money(s.below, q.currency), price: money(q.price, q.currency) }) });
    }
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const setupDialog = setup && <MarketsSetup widget={widget} onClose={() => setSetup(false)} />;
  if (!symbols.length) return <div ref={root} className="markets-widget"><Empty icon={ChartCandlestick} title={t("Noch nichts beobachtet")} detail={t("Kryptowährungen ohne Schlüssel; Aktien, ETFs und Indizes mit kostenlosem Twelve-Data-Schlüssel.")}
    action={() => setSetup(true)} actionLabel={t("Kurse auswählen")} actionIcon={Plus} />{setupDialog}</div>;
  if (!data) return <div ref={root} className="markets-widget">{failed
    ? <Empty icon={TriangleAlert} title={t("Kurse nicht abrufbar")} detail={t("Neuer Versuch in 5 Minuten.")} />
    : <Empty icon={LoaderCircle} title={t("Kurse werden geladen …")} />}{setupDialog}</div>;
  const rows = symbols.map((s) => ({ s, q: data.quotes.find((x) => x.kind === s.kind && x.symbol === s.symbol) }));
  if (direct) return <div ref={root} className="markets-widget info-direct"><MarketsDirect rows={rows} result={data} failed={failed} /></div>;
  const sources = [...new Set(data.quotes.map((q) => q.source).filter(Boolean))];
  const newest = Math.max(0, ...data.quotes.map((q) => q.updated ?? 0));
  const closed = data.quotes.some((q) => q.kind === "stock" && q.marketOpen === false);
  const footer = <small className="market-footer">{[newest ? t("Stand {time}", { time: clockTime(newest) }) : null, failed ? t("Aktualisierung fehlgeschlagen") : null, sources.join(", "), closed ? t("Börse geschlossen") : null,
    data.stale ? t("Anbieter nicht erreichbar, Werte von {time}", { time: clockTime(data.stale) }) : null,
    data.usage ? t("Twelve Data heute: {used} von {limit}", { used: data.usage.used, limit: data.usage.limit }) : null].filter(Boolean).join(" · ")}</small>;
  // Wide, flat cards: the symbols side by side.
  if (size.width >= 420 && size.height > 0 && size.height < 150) {
    return <div ref={root} className="markets-widget strip">
      <div className="market-strip">{rows.slice(0, Math.max(1, Math.floor(size.width / 150))).map(({ s, q }) => {
        const change = q?.changePercent ?? (q?.chart ? seriesChange(q.chart)?.pct : null) ?? null;
        return <div key={s.id} className="market-cell" aria-label={`${s.name ?? s.symbol}: ${money(q?.price, q?.currency)}, ${percent(change)}`}>
          <small>{s.name ?? s.symbol}</small><strong>{money(q?.price, q?.currency)}</strong>
          <span className={`market-change ${change == null ? "" : change >= 0 ? "up" : "down"}`}>{percent(change)}</span>
        </div>;
      })}</div>
      {size.height >= 120 && footer}
    </div>;
  }
  const single = size.width > 0 && (size.width < 260 || size.height < 150);
  if (single) {
    const { s, q } = rows[0];
    const change = q?.changePercent ?? (q?.chart ? seriesChange(q.chart)?.pct : null) ?? null;
    return <div ref={root} className="markets-widget single">
      <span className="market-name">{s.name ?? s.symbol}</span>
      <strong className="market-price">{money(q?.price, q?.currency)}</strong>
      <span className={`market-change ${change == null ? "" : change >= 0 ? "up" : "down"}`}>{change != null && (change >= 0 ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />)}{percent(change)}</span>
      {q?.chart && <Spark points={q.chart} up={(change ?? 0) >= 0} />}
      {footer}
    </div>;
  }
  return <div ref={root} className="markets-widget">
    <div className="market-list">
      {rows.map(({ s, q }) => {
        const change = q?.changePercent ?? (q?.chart ? seriesChange(q.chart)?.pct : null) ?? null;
        return <div key={s.id} className="market-row" role="group" aria-label={`${s.name ?? s.symbol}: ${money(q?.price, q?.currency)}, ${percent(change)}`}>
          <span className="market-label"><strong>{s.name ?? s.symbol}</strong><small>{q?.error ? t(q.error) : [q?.ticker ?? s.symbol, q?.exchange, q?.kind === "stock" && q.updated ? quoteTime(q.updated) : null].filter(Boolean).join(" · ")}</small></span>
          {q?.chart && <Spark points={q.chart} up={(change ?? 0) >= 0} />}
          <span className="market-values"><strong>{money(q?.price, q?.currency)}</strong>
            <span className={`market-change ${change == null ? "" : change >= 0 ? "up" : "down"}`}>{percent(change)}</span></span>
        </div>;
      })}
    </div>
    {data.errors.length > 0 && <small className="market-error"><TriangleAlert size={13} />{data.errors.map((e) => t(e)).join(" · ")}</small>}
    <div className="market-foot">{footer}{hostRole() === "panel" && <button className="icon-button small" aria-label={t("Kurse auswählen")} onClick={() => setSetup(true)}><Plus size={17} /></button>}</div>
    {setupDialog}
  </div>;
}
