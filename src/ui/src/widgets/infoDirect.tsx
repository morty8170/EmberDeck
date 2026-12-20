// Direct controls of the reading widgets on a phone or tablet (lane L9i2, "Das Ding selbst ist der Knopf", rules 1 and 2
// of widgets/direct/README.md): news, prices, GitHub, the game card and library, the agents' status, the usage limits,
// the clock and the picture frame. Nothing here acts on the PC – a tap shows more:
//
// - Lists (DirectList): as many whole rows as the card holds, the last one ends in "+N" (PlusChip) when not all fit; "+N"
//   opens the sheet with every row (the only place that scrolls), a row opens its details in a sheet (the whole headline
//   and summary, a price with its course, …) or does what the widget's own entry does (a GitHub repository opens its
//   detail view, a game starts with the right "Programme starten").
// - Cards (OpenDetails): one invisible button over the card (its name says what opens), a tap shows the details sheet –
//   the clock with seconds, date and calendar week; an agent's counts and limits; the limits' reset times and forecast;
//   the game being played. The card's own look stays.
// - The picture frame (PhotoOpen): tap = the picture large in a sheet, swipe sideways = next/previous picture (the frame's
//   own arrows stay as the accessible way).
//
// Loaded lazily (lazyPart in each widget) only where a widget shows its direct variant, so the PC's panel never loads
// this file. The widgets decide with useControlStyle (widgets/direct/controlStyle.ts).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Bot, ChartCandlestick, Clock3, ExternalLink, Gamepad2, Gauge, GitBranch, Images, Newspaper, Star, TriangleAlert } from "lucide-react";
import { useProfile, useSnapshot } from "../DeckContext";
import { limitsFreshness } from "../agentLimits";
import { count, RunIcon, type RepoSummary, type ReposResult } from "../GitHubWidget";
import { seriesChange, zoneOffset } from "../featureConfig";
import { locale, t } from "../i18n";
import { clockTime, money, percent, quoteTime, Spark, type Quote, type QuoteResult } from "../InfoWidgets";
import type { Game, Widget } from "../types";
import { RateLimit } from "./Agents";
import { PlusChip } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { GameCover, type LibraryGame } from "./Games";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { calendarWeek, timeText, zoneName } from "../clock/clockTime";
import "./infoDirect.css";

/* ------------------------------------------------ lists ------------------------------------------------ */

/** One row of a direct list. `label`: its accessible name (default: the title); `side`: a short value at the end; `warn`:
 * `sub` is an outage (a symbol or repository that did not answer) – on a row too low for two lines it stays, the title
 * yields (infoDirect.css). */
export interface DirectRow { key: string; title: string; sub?: string; side?: ReactNode; icon?: ReactNode; label?: string; unread?: boolean; warn?: boolean }
/** What a row's details sheet shows. */
export interface DirectDetail { title: string; subtitle?: string; icon?: ReactNode; body: ReactNode }

/** Height of a row and the gap between rows (CSS px at --font-scale 1; infoDirect.css draws them so). */
export const DIRECT_ROW = 52, DIRECT_ROW_GAP = 4;

/** How many rows of `row` px (with `gap` px between them) fit `height` px: at least one; the last one carries "+N" when
 * not all fit. Not laid out yet (0): all of them, so the first frame is never empty. `zoom`: the body's level
 * (remote.css zoom, remote/fitLevel.ts bodyLevels) – `height` is in its CSS px, the rows are counted as at the body's own
 * size: a smaller level that counted its larger CSS px would show more rows, which the larger level then no longer
 * holds, and the body would stay at the smallest level. */
export function rowsThatFit(height: number, row: number, gap: number, count: number, zoom = 1): { shown: number; hidden: number } {
  if (!(height > 0) || !(row > 0)) return { shown: count, hidden: 0 };
  const shown = Math.min(count, Math.max(1, Math.floor((height * zoom + gap) / (row + gap))));
  return { shown, hidden: count - shown };
}

/** The content height of a list, its --font-scale and its body's level (zoom), measured again when it changes size. */
function useListBox(ref: RefObject<HTMLElement | null>) {
  const [box, setBox] = useState({ height: 0, scale: 1, zoom: 1 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const s = getComputedStyle(el);
      const next = { height: el.clientHeight - (parseFloat(s.paddingTop) || 0) - (parseFloat(s.paddingBottom) || 0), scale: parseFloat(s.getPropertyValue("--font-scale")) || 1,
        zoom: parseFloat(getComputedStyle(el.closest(".widget-body") ?? el).zoom) || 1 };
      setBox((old) => (old.height === next.height && old.scale === next.scale && old.zoom === next.zoom ? old : next));
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, [ref]);
  return box;
}

function Row({ row, onPick }: { row: DirectRow; onPick?: (key: string, el: HTMLElement) => void }) {
  const content = <>
    {row.icon && <span className="direct-row-icon" aria-hidden="true">{row.icon}</span>}
    <span className="direct-row-text"><strong>{row.title}</strong>{row.sub && <small>{row.unread && <span className="news-dot" />}{row.sub}</small>}</span>
    {row.side && <span className="direct-row-side" aria-hidden="true">{row.side}</span>}
  </>;
  return onPick
    ? <button type="button" className="direct-row" data-unread={row.unread || undefined} data-warn={row.warn || undefined} aria-label={row.label ?? row.title} title={row.title} onClick={(event) => onPick(row.key, event.currentTarget)}>{content}</button>
    : <div className="direct-row" role="group" data-warn={row.warn || undefined} aria-label={row.label ?? row.title} title={row.title}>{content}</div>;
}

/** What makes a widget's values old or incomplete (a failed refresh, an unreachable provider or feed, a rate limit, a
 * closed exchange): `lines` in words, `warn` when it is an outage (not only a note). Nothing to say: no lines. */
export interface DirectStatus { lines: string[]; warn: boolean }

/** The whole status in a sheet: one line each. */
function StatusFull({ status }: { status?: DirectStatus }) {
  if (!status?.lines.length) return null;
  return <ul className="direct-status-full" data-warn={status.warn || undefined}>{status.lines.map((line) => <li key={line}>{line}</li>)}</ul>;
}

/**
 * A widget's entries on a card with direct controls: whole rows only, "+N" at the end of the last one (it opens the sheet
 * with every row), and a tap on a row opens `detail(key)` in a sheet – or runs `onPick(key)` instead (the widget's own
 * view or action). Neither given: the rows only show (and "+N" still shows them all). `status`: outages and notes stay
 * visible (the project's rule: never look current when it is not) – one short line under the rows (its whole text as
 * tooltip), every line in each sheet.
 */
export function DirectList({ rows, title, icon, onPick, detail, status }: {
  rows: DirectRow[]; title: string; icon?: ReactNode; onPick?: (key: string) => void; detail?: (key: string) => DirectDetail | null; status?: DirectStatus;
}) {
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const picked = useRef<HTMLElement | null>(null);
  const box = useListBox(list);
  const { shown, hidden } = rowsThatFit(box.height, DIRECT_ROW * box.scale, DIRECT_ROW_GAP * box.scale, rows.length, box.zoom);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const pick = onPick || detail ? (key: string, el: HTMLElement) => { picked.current = el; if (onPick) onPick(key); else setOpen(key); } : undefined;
  const shownDetail = open !== null ? detail?.(open) ?? null : null;
  const said = status?.lines.join(" · ") ?? "";
  return <>
    <ul ref={list} className="direct-rows" aria-label={title}>
      {rows.slice(0, shown).map((row, i) => <li key={row.key}>
        <Row row={row} onPick={pick} />
        {hidden > 0 && i === shown - 1 && <PlusChip ref={more} count={hidden} onOpen={() => setAll(true)} />}
      </li>)}
    </ul>
    {said && <p className="direct-status" data-warn={status!.warn || undefined} title={said}>
      {status!.warn && <TriangleAlert size={13} aria-hidden="true" />}<span>{said}</span></p>}
    {all && <WidgetSheet title={title} subtitle={t("{n} Einträge", { n: rows.length })} icon={icon} returnFocus={more} onClose={() => setAll(false)}>
      <StatusFull status={status} />
      <ul className="direct-rows in-sheet" aria-label={title}>{rows.map((row) => <li key={row.key}><Row row={row} onPick={pick} /></li>)}</ul>
    </WidgetSheet>}
    {shownDetail && <WidgetSheet title={shownDetail.title} subtitle={shownDetail.subtitle} icon={shownDetail.icon} returnFocus={picked} onClose={() => setOpen(null)}>
      {shownDetail.body}
      <StatusFull status={status} />
    </WidgetSheet>}
  </>;
}

/* ------------------------------------------- the card's own button ------------------------------------------- */

/** One invisible button over the card (infoDirect.css .info-open; its name says what opens) and the sheet it opens. */
export function OpenDetails({ label, title, subtitle, icon, children }: { label: string; title: string; subtitle?: string; icon?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={button} type="button" className="info-open" aria-label={label} title={label} onClick={() => setOpen(true)} />
    {open && <WidgetSheet title={title} subtitle={subtitle} icon={icon} returnFocus={button} onClose={() => setOpen(false)}>{children}</WidgetSheet>}
  </>;
}

/* ------------------------------------------------ news ------------------------------------------------ */

export interface NewsEntry { id: string; feedId: string; title: string; link?: string | null; summary?: string | null; image?: string | null; published: number }
/** The headlines: a tap shows the whole headline, its picture and summary; "Im Browser öffnen" opens the article (and the
 * entry counts as read, as on the panel). Opening the details marks it read as well. */
export function NewsDirect({ items, feedName, read, when, onRead, onOpenLink, failed }: {
  items: NewsEntry[]; feedName: (id: string) => string; read: ReadonlySet<string>; when: (ms: number) => string;
  onRead: (ids: string[]) => void; onOpenLink: (item: NewsEntry) => void;
  /** Feeds that did not answer (their headlines are missing): named on the card, as the panel's warning does. */
  failed: { id: string; error?: string | null }[];
}) {
  const status = { lines: failed.map((f) => `${feedName(f.id) || f.id}: ${f.error ? t(f.error) : t("Nicht erreichbar")}`), warn: true };
  const meta = (item: NewsEntry) => [feedName(item.feedId), when(item.published)].filter(Boolean).join(" · ");
  const rows = items.map((item): DirectRow => ({ key: item.id, title: item.title, sub: meta(item), unread: !read.has(item.id),
    label: `${item.title}. ${meta(item)}${read.has(item.id) ? "" : ", " + t("ungelesen")}` }));
  const detail = (id: string): DirectDetail | null => {
    const item = items.find((i) => i.id === id);
    if (!item) return null;
    return { title: item.title, subtitle: meta(item), icon: <Newspaper size={20} />, body: <NewsDetail item={item} onRead={onRead} onOpenLink={onOpenLink} /> };
  };
  return <DirectList rows={rows} title={t("Nachrichten")} icon={<Newspaper size={20} />} detail={detail} status={status} />;
}
function NewsDetail({ item, onRead, onOpenLink }: { item: NewsEntry; onRead: (ids: string[]) => void; onOpenLink: (item: NewsEntry) => void }) {
  // Reading the details counts as read (once).
  const marked = useRef(false);
  useEffect(() => { if (!marked.current) { marked.current = true; onRead([item.id]); } }, [item.id, onRead]);
  return <div className="info-detail">
    {item.image && <img className="info-detail-picture" src={item.image} alt="" draggable={false} />}
    {item.summary && <p className="info-detail-text">{item.summary}</p>}
    {item.link && /^https?:\/\//i.test(item.link) && <button type="button" className="secondary-button info-detail-action" onClick={() => onOpenLink(item)}>
      <ExternalLink size={16} aria-hidden="true" />{t("Im Browser öffnen")}</button>}
  </div>;
}

/* ------------------------------------------------ prices ------------------------------------------------ */

/** One watched symbol and its quote, as the markets widget pairs them. */
export interface PriceRow { s: { id: string; symbol: string; name?: string }; q?: Quote }

/** What the panel's footer says about old or missing prices (`failed`: the last refresh got no answer, the prices are the
 * previous ones): a failed refresh, values of an unreachable provider and the provider's errors are warnings; a closed
 * exchange is a note. */
export function marketsStatus(result: QuoteResult, failed: boolean): DirectStatus {
  const warnings = [failed ? t("Aktualisierung fehlgeschlagen") : null,
    result.stale ? t("Anbieter nicht erreichbar, Werte von {time}", { time: clockTime(result.stale) }) : null].filter((s): s is string => !!s);
  const closed = result.quotes.some((q) => q.kind === "stock" && q.marketOpen === false);
  const errors = result.errors.map((e) => t(e));
  return { lines: [...warnings, ...(closed ? [t("Börse geschlossen")] : []), ...errors], warn: warnings.length + errors.length > 0 };
}

/** The prices: name and price per row; a tap shows the price, the change, the course and where it comes from. */
export function MarketsDirect({ rows: prices, result, failed }: { rows: PriceRow[]; result: QuoteResult; failed: boolean }) {
  const entries = prices.map(({ s, q }) => {
    const change = q?.changePercent ?? (q?.chart ? seriesChange(q.chart)?.pct : null) ?? null;
    const name = s.name ?? s.symbol;
    const meta = q?.error ? t(q.error) : [q?.ticker ?? s.symbol, q?.exchange].filter(Boolean).join(" · ");
    const facts = [q?.updated ? t("Stand {time}", { time: quoteTime(q.updated) }) : null, q?.source ?? null].filter((f): f is string => !!f);
    return { key: s.id, name, meta, warn: !!q?.error, price: money(q?.price, q?.currency), change: percent(change), up: change == null ? null : change >= 0, chart: q?.chart, facts };
  });
  const tone = (up: boolean | null) => `market-change ${up === null ? "" : up ? "up" : "down"}`;
  const rows = entries.map((e): DirectRow => ({ key: e.key, title: e.name, sub: e.meta, warn: e.warn, label: `${e.name}: ${e.price}, ${e.change}`,
    side: <><strong>{e.price}</strong><small className={tone(e.up)}>{e.change}</small></> }));
  const detail = (key: string): DirectDetail | null => {
    const e = entries.find((x) => x.key === key);
    if (!e) return null;
    return { title: e.name, subtitle: e.meta, icon: <ChartCandlestick size={20} />, body: <div className="info-detail">
      <strong className="info-detail-big">{e.price}</strong>
      <span className={tone(e.up)}>{e.change}</span>
      {e.chart && e.chart.length > 1 && <div className="info-detail-chart"><Spark points={e.chart} up={e.up !== false} /></div>}
      {e.facts.length > 0 && <ul className="info-detail-facts-list">{e.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
    </div> };
  };
  return <DirectList rows={rows} title={t("Kurse")} icon={<ChartCandlestick size={20} />} detail={detail} status={marketsStatus(result, failed)} />;
}

/* ------------------------------------------------ GitHub ------------------------------------------------ */

/** The repositories: name, stars and build per row; a tap opens the widget's own detail view (`onOpen`), as on the panel.
 * GitHub's rate limit and a repository shown with its last known numbers stay visible, as in the panel's footer. */
export function GitHubDirect({ list, result, onOpen }: { list: RepoSummary[]; result: ReposResult; onOpen: (repo: string) => void }) {
  const old = t("Zuletzt bekannter Stand");
  const rows = list.map((r): DirectRow => ({ key: r.repo, title: r.name ?? r.repo,
    sub: r.ok ? (r.stale ? `${r.repo} · ${old}` : r.repo) : t(r.error ?? ""), warn: !r.ok,
    icon: r.avatar ? <img src={r.avatar} alt="" className="gh-avatar" draggable={false} /> : <GitBranch size={20} />,
    label: t("{repo}: {stars} Sterne, Details öffnen", { repo: r.repo, stars: r.stars ?? 0 }) + (r.stale ? ` · ${old}` : ""),
    side: r.ok ? <><strong><Star size={13} aria-hidden="true" /> {count(r.stars)}</strong><RunIcon run={r.actions} size={14} /></> : undefined }));
  const limited = result.rate.remaining != null && result.rate.remaining <= 2;
  const lines = [limited ? t("GitHub-Limit erreicht, neue Werte ab {time}", { time: clockTime((result.rate.reset ?? 0) * 1000) }) : null,
    list.some((r) => r.stale) ? old : null].filter((s): s is string => !!s);
  return <DirectList rows={rows} title={t("Repositories")} icon={<GitBranch size={20} />} onPick={onOpen} status={{ lines, warn: true }} />;
}

/* ------------------------------------------------ games ------------------------------------------------ */

/** The library: cover and title per row; a tap starts the game where the device may (`onStart`, the widget's own start
 * with its right), otherwise the rows only show. */
export function GamesDirect({ games, note, onStart }: { games: LibraryGame[]; note: (game: LibraryGame) => string; onStart?: (game: LibraryGame) => void }) {
  const rows = games.map((game): DirectRow => ({ key: game.id, title: game.title, sub: note(game), icon: <GameCover game={game} />,
    label: onStart ? t("{title} starten", { title: game.title }) : game.title }));
  return <DirectList rows={rows} title={t("Deine Spiele")} icon={<Gamepad2 size={20} />}
    onPick={onStart ? (id) => { const game = games.find((g) => g.id === id); if (game) onStart(game); } : undefined} />;
}

/** The game being played: a tap shows its picture, title and where it comes from. */
export function GameOpen({ game }: { game: Game }) {
  return <OpenDetails label={t("{title} – Details", { title: game.title })} title={game.title} subtitle={t("Du spielst")} icon={<Gamepad2 size={20} />}>
    <div className="info-detail">
      {game.artwork && <img className="info-detail-picture" src={game.artwork} alt="" draggable={false} />}
      {game.source && <p className="info-detail-text">{game.source}</p>}
    </div>
  </OpenDetails>;
}

/* ------------------------------------------------ agents ------------------------------------------------ */

type Provider = "codex" | "claude";
/** An agent's limits as the device gets them (status and counts, no sessions): both windows with reset and forecast. */
function AgentLimits({ provider }: { provider: Provider }) {
  const state = useSnapshot((s) => s[provider]);
  const fresh = limitsFreshness(provider, state.limitsAt);
  return <div className="info-detail-limits">
    <RateLimit window={state.limits?.rateLimits?.primary} at={state.limitsAt} label={provider === "claude" ? t("5 Stunden") : t("Kurzzeit")} />
    <RateLimit window={state.limits?.rateLimits?.secondary} at={state.limitsAt} label={t("Woche")} />
    {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}
  </div>;
}

/** The agent's status card: a tap shows its counts and its usage limits. Approvals keep their own card (DeviceApprovals). */
export function AgentOpen({ provider, name, status, counts }: { provider: Provider; name: string; status: string; counts: { sessions: number; active: number; waiting: number } }) {
  return <OpenDetails label={t("{name} – Details", { name })} title={name} subtitle={status} icon={<Bot size={20} />}>
    <div className="info-detail">
      <dl className="info-detail-facts">
        <div><dt>{t("Sitzungen")}</dt><dd>{counts.sessions}</dd></div>
        <div><dt>{t("Aktiv")}</dt><dd>{counts.active}</dd></div>
        <div data-waiting={counts.waiting > 0 || undefined}><dt>{t("Warten auf dich")}</dt><dd>{counts.waiting}</dd></div>
      </dl>
      <h3 className="info-detail-heading">{t("Nutzungslimits")}</h3>
      <AgentLimits provider={provider} />
    </div>
  </OpenDetails>;
}

/** One agent of the limits card: a tap shows both windows with percent, reset time and the pace forecast in words. */
export function LimitsOpen({ provider, name }: { provider: Provider; name: string }) {
  const title = t("{name} Nutzungslimits", { name });
  return <OpenDetails label={t("{name} – Details", { name: title })} title={title} icon={<Gauge size={20} />}>
    <div className="info-detail"><AgentLimits provider={provider} /></div>
  </OpenDetails>;
}

/* ------------------------------------------------ clock ------------------------------------------------ */

// The ISO calendar week lives with the clock designs (clock/clockTime.ts); kept here for the details below.
export { calendarWeek } from "../clock/clockTime";

const zoneNameOf = (widget: Widget) => zoneName(widget.config.timeZone, widget.config.zoneLabel);

function ClockDetails({ widget }: { widget: Widget }) {
  const settings = useProfile().settings;
  // The clock's own 12/24 h choice (0.34), else the settings'.
  const hour12 = widget.config.clockHours ? widget.config.clockHours === "12" : settings.clock24 === false;
  const zone = widget.config.timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const offset = zoneOffset(zone, now);
  const places = widget.config.clockDesign === "world" ? widget.config.clockZones ?? [] : [];
  return <div className="info-detail">
    <strong className="info-detail-big">{now.toLocaleTimeString(hour12 ? "en-US" : locale(), { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", second: "2-digit", hour12, timeZone: zone })}</strong>
    <p className="info-detail-text">{now.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: zone })}</p>
    <dl className="info-detail-facts">
      <div><dt>{t("Kalenderwoche")}</dt><dd>{calendarWeek(now, zone)}</dd></div>
      {zone && <div><dt>{t("Zeitzone")}</dt><dd>{offset ? `${zone} (${offset})` : zone}</dd></div>}
      {/* The world clock's further places, each with its time. */}
      {places.map((place) => <div key={place.zone}><dt>{zoneName(place.zone, place.label)}</dt>
        <dd>{timeText(now, place.zone, hour12)}{zoneOffset(place.zone, now) && ` (${zoneOffset(place.zone, now)})`}</dd></div>)}
    </dl>
  </div>;
}

/** The clock: a tap shows the time with seconds, the whole date, the calendar week and the time zone. */
export function ClockOpen({ widget }: { widget: Widget }) {
  const name = zoneNameOf(widget);
  return <OpenDetails label={name ? t("Uhr {zone} – Details", { zone: name }) : t("Uhr – Details")} title={name || t("Uhr")} icon={<Clock3 size={20} />}>
    <ClockDetails widget={widget} />
  </OpenDetails>;
}

/* ------------------------------------------------ pictures ------------------------------------------------ */

export interface PictureShown { url: string; name: string; date?: number }
/** The picture frame's picture: tap = large in a sheet (the picture of that moment, the slideshow goes on behind it),
 * swipe sideways = next/previous (the frame's arrows stay the accessible way). */
export function PhotoOpen({ picture, index, total, onStep }: { picture: PictureShown; index: number; total: number; onStep: (by: 1 | -1) => void }) {
  const [open, setOpen] = useState<{ picture: PictureShown; index: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = t("Bild „{name}“ groß zeigen", { name: picture.name });
  const g = useDirectGesture({ onTap: () => setOpen({ picture, index }), onSwipe: total > 1 ? onStep : undefined, label });
  const when = (ms?: number) => ms && ms > 0 ? new Date(ms).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : "";
  return <>
    <button ref={button} className="info-open photo-open" title={label} {...g.surface} {...g.button} />
    {open && <WidgetSheet title={open.picture.name} icon={<Images size={20} />} returnFocus={button} onClose={() => setOpen(null)}
      subtitle={[when(open.picture.date), total > 1 ? t("Bild {i} von {n}", { i: open.index + 1, n: total }) : ""].filter(Boolean).join(" · ") || undefined}>
      <img className="info-detail-picture photo-detail" src={open.picture.url} alt={open.picture.name} draggable={false} />
    </WidgetSheet>}
  </>;
}
