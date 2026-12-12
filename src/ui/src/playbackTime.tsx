// Playback position and time readout shared by every player (media card, media page, music island), so they tick
// the same way and show the same times.
import { useEffect, useState, useSyncExternalStore } from "react";
import { t } from "./i18n";

type Playback = { playing?: boolean; position?: number; positionAt?: number; duration?: number };

/** Seconds into the track at `now`: extrapolated from the player's last report while playing (players report rarely). */
export function playbackPosition(media: Playback | undefined, now: number): number {
  const base = media?.position ?? 0;
  const value = media?.playing && media.positionAt ? base + Math.max(0, now - media.positionAt) / 1000 : base;
  return media?.duration ? Math.min(media.duration, value) : value;
}

/** Milliseconds until the shown second (m:ss) changes; null at the end of the track. */
export function msUntilNextSecond(media: Playback, now: number): number | null {
  const position = playbackPosition(media, now);
  if (media.duration && position >= media.duration) return null;
  return Math.max(50, Math.ceil((Math.floor(position) + 1 - position) * 1000) + 5);
}

/** The live position: renders once per shown second while playing, nothing while paused (until 0.26 the media card
 * rendered four times a second, the media page twice). */
export function usePlaybackPosition(media: Playback | undefined): number {
  const [, setTick] = useState(0);
  const playing = !!media?.playing, position = media?.position, positionAt = media?.positionAt, duration = media?.duration;
  useEffect(() => {
    if (!playing) return;
    let timer = 0;
    const plan = () => {
      const wait = msUntilNextSecond({ playing, position, positionAt, duration }, Date.now());
      if (wait !== null) timer = window.setTimeout(() => { setTick((n) => n + 1); plan(); }, wait);
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [playing, position, positionAt, duration]);
  return playbackPosition(media, Date.now());
}

export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// Total length or time left: one choice for every player, remembered on this PC (a view preference, not profile data).
const REMAINING_KEY = "emberdeck-media-remaining";
const listeners = new Set<() => void>();
function readRemaining() { try { return localStorage.getItem(REMAINING_KEY) === "1"; } catch { return false; } }
let remaining = readRemaining();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function setShowRemaining(value: boolean) {
  remaining = value;
  try { localStorage.setItem(REMAINING_KEY, value ? "1" : "0"); } catch { /* storage unavailable: this session only */ }
  listeners.forEach((listener) => listener());
}
export const useShowRemaining = () => useSyncExternalStore(subscribe, () => remaining);

/** Position and length of the track. Every player shows the total length; tapping it switches all of them to the
 * time left and back. The tap area reaches beyond the small text without changing the layout. */
export function PlaybackTimes({ position, duration }: { position: number; duration: number }) {
  const showRemaining = useShowRemaining();
  return <>
    <span>{formatClock(position)}</span>
    <button type="button" className="time-toggle" aria-label={t("Restzeit anzeigen")} aria-pressed={showRemaining} onClick={() => setShowRemaining(!showRemaining)}>
      {showRemaining ? `-${formatClock(Math.max(0, duration - position))}` : formatClock(duration)}
    </button>
  </>;
}
