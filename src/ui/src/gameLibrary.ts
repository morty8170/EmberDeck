// Game library: personal corrections on top of what the host finds (favourites, hidden entries, own names, games added
// by hand, last start from EmberDeck), and the pure helpers for search, filter, sort and grouping. No React here.
import { searchScore } from "./search";

/** `confirm`: came with an imported profile; the host asks before the first start, the mark goes after it. */
export interface ManualGame { id: string; title: string; path: string; confirm?: boolean }
export interface GameSettings {
  favorites?: string[];
  hidden?: string[];
  /** Own names for wrongly detected titles (game id → name). */
  renamed?: Record<string, string>;
  /** Games added by hand (an EXE on a drive). */
  manual?: ManualGame[];
  /** Last start from EmberDeck (game id → Unix ms), for "zuletzt gespielt" of launchers that do not report it. */
  launched?: Record<string, number>;
}
export type LibraryEntry = { id: string; title: string; source: string; lastPlayed?: number | null; manual?: boolean; owned?: boolean; playtime?: number | null };

const id = (v: unknown) => typeof v === "string" && v.length >= 3 && v.length <= 200 && !/[\u0000-\u001f]/.test(v);
const ids = (v: unknown, max: number) => v === undefined || (Array.isArray(v) && v.length <= max && v.every(id) && new Set(v).size === v.length);
export function validGameSettings(value: unknown): value is GameSettings {
  const s = value as GameSettings;
  if (!s || typeof s !== "object" || Array.isArray(s)) return false;
  const renamed = s.renamed === undefined || (typeof s.renamed === "object" && s.renamed !== null && Object.keys(s.renamed).length <= 300
    && Object.entries(s.renamed).every(([k, v]) => id(k) && typeof v === "string" && v.trim().length >= 1 && v.length <= 120));
  const launched = s.launched === undefined || (typeof s.launched === "object" && s.launched !== null && Object.keys(s.launched).length <= 500
    && Object.entries(s.launched).every(([k, v]) => id(k) && typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e14));
  const manual = s.manual === undefined || (Array.isArray(s.manual) && s.manual.length <= 100 && s.manual.every((m) => !!m && typeof m === "object"
    && /^manual:[a-f0-9]{8,32}$/.test(m.id) && typeof m.title === "string" && m.title.trim().length >= 1 && m.title.length <= 120
    && typeof m.path === "string" && /^[A-Za-z]:[\\/]/.test(m.path) && /\.exe$/i.test(m.path) && m.path.length <= 260
    && (m.confirm === undefined || typeof m.confirm === "boolean")) && new Set(s.manual.map((m) => m.id)).size === s.manual.length);
  return ids(s.favorites, 300) && ids(s.hidden, 500) && renamed && launched && manual;
}

/** After a start from EmberDeck: remembers it (the 500 most recent) and, for a game added by hand that came with an
 * imported profile, drops the mark, because the host has just asked and the person confirmed. */
export function recordLaunch(games: GameSettings, id: string, now: number): GameSettings {
  const launched = { ...(games.launched ?? {}), [id]: now };
  const manual = games.manual?.map((m) => m.id === id && m.confirm ? (({ confirm: _, ...rest }) => rest)(m) : m);
  return {
    ...games,
    launched: Object.fromEntries(Object.entries(launched).sort((a, b) => b[1] - a[1]).slice(0, 500)),
    ...(manual ? { manual } : {}),
  };
}

/** Stable id of a game added by hand (same EXE = same id). */
export function manualId(path: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const ch of path.toLowerCase()) { h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0; h2 = Math.imul(h2 + ch.charCodeAt(0), 2246822507) >>> 0; }
  return `manual:${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

/** Titles that are the same game in different spellings ("DOOM Eternal™" / "Doom Eternal"). Only marks, case and
 * punctuation are ignored; edition words stay ("Dark Souls" and "Dark Souls Remastered" are two games). */
export const titleKey = (title: string) => title.toLowerCase().replace(/[™®©]/g, "").replace(/[^a-z0-9]+/g, "");

/** The library as shown: own names, without hidden ones, duplicates (same title from two different sources, e.g. a
 * launcher and Windows) merged with the launcher entry first; two games of the same source always stay two entries.
 * The last start from EmberDeck fills "zuletzt gespielt" where the launcher reports nothing. */
export function applyCorrections(list: LibraryEntry[], settings: GameSettings | undefined, includeHidden = false): LibraryEntry[] {
  const hidden = new Set(settings?.hidden ?? []);
  const result: { key: string; sources: Set<string>; entry: LibraryEntry }[] = [];
  const rank = (s: string) => ["Steam", "Epic Games", "GOG", "EA app", "Ubisoft Connect", "Battle.net", "Rockstar Games"].includes(s) ? 0 : s === "Manuell" ? 1 : 2;
  for (const game of list) {
    if (!includeHidden && hidden.has(game.id)) continue;
    const title = settings?.renamed?.[game.id] ?? game.title;
    const launched = settings?.launched?.[game.id];
    const lastPlayed = Math.max(game.lastPlayed ?? 0, launched ? Math.round(launched / 1000) : 0) || null;
    const entry = { ...game, title, lastPlayed };
    const key = titleKey(title) || game.id;
    const twin = result.find((r) => r.key === key && !r.sources.has(entry.source));
    if (!twin) { result.push({ key, sources: new Set([entry.source]), entry }); continue; }
    const other = twin.entry;
    const keep = rank(entry.source) < rank(other.source) || (rank(entry.source) === rank(other.source) && (entry.lastPlayed ?? 0) > (other.lastPlayed ?? 0)) ? entry : other;
    twin.entry = { ...keep, lastPlayed: Math.max(entry.lastPlayed ?? 0, other.lastPlayed ?? 0) || null };
    twin.sources.add(entry.source);
  }
  return result.map((r) => r.entry);
}

export type GameSort = "recent" | "name" | "source";
export function sortGames(list: LibraryEntry[], sort: GameSort, favorites: string[] = []): LibraryEntry[] {
  const fav = new Set(favorites);
  return [...list].sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id))
    || (sort === "recent" ? (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) : 0)
    || (sort === "source" ? a.source.localeCompare(b.source) : 0)
    || a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }));
}
export function filterGames(list: LibraryEntry[], query: string, filter: string, favorites: string[] = []): LibraryEntry[] {
  return list.filter((g) => (filter === "all" || (filter === "favorites" ? favorites.includes(g.id) : filter === "recent" ? !!g.lastPlayed : g.source === filter))
    && (!query.trim() || searchScore(query, `${g.title} ${g.source}`) > 0));
}
export function groupBySource(list: LibraryEntry[]): [string, LibraryEntry[]][] {
  const groups = new Map<string, LibraryEntry[]>();
  for (const g of list) groups.set(g.source, [...(groups.get(g.source) ?? []), g]);
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
