// The newest answer to what widget cards read (weather, dates, headlines …), one per command, in the memory of the PC's own
// window only. The still pictures of the "Phone & Tablet" studio fill their cards with it (devices/studio/stillLab.ts), so a
// picture never asks the PC or the internet for anything itself. Never on a phone page or in a preview, never on disk.
import { hostRole } from "./transport";

const MINUTE = 60_000, HOUR = 60 * MINUTE;
/** What is kept, and how long it is worth showing (ms): only what a widget shows anyway. No settings, no credentials, no
 * approvals (lastAnswers.test.ts holds this list). */
export const keptReads: Readonly<Record<string, number>> = {
  "weather.read": HOUR, "ha.events": HOUR, "markets.quotes": HOUR, "steam.friends": HOUR, "display.list": HOUR, "windows.list": MINUTE,
  "github.repos": 6 * HOUR, "feeds.read": 6 * HOUR, "feeds.images": 6 * HOUR, "photos.list": 6 * HOUR, "games.library": 6 * HOUR,
};
const kept = new Map<string, { asked: string; answer: unknown; at: number }>();
/** The question without what its answer does not depend on. */
const question = (args: unknown) => JSON.stringify(args ?? {}, (key, value: unknown) => (key === "force" || key === "refresh" || key === "holder" ? undefined : value));
let heard: ((method: string) => void) | null = null;

/** `resolve` of a request to the PC (bridge.ts), which also keeps the answer when it is one of these. */
export function keeping(method: string, args: unknown, resolve: (answer: unknown) => void): (answer: unknown) => void {
  if (!(method in keptReads) || hostRole() !== "panel") return resolve;
  return (answer) => { kept.set(method, { asked: question(args), answer, at: Date.now() }); resolve(answer); heard?.(method); };
}
/** The answer the PC gave to the same question (`args` left out: to its last one), while it is worth showing. */
export function lastAnswer(method: string, args?: unknown): unknown {
  const last = kept.get(method);
  return last && (args === undefined || last.asked === question(args)) && Date.now() - last.at < keptReads[method] ? last.answer : undefined;
}
/** Hears of every new answer; one listener at a time. */
export function onAnswer(listener: (method: string) => void): () => void {
  heard = listener;
  return () => { if (heard === listener) heard = null; };
}
