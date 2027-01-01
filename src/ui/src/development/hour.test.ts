// The last hour as values (hour.ts): turns out of the host's stretches, with sessions on the PC and without them on a phone, over
// midnight, at the start of EmberDeck, several tasks at once; the marks of the axis; builds that come close together.
import { describe, expect, it } from "vitest";
import type { AgentSpan } from "../types";
import { HOUR, marksOf, minutesOf, placeTurns, pointsOf, runState, ticksOf, turnsOf, workedMinutes, type Turn } from "./hour";

const now = Date.parse("2026-12-31T15:00:00Z"), MIN = 60_000;
/** A stretch, in minutes ago. */
const span = (from: number, to: number | null, more: Partial<AgentSpan> = {}): AgentSpan => ({ agent: "claude", state: "working", from: new Date(now - from * MIN).toISOString(), to: to === null ? null : new Date(now - to * MIN).toISOString(), ...more });
const ago = (at: number | null) => (at === null ? null : (now - at) / MIN);
const short = (turns: readonly Turn[]) => turns.map(({ session, from, to, end, held }) => [session, ago(from), ago(to), end, held.map((one) => [ago(one.from), ago(one.to)])]);
const withoutSessions = (spans: AgentSpan[]) => spans.map(({ session: _, ...rest }) => rest);

describe("turns", () => {
  const one = [span(50, 40, { session: "a" }), span(40, 36, { session: "a", state: "waiting" }), span(36, 30, { session: "a", end: "done" })];

  it("join working and waiting of one task up to its end", () => {
    expect(short(turnsOf(one, now))).toEqual([["a", 50, 30, "done", [[40, 36]]]]);
  });
  it("are the same on a phone, which gets no sessions", () => {
    expect(short(turnsOf(withoutSessions(one), now))).toEqual([[undefined, 50, 30, "done", [[40, 36]]]]);
  });
  it("begin anew after an end, also in the same conversation", () => {
    expect(short(turnsOf([...one, span(30, 20, { session: "a", end: "failed" })], now))).toEqual([["a", 50, 30, "done", [[40, 36]]], ["a", 30, 20, "failed", []]]);
  });
  it("keep two tasks at once apart, with sessions and without", () => {
    const both = [span(50, 40, { session: "a" }), span(45, 35, { session: "b" }), span(40, 20, { session: "a", state: "waiting" }), span(35, 30, { session: "b", state: "waiting" }), span(30, 10, { session: "b", end: "done" }), span(20, 5, { session: "a", end: "stopped" })];
    expect(short(turnsOf(both, now))).toEqual([["a", 50, 5, "stopped", [[40, 20]]], ["b", 45, 10, "done", [[35, 30]]]]);
    expect(short(turnsOf(withoutSessions(both), now)).map(([, ...rest]) => rest)).toEqual([[50, 5, "stopped", [[40, 20]]], [45, 10, "done", [[35, 30]]]]);
  });
  it("never join two agents", () => {
    expect(turnsOf(withoutSessions([span(50, 40, { agent: "codex" }), span(40, 30)]), now)).toHaveLength(2);
  });
  it("still go on while the last stretch does, waiting too", () => {
    expect(short(turnsOf([span(19, 4, { session: "a" }), span(4, null, { session: "a", state: "waiting" })], now))).toEqual([["a", 19, null, undefined, [[4, null]]]]);
  });
  it("leave out what ended before the hour and keep what began before it", () => {
    expect(short(turnsOf([span(100, 61, { session: "a", end: "done" }), span(74, 48, { session: "b", end: "done" })], now))).toEqual([["b", 74, 48, "done", []]]);
  });
  it("survive data nobody expects", () => {
    expect(turnsOf([{ ...span(10, 5), from: "yesterday" }, { ...span(10, 5), to: "soon" }], now)).toHaveLength(1);
    expect(turnsOf(undefined, now)).toEqual([]);
  });
});

describe("minutes", () => {
  it("count a whole turn, also the part before the hour, and never less than one", () => {
    const [turn] = turnsOf([span(74, 48, { session: "b", end: "done" })], now);
    expect(minutesOf(turn, now)).toBe(26);
    expect(minutesOf(turnsOf([span(.3, .1, { end: "done" })], now)[0], now)).toBe(1);
  });
  it("of work leave out waiting and the time before the hour, and count two tasks at once once", () => {
    expect(workedMinutes(turnsOf([span(74, 48, { session: "b", end: "done" }), span(41, 34, { session: "c" }), span(34, 31, { session: "c", state: "waiting" }), span(31, 27, { session: "c", end: "done" }), span(19, null, { session: "d" })], now), now)).toBe(12 + 7 + 4 + 19);
    expect(workedMinutes(turnsOf([span(40, 20, { session: "a", end: "done" }), span(30, 10, { session: "b", end: "done" })], now), now)).toBe(30);
    expect(workedMinutes([], now)).toBe(0);
    // Of a session in a terminal only as far as something was heard of it.
    expect(workedMinutes([{ agent: "claude", from: now - 50 * MIN, to: null, held: [], heard: now - 20 * MIN }], now)).toBe(30);
  });
});

describe("places in the row", () => {
  const turn = (from: number, to: number | null, id = `${from}`): Turn => ({ agent: "claude", session: id, from: now - from * MIN, to: to === null ? null : now - to * MIN, held: [] });
  const shape = (blocks: ReturnType<typeof placeTurns>) => blocks.map(({ row, alone, turns }) => [row, alone, turns.map((one) => one.session).join()]);

  it("stand in one line as long as nothing runs at once", () => {
    expect(shape(placeTurns([turn(50, 40), turn(40, 30), turn(20, null)], 2))).toEqual([[0, true, "50"], [0, true, "40"], [0, true, "20"]]);
  });
  it("use a second line only where two overlap", () => {
    expect(shape(placeTurns([turn(55, 50), turn(40, 20), turn(30, 10)], 2))).toEqual([[0, true, "55"], [0, false, "40"], [1, false, "30"]]);
  });
  it("gather in the last line what has no line of its own", () => {
    const blocks = placeTurns([turn(50, 10, "a"), turn(45, 20, "b"), turn(40, null, "c"), turn(30, 25, "d")], 2);
    expect(shape(blocks)).toEqual([[0, false, "a"], [1, false, "b,c,d"]]);
    expect([ago(blocks[1].from), blocks[1].to]).toEqual([45, null]);
    // A low row has one line for all.
    expect(shape(placeTurns([turn(50, 40, "a"), turn(45, 30, "b"), turn(20, 10, "c")], 1))).toEqual([[0, true, "a,b"], [0, true, "c"]]);
  });
});

describe("the axis", () => {
  const at = (time: string) => Date.parse(`2026-12-31T${time}Z`);
  const minutes = (end: number, options?: Parameters<typeof ticksOf>[1]) => ticksOf(end, options).map((tick) => (tick - (end - HOUR)) / MIN);

  it("marks the quarters of the hour that are inside", () => {
    expect(minutes(at("15:07:00"))).toEqual([8, 23, 38, 53]);
    // On the hour the first mark is the hour's own beginning.
    expect(minutes(at("15:00:00"))).toEqual([0, 15, 30, 45]);
  });
  it("leaves out one too near to „Jetzt“ and takes half hours where it is narrow", () => {
    expect(minutes(at("15:07:00"), { clear: 8 })).toEqual([8, 23, 38]);
    expect(minutes(at("15:07:00"), { every: 30, clear: 14 })).toEqual([23]);
  });
  it("goes over midnight", () => {
    const end = Date.parse("2027-01-01T00:10:00Z");
    expect(ticksOf(end).map((tick) => new Date(tick).toISOString().slice(11, 16))).toEqual(["23:15", "23:30", "23:45", "00:00"]);
    const over = [{ agent: "codex", state: "working", from: "2026-12-31T23:40:00Z", to: "2027-01-01T00:05:00Z", end: "done" }] as AgentSpan[];
    expect(minutesOf(turnsOf(over, end)[0], end)).toBe(25);
  });
  it("places times as shares of the hour, cut at its ends", () => {
    expect(marksOf(now - 90 * MIN, now - 30 * MIN, now)).toEqual({ left: 0, right: 50 });
    expect(marksOf(now - 15 * MIN, null, now)).toEqual({ left: 75, right: 100 });
  });
});

describe("builds", () => {
  const run = (ago: number, conclusion: string | null, status = "completed") => ({ at: now - ago * MIN, conclusion, status, name: `run ${ago}` });
  it("say in a word how they stand", () => {
    expect([runState(run(1, "success")), runState(run(1, "failure")), runState(run(1, "timed_out")), runState(run(1, null, "in_progress")), runState(run(1, "cancelled"))]).toEqual(["ok", "bad", "bad", "runs", "other"]);
  });
  it("show those of the hour, oldest first, and one point for those of the same moment: the worst counts", () => {
    const points = pointsOf([run(5, "success"), run(43.2, "success"), run(43, "failure"), run(200, "failure")], now, { near: 1, label: 10 });
    expect(points.map(({ state, items, named }) => [state, items.length, named])).toEqual([["bad", 2, true], ["ok", 1, false]]);
  });
  it("have no word where the next one or the end of the hour stands too close", () => {
    expect(pointsOf([run(20, "failure"), run(14, "success"), run(2, "success")], now, { near: 1, label: 10 }).map(({ named }) => named)).toEqual([false, true, false]);
    // One that still runs is more important than a finished one of the same moment.
    expect(pointsOf([run(1, "success"), run(1, null, "queued")], now, { near: 1, label: 10 })[0].state).toBe("runs");
  });
});
