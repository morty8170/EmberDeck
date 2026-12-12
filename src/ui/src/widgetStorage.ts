// Small per-widget state lives in the WebView's local storage (running timer, chosen note or list, read news) and price
// alerts remember for a day that they fired. None of it is in the profile, so it would stay behind for widgets that no
// longer exist. Cleared once after the profile has loaded: keys of widget ids the profile does not have any more, and
// alert marks from earlier days.
import type { Profile } from "./types";

const perWidget = /^emberdeck-(timer|note|list|news-read)-(.+)$/;
const alertMark = /^market-.+-(above|below)-(\d{4}-\d{2}-\d{2})$/;

type Store = Pick<Storage, "length" | "key" | "removeItem">;

/** Removes stale keys and returns them (for tests). Storage errors leave everything as it is. */
export function pruneWidgetStorage(profile: Profile, store: Store, today = new Date().toISOString().slice(0, 10)): string[] {
  const ids = new Set(Object.values(profile.layouts).flatMap((pages) => pages.flatMap((page) => page.widgets.map((w) => w.id))));
  const stale: string[] = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key) continue;
      const widget = perWidget.exec(key);
      const alert = alertMark.exec(key);
      if ((widget && !ids.has(widget[2])) || (alert && alert[2] !== today)) stale.push(key);
    }
    for (const key of stale) store.removeItem(key);
  } catch { return []; }
  return stale;
}
