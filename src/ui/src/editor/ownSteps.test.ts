import { describe, expect, it } from "vitest";
import { commit, redo, undo, type History } from "../profile";
import { applyQuietly, startOver, takeOver } from "../profileHistory";
import { ownSteps, type OwnSteps } from "./ownSteps";

type State = History<{ n: number; quiet?: number }>;
const start = (steps = 0): State => { let s: State = { past: [], present: { n: 0 }, future: [] }; for (let i = 1; i <= steps; i++) s = commit(s, { n: i }); return s; };
/** Follows a list of changes as the editor does, one after the other. */
function follow(from: State, changes: ((s: State) => State)[]): { state: State; own: OwnSteps } {
  let state = from, own: OwnSteps = { back: 0, forth: 0 };
  for (const change of changes) { const next = change(state); own = ownSteps(state, next, own); state = next; }
  return { state, own };
}
let n = 100;
const write = (s: State) => commit(s, { n: ++n });

describe("the steps of the open editor", () => {
  it("never include what was arranged before it opened", () => {
    expect(follow(start(4), []).own).toEqual({ back: 0, forth: 0 });
    expect(follow(start(4), [write, write]).own.back).toBe(2);
    expect(follow(start(4), [write, write, undo, undo]).own).toEqual({ back: 0, forth: 2 });
  });
  it("go forth only as far as they went back here", () => {
    // Two layout steps were taken back before the editor opened: they are not the editor's to bring again.
    const before = undo(undo(start(4)));
    expect(follow(before, []).own.forth).toBe(0);
    expect(follow(start(1), [write, undo, redo]).own).toEqual({ back: 1, forth: 0 });
    expect(follow(start(1), [write, write, undo, write]).own).toEqual({ back: 2, forth: 0 });
  });
  it("count on when the history is full (30 steps)", () => {
    const { own, state } = follow(start(30), [write, write, write]);
    expect(state.past).toHaveLength(30);
    expect(own.back).toBe(3);
    expect(follow(start(30), Array.from({ length: 40 }, () => write)).own.back).toBe(30);
  });
  it("do not count what the app notes by itself", () => {
    const quiet = (s: State) => applyQuietly(s, { ...s.present, quiet: ++n }, (v) => { v.quiet = n; }, (v) => v);
    expect(follow(start(30), [write, quiet, quiet]).own.back).toBe(1);
    expect(follow(start(2), [quiet, write, quiet, undo]).own).toEqual({ back: 0, forth: 1 });
  });
  it("start anew with another profile, and when the history does", () => {
    expect(follow(start(2), [write, write, (s) => takeOver(s, { n: 1 })]).own).toEqual({ back: 0, forth: 0 });
    expect(follow(start(2), [write, startOver]).own).toEqual({ back: 0, forth: 0 });
  });
  it("agree with the history over any order of changes: going back all of them ends where the editor began", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 60; round++) {
      const before = start(Math.floor(random() * 12)), at = before.present;
      let state = before, own: OwnSteps = { back: 0, forth: 0 };
      const step = (change: (s: State) => State) => { const next = change(state); own = ownSteps(state, next, own); state = next; };
      for (let i = 0; i < 16; i++) { const r = random(); if (r < .5) step(write); else if (r < .8) { if (own.back) step(undo); } else if (own.forth) step(redo); }
      while (own.back) step(undo);
      expect(state.present).toEqual(at);
    }
  });
});
