// What the players are called: with several at once (for example Spotify and a video in the browser) music that plays comes
// first, and the person can pick another one (media/parts.tsx Players); the host chooses and keeps the pick (PlayerChoice.cs).
import { appLabel } from "./NowPlaying";
import type { Media } from "./types";
import { t } from "./i18n";

/** What a player is called in the choice: by the host's catalogue, else by its id. A device gets an id that names a place on the
 * PC's disk only as a handle (RemoteHandles.cs: "h" and 16 characters), which says nothing to anybody. */
export function playerName(source: string, media: Media | undefined): string {
  const name = media?.sessionNames?.[media.sessions?.indexOf(source) ?? -1] || (source === media?.source && media.appName);
  return name ? t(name) : /^h[\w-]{16}$/.test(source) ? t("Anderer Player") : appLabel(source);
}

/** Who plays: the artist, or the player when a title has none (a video, a station). */
export const artistOf = (media: Media) => media.artist || playerName(media.source ?? "", media);
