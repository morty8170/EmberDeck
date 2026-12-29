// What a file from somebody else brings gets its marks when it is taken over (a profile, a widget), so it asks once before its first
// start; the rules are in actions/asking.ts. Loaded with what reads a file, never with the start and never on a phone or tablet.
import { actionsOf } from "./actions/actionsOf";
import { markForeign, markForeignAction, ownWork, type Own } from "./actions/asking";
import type { Action, CustomWidget, DataSource } from "./custom";
import { storedPages } from "./deviceLayouts";
import { markImportedFeeds } from "./featureConfig";
import { nameLike } from "./newer";
import type { Profile } from "./types";

/** Everything with a kind in a further field of a later version, at any depth: which of them are actions is not known here. */
function markInside(value: unknown): void {
  if (!value || typeof value !== "object") return;
  if (nameLike((value as { kind?: unknown }).kind)) Object.assign(value, { confirm: true, imported: true });
  Object.values(value).forEach(markInside);
}
/** Taking over an action of a file, which may come from someone else, labels included: every kind gets the marks and asks before its
 * first run, unless the person has the same already (`own`, actions/asking.ts). Choosing the action again in the builder drops them.
 * One of a later version, or inside a field only that version knows, is marked as well, so that version asks. */
export function markImportedAction(a: Action | undefined, own: Own): void {
  if (!a) return;
  Object.values(a).forEach(markInside);
  markForeignAction(a, own);
}
/** A source has a kind, too, but runs nothing: only what else stands in it is marked. */
function markInSource(s: DataSource | undefined): void {
  for (const [key, value] of Object.entries(s ?? {})) if (s!.kind === "formula" && key === "vars") Object.values(value as object).forEach(markInSource); else markInside(value);
}
/** The same for a whole widget. Without `own` nothing in it counts as the person's. */
export function markImportedCustom({ blocks, ...more }: CustomWidget, own: Own = ownWork([])): void {
  markInside(more);
  for (const { source, action, longAction, ...rest } of blocks) {
    markInSource(source); markImportedAction(action, own); markImportedAction(longAction, own);
    markInside(Object.values(rest));
  }
}

/** A profile file can come from someone else: its shortcuts start programs, scripts and key presses, its widgets do the same with
 * their buttons and long presses. Each gets the marks and asks once, before its first start, unless `current`, the profile the person
 * uses now, has the same already (actions/asking.ts; what is harmless never asks, that is the host's table). News feeds in the home
 * network wait for a confirmation in the widget. System shortcuts without steps only open fixed Windows pages and stay as they are.
 * Games added by hand start an EXE too: the host asks before their first start. */
export function markImportedActions(profile: Profile, current?: Profile): Profile {
  const own = ownWork(current?.shortcuts ?? [], current && actionsOf(current));
  for (const shortcut of profile.shortcuts) if (shortcut.type !== "system" || shortcut.steps) markForeign(shortcut, own);
  for (const game of profile.settings.games?.manual ?? []) game.confirm = true;
  // Also the pages of device layouts, shown or not: their actions came with the file too.
  for (const page of storedPages(profile))
    for (const w of page.widgets) {
      if (w.config.custom) markImportedCustom(w.config.custom, own);
      markImportedAction(w.config.longPress, own);
      if (w.config.newsFeeds) markImportedFeeds(w.config.newsFeeds);
    }
  for (const t of profile.settings.widgetTemplates ?? []) markImportedCustom(t.custom, own);
  return profile;
}
