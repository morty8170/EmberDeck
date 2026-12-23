// The whole game library in a dialog: search, filter, sort, grouping by launcher, favourites, own names, hidden games,
// games added by hand or found in a chosen folder, and Steam games that are owned but not installed.
import { useEffect, useMemo, useState } from "react";
import { Download, EyeOff, FolderSearch, Gamepad2, LoaderCircle, Pencil, Play, Plus, RefreshCw, Search, Star, Trash2, Undo2 } from "lucide-react";
import { useDeckActions, useProfile } from "./DeckContext";
import { Dialog, Toggle } from "./dialogs";
import { GameCover } from "./widgets";
import { applyCorrections, filterGames, groupBySource, manualId, recordLaunch, sortGames, type GameSettings, type GameSort, type LibraryEntry } from "./gameLibrary";
import { useStoredState } from "./featureHooks";
import { evenRow } from "./evenRow";
import { locale, t } from "./i18n";
import { clearArtworkCaches } from "./artworkCache";

/** The library with the person's corrections, loaded once per open dialog/page and after changes. */
export function useLibrary(stamp = 0, force = false) {
  const { run } = useDeckActions();
  const profile = useProfile();
  const [raw, setRaw] = useState<LibraryEntry[] | null>(null);
  useEffect(() => {
    let live = true;
    const refresh = Boolean(stamp && force);
    void run(refresh ? "games.refresh" : "games.library").then((list) => {
      // "Neu einlesen": covers that were missing (or failed to load) are asked for again.
      if (refresh) clearArtworkCaches();
      if (live) setRaw(Array.isArray(list) ? list : []);
    });
    return () => { live = false; };
  }, [run, stamp, force]);
  const settings = profile.settings.games;
  const games = useMemo(() => raw ? applyCorrections(raw, settings) : null, [raw, settings]);
  return { raw, games, settings };
}

/** Starts a game and remembers the start (for "zuletzt gespielt" of launchers that do not report it). */
export function useLaunch() {
  const { run, update, toast } = useDeckActions();
  return async (game: { id: string; title: string }) => {
    if (await run("games.launch", { id: game.id }) === undefined) return false;
    toast(t("{title} wird gestartet …", { title: game.title }));
    update((p) => { p.settings.games = recordLaunch(p.settings.games ?? {}, game.id, Date.now()); });
    return true;
  };
}

export type Owned = { ready: boolean; games: { id: string; title: string; playtime: number; lastPlayed?: number | null }[]; error?: string };
export type Suggestion = { title: string; path: string };

export function GamesLibraryDialog({ onClose }: { onClose: () => void }) {
  const { run, update, toast } = useDeckActions();
  const profile = useProfile();
  const [stamp, setStamp] = useState(0);
  const { raw, games } = useLibrary(stamp, true);
  const launch = useLaunch();
  const settings = profile.settings.games ?? {};
  const favorites = settings.favorites ?? [];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useStoredState("emberdeck-library-filter", "all");
  const [sort, setSort] = useStoredState<GameSort>("emberdeck-library-sort", "recent");
  const [grouped, setGrouped] = useStoredState("emberdeck-library-grouped", false);
  const [view, setView] = useState<"installed" | "available" | "hidden" | "add">("installed");
  const [editing, setEditing] = useState<LibraryEntry | null>(null);
  const [name, setName] = useState("");
  const [owned, setOwned] = useState<Owned | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const change = (edit: (g: GameSettings) => void) => update((p) => { const g: GameSettings = structuredClone(p.settings.games ?? {}); edit(g); p.settings.games = g; });
  const toggleFavorite = (id: string) => change((g) => { const list = g.favorites ?? []; g.favorites = list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(0, 300); });
  const hide = (id: string) => change((g) => { g.hidden = [...new Set([...(g.hidden ?? []), id])].slice(0, 500); });
  const unhide = (id: string) => change((g) => { g.hidden = (g.hidden ?? []).filter((x) => x !== id); });
  useEffect(() => {
    if (view !== "available" || owned) return;
    void run("games.owned").then((r) => setOwned(r ?? { ready: false, games: [] }));
  }, [view, owned, run]);
  const sources = useMemo(() => [...new Set((games ?? []).map((g) => g.source))].sort(), [games]);
  const shown = useMemo(() => games ? sortGames(filterGames(games, query, filter, favorites), sort, favorites) : [], [games, query, filter, favorites, sort]);
  const installedIds = new Set((raw ?? []).map((g) => g.id));
  const available = (owned?.games ?? []).filter((g) => !installedIds.has(g.id) && (!query.trim() || g.title.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || b.playtime - a.playtime).slice(0, 200);
  const hidden = (raw ?? []).filter((g) => settings.hidden?.includes(g.id));
  const addManual = (items: Suggestion[]) => change((g) => {
    const list = g.manual ?? [];
    for (const item of items) { const id = manualId(item.path); if (!list.some((m) => m.id === id)) list.push({ id, title: item.title.slice(0, 120), path: item.path }); }
    g.manual = list.slice(0, 100);
  });
  const row = (game: LibraryEntry) => <div key={game.id} className="library-row">
    <button className="library-start" onClick={() => void launch(game)} aria-label={t("{title} starten", { title: game.title })}>
      <GameCover game={game} />
      <span><strong>{game.title}</strong><small>{[game.source, game.lastPlayed ? new Date(game.lastPlayed * 1000).toLocaleDateString(locale(), { day: "numeric", month: "short", year: new Date(game.lastPlayed * 1000).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) : null].filter(Boolean).join(" · ")}</small></span>
      <Play size={18} />
    </button>
    <button className={`icon-button small ${favorites.includes(game.id) ? "active" : ""}`} aria-pressed={favorites.includes(game.id)} aria-label={t("Favorit")} onClick={() => toggleFavorite(game.id)}><Star size={17} fill={favorites.includes(game.id) ? "currentColor" : "none"} /></button>
    <button className="icon-button small" aria-label={t("Umbenennen oder ausblenden")} onClick={() => { setEditing(game); setName(game.title); }}><Pencil size={16} /></button>
  </div>;
  const sections = [["installed", t("Installiert")], ["available", t("Verfügbar")], ["hidden", t("Ausgeblendet")], ["add", t("Hinzufügen")]] as const;
  return <Dialog wide className="r2-games" title={t("Spielebibliothek")} subtitle={games ? t("{n} Spiele", { n: games.length }) : t("Wird gelesen …")} icon={<Gamepad2 size={22} />} onClose={onClose}>
    <div className="settings-strip even-row" role="tablist" aria-label={t("Bereiche")} style={evenRow(sections.map(([, label]) => label))}>
      {sections.map(([id, label]) =>
        <button key={id} role="tab" aria-selected={view === id} className={view === id ? "active" : ""} onClick={() => setView(id)}>{label}</button>)}
    </div>
    {(view === "installed" || view === "available") && <label className="field library-search"><span className="sr-only">{t("Spiele durchsuchen")}</span>
      <input type="search" value={query} placeholder={t("Spiel suchen …")} onChange={(e) => setQuery(e.target.value)} /></label>}
    {view === "installed" && <>
      <div className="library-tools">
        <label><span>{t("Zeigen")}</span><select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">{t("Alle")}</option><option value="favorites">{t("Favoriten")}</option><option value="recent">{t("Gespielt")}</option>
          {sources.map((s) => <option key={s} value={s}>{s}</option>)}
        </select></label>
        <label><span>{t("Sortieren")}</span><select value={sort} onChange={(e) => setSort(e.target.value as GameSort)}>
          <option value="recent">{t("Zuletzt gespielt")}</option><option value="name">{t("Name")}</option><option value="source">{t("Launcher")}</option>
        </select></label>
        <Toggle label={t("Nach Launcher gruppieren")} checked={grouped} onChange={setGrouped} />
      </div>
      {!games ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Spiele werden gesucht …")}</p>
        : !shown.length ? <p className="muted"><Search size={15} /> {t("Kein Spiel passt.")}</p>
        : grouped ? groupBySource(shown).map(([source, list]) => <section key={source}><h3>{source} · {list.length}</h3><div className="library-list">{list.map(row)}</div></section>)
        : <div className="library-list">{shown.map(row)}</div>}
      <button className="secondary-button" onClick={() => setStamp((n) => n + 1)}><RefreshCw size={16} />{t("Bibliothek neu einlesen")}</button>
    </>}
    {view === "available" && (!owned ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>
      : !owned.ready ? <p className="info-box">{owned.error ? t(owned.error) : t("Nicht installierte Spiele zeigt EmberDeck für Steam, wenn unter Einstellungen → Integrationen ein Steam-Schlüssel hinterlegt ist.")}</p>
      : !available.length ? <p className="muted">{t("Alle Steam-Spiele sind installiert.")}</p>
      : <div className="library-list">{available.map((g) => <div key={g.id} className="library-row">
        <span className="library-start static"><GameCover game={{ id: g.id, title: g.title, source: "Steam" }} />
          <span><strong>{g.title}</strong><small>{[t("Steam, nicht installiert"), g.playtime ? t("{h} Std. gespielt", { h: Math.round(g.playtime / 60) }) : null].filter(Boolean).join(" · ")}</small></span></span>
        <button className="secondary-button" onClick={() => void run("games.install", { appId: g.id.slice(6) })}><Download size={16} />{t("Installieren")}</button>
      </div>)}</div>)}
    {view === "hidden" && (!hidden.length ? <p className="muted">{t("Nichts ausgeblendet.")}</p>
      : <div className="library-list">{hidden.map((g) => <div key={g.id} className="library-row">
        <span className="library-start static"><GameCover game={g} /><span><strong>{settings.renamed?.[g.id] ?? g.title}</strong><small>{g.source}</small></span></span>
        <button className="secondary-button" onClick={() => unhide(g.id)}><Undo2 size={16} />{t("Wieder zeigen")}</button></div>)}</div>)}
    {view === "add" && <div className="library-add">
      <p className="muted">{t("Spiele ohne Launcher erkennt EmberDeck über die Spieleliste von Windows (Game Bar). Fehlt eines, hier eine EXE wählen oder einen Spieleordner einmal durchsuchen lassen; EmberDeck durchsucht nie selbstständig die Festplatte.")}</p>
      <div className="button-row">
        <button className="primary-button" onClick={async () => { const r = await run("games.pick"); if (r?.path) { addManual([r]); toast(t("{title} hinzugefügt.", { title: r.title })); setStamp((n) => n + 1); } }}><Plus size={16} />{t("EXE wählen")}</button>
        <button className="secondary-button" onClick={async () => { const r = await run("games.scanFolder"); if (r && !r.canceled) { setSuggestions(r.suggestions); setPicked(r.suggestions.map((s) => s.path)); } }}><FolderSearch size={16} />{t("Ordner durchsuchen")}</button>
      </div>
      {suggestions && (!suggestions.length ? <p className="muted">{t("In diesem Ordner wurde kein Spiel gefunden.")}</p> : <>
        <h3>{t("Gefunden ({n})", { n: suggestions.length })}</h3>
        <div className="sensor-picker">{suggestions.map((s) => <label key={s.path} className="check-row"><input type="checkbox" checked={picked.includes(s.path)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.path] : picked.filter((p) => p !== s.path))} />
          <span><strong>{s.title}</strong><small>{s.path.split(/[\\/]/).slice(-2).join("\\")}</small></span></label>)}</div>
        <button className="primary-button" disabled={!picked.length} onClick={() => { addManual(suggestions.filter((s) => picked.includes(s.path))); toast(t("{n} Spiele hinzugefügt.", { n: picked.length })); setSuggestions(null); setStamp((n) => n + 1); }}><Plus size={16} />{t("Ausgewählte hinzufügen")}</button>
      </>)}
      {!!settings.manual?.length && <><h3>{t("Von Hand hinzugefügt")}</h3>
        <div className="library-list">{settings.manual.map((m) => <div key={m.id} className="library-row"><span className="library-start static"><Gamepad2 size={22} /><span><strong>{m.title}</strong><small title={m.path}>{m.path.split(/[\\/]/).slice(-2).join("\\")}</small></span></span>
          <button className="icon-button small" aria-label={t("{title} entfernen", { title: m.title })} onClick={() => change((g) => { g.manual = (g.manual ?? []).filter((x) => x.id !== m.id); })}><Trash2 size={16} /></button></div>)}</div></>}
    </div>}
    {editing && <Dialog title={t("Spiel anpassen")} subtitle={editing.source} icon={<Pencil size={22} />} onClose={() => setEditing(null)}>
      <label className="field">{t("Name")}<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
      <div className="button-row">
        <button className="primary-button" disabled={!name.trim()} onClick={() => { const id = editing.id; change((g) => { const r = { ...(g.renamed ?? {}) }; const original = raw?.find((x) => x.id === id)?.title; if (name.trim() === original) delete r[id]; else r[id] = name.trim(); g.renamed = r; }); setEditing(null); }}>{t("Name speichern")}</button>
        <button className="secondary-button" onClick={() => { hide(editing.id); setEditing(null); }}><EyeOff size={16} />{t("Ausblenden")}</button>
      </div>
      <p className="muted">{t("Ausgeblendete Spiele stehen unter „Ausgeblendet“ und lassen sich dort wieder zeigen.")}</p>
    </Dialog>}
  </Dialog>;
}
