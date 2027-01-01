// Small per-widget state lives in the WebView's local storage (running timer, chosen note or list, read news) and price
// alerts remember for a day that they fired. None of it is in the profile, so it would stay behind for widgets that no
// longer exist. Cleared once after the profile has loaded: alert marks from earlier days at once, and the state of
// widget ids the loaded profile does not have only after the host has confirmed that no other saved profile, backup or
// kept unreadable profile has them either (switching back to another profile keeps its chosen note and running timer).
import { call } from "./bridge";
import { allPages } from "./deviceLayouts";
import { focusTimer } from "./kitchenTimer";
import { localWritesAllowed } from "./localWrites";
import type { Profile } from "./types";

const perWidget = /^emberdeck-(timer|note|list|news-read)-(.+)$/;
const alertMark = /^market-.+-(above|below)-(\d{4}-\d{2}-\d{2})$/;

type Store = Pick<Storage, "length" | "key" | "removeItem">;
/** Asks which of these widget ids no saved profile state uses (host command `profiles.unusedIds`). */
export type AskUnused = (ids: string[]) => Promise<unknown>;
const askHost: AskUnused = (ids) => call("profiles.unusedIds", { ids });

/** Removes stale keys and resolves to them (for tests). Never rejects: storage or host errors, or an answer that is not
 * a list of ids, leave the keys as they are. The device center's preview (it shares the panel's storage and shows only
 * one device layout) removes nothing and asks nothing. */
export async function pruneWidgetStorage(profile: Profile, store: Store, today = new Date().toISOString().slice(0, 10), ask: AskUnused = askHost): Promise<string[]> {
  if (!localWritesAllowed()) return [];
  // (The Development page's timer belongs to no widget.)
  const ids = new Set([focusTimer, ...allPages(profile).flatMap((page) => page.widgets.map((w) => w.id))]);
  const removed: string[] = [];
  const candidates = new Map<string, string[]>();
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key) continue;
      const widget = perWidget.exec(key);
      const alert = alertMark.exec(key);
      if (widget && !ids.has(widget[2])) candidates.set(widget[2], [...(candidates.get(widget[2]) ?? []), key]);
      else if (alert && alert[2] !== today) removed.push(key);
    }
    for (const key of removed) store.removeItem(key);
  } catch { return []; }
  if (!candidates.size) return removed;
  let unused: unknown;
  try { unused = await ask([...candidates.keys()]); } catch { return removed; }
  if (!Array.isArray(unused)) return removed;
  try {
    for (const id of unused) {
      if (typeof id !== "string") continue;
      for (const key of candidates.get(id) ?? []) { store.removeItem(key); removed.push(key); }
    }
  } catch { /* storage became unavailable: the rest stays */ }
  return removed;
}
