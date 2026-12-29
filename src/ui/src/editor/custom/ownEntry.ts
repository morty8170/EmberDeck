// What a button of an own widget does beyond the ready-made actions lies in a shortcut that belongs to it alone (`own`), and the button
// only names it. So the format of own widgets stays what older versions read, and every start and every question goes the way of the
// shortcuts. Copies of a button, a widget or a page share the entry until one of them is changed. Pure.
import { actionsOf } from "../../actions/actionsOf";
import { everyTime, keepForeign, setEveryTime } from "../../actions/asking";
import { fromAction } from "../../actions/fromAction";
import type { Action, Block, CustomWidget } from "../../custom";
import type { Profile, Shortcut } from "../../types";
import { dropUnused, placesOf } from "../shortcuts/shortcutDoc";
import { withSteps } from "../shortcuts/steps";

/** What a part does when it is tapped, or held. */
export type Does = "action" | "longAction";

const named = (action: Action | undefined) => (action?.kind === "shortcut" ? action.id : undefined);
/** The shortcut behind it, when that belongs to buttons alone; one of the person's cards is changed on its card. */
export const ownEntry = (action: Action | undefined, shortcuts: readonly Shortcut[]) => { const id = named(action); return id === undefined ? undefined : shortcuts.find((one) => one.own && one.id === id); };
/** What it does as a shortcut that can have several steps: its own, or one made of its action (not in the profile yet). */
export function entryFor(block: Block, does: Does, shortcuts: readonly Shortcut[]): Shortcut | undefined {
  const action = block[does], own = ownEntry(action, shortcuts), step = own ? undefined : action && fromAction(action);
  if (own || !step) return own;
  const made = withSteps({ id: "", label: block.label?.trim() ?? "", type: "app", target: "", ...(block.sign ? { sign: block.sign } : {}) }, [step]);
  if (everyTime(step)) setEveryTime(made, true);
  return made;
}
/** "Jedes Mal fragen", wherever it lies. */
export function asksEvery(action: Action | undefined, shortcuts: readonly Shortcut[]): boolean {
  const entry = ownEntry(action, shortcuts) ?? (action && fromAction(action));
  return !!entry && everyTime(entry);
}

/** The symbol of a button that starts it: "app" stands for the program's own picture (custom.ts, startsPicture). */
const signFor = ({ icon, sign }: Shortcut) => (icon ? "app" : sign);
export const buttonFor = (entry: Shortcut): Omit<Block, "id"> => ({ type: "button", label: entry.label, ...(signFor(entry) ? { sign: signFor(entry) } : {}), action: { kind: "shortcut", id: entry.id } });
/** Name and symbol that came by themselves come anew with what it does now. */
export function follow(block: Block, was: Shortcut, now: Shortcut): void {
  if ((block.label ?? "") === was.label) block.label = now.label;
  if (block.type === "button" && block.sign === signFor(was) && signFor(now)) block.sign = signFor(now);
}

/** In how many places it stands. */
export const usesOf = (profile: Profile, id: string) => { const { cards, programs, actions } = placesOf(profile, id); return cards + programs + actions; };
/** Writes it. `before`: the profile as it was: what came from somebody else's file stays foreign (actions/asking.ts). */
export function putEntry(profile: Profile, before: Profile, entry: Shortcut): void {
  const next = structuredClone(entry), at = profile.shortcuts.findIndex(({ id }) => id === next.id);
  keepForeign(next, { shortcuts: before.shortcuts, actions: actionsOf(before) });
  if (at < 0) profile.shortcuts.push(next); else profile.shortcuts[at] = next;
}

const entriesOf = (custom: CustomWidget | undefined) => new Set((custom?.blocks ?? []).flatMap(({ action, longAction }) => [named(action), named(longAction)]).filter((id) => id !== undefined));
export const namesEntries = (custom: CustomWidget | undefined, shortcuts: readonly Shortcut[]) => { const ids = entriesOf(custom); return shortcuts.some(({ own, id }) => own && ids.has(id)); };
/** The entries of buttons this widget had go with them, unless they stand somewhere else as well. */
export function tidy(profile: Profile, were: CustomWidget | undefined): void {
  for (const id of entriesOf(were)) if (profile.shortcuts.some((one) => one.own && one.id === id)) dropUnused(profile, id);
}
/** A widget that comes back brings the entries of its buttons along. `known`: as they were last. */
export function bringBack(profile: Profile, custom: CustomWidget, known: ReadonlyMap<string, Shortcut>): void {
  for (const id of entriesOf(custom)) { const entry = known.get(id); if (entry && !profile.shortcuts.some((one) => one.id === id)) profile.shortcuts.push(structuredClone(entry)); }
}
