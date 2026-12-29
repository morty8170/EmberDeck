// Shortcuts that belong to one place only (`own`): a button of an own widget, the page of a program. When a change takes away the last
// thing that names one, it goes in the same step, whatever was changed: a button, a card, a page, a template, the layout of a device.
// It comes back with whatever names it again: a message that puts a card back does so with a change of its own. Part of the start, so small.
import { actionsOf } from "./actions/actionsOf";
import { storedPages } from "./deviceLayouts";
import { maxShortcuts } from "./shortcutCards";
import type { Profile, Shortcut } from "./types";

/** Every shortcut something names by its id: the choice of a card, the page of a program, a button, a long press, a template. Also on
 * pages nobody sees just now: they can be shown again. */
export const namedShortcuts = (profile: Profile): Set<string> => new Set([
  ...storedPages(profile).flatMap(({ widgets }) => widgets.flatMap(({ config }) => [...config.shortcutIds ?? [], ...(config.programs ?? []).flatMap(({ shortcuts }) => shortcuts)])),
  ...actionsOf(profile).flatMap((action) => (action.kind === "shortcut" ? [action.id] : [])),
]);

/** `gone`: what went since EmberDeck started. */
export const tidyingOwn = (change: (profile: Profile) => void, gone: Map<string, Shortcut>) => (profile: Profile): void => {
  const before = profile.shortcuts.some(({ own }) => own) ? namedShortcuts(profile) : null;
  change(profile);
  if (!before && !gone.size) return;
  const now = namedShortcuts(profile);
  if (before) profile.shortcuts = profile.shortcuts.filter((one) => { const stays = !one.own || now.has(one.id) || !before.has(one.id); if (!stays) gone.set(one.id, structuredClone(one)); return stays; });
  const there = new Set(profile.shortcuts.map(({ id }) => id));
  for (const id of now) { const one = gone.get(id); if (one && !there.has(id) && profile.shortcuts.length < maxShortcuts) profile.shortcuts.push(structuredClone(one)); }
};
