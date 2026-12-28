// When a shortcut asks, as the profile says it: the interface's layer against a stranger's file (threat model T2). The host has its
// own (Services/Steps/ForeignSteps.cs) and decides alone (StepRunner.Question); this one only keeps the marks. The person's own
// shortcuts never ask, unless they switched "Jedes Mal fragen" on.
//   confirm: true                        every time: the switch, or an import from before 0.36 (the two cannot be told apart)
//   confirm: true, imported: true        came from a file: once, before the first start (confirm is there for older versions)
//   confirm: true, imported: "always"    both: the yes takes the origin away, the switch stays
// The mark of a chain stands on the chain and on each step, so that a step moved into another shortcut takes it along.
// Without texts and symbols, so the start may load it.
import type { Action } from "../custom";
import { fromAction } from "./fromAction";
import type { StepFields } from "./stepCheck";

type Marks = Pick<StepFields, "confirm" | "imported">;
/** A shortcut, or a step or action on its own. */
export type Asking = StepFields & { id?: string; steps?: StepFields[] };

export const partsOf = (entry: Asking): StepFields[] => entry.steps ?? [entry];
/** Anything but false counts, as in the host. */
const marked = (m: Marks) => m.imported !== undefined && m.imported !== null && (m.imported as unknown) !== false;
const switched = (m: Marks) => marked(m) ? m.imported === "always" : m.confirm === true;

export const cameFromFile = (entry: Asking) => marked(entry) || partsOf(entry).some(marked);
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

/** What the person has already. An entry with any mark is no proof that it is their own. */
export interface Own { steps: ReadonlySet<string>; everyTime: ReadonlySet<string> }
export function ownWork(shortcuts: readonly Asking[], actions: readonly (Action & Marks)[] = []): Own {
  const steps = new Set<string>(), asks = new Set<string>();
  for (const entry of [...shortcuts, ...actions.flatMap((action) => fromAction(action) ?? [])]) {
    if (everyTime(entry)) asks.add(whole(entry));
    if (!entry.confirm && !marked(entry)) for (const step of partsOf(entry)) if (!step.confirm && !marked(step)) steps.add(doing(step));
  }
  return { steps, everyTime: asks };
}

/** Taking over an entry of a file: everything in it that is not the person's own already gets the mark, whatever marks the file
 * brought. */
export function markForeign(entry: Asking, own: Own): void {
  const every = own.everyTime.has(whole(entry));
  let foreign = false;
  for (const step of partsOf(entry)) {
    if (own.steps.has(doing(step))) { if (entry.steps) lift(step); continue; }
    foreign = true;
    if (entry.steps) { delete step.confirm; step.imported = true; }
  }
  if (!foreign) return lift(entry);
  entry.confirm = true;
  entry.imported = every ? "always" : true;
}

/** The same for a button or long press of a built widget. One that names a shortcut has nothing of its own to mark. */
export function markForeignAction(action: Action & Marks, own: Own): void {
  const step = fromAction(action);
  if (!step || own.steps.has(doing(step))) return lift(action);
  action.confirm = true;
  action.imported = own.everyTime.has(doing(step)) ? "always" : true;
}

/** Saving an entry the person changed: a step that still does what a foreign one did stays foreign, whatever else is new about it;
 * one that does something else is their own. */
export function keepForeign(next: Asking, before: Asking | undefined): void {
  const every = everyTime(next), were = before ? partsOf(before) : [];
  // A chain marked only as a whole: each of its steps is foreign.
  const still = new Set(were.filter((step) => marked(step) || (!!before && marked(before) && !were.some(marked))).map(doing));
  let foreign = false;
  for (const step of partsOf(next)) if (still.has(doing(step))) { step.imported = true; foreign = true; } else lift(step);
  if (foreign) next.imported = true; else lift(next);
  setEveryTime(next, every);
}

/** The host's event "agreed" (commands.ts): the person saw these steps and said yes. Everything that does the same is their own
 * now; `off`: "Nicht mehr fragen" was ticked, so the entry's switch goes off, too. */
export function agree({ shortcuts, actions }: { shortcuts: readonly Asking[]; actions: readonly (Action & Marks)[] },
  yes: { id: string | null; steps: readonly StepFields[]; off: boolean }): void {
  const seen = new Set(yes.steps.map(doing));
  for (const entry of shortcuts) {
    const parts = partsOf(entry), all = parts.every((step) => seen.has(doing(step)));
    if (entry.steps) for (const step of parts) if (seen.has(doing(step))) lift(step);
    if (all) lift(entry);
    if (yes.off && all && entry.id === yes.id) setEveryTime(entry, false);
  }
  for (const action of actions) {
    const step = fromAction(action);
    if (!step || !seen.has(doing(step))) continue;
    lift(action);
    // A button of a built widget has no id of its own: the host and the interface call it "builder-…".
    if (yes.off && yes.id?.startsWith("builder-")) put(action, false);
  }
}
