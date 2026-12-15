// The kitchen timers (timer widgets that are not sleep timers) as the host keeps them (TimerService, lane L8a of the
// Android app plan): one state per widget for the panel and every phone or tablet, running on while a page reloads. The
// panel gets every change from the host ("timers", timerAlarm.ts); a phone, a tablet and the device centre's preview read
// them while a timer widget is shown (timer.read). Times are the PC's clock: each answer carries the PC's "now", so a
// device whose clock is a little off still counts down to the same second. A device also rings itself when a timer it
// shows runs out – a calm visual alarm and a short tone where the browser allows one (Safari plays sound only after a
// touch, so the tone is prepared by the touch that starts the timer; a phone that never touched it shows the alarm only).
import { useSyncExternalStore } from "react";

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
};
/** What the host answers (TimerService.Read): its clock and the timers (a device: only those of its dashboard). */
export type KitchenTimers = { now: number | null; timers: Record<string, KitchenTimer> };

export const freshTimer = (): KitchenTimer => ({ duration: 25 * 60, end: null, remaining: 25 * 60, dndSet: false, rang: null });

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
/** A timer as the host sends it, or null for anything else. */
function timerOf(value: unknown): KitchenTimer | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!finite(v.duration) || !finite(v.remaining) || (v.end !== null && !finite(v.end)) || typeof v.dndSet !== "boolean") return null;
  return { duration: v.duration, end: v.end as number | null, remaining: v.remaining, dndSet: v.dndSet, rang: finite(v.rang) ? v.rang : null };
}

let timers: Readonly<Record<string, KitchenTimer>> = {};
/** The PC's clock minus this one (ms). */
let offset = 0;
const listeners = new Set<() => void>();
const changed = () => { for (const listener of [...listeners]) listener(); };

/** Takes a host answer: `whole` for a full read (timers the host no longer has go), otherwise the timers it names. */
export function takeTimers(answer: unknown, whole = false) {
  if (!answer || typeof answer !== "object") return;
  const { now, timers: given } = answer as { now?: unknown; timers?: unknown };
  if (!given || typeof given !== "object" || Array.isArray(given)) return;
  if (finite(now)) offset = now - Date.now();
  const next: Record<string, KitchenTimer> = whole ? {} : { ...timers };
  for (const [id, value] of Object.entries(given)) { const timer = timerOf(value); if (timer) next[id] = timer; }
  timers = next;
  changed();
}
/** The timers known right now (the panel keeps a copy of them, timerAlarm.ts). */
export const knownTimers = () => timers;
/** Now on the PC's clock. */
export const hostNow = () => Date.now() + offset;
/** For tests: nothing known. */
export function forgetTimers() { timers = {}; offset = 0; changed(); }

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** One timer as the host has it (fresh until it was used). */
export function useKitchenTimer(id: string): KitchenTimer {
  return useSyncExternalStore(subscribe, () => timers[id]) ?? fresh;
}
const fresh = freshTimer();

/** Seconds left at `now` (PC clock), rounded up as the widget shows them. */
export const secondsLeft = (timer: KitchenTimer, now: number) =>
  timer.end !== null ? Math.max(0, Math.ceil((timer.end - now) / 1000)) : timer.remaining;

// ---- the device's own alarm ----
type AudioCtor = typeof AudioContext;
let audio: AudioContext | null = null;
/** Called from a touch on the timer (start, more time …): a browser plays a tone later only if a touch prepared it
 * (Safari, Chrome on Android). Without Web Audio nothing happens; the alarm is visual then. */
export function prepareAlarmSound() {
  try {
    const Ctor = (globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }).AudioContext
      ?? (globalThis as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return;
    audio ??= new Ctor();
    // A browser that keeps it silent: the alarm stays visual.
    if (audio.state === "suspended") void audio.resume().catch(() => undefined);
  } catch { audio = null; }
}
/** Three short tones and a short vibration where the device has them; false when no tone could play. */
export function soundAlarm(): boolean {
  try { (navigator as Navigator & { vibrate?: (pattern: number[]) => boolean }).vibrate?.([200, 100, 200]); } catch { /* no vibration (iPhone) */ }
  if (!audio || audio.state !== "running") return false;
  try {
    const start = audio.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      const at = start + i * 0.35;
      const tone = audio.createOscillator(), level = audio.createGain();
      tone.frequency.value = 880;
      level.gain.setValueAtTime(0.0001, at);
      level.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      tone.connect(level).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.3);
    }
    return true;
  } catch { return false; }
}
