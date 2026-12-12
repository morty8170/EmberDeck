// Regular reloads (Spotify, news, prices, GitHub, calendar, window list, Steam friends) only while the deck is visible.
// Chromium slows timers of hidden pages only when WebView2 reports the page as hidden, and not to zero: an hour behind
// the tray would still ask the outside services. Hidden, the timer rests; visible again, it loads once right away.

type VisibilitySource = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

/** Calls `load` now and then every `ms` while the page is visible; returns the stop function (for an effect's cleanup). */
export function startPolling(load: () => void, ms: number, page: VisibilitySource = document): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const run = () => { load(); if (timer === undefined) timer = setInterval(load, ms); };
  const rest = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
  const changed = () => { if (page.hidden) rest(); else run(); };
  if (!page.hidden) run();
  page.addEventListener("visibilitychange", changed);
  return () => { rest(); page.removeEventListener("visibilitychange", changed); };
}
