// E23: the PC runs another EmberDeck version than the loaded page, so the page reloads to get the matching one. A PC that
// keeps reporting another version (a stale cache in between, a downgrade) must not make it reload forever: at most two
// reloads within 60 seconds, remembered in the session storage of this tab. Without a usable storage it does not reload
// by itself (it could not count); the page then offers the reload as a button.
export const RELOAD_KEY = "emberdeck.remote.reloads";
const WINDOW_MS = 60_000;
const MAX_RELOADS = 2;

type Store = Pick<Storage, "getItem" | "setItem">;

export function mayReload(storage: Store | undefined, now: number): boolean {
  if (!storage) return false;
  try {
    let times: number[] = [];
    try {
      const saved = JSON.parse(storage.getItem(RELOAD_KEY) ?? "[]") as unknown;
      if (Array.isArray(saved)) times = saved.filter((v): v is number => typeof v === "number");
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error; // a broken entry starts over; a blocked storage cannot count
    }
    const recent = times.filter((time) => now - time < WINDOW_MS);
    if (recent.length >= MAX_RELOADS) return false;
    storage.setItem(RELOAD_KEY, JSON.stringify([...recent, now]));
    return true;
  } catch { return false; }
}
