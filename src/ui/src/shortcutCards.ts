// Which shortcuts a card shows, on the PC and on a phone or tablet. Part of the start, so small; changing them is in
// editor/shortcuts/shortcutDoc.ts.
import type { Shortcut, WidgetConfig } from "./types";

/** So many shortcuts a profile holds, and so many one card. */
export const maxShortcuts = 250, maxOnCard = 100;

export type Choice = Pick<WidgetConfig, "shortcutIds" | "shortcutGroup" | "shortcutShows">;
/** The buttons it shows are a choice of its own. */
export const ownChoice = ({ shortcutIds, shortcutShows }: Choice): boolean => !!shortcutIds && !shortcutShows;
/** In their order: the card's own choice, else its group, else all but those that belong to one place only (`own`). */
export function cardShortcuts(all: readonly Shortcut[], config: Choice): Shortcut[] {
  const { shortcutIds: ids, shortcutGroup, shortcutShows } = config, group = shortcutShows === "all" ? undefined : shortcutGroup;
  if (!ids || !ownChoice(config)) return all.filter((one) => (group ? (one.group ?? "") === group : !one.own));
  const known = new Map(all.map((one) => [one.id, one]));
  return ids.flatMap((id) => known.get(id) ?? []);
}
