// The repeating alarm of a kitchen timer on a phone or tablet ("Alarm wiederholen, bis ich ihn beende"): the tone plays
// again every few seconds until the alarm is ended – by a tap on this device or any other (the host reports it with the
// timer, kitchenTimer.ts `ringing`) – or half an hour has passed (the same cutoff the PC keeps, TimerService). The PC's own
// sound is the host's (MainWindow.PcControl.cs); this is only the device's.
import { ALARM_MAX_MS } from "./kitchenTimer";

/** Seconds between two tones. */
export const REPEAT_MS = 4000;

/**
 * Plays `play` every `every` ms while the alarm lasts; returns the function that ends it. `since`: when the alarm began
 * (PC clock), `now`: the PC's clock now. The first tone is the one the timer's ending already played, so the next comes
 * after one pause. Ends by itself `maxMs` after `since`.
 */
export function repeatAlarm(play: () => void, since: number, now: () => number, every = REPEAT_MS, maxMs = ALARM_MAX_MS): () => void {
  let id: ReturnType<typeof setInterval> | null = null;
  const stop = () => { if (id !== null) { clearInterval(id); id = null; } };
  if (now() - since >= maxMs) return stop;
  id = setInterval(() => {
    if (now() - since >= maxMs) { stop(); return; }
    try { play(); } catch { /* a tone that fails must never stop the alarm's end */ }
  }, every);
  return stop;
}
