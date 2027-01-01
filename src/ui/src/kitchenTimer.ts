// The kitchen timers (timer widgets that are not sleep timers) as the host keeps them (TimerService, lane L8a of the
// Android app plan): one state per widget for the panel and every phone or tablet, running on while a page reloads. The
// panel gets every change from the host ("timers", timerAlarm.ts); a phone, a tablet and the device centre's preview read
// them while a timer widget is shown (timer.read). Times are the PC's clock: each answer carries the PC's "now", so a
// device whose clock is a little off still counts down to the same second. A device also rings itself when a timer it
// shows runs out (TimerWidget; its tone: alarmSound.ts, loaded on a device only).
import { useSyncExternalStore } from "react";
import { forgetHostTime, learnHostTime } from "./hostClock";

export type KitchenTimer = {
  /** Its length in seconds. */
  duration: number;
  /** While it runs: when it ends (Unix ms, PC clock). */
  end: number | null;
  /** While it stands: the seconds left. */
  remaining: number;
  /** It switched "Nicht stören" on (and switches it off again at the end). */
  dndSet: boolean;
  /** When it last rang (Unix ms, PC clock). */
  rang?: number | null;
  /** The last own lengths in seconds (the picker's history), the newest first, at most five. */
  recent?: number[];
  /** While its alarm repeats ("Alarm wiederholen, bis ich ihn beende"): since when (Unix ms, PC clock), else null. */
  ringing?: number | null;
};
/** What the host answers (TimerService.Read): its clock and the timers (a device: only those of its dashboard). */
export type KitchenTimers = { now: number | null; timers: Record<string, KitchenTimer>;
  /** Asked for with "running" (a device's Standby page): the timers that run on the PC, without id and name. */
  running?: { end: number; duration: number }[] };

/** The focus timer of the Development page (development/FocusCard.tsx): it stands on no page (host: TimerService.FocusId). */
export const focusTimer = "view-focus";

export const freshTimer = (): KitchenTimer => ({ duration: 25 * 60, end: null, remaining: 25 * 60, dndSet: false, rang: null, recent: [], ringing: null });

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
/** The longest own length: a day (TimerService.MaxSeconds). */
export const MAX_OWN_SECONDS = 24 * 60 * 60;
/** How many own lengths are kept (TimerService.MaxRecent). */
export const MAX_RECENT = 5;
/** The own lengths of an answer: whole seconds in range, each once, at most five; anything else is left out. */
export function recentOf(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const kept: number[] = [];
  for (const item of value) if (Number.isInteger(item) && item >= 1 && item <= MAX_OWN_SECONDS && !kept.includes(item)) kept.push(item);
  return kept.slice(0, MAX_RECENT);
}
/** The own lengths after `seconds` was chosen: it goes first, the same length only once, at most five (TimerService.Remember). */
export const rememberOwn = (recent: readonly number[], seconds: number): number[] =>
  [seconds, ...recent.filter((s) => s !== seconds)].slice(0, MAX_RECENT);
/** A timer as the host sends it, or null for anything else. */
function timerOf(value: unknown): KitchenTimer | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!finite(v.duration) || !finite(v.remaining) || (v.end !== null && !finite(v.end)) || typeof v.dndSet !== "boolean") return null;
  return { duration: v.duration, end: v.end as number | null, remaining: v.remaining, dndSet: v.dndSet, rang: finite(v.rang) ? v.rang : null,
    recent: recentOf(v.recent), ringing: finite(v.ringing) ? v.ringing : null };
}

let timers: Readonly<Record<string, KitchenTimer>> = {};
const listeners = new Set<() => void>();
const changed = () => { for (const listener of [...listeners]) listener(); };

/** Takes a host answer: `whole` for a full read (timers the host no longer has go), otherwise the timers it names. */
export function takeTimers(answer: unknown, whole = false) {
  if (!answer || typeof answer !== "object") return;
  const { now, timers: given } = answer as { now?: unknown; timers?: unknown };
  if (!given || typeof given !== "object" || Array.isArray(given)) return;
  learnHostTime(now);
  const next: Record<string, KitchenTimer> = whole ? {} : { ...timers };
  for (const [id, value] of Object.entries(given)) { const timer = timerOf(value); if (timer) next[id] = timer; }
  timers = next;
  changed();
}
/** The timers known right now (the panel keeps a copy of them, timerAlarm.ts). */
export const knownTimers = () => timers;
/** For tests: nothing known. */
export function forgetTimers() { timers = {}; forgetHostTime(); changed(); }

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** One timer as the host has it (fresh until it was used). */
export function useKitchenTimer(id: string): KitchenTimer {
  return useSyncExternalStore(subscribe, () => timers[id]) ?? fresh;
}
const fresh = freshTimer();
/** Every timer the host has (on the panel; the Standby page looks for the running ones). */
export const useKnownTimers = () => useSyncExternalStore(subscribe, knownTimers);
/** The ids of the timers whose alarm repeats right now, one string so React compares it cheaply ("" when none rings). */
export function useRingingTimers(): string[] {
  const key = useSyncExternalStore(subscribe, () => Object.entries(timers).filter(([, timer]) => timer.ringing != null).map(([id]) => id).sort().join("\n"));
  return key ? key.split("\n") : [];
}
/** A repeating alarm ends by itself after this long (TimerService.AlarmMaxSeconds). */
export const ALARM_MAX_MS = 30 * 60 * 1000;

/** Seconds left at `now` (PC clock), rounded up as the widget shows them. */
export const secondsLeft = (timer: KitchenTimer, now: number) =>
  timer.end !== null ? Math.max(0, Math.ceil((timer.end - now) / 1000)) : timer.remaining;
