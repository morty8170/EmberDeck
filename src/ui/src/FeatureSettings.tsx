// Settings of the newer widgets inside "{Widget} einstellen" (per widget instance). Changes go into the draft and are
// applied with "Übernehmen" like every other widget setting.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, LoaderCircle, Plus, Search, Trash2, X } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "./DeckContext";
import { ChoiceChips, Stepper, Toggle } from "./dialogs";
import { AnalogFace } from "./AnalogClock";
import { PhotoPicker } from "./PhotoFrame";
import { defaultStorageDetails } from "./SystemWidgets";
import { IntegrationStatusLine } from "./Integrations";
import type { Widget } from "./types";
import { feedAddress, githubParts, limits, newId, repoFromInput, storageDetails, validFeedUrl, validRepo, type GithubPart, type MarketSymbol, type NewsFeed, type StorageDetail } from "./featureConfig";
import { useDemand } from "./featureHooks";
import { labels, locale, msg, t } from "./i18n";
import { appRepository } from "./appRepository";

type Config = Widget["config"];
type Props = { widget: Widget; draft: Config; setDraft: (config: Config) => void };

const detailLabels: Record<StorageDetail, string> = labels({ type: msg("Typ (NVMe, SSD, HDD)"), speed: msg("Lesen und Schreiben"), temp: msg("Temperatur"), health: msg("Zustand und Lebensdauer") });
export const githubPartLabels: Record<GithubPart, string> = labels({ stars: msg("Sterne"), downloads: msg("Downloads"), release: msg("Neueste Version"), issues: msg("Offene Issues"), pulls: msg("Pull Requests"), actions: msg("Builds (Actions)"), commits: msg("Letzte Commits") });
export const defaultGithubParts: GithubPart[] = ["stars", "downloads", "release", "issues", "pulls", "actions"];

function MultiChips<T extends string>({ label, value, options, onChange }: { label: string; value: T[]; options: readonly (readonly [T, string])[]; onChange: (value: T[]) => void }) {
  return <div className="field">
    <span className="field-label">{label}</span>
    <div className="choice-chips multi" role="group" aria-label={label}>
      {options.map(([option, text]) => {
        const on = value.includes(option);
        return <button key={option} aria-pressed={on} className={on ? "active" : ""} onClick={() => onChange(on ? value.filter((v) => v !== option) : [...value, option])}>{on && <Check size={14} />}{text}</button>;
      })}
    </div>
  </div>;
}

/* ---------------- clock ---------------- */
function TimeZonePicker({ value, onChange }: { value?: string; onChange: (zone?: string) => void }) {
  const [query, setQuery] = useState("");
  const zones = useMemo(() => { try { return Intl.supportedValuesOf("timeZone"); } catch { return ["UTC", "Europe/Berlin", "Europe/London", "America/New_York", "Asia/Tokyo"]; } }, []);
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  const matches = q ? zones.filter((z) => z.toLowerCase().includes(q)).slice(0, 30) : [];
  return <div className="field">
    <span className="field-label">{t("Zeitzone")}</span>
    <div className="zone-current">
      <strong>{value ? value.replace(/_/g, " ") : t("Wie dieser PC")}</strong>
      {value && <button className="text-button" onClick={() => onChange(undefined)}>{t("Zurücksetzen")}</button>}
    </div>
    <input type="search" value={query} placeholder={t("Stadt oder Region suchen, z. B. Tokyo")} aria-label={t("Zeitzone suchen")} onChange={(e) => setQuery(e.target.value)} />
    {matches.length > 0 && <div className="zone-list">{matches.map((z) => <button key={z} className={z === value ? "active" : ""} onClick={() => { onChange(z); setQuery(""); }}>{z.replace(/_/g, " ")}</button>)}</div>}
  </div>;
}
function ClockSettings({ draft, setDraft }: Props) {
  const analog = draft.clockStyle === "analog";
  return <>
    <ChoiceChips label={t("Uhr")} value={draft.clockStyle ?? "digital"} columns={2} options={[["digital", t("Digital")], ["analog", t("Analog")]] as const}
      onChange={(clockStyle) => setDraft({ ...draft, clockStyle: clockStyle === "digital" ? undefined : clockStyle })} />
    {analog && <>
      <div className="clock-preview" aria-hidden="true"><AnalogFace date={new Date(2026, 0, 1, 10, 9, 36)} config={draft} showSeconds={draft.showSeconds ?? false} /></div>
      <ChoiceChips label={t("Zifferblatt")} value={draft.clockFace ?? "classic"} columns={4}
        options={[["classic", t("Klassisch")], ["minimal", t("Schlicht")], ["ring", t("Ring")], ["dots", t("Punkte")]] as const}
        onChange={(clockFace) => setDraft({ ...draft, clockFace: clockFace === "classic" ? undefined : clockFace })} />
      <ChoiceChips label={t("Zahlen")} value={draft.clockNumbers ?? ((draft.clockFace ?? "classic") === "classic" ? "quarters" : "none")} columns={3}
        options={[["all", t("Alle")], ["quarters", t("12, 3, 6, 9")], ["none", t("Keine")]] as const}
        onChange={(clockNumbers) => setDraft({ ...draft, clockNumbers })} />
      <ChoiceChips label={t("Zeiger")} value={draft.clockHands ?? "classic"} columns={3}
        options={[["classic", t("Klassisch")], ["slim", t("Schmal")], ["bold", t("Kräftig")]] as const}
        onChange={(clockHands) => setDraft({ ...draft, clockHands: clockHands === "classic" ? undefined : clockHands })} />
    </>}
    <Toggle label={analog ? t("Sekundenzeiger") : t("Sekunden anzeigen")} checked={draft.showSeconds ?? false} onChange={(showSeconds) => setDraft({ ...draft, showSeconds })} />
    <Toggle label={t("Datum anzeigen")} checked={draft.showDate ?? true} onChange={(showDate) => setDraft({ ...draft, showDate })} />
    <TimeZonePicker value={draft.timeZone} onChange={(timeZone) => setDraft({ ...draft, timeZone, zoneLabel: timeZone ? draft.zoneLabel : undefined })} />
    {draft.timeZone && <label className="field">{t("Ortsname")}<input value={draft.zoneLabel ?? ""} maxLength={40} placeholder={draft.timeZone.split("/").at(-1)!.replace(/_/g, " ")}
      onChange={(e) => setDraft({ ...draft, zoneLabel: e.target.value || undefined })} /></label>}
  </>;
}

/* ---------------- photos ---------------- */
function PhotoSettings({ draft, setDraft }: Props) {
  return <>
    <div className="field">
      <span className="field-label">{t("Bilder")}</span>
      {draft.photoSource ? <p className="photo-source">{draft.photoSource.kind === "folder" ? t("Ordner: {name}", { name: draft.photoSource.name }) : draft.photoSource.name}</p> : <p className="muted">{t("Noch keine Bilder gewählt.")}</p>}
      <PhotoPicker compact onPicked={(photoSource) => setDraft({ ...draft, photoSource })} />
      <small className="muted">{t("EmberDeck merkt sich nur den Ort. Bilder werden nicht kopiert und nicht hochgeladen.")}</small>
    </div>
    <Stepper label={t("Wechsel alle")} unit="s" value={draft.photoSeconds ?? 30} min={5} max={3600} step={5} onChange={(photoSeconds) => setDraft({ ...draft, photoSeconds: photoSeconds === 30 ? undefined : photoSeconds })} />
    <ChoiceChips label={t("Reihenfolge")} value={draft.photoOrder ?? "shuffle"} columns={3} options={[["shuffle", t("Zufällig")], ["name", t("Nach Name")], ["date", t("Neueste zuerst")]] as const}
      onChange={(photoOrder) => setDraft({ ...draft, photoOrder: photoOrder === "shuffle" ? undefined : photoOrder })} />
    <ChoiceChips label={t("Übergang")} value={draft.photoTransition ?? "fade"} columns={4} options={[["fade", t("Überblenden")], ["slide", t("Schieben")], ["zoom", t("Zoom")], ["none", t("Ohne")]] as const}
      onChange={(photoTransition) => setDraft({ ...draft, photoTransition: photoTransition === "fade" ? undefined : photoTransition })} />
    <ChoiceChips label={t("Bildfüllung")} value={draft.photoFit ?? "cover"} columns={2} options={[["cover", t("Füllen (zuschneiden)")], ["contain", t("Ganzes Bild")]] as const}
      onChange={(photoFit) => setDraft({ ...draft, photoFit: photoFit === "cover" ? undefined : photoFit })} />
    <Toggle label={t("Abgerundete Ecken")} checked={draft.photoRound ?? true} onChange={(photoRound) => setDraft({ ...draft, photoRound: photoRound ? undefined : false })} />
    <Toggle label={t("Bildinformationen")} detail={t("Name und Aufnahmedatum unten im Bild.")} checked={draft.photoInfo ?? false} onChange={(photoInfo) => setDraft({ ...draft, photoInfo: photoInfo || undefined })} />
  </>;
}

/* ---------------- drives, batteries, power plans ---------------- */
function StorageSettings({ draft, setDraft }: Props) {
  const snapshot = useSnapshotOf("storage");
  useDemand("storage");
  const drives = snapshot.storage?.drives.filter((d) => d.ready) ?? [];
  const chosen = draft.storageDrives ?? [];
  return <>
    <div className="field">
      <span className="field-label">{t("Laufwerke")}</span>
      {!drives.length ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Laufwerke werden gelesen …")}</p>
        : <div className="choice-chips multi">{drives.map((d) => {
          const on = chosen.includes(d.letter);
          return <button key={d.letter} aria-pressed={on} className={on ? "active" : ""} onClick={() => {
            const next = on ? chosen.filter((x) => x !== d.letter) : [...chosen, d.letter];
            setDraft({ ...draft, storageDrives: next.length ? next : undefined });
          }}>{on && <Check size={14} />}{d.letter} {d.label || d.model || ""}</button>;
        })}</div>}
      <small className="muted">{t("Ohne Auswahl erscheinen alle Laufwerke.")}</small>
    </div>
    <MultiChips label={t("Details")} value={draft.storageDetails ?? defaultStorageDetails} options={storageDetails.map((d) => [d, detailLabels[d]] as const)}
      onChange={(storageDetails) => setDraft({ ...draft, storageDetails })} />
    <Stepper label={t("Warnen ab Belegung")} unit="%" value={draft.storageWarn} min={50} max={99} step={1} offLabel={t("Aus")} start={90}
      onChange={(storageWarn) => setDraft({ ...draft, storageWarn })} />
    <small className="muted">{t("Mit Warnschwelle kommt eine Mitteilung, sobald ein Laufwerk sie überschreitet (höchstens zweimal am Tag).")}</small>
  </>;
}
function BatterySettings({ draft, setDraft }: Props) {
  const snapshot = useSnapshotOf("batteries");
  useDemand("batteries");
  const devices = snapshot.batteries?.devices ?? [];
  const chosen = draft.batteryDevices ?? [];
  return <>
    <div className="field">
      <span className="field-label">{t("Geräte")}</span>
      {!snapshot.batteries ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Akkus werden gesucht …")}</p>
        : !devices.length ? <p className="muted">{t("Gerade ist kein Gerät mit lesbarem Akku verbunden.")}</p>
        : <div className="choice-chips multi">{devices.map((d) => {
          const on = chosen.includes(d.id);
          return <button key={d.id} aria-pressed={on} className={on ? "active" : ""} onClick={() => {
            const next = on ? chosen.filter((x) => x !== d.id) : [...chosen, d.id];
            setDraft({ ...draft, batteryDevices: next.length ? next : undefined });
          }}>{on && <Check size={14} />}{t(d.name)}</button>;
        })}</div>}
      <small className="muted">{t("Ohne Auswahl erscheinen alle gefundenen Geräte.")}</small>
    </div>
    <Stepper label={t("Warnschwelle")} unit="%" value={draft.batteryWarn ?? 20} min={5} max={60} step={5} onChange={(batteryWarn) => setDraft({ ...draft, batteryWarn: batteryWarn === 20 ? undefined : batteryWarn })} />
    <Toggle label={t("Mitteilung bei niedrigem Akku")} detail={t("EmberDeck prüft dafür alle 5 Minuten, auch wenn das Widget nicht zu sehen ist.")}
      checked={draft.batteryNotify ?? false} onChange={(batteryNotify) => setDraft({ ...draft, batteryNotify: batteryNotify || undefined })} />
  </>;
}
function PowerPlanSettings({ draft, setDraft }: Props) {
  const snapshot = useSnapshotOf("powerPlan");
  useDemand("power");
  const plans = snapshot.powerPlan?.plans ?? [];
  const chosen = draft.powerPlans ?? [];
  return <div className="field">
    <span className="field-label">{t("Pläne als Schnellwahl")}</span>
    {!plans.length ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Energiepläne werden gelesen …")}</p>
      : <div className="choice-chips multi">{plans.map((p) => {
        const on = chosen.includes(p.id);
        return <button key={p.id} aria-pressed={on} className={on ? "active" : ""} onClick={() => {
          const next = on ? chosen.filter((x) => x !== p.id) : [...chosen, p.id];
          setDraft({ ...draft, powerPlans: next.length ? next : undefined });
        }}>{on && <Check size={14} />}{p.name}</button>;
      })}</div>}
    <small className="muted">{t("Ohne Auswahl erscheinen alle Pläne. Der aktive Plan bleibt immer sichtbar.")}</small>
  </div>;
}

/* ---------------- news ---------------- */
type FeedCheck = { ok: boolean; title?: string; items?: number; error?: string };
export function FeedEditor({ feeds, onChange }: { feeds: NewsFeed[]; onChange: (feeds: NewsFeed[]) => void }) {
  const { run } = useDeckActions();
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<FeedCheck | null>(null);
  const add = async () => {
    const address = feedAddress(url);
    if (!validFeedUrl(address)) { setResult({ ok: false, error: t("Keine gültige Adresse.") }); return; }
    setChecking(true); setResult(null);
    try {
      const check = await run<FeedCheck>("feeds.test", { url: address });
      setResult(check ?? { ok: false, error: t("Feed nicht erreichbar.") });
      if (check?.ok) {
        onChange([...feeds, { id: newId(), url: address, title: check.title?.slice(0, 80), category: category.trim().slice(0, 40) || undefined }]);
        setUrl(""); setCategory("");
      }
    } finally { setChecking(false); }
  };
  const move = (i: number, by: number) => { const next = [...feeds]; const j = i + by; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; onChange(next); };
  return <div className="field">
    <span className="field-label">{t("Feeds ({n}/{max})", { n: feeds.length, max: limits.feeds })}</span>
    {feeds.length ? <div className="ha-selected">{feeds.map((f, i) => { const name = f.title || new URL(f.url).hostname; return <div key={f.id}>
      <span><strong>{name}</strong><small>{[f.category, new URL(f.url).hostname].filter(Boolean).join(" · ")}</small></span>
      <button className="icon-button" aria-label={t("{name} nach vorn", { name })} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={18} /></button>
      <button className="icon-button" aria-label={t("{name} nach hinten", { name })} disabled={i === feeds.length - 1} onClick={() => move(i, 1)}><ArrowDown size={18} /></button>
      <button className="icon-button" aria-label={t("{name} entfernen", { name })} onClick={() => onChange(feeds.filter((x) => x.id !== f.id))}><X size={18} /></button>
    </div>; })}</div> : <p className="muted">{t("Noch keine Feeds. Eine RSS- oder Atom-Adresse einfügen, z. B. von einer Nachrichtenseite.")}</p>}
    {feeds.length < limits.feeds && <div className="feed-add">
      <input type="url" value={url} placeholder={t("https://beispiel.de/feed")} aria-label={t("Feed-Adresse")} onChange={(e) => { setUrl(e.target.value); setResult(null); }} />
      <input value={category} maxLength={40} placeholder={t("Kategorie (optional)")} aria-label={t("Kategorie")} onChange={(e) => setCategory(e.target.value)} />
      <button className="primary-button" disabled={!url.trim() || checking} onClick={() => void add()}>{checking ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}{t("Prüfen und hinzufügen")}</button>
    </div>}
    {result && !result.ok && <p className="info-box warn">{result.error ? t(result.error) : t("Feed nicht erreichbar.")}</p>}
    {result?.ok && <p className="info-box">{t("„{title}“ hinzugefügt ({n} Einträge).", { title: result.title ?? "", n: result.items ?? 0 })}</p>}
  </div>;
}
function NewsSettings({ draft, setDraft }: Props) {
  return <>
    <FeedEditor feeds={draft.newsFeeds ?? []} onChange={(newsFeeds) => setDraft({ ...draft, newsFeeds })} />
    <ChoiceChips label={t("Darstellung")} value={draft.newsLayout ?? "list"} columns={3} options={[["list", t("Liste")], ["cards", t("Karten")], ["ticker", t("Ticker")]] as const}
      onChange={(newsLayout) => setDraft({ ...draft, newsLayout: newsLayout === "list" ? undefined : newsLayout })} />
    <Toggle label={t("Vorschaubilder")} checked={draft.newsImages ?? true} onChange={(newsImages) => setDraft({ ...draft, newsImages: newsImages ? undefined : false })} />
    <Toggle label={t("Nur Ungelesenes")} checked={draft.newsUnreadOnly ?? false} onChange={(newsUnreadOnly) => setDraft({ ...draft, newsUnreadOnly: newsUnreadOnly || undefined })} />
    <Stepper label={t("Aktualisieren alle")} unit="min" value={draft.newsRefresh ?? 30} min={5} max={1440} step={5} onChange={(newsRefresh) => setDraft({ ...draft, newsRefresh: newsRefresh === 30 ? undefined : newsRefresh })} />
  </>;
}

/* ---------------- markets ---------------- */
type SymbolHit = { kind: "crypto" | "stock"; symbol: string; name: string; detail?: string };
type PreviewQuote = { kind: string; symbol: string; price?: number | null; currency?: string | null; changePercent?: number | null; error?: string };
const previewPrice = (q?: PreviewQuote) => q?.price == null ? null
  : (() => { try { return q.price.toLocaleString(locale(), { style: "currency", currency: q.currency || "EUR", maximumFractionDigits: Math.abs(q.price) < 1 ? 4 : 2 }); } catch { return q.price.toLocaleString(locale()); } })();
function PreviewValue({ quote, loading }: { quote?: PreviewQuote; loading?: boolean }) {
  const price = previewPrice(quote);
  if (!price) return loading ? <LoaderCircle className="spin market-preview-wait" size={16} aria-label={t("Kurs wird geladen …")} /> : null;
  const change = quote?.changePercent;
  return <span className="market-preview"><strong>{price}</strong>{change != null && <small className={change >= 0 ? "up" : "down"}>{change >= 0 ? "+" : ""}{change.toLocaleString(locale(), { maximumFractionDigits: 2 })} %</small>}</span>;
}
/** Current prices for a few symbols, for previews (no history requests). */
function usePreviewQuotes(items: { kind: string; symbol: string }[], currency: string) {
  const { run } = useDeckActions();
  const [quotes, setQuotes] = useState<PreviewQuote[]>([]);
  const [loading, setLoading] = useState(false);
  const key = JSON.stringify(items.map((i) => [i.kind, i.symbol])) + currency;
  useEffect(() => {
    if (!items.length) { setQuotes([]); return; }
    let live = true;
    setLoading(true);
    void run<{ quotes: PreviewQuote[] }>("markets.quotes", { symbols: items, currency, range: "1d", charts: false })
      .then((r) => { if (live && r) setQuotes(r.quotes ?? []); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = (kind: string, symbol: string) => quotes.find((q) => q.kind === kind && q.symbol.toLowerCase() === symbol.toLowerCase());
  return { find, loading };
}
export function SymbolEditor({ symbols, onChange, currency = "EUR" }: { symbols: MarketSymbol[]; onChange: (symbols: MarketSymbol[]) => void; currency?: string }) {
  const { run } = useDeckActions();
  const [kind, setKind] = useState<"crypto" | "stock">("crypto");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SymbolHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(0);
  // Results appear while typing (after a short pause), each with its current price.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setHits(null); setError(""); return; }
    const ticket = ++latest.current;
    const timer = window.setTimeout(async () => {
      setBusy(true);
      try {
        const result = await run<{ items: SymbolHit[]; error?: string }>("markets.search", { kind, query: q });
        if (ticket !== latest.current) return;
        setHits(result?.items ?? []);
        setError(result?.error ?? "");
      } finally { if (ticket === latest.current) setBusy(false); }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [query, kind, run]);
  const previewHits = useMemo(() => (hits ?? []).slice(0, kind === "crypto" ? 6 : 3).map((h) => ({ kind: h.kind, symbol: h.symbol })), [hits, kind]);
  const hitPrices = usePreviewQuotes(previewHits, currency);
  const chosenPrices = usePreviewQuotes(useMemo(() => symbols.map((s) => ({ kind: s.kind, symbol: s.symbol })), [symbols]), currency);
  const add = (hit: SymbolHit) => { if (symbols.length < limits.markets && !symbols.some((s) => s.kind === hit.kind && s.symbol === hit.symbol)) onChange([...symbols, { id: newId(), kind: hit.kind, symbol: hit.symbol, name: hit.name.slice(0, 80) }]); };
  const setAlert = (id: string, field: "above" | "below", value?: number) => onChange(symbols.map((s) => s.id === id ? { ...s, [field]: value } : s));
  // Search first (results with live prices right below the field), then what is already watched.
  return <div className="field symbol-editor">
    <ChoiceChips label={t("Suchen in")} value={kind} columns={2} options={[["crypto", t("Kryptowährungen")], ["stock", t("Aktien, ETFs, Indizes")]] as const} onChange={(k) => { setKind(k); setHits(null); }} />
    <label className="market-search">
      {busy ? <LoaderCircle className="spin" size={18} /> : <Search size={18} />}
      <input type="search" value={query} placeholder={kind === "crypto" ? t("Tippen, z. B. Bitcoin, ETH") : t("Tippen, z. B. Apple, MSFT, SPY")} aria-label={t("Symbol suchen")} onChange={(e) => setQuery(e.target.value)} />
    </label>
    {error && <p className="info-box warn">{t(error)}</p>}
    {hits && <div className="ha-available market-hits">{hits.length ? hits.map((h) => {
      const chosen = symbols.some((s) => s.kind === h.kind && s.symbol === h.symbol);
      return <button key={h.kind + h.symbol} disabled={chosen || symbols.length >= limits.markets} onClick={() => add(h)} aria-label={chosen ? t("{name} wird schon beobachtet", { name: h.name }) : t("{name} beobachten", { name: h.name })}>
        {chosen ? <Check size={18} /> : <Plus size={18} />}<span><strong>{h.name}</strong><small>{[h.symbol, h.detail].filter(Boolean).join(" · ")}</small></span>
        <PreviewValue quote={hitPrices.find(h.kind, h.symbol)} loading={hitPrices.loading && previewHits.some((p) => p.symbol === h.symbol)} />
      </button>;
    }) : <p className="muted">{t("Nichts gefunden.")}</p>}</div>}
    <span className="field-label">{t("Beobachtet ({n}/{max})", { n: symbols.length, max: limits.markets })}</span>
    {symbols.length ? <div className="ha-selected market-selected">{symbols.map((s, i) => <div key={s.id}>
      <span className="market-chosen-name"><strong>{s.name || s.symbol}</strong><small>{s.kind === "crypto" ? t("Krypto") : t("Aktie / ETF / Index")} · {s.symbol}</small></span>
      <PreviewValue quote={chosenPrices.find(s.kind, s.symbol)} loading={chosenPrices.loading} />
      <div className="market-chosen-tools">
        <label className="alert-field">{t("Über")}<input type="number" inputMode="decimal" value={s.above ?? ""} aria-label={t("{name}: Kurswarnung über", { name: s.name || s.symbol })} onChange={(e) => setAlert(s.id, "above", e.target.value ? Math.max(0, Number(e.target.value)) : undefined)} /></label>
        <label className="alert-field">{t("Unter")}<input type="number" inputMode="decimal" value={s.below ?? ""} aria-label={t("{name}: Kurswarnung unter", { name: s.name || s.symbol })} onChange={(e) => setAlert(s.id, "below", e.target.value ? Math.max(0, Number(e.target.value)) : undefined)} /></label>
        <button className="icon-button" aria-label={t("{name} nach vorn", { name: s.name || s.symbol })} disabled={i === 0} onClick={() => { const next = [...symbols]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; onChange(next); }}><ArrowUp size={18} /></button>
        <button className="icon-button" aria-label={t("{name} entfernen", { name: s.name || s.symbol })} onClick={() => onChange(symbols.filter((x) => x.id !== s.id))}><Trash2 size={18} /></button>
      </div>
    </div>)}</div> : <p className="muted">{t("Noch nichts beobachtet.")}</p>}
    {symbols.length > 0 && <small className="muted">{t("Kurswarnungen (Über/Unter) kommen nur, solange das Kurs-Widget angezeigt wird. Auf einer anderen Seite oder Ansicht wird nicht geprüft.")}</small>}
  </div>;
}
function MarketSettings({ draft, setDraft }: Props) {
  return <>
    <IntegrationStatusLine topic="markets" />
    <SymbolEditor symbols={draft.marketSymbols ?? []} currency={draft.marketCurrency ?? "EUR"} onChange={(marketSymbols) => setDraft({ ...draft, marketSymbols })} />
    <ChoiceChips label={t("Währung")} value={draft.marketCurrency ?? "EUR"} columns={4} options={[["EUR", "EUR"], ["USD", "USD"], ["GBP", "GBP"], ["CHF", "CHF"]] as const}
      onChange={(marketCurrency) => setDraft({ ...draft, marketCurrency: marketCurrency === "EUR" ? undefined : marketCurrency })} />
    <ChoiceChips label={t("Zeitraum des Verlaufs")} value={draft.marketRange ?? "7d"} columns={4} options={[["1d", t("1 Tag")], ["7d", t("7 Tage")], ["30d", t("30 Tage")], ["1y", t("1 Jahr")]] as const}
      onChange={(marketRange) => setDraft({ ...draft, marketRange: marketRange === "7d" ? undefined : marketRange })} />
    <p className="muted">{t("Nur zum Beobachten, keine Anlageberatung. Aktienkurse sind je nach Börse verzögert; das Widget zeigt Quelle und Stand.")}</p>
  </>;
}

/* ---------------- GitHub ---------------- */
export function RepoEditor({ repos, onChange }: { repos: string[]; onChange: (repos: string[]) => void }) {
  const { run } = useDeckActions();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async () => {
    const name = repoFromInput(value);
    if (!validRepo(name)) { setError(t("Bitte als Besitzer/Name eingeben, z. B. {repo}.", { repo: appRepository() || t("besitzer/name") })); return; }
    if (repos.some((r) => r.toLowerCase() === name.toLowerCase())) { setValue(""); return; }
    setBusy(true); setError("");
    try {
      const check = await run<{ ok: boolean; fullName?: string; error?: string }>("github.check", { repo: name });
      if (check?.ok) { onChange([...repos, check.fullName ?? name]); setValue(""); }
      else setError(check?.error ? t(check.error) : t("Repository nicht gefunden."));
    } finally { setBusy(false); }
  };
  return <div className="field">
    <span className="field-label">{t("Repositories ({n}/{max})", { n: repos.length, max: limits.repos })}</span>
    {repos.length ? <div className="ha-selected">{repos.map((r, i) => <div key={r}>
      <span><strong>{r}</strong></span>
      <button className="icon-button" aria-label={t("{name} nach vorn", { name: r })} disabled={i === 0} onClick={() => { const next = [...repos]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; onChange(next); }}><ArrowUp size={18} /></button>
      <button className="icon-button" aria-label={t("{name} entfernen", { name: r })} onClick={() => onChange(repos.filter((x) => x !== r))}><X size={18} /></button>
    </div>)}</div> : <p className="muted">{t("Noch kein Repository. Öffentliche Repositories gehen ohne Anmeldung.")}</p>}
    {repos.length < limits.repos && <form className="feed-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <input value={value} placeholder={t("besitzer/name oder GitHub-Link")} aria-label={t("Repository")} onChange={(e) => { setValue(e.target.value); setError(""); }} />
      <button className="primary-button" type="submit" disabled={busy || !value.trim()}>{busy ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}{t("Hinzufügen")}</button>
    </form>}
    {error && <p className="info-box warn">{error}</p>}
  </div>;
}
function GitHubSettings({ draft, setDraft }: Props) {
  return <>
    <IntegrationStatusLine topic="github" />
    <RepoEditor repos={draft.githubRepos ?? []} onChange={(githubRepos) => setDraft({ ...draft, githubRepos })} />
    <MultiChips label={t("Anzeigen")} value={draft.githubShow ?? defaultGithubParts} options={githubParts.map((p) => [p, githubPartLabels[p]] as const)} onChange={(githubShow) => setDraft({ ...draft, githubShow })} />
    <Stepper label={t("Aktualisieren alle")} unit="min" value={draft.githubRefresh ?? 15} min={5} max={1440} step={5} onChange={(githubRefresh) => setDraft({ ...draft, githubRefresh: githubRefresh === 15 ? undefined : githubRefresh })} />
    <p className="muted">{t("Ohne Anmeldung erlaubt GitHub 60 Abfragen pro Stunde für diesen PC; EmberDeck fragt sparsam und merkt sich Antworten. Mit eigenem Token (Einstellungen → Integrationen) sind es 5.000.")}</p>
  </>;
}

/* ---------------- Steam friends ---------------- */
function FriendsSettings({ draft, setDraft }: Props) {
  return <>
    <IntegrationStatusLine topic="steam" />
    <ChoiceChips label={t("Zeigen")} value={draft.friendsFilter ?? "online"} columns={3} options={[["all", t("Alle")], ["online", t("Online")], ["playing", t("Im Spiel")]] as const}
      onChange={(friendsFilter) => setDraft({ ...draft, friendsFilter: friendsFilter === "online" ? undefined : friendsFilter })} />
    <p className="muted">{t("Favoriten markierst du mit dem Stern direkt in der Freundesliste.")}</p>
  </>;
}

/** Settings of one widget kind; null for kinds without own settings here. */
export function FeatureSettings(props: Props): ReactNode {
  const { widget, draft, setDraft } = props;
  switch (widget.kind) {
    case "clock": return <ClockSettings {...props} />;
    case "timer": return <ChoiceChips label={t("Art")} value={draft.timerMode ?? "timer"} columns={2} options={[["timer", t("Kurzzeitwecker")], ["sleep", t("Musik-Sleep-Timer")]] as const}
      onChange={(timerMode) => setDraft({ ...draft, timerMode: timerMode === "timer" ? undefined : timerMode })} />;
    case "notes": return <>
      <ChoiceChips label={t("Schriftgröße")} value={draft.noteSize ?? "m"} columns={3} options={[["s", t("Klein")], ["m", t("Mittel")], ["l", t("Groß")]] as const}
        onChange={(noteSize) => setDraft({ ...draft, noteSize: noteSize === "m" ? undefined : noteSize })} />
      <Toggle label={t("Linien wie auf Papier")} checked={draft.notePaper ?? false} onChange={(notePaper) => setDraft({ ...draft, notePaper: notePaper || undefined })} />
      <p className="muted">{t("Notizen schreibst du direkt im Widget. Sie werden im Profil gespeichert und mit exportiert.")}</p>
    </>;
    case "checklist": return <>
      <Toggle label={t("Erledigte Aufgaben anzeigen")} checked={draft.showDone ?? true} onChange={(showDone) => setDraft({ ...draft, showDone: showDone ? undefined : false })} />
      <Toggle label={t("Fortschrittsbalken")} checked={draft.showProgress ?? true} onChange={(showProgress) => setDraft({ ...draft, showProgress: showProgress ? undefined : false })} />
    </>;
    case "photos": return <PhotoSettings {...props} />;
    case "storage": return <StorageSettings {...props} />;
    case "batteries": return <BatterySettings {...props} />;
    case "powerplan": return <PowerPlanSettings {...props} />;
    case "news": return <NewsSettings {...props} />;
    case "markets": return <MarketSettings {...props} />;
    case "github": return <GitHubSettings {...props} />;
    case "friends": return <FriendsSettings {...props} />;
    default: return null;
  }
}
