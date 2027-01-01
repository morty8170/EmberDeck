// The PC's clock on a phone or tablet, whose own may be minutes off. Times in the PC's data (when a player reported its place, when
// a timer ends) are counted on it. One difference for everything on the page, renewed with every state the PC sends (every 2 s,
// remote/deviceData.ts) and every answer about the timers. The panel and the preview run on the PC itself.
import { hostRole } from "./transport";

/** PC minus here (ms), by the last messages. */
let seen: number[] = [], offset = 0;

/** Takes the PC's time from a message that was sent then. */
export function learnHostTime(at: unknown) {
  const off = (typeof at === "string" ? Date.parse(at) : typeof at === "number" ? at : NaN) - Date.now();
  if (hostRole() !== "remote" || !Number.isFinite(off)) return;
  // On its way a message only gets older, so the largest difference is the nearest. Only the last few count: a clock may be set.
  seen = [...seen.slice(-4), off];
  offset = Math.max(...seen);
}
/** Now on the PC's clock; a moment of the PC's clock on this device's own; a moment of this device's clock on the PC's. */
export const hostNow = () => Date.now() + offset;
export const hereAt = (at: number) => at - offset;
export const thereAt = (here: number) => here + offset;
/** For tests: nothing known. */
export function forgetHostTime() { seen = []; offset = 0; }
