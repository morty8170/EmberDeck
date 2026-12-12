// Opened Spotify playlist (pure logic, no React): what "spotify.act" receives and which note the list shows.
// Since February 2026 Spotify gives own apps the songs only of playlists the person owns or collaborates on; the host
// answers other playlists with `denied` (a hint, not an error) and they can still be played as a whole.
import { msg } from "./i18n";

/** Host answer of `spotify.read` with part "playlist": at most 200 songs, `total` as Spotify counts them. */
export type PlaylistItems<T> = { items: T[]; denied?: string; total?: number; limited?: boolean; stale?: string; at?: string };

/** "Alles abspielen" (no song) or a tapped song played inside the playlist (next, previous and shuffle as in Spotify). */
export function playlistPlayArgs(playlistUri: string, trackUri?: string): { action: "play"; uri: string; context?: string } {
  return trackUri ? { action: "play", uri: trackUri, context: playlistUri } : { action: "play", uri: playlistUri };
}

/** The note below the head: why no songs are shown, or that only the first ones are. Null without a note. */
export function playlistNote(data: PlaylistItems<unknown> | null): { text: string; vars?: Record<string, number> } | null {
  if (!data) return null;
  if (data.denied) return { text: data.denied };
  if (data.limited && data.total != null) return { text: msg("Gezeigt werden die ersten {shown} von {total} Titeln. „Alles abspielen“ spielt die ganze Playlist."), vars: { shown: data.items.length, total: data.total } };
  return null;
}

/** Songs whose name or artists contain the filter text (case ignored); all of them for an empty filter. */
export function filterTracks<T extends { name?: string; artists?: string }>(items: T[], filter: string): T[] {
  const needle = filter.trim().toLowerCase();
  return needle ? items.filter((track) => `${track.name ?? ""} ${track.artists ?? ""}`.toLowerCase().includes(needle)) : items;
}
