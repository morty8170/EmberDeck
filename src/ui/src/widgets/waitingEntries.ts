// What a phone or tablet has just put into a checklist and the PC's profile does not show yet: new tasks and ticks
// (commands.ts lists.add, lists.tick). Only the PC saves; its next profile brings the entry. Until then the device shows it
// already, and takes it back when the PC does not confirm it (what went wrong says the command's own message).
// Kept outside the components: turning the phone, another page or closing the sheet draws them anew.
import { useSyncExternalStore } from "react";
import { newId, type Checklist, type ChecklistItem } from "../featureConfig";

/** A new task on its way. `list` undefined: into the first list, or the one the PC makes when there is none. `known`: the
 * tasks that are others, whatever their text says; `id`: its own, once the PC has answered. */
interface NewTask { key: string; list?: string; text: string; known: ReadonlySet<string>; id?: string }
/** `sure`: the PC has it, its profile is still to come. */
interface Tick { done: boolean; sure?: boolean }
/** `stays`: tasks ticked a moment ago, with the state they are still sorted by, so no row moves away under a finger. */
export interface Waiting { tasks: readonly NewTask[]; ticks: ReadonlyMap<string, Tick>; stays: ReadonlyMap<string, boolean> }

/** How long a ticked row keeps its place, and how long a confirmed entry waits for the profile that brings it (ms). */
const STAY = 2200, LATEST = 10_000;
const none: Waiting = { tasks: [], ticks: new Map(), stays: new Map() };

const store = new Map<string, Waiting>(), timers = new Map<string, ReturnType<typeof setTimeout>>(), queues = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const waitingOf = (widget: string): Waiting => store.get(widget) ?? none;
export const useWaiting = (widget: string) => useSyncExternalStore(subscribe, () => waitingOf(widget));
function change(widget: string, part: Partial<Waiting>) {
  store.set(widget, { ...waitingOf(widget), ...part });
  for (const listener of [...listeners]) listener();
}
/** Nothing is on its way (tests). */
export function forgetWaiting() {
  for (const timer of timers.values()) clearTimeout(timer);
  for (const kept of [store, timers, queues]) kept.clear();
}

/** One after the other: the tasks keep the order they were typed in, and the PC makes the first list only once. */
function inTurn<T>(queue: string, send: () => Promise<T>): Promise<T> {
  const next = (queues.get(queue) ?? Promise.resolve()).then(send, send);
  queues.set(queue, next);
  return next;
}
const without = <V,>(map: ReadonlyMap<string, V>, key: string) => new Map([...map].filter(([own]) => own !== key));

/** The widget's lists with what is on its way: ticks as the person left them, new tasks at the end of their list. `made`:
 * the name of the list the PC makes for the first task. */
export function withWaiting(lists: Checklist[], { tasks, ticks }: Waiting, made: string): Checklist[] {
  if (!tasks.length && !ticks.size) return lists;
  const shown = lists.map((list) => ({ ...list, items: list.items.map((item) => ({ ...item, done: ticks.get(item.id)?.done ?? item.done })) }));
  const saved = shown.flatMap((list) => list.items), taken = new Set<string>();
  for (const task of tasks) {
    // Before the answer the profile may have it already: a task that was not there before, with the same text.
    const own = saved.find((item) => (task.id ? item.id === task.id : item.text === task.text && !task.known.has(item.id) && !taken.has(item.id)));
    if (own) { taken.add(own.id); continue; }
    if (task.list === undefined && !shown.length) shown.push({ id: "", title: made, items: [] });
    (task.list === undefined ? shown[0] : shown.find((list) => list.id === task.list))?.items.push({ id: task.key, text: task.text, done: false });
  }
  return shown;
}
/** Whether a task shown is still on its way: it has no name on the PC yet, so it cannot be ticked. */
export const onItsWay = (waiting: Waiting, item: Pick<ChecklistItem, "id">) => waiting.tasks.some((task) => task.key === item.id);

/** What the profile shows now is on its way no longer. */
export function arrived(widget: string, lists: Checklist[]) {
  const { tasks, ticks } = waitingOf(widget);
  if (!tasks.length && !ticks.size) return;
  const saved = new Map(lists.flatMap((list) => list.items.map((item) => [item.id, item.done] as const)));
  const nextTasks = tasks.filter((task) => !task.id || !saved.has(task.id)), nextTicks = new Map([...ticks].filter(([id, tick]) => !tick.sure || saved.get(id) !== tick.done));
  if (nextTasks.length < tasks.length || nextTicks.size < ticks.size) change(widget, { tasks: nextTasks, ticks: nextTicks });
}

/** Sends a new task; false when the PC did not take it. */
export async function sendTask(run: (args: { widget: string; list?: string; text: string }) => Promise<{ list: string; id: string } | undefined>,
  widget: string, lists: Checklist[], list: string | undefined, text: string): Promise<boolean> {
  const key = `new-${newId()}`, known = new Set(lists.flatMap((l) => l.items.map((item) => item.id)));
  const drop = () => { if (waitingOf(widget).tasks.some((task) => task.key === key)) change(widget, { tasks: waitingOf(widget).tasks.filter((task) => task.key !== key) }); };
  change(widget, { tasks: [...waitingOf(widget).tasks, { key, list, text, known }] });
  const answer = await inTurn(widget, () => run({ widget, ...(list !== undefined && { list }), text }));
  if (!answer) { drop(); return false; }
  // Another one with the same text still on its way is not this one.
  change(widget, { tasks: waitingOf(widget).tasks.map((task) => (task.key === key ? { ...task, id: answer.id } : { ...task, known: new Set([...task.known, answer.id]) })) });
  setTimeout(drop, LATEST);
  return true;
}

/** Sends a tick. `item`: the task as it is shown now. */
export async function sendTick(run: (args: { widget: string; list: string; item: string; done: boolean }) => Promise<true | undefined>,
  widget: string, list: string, { id, done: before }: Pick<ChecklistItem, "id" | "done">, done: boolean): Promise<void> {
  const tick: Tick = { done }, last = (kept: Tick) => waitingOf(widget).ticks.get(id) === kept, { ticks, stays } = waitingOf(widget);
  change(widget, { ticks: new Map(ticks).set(id, tick), stays: stays.has(id) ? stays : new Map(stays).set(id, before) });
  clearTimeout(timers.get(widget));
  timers.set(widget, setTimeout(() => change(widget, { stays: new Map() }), STAY));
  const taken = await inTurn(`${widget} ticks`, () => run({ widget, list, item: id, done }));
  // Tapped again meanwhile: the later tap counts.
  if (!last(tick)) return;
  if (!taken) { change(widget, { ticks: without(waitingOf(widget).ticks, id) }); return; }
  const sure: Tick = { done, sure: true };
  change(widget, { ticks: new Map(waitingOf(widget).ticks).set(id, sure) });
  setTimeout(() => { if (last(sure)) change(widget, { ticks: without(waitingOf(widget).ticks, id) }); }, LATEST);
}
