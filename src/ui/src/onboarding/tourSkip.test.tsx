// Steps of an older what's-new tour (chapter.skipMissing) whose control is gone are skipped (Tour.tsx); the version's own
// steps stay as a centred card. happy-dom has no layout: the targets carry the sizes the tour needs to count them as there.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tour, missingTicks, type TourRun } from "./Tour";
import type { TourStep } from "./tourChapters";

let container: HTMLDivElement;
let root: Root;
const rect = () => ({ left: 10, top: 10, width: 100, height: 40, x: 10, y: 10, right: 110, bottom: 50, toJSON: () => ({}) }) as DOMRect;
const gone: TourStep = { target: '[data-tour="gone"]', title: "Gone", text: "The control is no longer there." };
const there: TourStep = { target: '[data-tour="there"]', title: "There", text: "Still there." };
const last: TourStep = { title: "Closing", text: "No target." };
const at = (steps: TourStep[], skip: TourStep[], step: number): TourRun =>
  ({ chapters: [{ id: "news-test", name: "Test", summary: "", steps, skipMissing: new Set(skip) }], chapter: 0, step });
let moves: TourRun[];

async function show(run: TourRun) {
  await act(async () => { root.render(<Tour run={run} onAction={() => undefined} onMove={(next) => moves.push(next)} onPause={() => undefined} onEnd={() => undefined} />); });
}
const wait = (ticks: number) => act(async () => { await vi.advanceTimersByTimeAsync(ticks * 250); });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  moves = [];
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const el = document.createElement("button");
  el.dataset.tour = "there";
  el.getBoundingClientRect = rect;
  el.scrollIntoView = vi.fn();
  document.body.append(el);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.querySelector('[data-tour="there"]')?.remove();
  vi.useRealTimers();
});

describe("tour: steps whose control is gone", () => {
  it("skips a missing control of an older tour after a short wait, forward", async () => {
    await show(at([gone, there, last], [gone, there], 0));
    await wait(missingTicks - 1);
    expect(moves).toEqual([]);
    await wait(2);
    expect(moves.map((m) => m.step)).toEqual([1]);
  });

  it("keeps a control that is there, and a step of the version's own tour even when its control is missing", async () => {
    await show(at([gone, there, last], [gone, there], 1));
    await wait(missingTicks + 2);
    await show(at([gone, there, last], [there], 0));
    await wait(missingTicks + 2);
    expect(moves).toEqual([]);
    expect(document.querySelector(".tour-card h2")?.textContent).toBe("Gone");
  });

  it("a control that appears within the wait (a dialog opening) is not skipped", async () => {
    await show(at([gone, last], [gone], 0));
    await wait(3);
    const late = document.createElement("div");
    late.dataset.tour = "gone";
    late.getBoundingClientRect = rect;
    late.scrollIntoView = vi.fn();
    document.body.append(late);
    await wait(missingTicks + 2);
    late.remove();
    expect(moves).toEqual([]);
  });

  it("a missing first step is passed once, not again and again", async () => {
    await show(at([gone, last], [gone], 0));
    await wait(missingTicks * 3);
    expect(moves.map((m) => m.step)).toEqual([1]);
  });
});
