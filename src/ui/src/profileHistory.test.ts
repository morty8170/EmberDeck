import { describe, expect, it } from "vitest";
import { commit, redo, restartHistory, undo, type History } from "./profile";
import { applyQuietly, startOver, takeOver } from "./profileHistory";

type P = { widgets: string[]; since?: number };
const check = (p: P) => p;

describe("undo history of the layout editor", () => {
  it("an automatic change is no undo step and survives Undo", () => {
    let h: History<P> = { past: [], present: { widgets: ["clock"] }, future: [] };
    h = commit(h, { widgets: ["clock", "media"] });
    const change = (p: P) => { p.since = 42; };
    const next = structuredClone(h.present); change(next);
    h = applyQuietly(h, next, change, check);
    expect(h.past).toHaveLength(1);
    h = undo(h);
    // Until 0.25 Undo took the automatic change back as well.
    expect(h.present).toEqual({ widgets: ["clock"], since: 42 });
    expect(h.future[0]).toEqual({ widgets: ["clock", "media"], since: 42 });
  });
  it("leaves the history alone when nothing changed", () => {
    const h: History<P> = { past: [{ widgets: [] }], present: { widgets: ["a"] }, future: [] };
    expect(applyQuietly(h, { widgets: ["a"] }, () => undefined, check)).toBe(h);
  });
  it("keeps a step the change does not fit", () => {
    const h: History<P> = { past: [{ widgets: [] }], present: { widgets: ["a"] }, future: [] };
    const change = (p: P) => { p.widgets[0] = p.widgets[0].toUpperCase(); };
    const next = applyQuietly(h, { widgets: ["A"] }, change, check);
    expect(next.past[0]).toEqual({ widgets: [] });
    expect(next.present).toEqual({ widgets: ["A"] });
  });
  it("starts over when the editor opens or closes", () => {
    const h: History<P> = { past: [{ widgets: [] }], present: { widgets: ["a"] }, future: [{ widgets: ["b"] }] };
    expect(startOver(h)).toEqual({ past: [], present: { widgets: ["a"] }, future: [] });
    const empty: History<P> = { past: [], present: { widgets: [] }, future: [] };
    expect(startOver(empty)).toBe(empty);
  });
  it("another whole profile is no step but a new beginning, also one that says the same; every step after it still tells", () => {
    const h: History<P> = { past: [{ widgets: [] }], present: { widgets: ["a"] }, future: [{ widgets: ["b"] }] };
    let now = takeOver(h, { widgets: ["a"] });
    expect(now).toEqual({ past: [], present: { widgets: ["a"] }, future: [], taken: 1 });
    const quiet = (p: P) => { p.since = 42; };
    for (const next of [(s: History<P>) => commit(s, { widgets: ["c"] }), undo, redo, (s: History<P>) => applyQuietly(s, { ...s.present, since: 42 }, quiet, check), startOver, (s: History<P>) => commit(s, { widgets: [] }), restartHistory]) {
      now = next(now);
      expect(now.taken).toBe(1);
    }
    expect(now).toEqual({ past: [], present: { widgets: [] }, future: [], taken: 1 });
    expect(takeOver(now, { widgets: ["d"] }).taken).toBe(2);
  });
});
