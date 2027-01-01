// Jumping in a title: to a place on the timeline, or some seconds forward or back from where it is. The player reports its
// new position only a moment later, so until then the place just asked for counts: the timeline shows it at once, and the
// next tap starts from it, so that several quick taps add up. There is one such place for every card, sheet and window. It is
// given up when the player refuses (which is said), when it is paused or plays on, and with another title or player.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useDeckActions } from "./DeckContext";
import { hostNow } from "./hostClock";
import "./locales/en-media";
import { t } from "./i18n";
import { playbackPosition } from "./playbackTime";
import type { Media } from "./types";

/** Seconds of one tap on the buttons beside play (widgets/SkipButton.tsx), as in the usual video players. */
export const SKIP_SECONDS = 5;
/** How long the place asked for counts: longer than the PC takes to read the player again (every 2 s, on a change at once). */
export const SEEK_HOLD_MS = 3000;

/** A place that was asked for: where, when (on the PC's clock), and in which title of which player, playing or paused. */
export type Held = { position: number; at: number } & Pick<Media, "title" | "source" | "playing">;
let held: Held | null = null, latest: Held | null = null, timer = 0;
const watchers = new Set<() => void>();
const subscribe = (watcher: () => void) => { watchers.add(watcher); return () => { watchers.delete(watcher); }; };
function hold(next: Held | null) {
  window.clearTimeout(timer);
  held = next;
  // From then on the player's own word counts again.
  if (next) timer = window.setTimeout(() => hold(null), SEEK_HOLD_MS);
  for (const watcher of [...watchers]) watcher();
}
/** For tests: no place was asked for. */
export const forgetPlace = () => hold(latest = null);

/** Whether the player lets one jump: it says so, and the title has an end (a live station has none). */
export const canSeek = (media: Media | undefined) => !!media?.controls?.seek && (media.duration ?? 0) > 0;

const counts = (place: Held, media: Media | undefined) => place.title === media?.title && place.source === media?.source && !place.playing === !media?.playing;
/** The player's state with the place asked for instead of the one it last reported, while that one counts. */
export const withHeld = <M extends Media | undefined>(media: M, place: Held | null): M =>
  media && place && counts(place, media) ? { ...media, position: place.position, positionAt: place.at } : media;

/** Where `by` seconds from the present position lead, never before the beginning or past the end. */
export const seekBy = (media: Media, by: number, now: number) => Math.max(0, Math.min(media.duration ?? 0, playbackPosition(media, now) + by));

/** `media` is the player's own state (without a play or pause just tapped). `shown` is the state to draw the timeline from. */
export function useSeek<M extends Media | undefined>(media: M) {
  const { run, toast } = useDeckActions(), place = useSyncExternalStore(subscribe, () => held), player = useRef<Media | undefined>(media);
  player.current = media;
  useEffect(() => { if (held && !counts(held, player.current)) hold(null); }, [media?.title, media?.source, media?.playing]);
  const seek = (position: number) => {
    const { title, source, playing } = player.current ?? {}, mine: Held = { position, at: hostNow(), title, source, playing };
    hold(latest = mine);
    void run("media.control", { action: "seek", position, source }).then((taken) => {
      // (A later jump has an answer of its own. No answer at all: run has said why.)
      if (taken || latest !== mine) return;
      if (held === mine) hold(null);
      if (taken === false) toast(t("Der Player hat den Sprung nicht angenommen."));
    });
  };
  /** Forward (or back, below 0) by so many seconds. */
  const skip = (by: number) => { const from = withHeld(player.current, held); if (from) seek(seekBy(from, by, hostNow())); };
  return { shown: withHeld(media, place), seek, skip };
}
