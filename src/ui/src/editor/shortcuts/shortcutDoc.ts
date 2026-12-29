// Changing the buttons of a shortcuts card. All shortcuts of a profile lie in one list; a card has a choice of its own from the
// first change of which buttons it shows or in which order (`shortcutIds`), so no other card changes with it. Changing a button
// itself changes it wherever it stands. Every function changes a copy of the profile the way one step of the history does. Pure.
import { actionsOf } from "../../actions/actionsOf";
import { keepForeign } from "../../actions/asking";
import { allPages, storedPages } from "../../deviceLayouts";
import { cardShortcuts, maxOnCard, maxShortcuts, ownChoice } from "../../shortcutCards";
import type { Profile, Shortcut, WidgetConfig } from "../../types";

/** The whole profile and the card in it that is changed. */
export interface Draft { profile: Profile; config: WidgetConfig }

/** From now on the card has a choice of its own. A group it had stays: an older EmberDeck shows that. */
function chosen({ profile, config }: Draft): string[] {
  if (!config.shortcutIds || !ownChoice(config)) { config.shortcutIds = cardShortcuts(profile.shortcuts, config).map(({ id }) => id); delete config.shortcutShows; }
  return config.shortcutIds;
}
/** A card nobody has chosen anything for keeps what it shows when another one gets a new button: its buttons become its choice. One that shows
 * all on purpose, or a group, goes on getting new ones; so does one with more buttons than a choice can hold. */
function othersStay({ profile, config }: Draft): void {
  for (const { widgets } of storedPages(profile)) for (const { kind, config: other } of widgets) {
    if (kind !== "shortcuts" || other === config || other.shortcutIds || other.shortcutShows || other.shortcutGroup) continue;
    const ids = cardShortcuts(profile.shortcuts, other).map(({ id }) => id);
    if (ids.length <= maxOnCard) other.shortcutIds = ids;
  }
}
/** A card that showed everything may have had more than one with a choice of its own can hold: the last ones stay in the profile, but
 * not on this card. */
const cut = ({ config }: Draft) => { config.shortcutIds!.splice(maxOnCard); };
const place = (index: number | undefined, count: number) => Math.max(0, Math.min(index ?? count, count));

/** Whether the profile and the card have room for one more. */
export const hasRoom = ({ profile, config }: Draft) => profile.shortcuts.length < maxShortcuts && cardShortcuts(profile.shortcuts, config).length < maxOnCard;

export function addShortcut(draft: Draft, made: Shortcut, index?: number): void {
  if (!made.own) othersStay(draft);
  // It shows all on purpose: the new one comes by itself.
  if (draft.config.shortcutShows === "all" && index === undefined && !made.own) { draft.profile.shortcuts.push(made); return; }
  const ids = chosen(draft), { shortcutGroup: group } = draft.config;
  draft.profile.shortcuts.push(group && !made.own ? { ...made, group } : made);
  ids.splice(place(index, ids.length), 0, made.id);
  cut(draft);
}
/** One that is there already, on this card as well. */
export function showShortcut(draft: Draft, id: string, index?: number): void {
  const ids = chosen(draft);
  if (!ids.includes(id)) ids.splice(place(index, ids.length), 0, id);
  cut(draft);
}
export function moveShortcut(draft: Draft, id: string, to: number): void {
  const ids = chosen(draft), from = ids.indexOf(id);
  if (from < 0) return;
  ids.splice(from, 1);
  ids.splice(place(to, ids.length), 0, id);
  cut(draft);
}

/** The cards that show it, the pages for a program and the buttons and long presses that start it, on every page that is stored.
 * `pages`: only on these. */
export function placesOf(profile: Profile, id: string, pages = storedPages(profile)): { cards: number; programs: number; actions: number } {
  const cards = pages.flatMap((page) => page.widgets).filter((widget) => widget.kind === "shortcuts");
  return {
    cards: cards.filter(({ config }) => cardShortcuts(profile.shortcuts, config).some((one) => one.id === id)).length,
    programs: cards.reduce((sum, { config }) => sum + (config.programs ?? []).filter((program) => program.shortcuts.includes(id)).length, 0),
    actions: actionsOf(profile).filter((action) => action.kind === "shortcut" && action.id === id).length,
  };
}
/** The ones no card shows. What belongs to a button of an own widget is changed there. */
export const looseShortcuts = (profile: Profile, pages = allPages(profile)): Shortcut[] => profile.shortcuts.filter((one) => { const { cards, programs, actions } = placesOf(profile, one.id, pages); return !cards && !programs && !(one.own && actions); });
/** An entry goes only when it stands nowhere any more. */
export function dropUnused(profile: Profile, id: string): void {
  const { cards, programs, actions } = placesOf(profile, id);
  if (!cards && !programs && !actions) profile.shortcuts = profile.shortcuts.filter((one) => one.id !== id);
}
export function removeShortcut(draft: Draft, id: string): void {
  const ids = chosen(draft), at = ids.indexOf(id);
  if (at < 0) return;
  ids.splice(at, 1);
  cut(draft);
  dropUnused(draft.profile, id);
}
/** A copy of it, beside it. */
export function copyShortcut(draft: Draft, id: string, newId: string): void {
  const own = draft.profile.shortcuts.find((one) => one.id === id), at = chosen(draft).indexOf(id);
  if (own && at >= 0) addShortcut(draft, { ...structuredClone(own), id: newId }, at + 1);
}

/** Changes what a button is. `before`: the profile as it was: what came from somebody else's file stays foreign, whatever else is
 * new about it (actions/asking.ts). */
export function changeShortcut(profile: Profile, before: Profile, id: string, change: (shortcut: Shortcut) => Shortcut): void {
  const at = profile.shortcuts.findIndex((one) => one.id === id);
  if (at < 0) return;
  const next = change(structuredClone(profile.shortcuts[at]!));
  keepForeign(next, { shortcuts: before.shortcuts, actions: actionsOf(before) });
  profile.shortcuts[at] = next;
}

/* ---------- buttons for the program in front (WidgetConfig.programs) ---------- */
/** The same card seen as the page of one program: everything above changes that program's buttons then. */
export function forProgram(draft: Draft, exe: string | undefined): Draft {
  const own = exe === undefined ? undefined : draft.config.programs?.find((program) => program.exe === exe);
  // The very list of the profile: what is changed here is changed there.
  return own ? { profile: draft.profile, config: { shortcutIds: own.shortcuts } } : draft;
}
/** With the buttons it begins with. */
export function addProgram({ profile, config }: Draft, program: { exe: string; name: string }, begin: readonly Shortcut[]): void {
  const all = config.programs ??= [];
  if (all.some(({ exe }) => exe === program.exe)) return;
  const made = begin.slice(0, Math.max(0, maxShortcuts - profile.shortcuts.length));
  profile.shortcuts.push(...made);
  all.push({ exe: program.exe, name: program.name.slice(0, 100), shortcuts: made.map(({ id }) => id) });
}
/** Its buttons go with it unless they stand somewhere else as well. */
export function removeProgram({ profile, config }: Draft, exe: string): void {
  const gone = config.programs?.find((program) => program.exe === exe);
  if (!gone) return;
  config.programs = config.programs!.filter((program) => program !== gone);
  for (const id of gone.shortcuts) dropUnused(profile, id);
}
