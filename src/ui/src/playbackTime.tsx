// Playback position and time readout shared by every player (media card, media page, music island), so they tick
// the same way and show the same times.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { hostNow } from "./hostClock";
import { t } from "./i18n";
import { onPageVisibility, pageVisibleNow } from "./lease";

type Playback = { playing?: boolean; position?: number; positionAt?: number; duration?: number };

/** Seconds into the track at `now` (the PC's clock, hostClock.ts): extrapolated from the player's last report while playing (players report rarely). */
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
      const wait = msUntilNextSecond({ playing, position, positionAt, duration }, hostNow());
      if (wait !== null) timer = window.setTimeout(() => { setTick((n) => n + 1); plan(); }, wait);
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [playing, position, positionAt, duration]);
  return playbackPosition(media, hostNow());
}

/** While a game runs every drawing on the deck takes longer steps (App.tsx sets the class). */
export const gameRunning = () => !!document.querySelector(".app.game-running");
/** The wait between two steps of a timeline that moves so many px a second (ms): half a pixel a step, but no more than 20 steps a second as
 * long as a step stays below a whole one; only a short clip on a large ring goes faster. */
export function stepWait(speed: number, game = false): number {
  const half = 500 / Math.max(.001, speed), wait = half >= 50 ? Math.min(half, 1000) : Math.max(16, Math.min(50, 2 * half));
  return game ? Math.max(250, wait) : wait;
}
/** A new report of the player that is at most so far from what is shown (s) is a correction: the timeline takes it on in the course of about
 * EASE_MS, and never runs backwards for it. Everything else is a jump and shows at once. */
const NEAR = 1, EASE_MS = 1500;
type Course = { of: string; at: (now: number) => number };
/** Moves a timeline without a render: `draw` gets the place (s) in steps of about half a pixel of its `length` (px for the whole title), at
 * once with every change, and once more after every render of its owner. It runs with "Bewegung reduzieren", too (it says where the
 * title is); paused, at the end, hidden or `held` (a finger has it) nothing runs. */
export function usePlaybackSteps(media: (Playback & { title?: string; source?: string }) | undefined, length: () => number, draw: (seconds: number) => void, held = false) {
  const course = useRef<Course>({ of: "", at: () => 0 }), latest = useRef({ length, draw });
  latest.current = { length, draw };
  const playing = !!media?.playing, position = media?.position, positionAt = media?.positionAt, duration = media?.duration ?? 0, of = `${media?.source}\n${media?.title}\n${duration}`;
  useLayoutEffect(() => {
    const real = (now: number) => playbackPosition({ playing, position, positionAt, duration }, now), start = hostNow(), before = course.current;
    const off = before.of === of ? before.at(start) - real(start) : 0;
    course.current = { of, at: Math.abs(off) > NEAR || !off ? real : (now) => Math.max(0, Math.min(duration || Infinity, real(now) + off * Math.exp(-Math.max(0, now - start) / EASE_MS))) };
  }, [of, playing, position, positionAt, duration]);
  useLayoutEffect(() => { if (!held && duration) latest.current.draw(course.current.at(hostNow())); });
  useEffect(() => {
    if (held || !duration) return;
    let timer = 0;
    const show = () => { latest.current.draw(course.current.at(hostNow())); };
    const plan = () => {
      const now = hostNow(), at = course.current.at(now), real = playbackPosition({ playing, position, positionAt, duration }, now), speed = latest.current.length() / duration;
      if (!pageVisibleNow() || ((!playing || real >= duration) && Math.abs(at - real) * speed < .5)) return;
      timer = window.setTimeout(() => { show(); plan(); }, stepWait(speed, gameRunning()));
    };
    plan();
    const unwatch = onPageVisibility((visible) => { window.clearTimeout(timer); if (visible) { show(); plan(); } });
    return () => { window.clearTimeout(timer); unwatch(); };
  }, [of, playing, position, positionAt, duration, held]);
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
