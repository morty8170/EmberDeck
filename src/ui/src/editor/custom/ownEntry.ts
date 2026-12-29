// What a button of an own widget does beyond the ready-made actions lies in a shortcut that belongs to it alone (`own`), and the button
// only names it. So the format of own widgets stays what older versions read, and every start and every question goes the way of the
// shortcuts. Copies of a button, a widget or a page share the entry until one of them is changed. It goes with the last of them and comes
// back with it (ownEntries.ts). Pure.
import { actionsOf } from "../../actions/actionsOf";
import { everyTime, keepForeign, setEveryTime } from "../../actions/asking";
import { fromAction } from "../../actions/fromAction";
import type { Action, Block } from "../../custom";
import type { Profile, Shortcut } from "../../types";
import { placesOf } from "../shortcuts/shortcutDoc";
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

/** A button with the symbol of its shortcut shows the picture that has (custom.ts, startsPicture). */
export const buttonFor = ({ id, label, sign }: Shortcut): Omit<Block, "id"> => ({ type: "button", label, ...(sign ? { sign } : {}), action: { kind: "shortcut", id } });
/** Name and symbol that came by themselves come anew with what it does now. */
export function follow(block: Block, was: Shortcut, now: Shortcut): void {
  if ((block.label ?? "") === was.label) block.label = now.label;
  if (block.type === "button" && block.sign === was.sign && now.sign) block.sign = now.sign;
}

/** In how many places it stands. */
export const usesOf = (profile: Profile, id: string) => { const { cards, programs, actions } = placesOf(profile, id); return cards + programs + actions; };
/** Writes it. `before`: the profile as it was: what came from somebody else's file stays foreign (actions/asking.ts). */
export function putEntry(profile: Profile, before: Profile, entry: Shortcut): void {
  const next = structuredClone(entry), at = profile.shortcuts.findIndex(({ id }) => id === next.id);
  keepForeign(next, { shortcuts: before.shortcuts, actions: actionsOf(before) });
  if (at < 0) profile.shortcuts.push(next); else profile.shortcuts[at] = next;
}
