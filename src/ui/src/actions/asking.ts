// When a shortcut asks, as the profile says it: the interface's layer against a stranger's file (threat model T2). The host has its
// own (Services/Steps/ForeignSteps.cs) and decides alone (StepRunner.Question); this one only keeps the marks. The person's own
// shortcuts never ask, unless they switched "Jedes Mal fragen" on.
//   confirm: true                        every time: the switch, or an import from before 0.36 (the two cannot be told apart)
//   confirm: true, imported: true        came from a file: once, before the first start (confirm is there for older versions)
//   confirm: true, imported: "always"    both: the yes takes the origin away, the switch stays
// A chain out of a file has the mark on the whole (its order and combination are the stranger's, too) and on each step, so that a step
// moved or copied into another shortcut takes it along. One the person built has it only on the steps that came from a file.
// Without texts and symbols, so the start may load it.
import type { Action } from "../custom";
import type { Button } from "./actionsOf";
import { fromAction } from "./fromAction";
import { stepProblem, type StepFields } from "./stepCheck";

type Marks = Pick<StepFields, "confirm" | "imported">;
/** A shortcut, or a step or action on its own. */
export type Asking = StepFields & { id?: string; steps?: StepFields[] };

export const partsOf = (entry: Asking): StepFields[] => entry.steps ?? [entry];
/** Anything but false counts, as in the host. */
const marked = (m: Marks) => m.imported !== undefined && m.imported !== null && (m.imported as unknown) !== false;
const switched = (m: Marks) => marked(m) ? m.imported === "always" : m.confirm === true;

export const cameFromFile = (entry: Asking) => marked(entry) || partsOf(entry).some(marked);
/** What of it came from a file: all of it, or the steps the person put among their own. */
export const foreignParts = (entry: Asking) => marked(entry) ? partsOf(entry) : partsOf(entry).filter(marked);
/** Whether "Jedes Mal fragen" is on, here or on one of the steps. */
export const everyTime = (entry: Asking) => switched(entry) || partsOf(entry).some(switched);

const put = (m: Marks, on: boolean) => {
  if (marked(m)) { m.confirm = true; m.imported = on ? "always" : true; }
  else if (on) m.confirm = true;
  else delete m.confirm;
};
/** The switch. It says nothing about where the entry came from. */
export function setEveryTime(entry: Asking, on: boolean): void {
  put(entry, on);
  if (!on) entry.steps?.forEach((step) => { if (switched(step)) put(step, false); });
}

/** The switch of a button or long press of a built widget; whether it is on says `everyTime(fromAction(action))`. */
export function withEveryTime(action: Action, on: boolean): Action {
  const next = { ...action };
  put(next, on);
  return next;
}

const mark = (m: Marks) => { m.confirm = true; if (!marked(m)) m.imported = true; };
const lift = (m: Marks) => {
  if (!marked(m)) return;
  if (m.imported !== "always") delete m.confirm;
  delete m.imported;
};

/** What a step does, without its marks; for a kind without them, arguments and start folder do nothing. */
export function doing({ type, target, value, arguments: words, workingDirectory }: StepFields): string {
  const program = type === "app" || type === "script", agent = type === "claude" || type === "codex";
  return JSON.stringify([type, target, value ?? null, ((program || agent) && words?.trim()) || null, (program && workingDirectory?.trim()) || null]);
}
const whole = (entry: Asking) => partsOf(entry).map(doing).join("\n");

/** What the person has already. An entry with any mark is no proof that it is their own, and neither is a step this version cannot
 * read: it can differ in what is not understood here. */
export interface Own { steps: ReadonlySet<string>; chains: ReadonlySet<string>; everyTime: ReadonlySet<string> }
export function ownWork(shortcuts: readonly Asking[], actions: readonly Action[] = []): Own {
  const steps = new Set<string>(), chains = new Set<string>(), asks = new Set<string>();
  for (const entry of [...shortcuts, ...actions.flatMap((action) => fromAction(action) ?? [])]) {
    if (everyTime(entry)) asks.add(whole(entry));
    if (entry.confirm || marked(entry)) continue;
    const mine = partsOf(entry).filter((step) => !step.confirm && !marked(step) && (step.type === "system" || !stepProblem(step)));
    for (const step of mine) steps.add(doing(step));
    if (mine.length === partsOf(entry).length) chains.add(whole(entry));
  }
  return { steps, chains, everyTime: asks };
}

/** Taking over an entry of a file: it gets the mark, whatever marks the file brought, unless the person has the same already. Of a
 * chain they need the whole one: steps they know, in a combination of the stranger's, are not theirs. */
export function markForeign(entry: Asking, own: Own): void {
  if (partsOf(entry).length > 1 ? own.chains.has(whole(entry)) : own.steps.has(whole(entry))) { entry.steps?.forEach(lift); return lift(entry); }
  for (const step of entry.steps ?? []) { step.confirm = true; step.imported = true; }
  entry.confirm = true;
  entry.imported = own.everyTime.has(whole(entry)) ? "always" : true;
}

/** The same for a button or long press of a built widget. One that names a shortcut has nothing of its own to mark; one only a later
 * version knows could do anything, so it is marked for that version to ask. */
export function markForeignAction(action: Action, own: Own): void {
  const step = fromAction(action), does = step && doing(step);
  if (action.kind === "shortcut" || (does && own.steps.has(does))) return lift(action);
  action.confirm = true;
  action.imported = does && own.everyTime.has(does) ? "always" : true;
}

/** Saving an entry the person changed, moved or copied (`there`: the profile before). A step that still does what a foreign one did
 * stays foreign, whatever else is new about it, and takes its mark along from another shortcut or widget; one that does something
 * else is their own. The whole stays foreign as long as it does the same. */
export function keepForeign(next: Asking, there: { shortcuts: readonly Asking[]; actions: readonly Action[] }): void {
  const every = everyTime(next), before = there.shortcuts.find((entry) => entry.id === next.id);
  const all = [...there.shortcuts, ...there.actions.flatMap((action) => fromAction(action) ?? [])];
  const steps = new Set(all.flatMap(foreignParts).map(doing)), wholes = new Set(all.filter(marked).map(whole));
  const here = new Set(before && foreignParts(before).map(doing));
  if (next.steps) if ((marked(next) && wholes.has(whole(next))) || (before && marked(before) && whole(before) === whole(next))) mark(next); else lift(next);
  for (const step of partsOf(next)) if (here.has(doing(step)) || (marked(step) && steps.has(doing(step)))) mark(step); else lift(step);
  setEveryTime(next, every);
}

/** The host's event "agreed" (commands.ts): the person saw these steps and said yes. Everything that does the same is their own
 * now, but not another chain of a file that only holds some of them; `off`: "Nicht mehr fragen" was ticked, so the switch of the
 * shortcut or button that asked goes off, too. */
export function agree({ shortcuts, buttons }: { shortcuts: readonly Asking[]; buttons: readonly Button[] },
  yes: { id: string | null; steps: readonly StepFields[]; off: boolean }): void {
  const seen = new Set(yes.steps.map(doing)), shown = yes.steps.map(doing).join("\n");
  for (const entry of shortcuts) {
    const parts = partsOf(entry), same = whole(entry) === shown || (parts.length === 1 && seen.has(whole(entry)));
    if (same || !marked(entry)) for (const step of parts) if (seen.has(doing(step))) lift(step);
    if (same) lift(entry);
    // Trying it out leaves out what would end the session: the tick means this shortcut all the same.
    if (yes.off && entry.id === yes.id && [...seen].every((step) => parts.some((part) => doing(part) === step))) setEveryTime(entry, false);
  }
  for (const { id, action } of buttons) {
    const step = fromAction(action);
    if (!step || !seen.has(doing(step))) continue;
    lift(action);
    if (yes.off && id !== undefined && id === yes.id) put(action, false);
  }
}
