// Which buttons a card shows, changed (shortcutCards.ts reads it). Loaded with the settings of a card, not with the start.
import { cardShortcuts, maxOnCard, type Choice } from "../../shortcutCards";
import type { Shortcut } from "../../types";

/** What a card shows: its own choice, on purpose all, or one group. */
export type Shows = { own: true } | { group: string | undefined };
/** The card with that. Its own choice comes back as it was; without one it begins with what the card shows now. */
export function showing<T extends Choice>(config: T, all: readonly Shortcut[], shows: Shows): T {
  const { shortcutShows: _old, ...next } = config;
  if ("own" in shows) return { ...next, shortcutIds: config.shortcutIds ?? cardShortcuts(all, config).slice(0, maxOnCard).map(({ id }) => id) } as T;
  return { ...next, shortcutGroup: shows.group, ...(shows.group === undefined ? { shortcutShows: "all" } : config.shortcutIds ? { shortcutShows: "group" } : {}) } as T;
}
