// What the cards of a phone or tablet read only every few minutes, or once, asked until the PC has heard it. A device's link
// comes and goes (an iPhone drops it whenever it sleeps or changes its network). Until 0.35.1 a question that got lost with
// it counted as answered: the calendar and the prices said that they could not be fetched, and every card asked again only
// at its usual time, up to half an hour later. Now such a question waits for the link, and its card hears nothing of that.
// Whatever the PC says ends it, also that it could not: an error shows as ever, and the next question comes at the card's
// usual time, so a service that does not answer or has a limit is not asked more often than before.
import { call, linkOpen, onLinkReady } from "./bridge";
import { LINK_LOST } from "./bridgeCore";
import type { Command } from "./commands";

const PAUSES_MS = [1000, 3000, 6000, 15_000, 30_000, 60_000, 120_000, 300_000];
/** The pause after so many questions in a row that brought nothing; the longest one stays. */
export const pauseAfter = (misses: number) => PAUSES_MS[Math.min(misses, PAUSES_MS.length - 1)];

/** What is read every minute at most, or once. (The weather asks again by itself, also after an error of the PC:
 * useWeather.ts.) Never the covers of the games: a large library asks for so many at once that the PC ends the session
 * (RemoteServer.cs DropsToClose), and all of them would ask again in the next one. */
const patient: ReadonlySet<Command> = new Set<Command>(["ha.events", "feeds.read", "feeds.images", "markets.quotes", "github.repos", "github.details",
  "photos.list", "games.library", "media.apps", "steam.friends", "speedtest.history"]);

/** The same question goes out only once in the same moment: when the link is back, a card asks as often as its time came
 * meanwhile, and the headlines then as often for their pictures. One that is on its way for longer does not count: a card
 * asks again when something about it changed, and the answer to come does not know that. */
const moment = new Map<string, Promise<unknown>>();

/** `call` for a card of a phone or tablet (DeckContext.tsx, run). `misses`: how often the question got lost so far. */
export function ask(method: Command, args: unknown, misses = 0): Promise<unknown> {
  const send = () => (call as (method: Command, args: unknown) => Promise<unknown>)(method, args);
  if (!patient.has(method)) return send();
  /** As soon as the link is ready; while there is one (only the question got lost), after a pause. */
  const again = () => new Promise<unknown>((resolve) => {
    const go = (count: number) => { clearTimeout(timer); deaf(); resolve(ask(method, args, count)); };
    const timer = linkOpen() ? setTimeout(go, pauseAfter(misses), misses + 1) : undefined, deaf = onLinkReady(() => go(0));
  });
  if (!linkOpen()) return again();
  const key = JSON.stringify([method, args]), same = moment.get(key);
  if (same) return same;
  const answer = send().catch((error: unknown) => {
    if (!(error instanceof Error) || error.message !== LINK_LOST) throw error;
    moment.delete(key);
    return again();
  });
  moment.set(key, answer);
  setTimeout(() => moment.delete(key));
  return answer;
}
