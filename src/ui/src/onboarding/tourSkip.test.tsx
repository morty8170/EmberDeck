// Steps of an older what's-new tour (chapter.skipMissing) whose control is gone are skipped (Tour.tsx) without their card
// ever showing; the version's own steps stay as a centred card. A step whose place opens a moment later never shows a card
// without it. Meanwhile the ring of the step before closes: what it stood around has usually gone. happy-dom has no layout:
// the targets carry the sizes the tour needs to count them as there.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tour, patience, skipAfter, type TourRun } from "./Tour";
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
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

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
    await pass(skipAfter - 200);
    expect(moves).toEqual([]);
    await pass(400);
    expect(moves.map((m) => m.step)).toEqual([1]);
  });

  it("keeps a control that is there, and a step of the version's own tour even when its control is missing", async () => {
    await show(at([gone, there, last], [gone, there], 1));
    await pass(2 * skipAfter);
    await show(at([gone, there, last], [there], 0));
    await pass(2 * skipAfter);
    expect(moves).toEqual([]);
    expect(document.querySelector(".tour-card h2")?.textContent).toBe("Gone");
  });

  it("a control that appears within the wait (a dialog opening) is not skipped", async () => {
    await show(at([gone, last], [gone], 0));
    await pass(skipAfter / 2);
    const late = document.createElement("div");
    late.dataset.tour = "gone";
    late.getBoundingClientRect = rect;
    late.scrollIntoView = vi.fn();
    document.body.append(late);
    await pass(2 * skipAfter);
    late.remove();
    expect(moves).toEqual([]);
  });

  it("a missing first step is passed once, not again and again", async () => {
    await show(at([gone, last], [gone], 0));
    await pass(3 * skipAfter);
    expect(moves.map((m) => m.step)).toEqual([1]);
  });

  it("never shows the card of a step it skips, and closes the ring that stood around the step before", async () => {
    const steps = [there, gone, last], title = () => document.querySelector(".tour-card h2")?.textContent, closed = () => document.querySelector(".tour")!.hasAttribute("data-waiting");
    await show(at(steps, [there, gone], 0));
    expect([title(), closed()]).toEqual(["There", false]);
    await show(at(steps, [there, gone], 1));
    const seen = new Set<string | null | undefined>();
    let closedAfter = 0;
    for (let ms = 50; ms <= skipAfter + 200 && !moves.length; ms += 50) {
      await pass(50);
      seen.add(title());
      if (closed()) closedAfter ||= ms;
    }
    expect([...seen]).toEqual(["There"]);
    expect(closedAfter).toBeGreaterThan(200);
    expect(closedAfter).toBeLessThanOrEqual(500);
    expect(moves.map((m) => m.step)).toEqual([2]);
    await show(at(steps, [there, gone], 2));
    expect([title(), closed()]).toEqual(["Closing", false]);
  });

  it("does not wait long for a widget: the Start page is there at once", async () => {
    const widget: TourStep = { ...gone, enter: "start" }, steps = [there, widget, last];
    await show(at(steps, [widget], 0));
    await show(at(steps, [widget], 1));
    await pass(patience + 100);
    expect(moves.map((m) => m.step)).toEqual([2]);
  });

  it("goes on again when nothing is left to go back to", async () => {
    const steps = [gone, there, last];
    await show(at(steps, [gone, there], 1));
    await act(async () => { [...document.querySelectorAll<HTMLButtonElement>(".tour-actions button")].find((b) => b.textContent === "Zurück")!.click(); });
    expect(moves.map((m) => m.step)).toEqual([0]);
    await show(at(steps, [gone, there], 0));
    await pass(skipAfter + 200);
    expect(moves.map((m) => m.step)).toEqual([0, 1]);
  });
});

describe("tour: the arrow keys", () => {
  const press = (target: Element, key: string) => act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });

  it("turn its pages from the card or from nowhere, and stay with a control that has the focus", async () => {
    await show(at([there, there, last], [], 1));
    // A card on the device, a choice or a text field: they use the arrow keys themselves.
    for (const key of ["ArrowRight", "ArrowLeft"]) await press(document.querySelector('[data-tour="there"]')!, key);
    expect(moves).toEqual([]);
    await press(document.querySelector(".tour-card")!, "ArrowRight");
    await press(document.querySelector(".tour-card button")!, "ArrowLeft");
    await press(document.body, "ArrowRight");
    expect(moves.map((m) => m.step)).toEqual([2, 0, 2]);
  });
});

describe("tour: a step whose place opens a moment later", () => {
  const own: TourStep = { target: '[data-tour="late"]', fallback: '[data-tour="instead"]', title: "Late", text: "What it does.", fallbackText: "What it is for." };
  const added: HTMLElement[] = [];
  const appear = (name: string) => {
    const el = document.createElement("section");
    el.dataset.tour = name;
    el.getBoundingClientRect = rect;
    el.scrollIntoView = vi.fn();
    document.body.append(el);
    added.push(el);
  };
  const card = () => { const el = document.querySelector(".tour-card"); return el && [el.querySelector("h2")!.textContent, el.querySelector("p")!.textContent]; };
  const ring = () => document.querySelector(".tour-ring"), waiting = () => document.querySelector(".tour")!.hasAttribute("data-waiting");
  afterEach(() => { for (const el of added.splice(0)) el.remove(); });

  it("keeps the card of the step before until then, and says the right thing at once", async () => {
    for (const [name, text] of [["late", own.text], ["instead", own.fallbackText]] as const) {
      await show(at([there, own], [], 0));
      expect(card()).toEqual(["There", "Still there."]);
      await show(at([there, own], [], 1));
      await pass(patience / 4);
      expect(card()).toEqual(["There", "Still there."]);
      expect(ring()).not.toBeNull();
      expect(waiting()).toBe(false);
      await pass(patience / 2);
      expect(card()).toEqual(["There", "Still there."]);
      expect(waiting()).toBe(true);
      appear(name);
      await pass(50);
      expect(card()).toEqual(["Late", text]);
      expect(ring()).not.toBeNull();
      expect(waiting()).toBe(false);
      for (const el of added.splice(0)) el.remove();
    }
  });

  it("changes to the control itself when it comes after its stand-in (a device was paired)", async () => {
    appear("instead");
    await show(at([own], [], 0));
    expect(card()).toEqual(["Late", own.fallbackText]);
    appear("late");
    await pass(200);
    expect(card()).toEqual(["Late", own.text]);
  });

  it("speaks of the stand-in when the control is hidden (a low card without its title row)", async () => {
    appear("late");
    added[0].getBoundingClientRect = () => ({ ...rect(), width: 0, height: 0 }) as DOMRect;
    appear("instead");
    await show(at([own], [], 0));
    expect(card()).toEqual(["Late", own.fallbackText]);
    expect(ring()).not.toBeNull();
  });

  it("looks for its place once its action has taken effect (the layout editor's bar is higher than the menu bar)", async () => {
    let top = 10;
    const start: TourStep = { ...own, enter: "start" }, tops = new Set<string | undefined>();
    appear("late");
    added[0].getBoundingClientRect = () => ({ ...rect(), top, y: top, bottom: top + 40 }) as DOMRect;
    const run = (step: number) => act(async () => { root.render(<Tour run={at([there, start], [], step)} onAction={() => { window.setTimeout(() => { top = 200; }, 0); window.setTimeout(() => { top = 300; }, 90); }} onMove={() => undefined} onPause={() => undefined} onEnd={() => undefined} />); });
    await run(0);
    await run(1);
    for (let ms = 0; ms < 500; ms += 25) { if (card()![0] === "Late") tops.add(document.querySelector<HTMLElement>(".tour-ring")?.style.top); await pass(25); }
    expect([...tops]).toEqual(["292px"]);
  });

  it("comes when the window around its place stands still, so the card never jumps after it", async () => {
    const moving = (endTime: number) => [{ playState: "running", effect: { getComputedTiming: () => ({ endTime }) } }] as unknown as Animation[];
    // A window that opens slides in for a moment.
    const dialog = document.createElement("div");
    let now = moving(240);
    dialog.getAnimations = () => now;
    document.body.append(dialog);
    appear("late");
    dialog.append(added[0]);
    await show(at([there, own], [], 0));
    await show(at([there, own], [], 1));
    await pass(100);
    expect(card()).toEqual(["There", "Still there."]);
    now = [];
    await pass(50);
    expect(card()).toEqual(["Late", own.text]);
    // What moves without an end (a decoration) or for long holds nothing up.
    for (const endTime of [Infinity, 5_000]) {
      now = moving(endTime);
      await show(at([there, own], [], 0));
      await show(at([there, own], [], 1));
      await pass(endTime === Infinity ? 0 : 450);
      expect(card(), String(endTime)).toEqual(["Late", own.text]);
    }
    dialog.remove();
  });

  it("lets a frame pass between two looks: a busy PC paints none for a while, and the bar fits its names in one", async () => {
    const frames = vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation((paint) => window.setTimeout(() => paint(0), 200) as unknown as number);
    let top = 200;
    const edit: TourStep = { ...own, enter: "edit" }, tops = new Set<string | undefined>();
    appear("late");
    added[0].getBoundingClientRect = () => ({ ...rect(), top, y: top, bottom: top + 40 }) as DOMRect;
    await show(at([there, edit], [], 0));
    await show(at([there, edit], [], 1));
    window.setTimeout(() => { top = 300; }, 210);
    for (let ms = 0; ms < 1500; ms += 25) { if (card()![0] === "Late") tops.add(document.querySelector<HTMLElement>(".tour-ring")?.style.top); await pass(25); }
    expect([...tops]).toEqual(["292px"]);
    frames.mockRestore();
  });

  it("waits for the look of a part that loads for the first time (the layout editor's tools), so the card never jumps after it", async () => {
    let top = 10, sheet: object | null = null;
    const edit: TourStep = { ...own, enter: "edit" }, tops = new Set<string | undefined>(), link = document.createElement("link");
    link.rel = "stylesheet";
    Object.defineProperty(link, "sheet", { get: () => sheet });
    document.head.append(link);
    appear("late");
    added[0].getBoundingClientRect = () => ({ ...rect(), top, y: top, bottom: top + 40 }) as DOMRect;
    await show(at([there, edit], [], 0));
    await show(at([there, edit], [], 1));
    // Without its stylesheet the bar stands still, but not where it will.
    await pass(patience / 2);
    expect(card()).toEqual(["There", "Still there."]);
    sheet = {}; top = 200;
    window.setTimeout(() => { top = 300; }, 70);
    for (let ms = 0; ms < 500; ms += 25) { if (card()![0] === "Late") tops.add(document.querySelector<HTMLElement>(".tour-ring")?.style.top); await pass(25); }
    expect([...tops]).toEqual(["292px"]);
    // One that never comes holds nothing up for long.
    sheet = null;
    await show(at([there, edit], [], 0));
    await show(at([there, edit], [], 1));
    await pass(patience + 150);
    expect(card()).toEqual(["Late", own.text]);
    link.remove();
  });

  it("shows only the shade before the first place is open, and the card without a control after a while", async () => {
    await show(at([own, last], [], 0));
    expect(document.querySelector(".tour-shade")).not.toBeNull();
    expect(card()).toBeNull();
    await pass(patience + 50);
    expect(card()).toEqual(["Late", own.fallbackText]);
    expect(ring()).toBeNull();
    // A step without a control never waits.
    await show(at([own, last], [], 1));
    expect(card()).toEqual(["Closing", "No target."]);
  });
});
