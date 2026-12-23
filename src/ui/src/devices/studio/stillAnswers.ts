// What the page of the still pictures is told when its widgets ask (stillLab.ts): what the PC's window knows already, from
// its own lists, its cache of covers and the last answers of the PC (lastAnswers.ts). What lies on the PC itself or at home
// the window asks for once when a picture needs it. Nothing is fetched from the internet for a picture; what nobody knows
// yet stays open, and the card shows its shape (stillSketch.tsx).
import { coverCache } from "../../artworkCache";
import { call } from "../../bridge";
import type { ResultOf } from "../../commands";
import { withImages } from "../../featureConfig";
import { lastAnswer } from "../../lastAnswers";
import type { Notification } from "../../types";

/** Read from the PC itself, its folders and Home Assistant: nothing is changed, held or fetched from the internet. */
export const readNearby = ["ha.events", "windows.list", "display.list", "games.library", "photos.list"] as const;
type Nearby = (typeof readNearby)[number];
const isNear = (method: string): method is Nearby => (readNearby as readonly string[]).includes(method);
const asked = new Map<string, Promise<unknown>>();
/** The same question at most once a minute, whatever becomes of it. */
const AGAIN_MS = 60_000;
function askNearby(method: Nearby, args: Readonly<Record<string, unknown>>): Promise<unknown> {
  const key = `${method} ${JSON.stringify(args)}`, known = asked.get(key);
  if (known) return known;
  const answer: Promise<unknown> = call(method, args as never);
  asked.set(key, answer);
  window.setTimeout(() => asked.delete(key), AGAIN_MS);
  return answer;
}

type News = ResultOf<"feeds.read", { feeds: { id: string; url: string }[] }>;

/** undefined: not known. A promise: the PC is being asked. */
export function knownAnswer(method: string, args: Readonly<Record<string, unknown>>, messages: readonly Notification[]): unknown {
  if (method === "notifications.list") return messages;
  if (method === "games.cover") return coverCache.get(String(args.id));
  const answer = lastAnswer(method, args) ?? (isNear(method) ? askNearby(method, args) : undefined);
  if (method !== "feeds.read" || !answer) return answer;
  // The pictures of new headlines came after them.
  const pictures = lastAnswer("feeds.images") as Record<string, string | null> | undefined, news = answer as News;
  return pictures ? { ...news, items: withImages(news.items, pictures) } : news;
}
