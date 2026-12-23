// What a phone or tablet shows of its own new tasks and ticks until the PC's profile brings them: at once, exactly once, in
// the order they were typed, and gone again when the PC does not take them. The PC is simulated; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Checklist } from "../featureConfig";
import { arrived, forgetWaiting, sendTask, sendTick, waitingOf, withWaiting } from "./waitingEntries";

const list = (id: string, title: string, ...texts: string[]): Checklist => ({ id, title, items: texts.map((text, i) => ({ id: `${id}-${i + 1}`, text, done: false })) });
/** A command's answer that comes when the test says so. */
function later<T>() { let answer!: (value: T) => void; const promise = new Promise<T>((resolve) => { answer = resolve; }); return { promise, answer }; }
const shown = (lists: Checklist[]) => withWaiting(lists, waitingOf("w"), "Aufgaben").map((l) => [l.title, ...l.items.map((i) => (i.done ? `✓ ${i.text}` : i.text))]);
const turn = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

describe("what a device shows until the PC's profile brings it", () => {
  beforeEach(() => { vi.useFakeTimers(); forgetWaiting(); });
  afterEach(() => { vi.useRealTimers(); });

  it("shows a new task at once at the end of its list, once, and keeps nothing when the PC has it", async () => {
    const before = [list("a", "Heute", "Brot"), list("b", "Garten", "Hecke")], pc = later<{ list: string; id: string } | undefined>();
    const sent = sendTask(() => pc.promise, "w", before, "b", "Rasen");
    expect(shown(before)).toEqual([["Heute", "Brot"], ["Garten", "Hecke", "Rasen"]]);
    // The profile may come before the answer: the task the PC made is the one on its way.
    const after = [before[0], { ...before[1], items: [...before[1].items, { id: "pc-1", text: "Rasen", done: false }] }];
    expect(shown(after)).toEqual([["Heute", "Brot"], ["Garten", "Hecke", "Rasen"]]);
    pc.answer({ list: "b", id: "pc-1" });
    expect(await sent).toBe(true);
    expect(shown(before)[1]).toEqual(["Garten", "Hecke", "Rasen"]);
    expect(shown(after)[1]).toEqual(["Garten", "Hecke", "Rasen"]);
    arrived("w", after);
    expect(waitingOf("w").tasks).toEqual([]);
    // Deleted on the PC right after it: it does not come back here.
    expect(shown(before)[1]).toEqual(["Garten", "Hecke"]);
  });

  it("takes a task back when the PC does not take it", async () => {
    const lists = [list("a", "Heute", "Brot")], pc = later<undefined>();
    const sent = sendTask(() => pc.promise, "w", lists, "a", "Milch");
    expect(shown(lists)).toEqual([["Heute", "Brot", "Milch"]]);
    pc.answer(undefined);
    expect(await sent).toBe(false);
    expect(shown(lists)).toEqual([["Heute", "Brot"]]);
  });

  it("sends tasks typed quickly one after the other, in their order, and shows two of the same text as two", async () => {
    const lists = [list("a", "Heute")], answers = [later<{ list: string; id: string }>(), later<{ list: string; id: string }>()];
    const run = vi.fn((_: { text: string }) => answers[run.mock.calls.length - 1].promise);
    const first = sendTask(run, "w", lists, "a", "Milch"), second = sendTask(run, "w", lists, "a", "Milch");
    await turn();
    expect(run).toHaveBeenCalledTimes(1);
    expect(shown(lists)).toEqual([["Heute", "Milch", "Milch"]]);
    const one = [{ ...lists[0], items: [{ id: "pc-1", text: "Milch", done: false }] }];
    expect(shown(one)).toEqual([["Heute", "Milch", "Milch"]]);
    answers[0].answer({ list: "a", id: "pc-1" });
    await first;
    arrived("w", one);
    await turn();
    expect(run).toHaveBeenCalledTimes(2);
    // The second one is still on its way: it is not the first one, which has the same text.
    expect(shown(one)).toEqual([["Heute", "Milch", "Milch"]]);
    answers[1].answer({ list: "a", id: "pc-2" });
    await second;
    expect(shown([{ ...lists[0], items: [...one[0].items, { id: "pc-2", text: "Milch", done: false }] }])).toEqual([["Heute", "Milch", "Milch"]]);
  });

  it("puts tasks of a widget without a list into the one the PC makes for them", async () => {
    const run = vi.fn(async (args: { widget: string; list?: string; text: string }) => ({ list: "pc", id: `pc-${args.text}` }));
    const sent = [sendTask(run, "w", [], undefined, "Brot"), sendTask(run, "w", [], undefined, "Milch")];
    expect(shown([])).toEqual([["Aufgaben", "Brot", "Milch"]]);
    await Promise.all(sent);
    expect(run.mock.calls.map(([args]) => args)).toEqual([{ widget: "w", text: "Brot" }, { widget: "w", text: "Milch" }]);
    // The PC made it with the first task; the second one is on its way into it.
    expect(shown([{ id: "pc", title: "Aufgaben", items: [{ id: "pc-Brot", text: "Brot", done: false }] }])).toEqual([["Aufgaben", "Brot", "Milch"]]);
  });

  it("does not show a confirmed task for ever when no profile brings it", async () => {
    const lists = [list("a", "Heute", "Brot")];
    await sendTask(async () => ({ list: "a", id: "pc-1" }), "w", lists, "a", "Milch");
    expect(shown(lists)).toEqual([["Heute", "Brot", "Milch"]]);
    vi.advanceTimersByTime(10_000);
    expect(shown(lists)).toEqual([["Heute", "Brot"]]);
  });

  it("shows a tick at once and until the profile has it; of several taps the last one counts", async () => {
    const lists = [list("a", "Heute", "Brot", "Milch")], answers = [later<true | undefined>(), later<true | undefined>()];
    const run = vi.fn((_: { done: boolean }) => answers[run.mock.calls.length - 1].promise);
    const [brot] = lists[0].items;
    const first = sendTick(run, "w", "a", brot, true);
    expect(shown(lists)).toEqual([["Heute", "✓ Brot", "Milch"]]);
    const second = sendTick(run, "w", "a", { ...brot, done: true }, false);
    expect(shown(lists)).toEqual([["Heute", "Brot", "Milch"]]);
    answers[0].answer(true);
    await first;
    // The first tick arrives after the second tap: the row does not flicker back.
    const ticked = [{ ...lists[0], items: [{ ...brot, done: true }, lists[0].items[1]] }];
    arrived("w", ticked);
    expect(shown(ticked)).toEqual([["Heute", "Brot", "Milch"]]);
    answers[1].answer(true);
    await second;
    expect(run.mock.calls.map(([args]) => args)).toEqual([{ widget: "w", list: "a", item: "a-1", done: true }, { widget: "w", list: "a", item: "a-1", done: false }]);
    arrived("w", lists);
    expect(waitingOf("w").ticks.size).toBe(0);
    // From now on what the PC says counts again.
    expect(shown(ticked)).toEqual([["Heute", "✓ Brot", "Milch"]]);
  });

  it("takes a tick back when the PC does not take it, and keeps the row in its place for a moment", async () => {
    const lists = [list("a", "Heute", "Brot", "Milch")], [brot, milch] = lists[0].items;
    await sendTick(async () => undefined, "w", "a", brot, true);
    expect(shown(lists)).toEqual([["Heute", "Brot", "Milch"]]);
    // Where a row stands is decided by what it was before the tap, until a moment after the last one.
    await sendTick(async () => true as const, "w", "a", milch, true);
    vi.advanceTimersByTime(1500);
    expect(waitingOf("w").stays.get(milch.id)).toBe(false);
    await sendTick(async () => true as const, "w", "a", brot, true);
    vi.advanceTimersByTime(1500);
    expect(waitingOf("w").stays.get(milch.id)).toBe(false);
    vi.advanceTimersByTime(1500);
    expect(waitingOf("w").stays.size).toBe(0);
  });
});
