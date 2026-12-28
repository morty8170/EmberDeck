// Turning a phone or going to another page builds the cards anew, and their graphs would start over each time. The last
// readings of the hardware and network cards stay in memory for a moment, so a card that comes back goes on with them. Only
// what was really read; nothing is stored.
import { useState } from "react";

/** After a longer break a graph starts over: its readings would no longer belong together. */
export const RECENT_MS = 30_000;
const recent = new Map<string, { at: number; value: unknown }>();

/** A card's readings (`current`), and `keep` to call after each new one. `key`: the card, or what every card of the kind
 * shows. */
export function useRecentReadings<T>(key: string, empty: () => T): { current: T; keep: () => void } {
  const [readings] = useState(() => {
    const last = recent.get(key);
    // A copy: another card with the same key may still be adding to its own.
    const own = { current: last && Date.now() - last.at < RECENT_MS ? structuredClone(last.value) as T : empty(),
      keep: () => { recent.set(key, { at: Date.now(), value: own.current }); } };
    return own;
  });
  return readings;
}
/** What a card kept a moment ago, for looking only: the editor shows the curve its card has. */
export const lastReadings = <T,>(key: string): T | null => { const last = recent.get(key); return last && Date.now() - last.at < RECENT_MS ? last.value as T : null; };
/** Each test starts without them (test/dom.tsx). */
export const forgetReadings = () => recent.clear();
