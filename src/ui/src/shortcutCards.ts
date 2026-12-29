// Which shortcuts a card shows, on the PC and on a phone or tablet. Part of the start, so small; changing them is in
// editor/shortcuts/shortcutDoc.ts.
import type { Shortcut, WidgetConfig } from "./types";

/** So many shortcuts a profile holds, and so many one card. */
export const maxShortcuts = 250, maxOnCard = 100;

type Choice = Pick<WidgetConfig, "shortcutIds" | "shortcutGroup" | "shortcutShows">;
/** What a card shows: its own choice, on purpose all, or one group. */
export type Shows = { own: true } | { group: string | undefined };
/** The card with that. Its own choice comes back as it was; without one it begins with what the card shows now. */
export function showing<T extends Choice>(config: T, all: readonly Shortcut[], shows: Shows): T {
  const { shortcutShows: _old, ...next } = config;
  if ("own" in shows) return { ...next, shortcutIds: config.shortcutIds ?? cardShortcuts(all, config).slice(0, maxOnCard).map(({ id }) => id) } as T;
  return { ...next, shortcutGroup: shows.group, ...(shows.group === undefined ? { shortcutShows: "all" } : config.shortcutIds ? { shortcutShows: "group" } : {}) } as T;
}
/** The buttons it shows are a choice of its own. */
export const ownChoice = ({ shortcutIds, shortcutShows }: Choice): boolean => !!shortcutIds && !shortcutShows;
/** In their order: the card's own choice, else its group, else all but those that belong to one place only (`own`). */
export function cardShortcuts(all: readonly Shortcut[], config: Choice): Shortcut[] {
  const { shortcutIds: ids, shortcutGroup, shortcutShows } = config, group = shortcutShows === "all" ? undefined : shortcutGroup;
  if (!ids || !ownChoice(config)) return all.filter((one) => (group ? (one.group ?? "") === group : !one.own));
  const known = new Map(all.map((one) => [one.id, one]));
  return ids.flatMap((id) => known.get(id) ?? []);
}
