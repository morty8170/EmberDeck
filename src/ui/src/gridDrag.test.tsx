// Dragging a card on a page of the PC, with the real GridStack (gridDrag.ts, DropMark.tsx, Grid.tsx): changing places with a
// card, coming in at its edge, free cells, what is not possible, the ways back, and that what was shown last is saved, once.
// happy-dom has no layout: the page is 1200 × 600 px at 100,50 here, and every card lies where its cells say.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
vi.mock("./widgets", async (original) => {
  const { createElement } = await import("react");
  return { ...(await original<object>()), WidgetContent: ({ widget }: { widget: { config: { title?: string } } }) => createElement("p", null, widget.config.title) };
});

import type { GridItemHTMLElement, GridStack } from "gridstack";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, getByRole, queryByRole, render } from "./test/dom";
import { WidgetGrid } from "./Grid";
import { newWidget } from "./profile";
import type { Columns } from "./gridUnit";
import type { Page, Widget, WidgetKind } from "./types";

const page = { left: 100, top: 50, width: 1200, height: 600 };
const rectOf = (el: HTMLElement) => {
  const px = (name: "left" | "top" | "width" | "height") => Number.parseFloat(el.style[name]);
  // The card in the hand follows the pointer; GridStack measures with a pixel of its own, too.
  if (el.style.position === "fixed") return new DOMRect(px("left"), px("top"), px("width"), px("height"));
  const grid = el.closest<HTMLElement>(".grid-stack"), item = el.closest(".grid-stack-item");
  if (!grid) return new DOMRect();
  if (!item) return new DOMRect(page.left, page.top, page.width, page.height);
  const [cols, rows] = grid.dataset.raster!.split("x").map(Number), at = (name: string, other: number) => Number(item.getAttribute(name) ?? other);
  return new DOMRect(page.left + at("gs-x", 0) * page.width / cols, page.top + at("gs-y", 0) * page.height / rows, at("gs-w", 1) * page.width / cols, at("gs-h", 1) * page.height / rows);
};

const card = (id: string, x: number, y: number, w: number, h: number, kind: WidgetKind = "clock", extra: Partial<Widget> = {}): Widget =>
  ({ ...newWidget(kind, x, y), id, w, h, config: { title: id }, ...extra });
/** A full fine page: small cards above, wide ones below. */
const full = () => [card("Uhr", 0, 0, 8, 6), card("Medien", 8, 0, 8, 6, "media"), card("Start", 16, 0, 8, 6, "shortcuts"), card("Werte", 0, 6, 12, 6, "sensors"), card("Tasten", 12, 6, 12, 6, "controls")];
const saved = vi.fn<(widgets: Widget[]) => void>();
/** 24 columns show a fine page, 12 and 6 a coarse one. */
interface Shown { columns?: Columns; orientation?: "landscape" | "portrait"; calm?: boolean }
const pageWith = (widgets: Widget[], columns: Columns = 24): Page => ({ id: "p", name: "Start", widgets, ...(columns === 24 ? { fine: true } : {}) });
const editor = (widgets: Widget[], { columns = 24, orientation = "landscape", calm = false }: Shown = {}) =>
  render(<div className={calm ? "reduce-motion" : ""}><WidgetGrid page={pageWith(widgets, columns)} editing gap={12} columns={columns} orientation={orientation}
    onLayout={saved} onConfigure={vi.fn()} onAskRemove={vi.fn()} onOpenWidget={vi.fn()} /></div>);

const gridOf = () => (document.querySelector(".grid-stack") as HTMLElement & { gridstack: GridStack });
const itemOf = (id: string) => document.querySelector<GridItemHTMLElement>(`.grid-stack-item[gs-id="${id}"]`)!;
/** Where GridStack has every card now: [x, y, w, h]. */
const now = () => Object.fromEntries(gridOf().gridstack.engine.nodes.map((n) => [n.id!, [n.x, n.y, n.w, n.h]]));
const placesOf = (widgets: Widget[]) => Object.fromEntries(widgets.map((w) => [w.id, [w.x, w.y, w.w, w.h]]));
/** Px of a point given in parts of a card: .5, .5 is its middle. */
const over = (id: string, x = .5, y = .5) => { const box = rectOf(itemOf(id)); return { x: box.left + box.width * x, y: box.top + box.height * y }; };
type Point = { x: number; y: number };
const mouse = (type: string, target: EventTarget, { x, y }: Point, more: MouseEventInit = {}) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mouseup" ? 0 : 1, clientX: x, clientY: y, ...more }));
/** Takes a card in its middle and starts to move it. */
const take = async (id: string, at = over(id)) => {
  await act(async () => { mouse("mousedown", itemOf(id).querySelector("p")!, at); mouse("mousemove", document, { x: at.x + 5, y: at.y }); });
};
const moveTo = async (...points: Point[]) => { await act(async () => { for (const point of points) mouse("mousemove", document, point); }); };
const rest = async (ms = 130) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); }); };
const drop = async (point: Point) => { await act(async () => { mouse("mouseup", document, point); }); };
const drag = async (id: string, to: Point, at?: Point) => { await take(id, at); await moveTo(to); await rest(); await drop(to); };
const mark = () => { const el = document.querySelector<HTMLElement>(".grid-drop-mark"); return el && { kind: el.dataset.kind, text: el.textContent }; };

beforeEach(() => {
  fakeDeck.reset(); saved.mockReset();
  // Where GridStack reads the pointer; happy-dom knows clientX and clientY only.
  for (const [name, from] of [["x", "clientX"], ["y", "clientY"]] as const) Object.defineProperty(MouseEvent.prototype, name, { configurable: true, get(this: MouseEvent) { return this[from]; } });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { return rectOf(this as HTMLElement); });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("grid-stack") ? page.width : 0; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("grid-stack") ? page.height : 0; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); for (const name of ["x", "y"]) delete (MouseEvent.prototype as unknown as Record<string, unknown>)[name]; });

describe("letting a card go in the middle of another one", () => {
  it.each([["Uhr", "Tasten"], ["Tasten", "Uhr"], ["Uhr", "Start"]])("%s and %s change places and sizes; the rest of a full page stays", async (held, other) => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets);
    await take(held);
    await moveTo(over(other));
    await rest();
    // Seen before it is done: both at their new places, the other card marked with a word; nothing is saved yet.
    const after = { ...before, [held]: before[other], [other]: before[held] };
    expect(now()).toEqual(after);
    expect(mark()).toEqual({ kind: "swap", text: "Tauschen" });
    expect(saved).not.toHaveBeenCalled();
    const target = { x: page.left + (before[other][0] + before[other][2] / 2) * 50, y: page.top + (before[other][1] + before[other][3] / 2) * 50 };
    await drop(target);
    // One step to undo.
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toEqual(after);
    expect(mark()).toBeNull();
  });

  it("counts where it is let go, at once: not where the hand rested, and without a rest too", async () => {
    await editor(full());
    const uhr = over("Uhr"), start = over("Start"), tasten = over("Tasten");
    await take("Uhr");
    await moveTo(start);
    await rest();
    expect(now().Start).toEqual([0, 0, 8, 6]);
    await moveTo(tasten);
    await drop(tasten);
    expect(placesOf(saved.mock.calls[0][0])).toMatchObject({ Uhr: [12, 6, 12, 6], Tasten: [0, 0, 8, 6], Start: [16, 0, 8, 6] });
    expect(uhr).not.toEqual(tasten);
  });

  it("does not stir up the page while the hand crosses it", async () => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets);
    const [medien, start, werte] = [over("Medien"), over("Start"), over("Werte")];
    // Stepped: on a busy PC the hand would really have rested on the way.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    await take("Uhr");
    await moveTo(medien); await pass(40);
    await moveTo(start); await pass(40);
    await moveTo(werte); await pass(40);
    expect(now()).toEqual(before);
    expect(mark()).toBeNull();
    await pass(100);
    expect(now()).toMatchObject({ Uhr: before.Werte, Werte: before.Uhr });
  });

  it("puts the others back when the hand moves on, and saves nothing at the old place", async () => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets);
    const home = over("Uhr"), medien = over("Medien");
    await take("Uhr");
    await moveTo(medien); await rest();
    expect(now()).not.toEqual(before);
    await moveTo(home); await rest();
    expect(now()).toEqual(before);
    expect(mark()).toBeNull();
    await drop(home);
    expect(now()).toEqual(before);
    expect(saved).not.toHaveBeenCalled();
  });

  it("keeps both sizes where one of the two would get too small, and the other one makes room", async () => {
    // The mixer needs 12 × 6 cells here, the clock has 4 × 4 (its smallest size).
    await editor([card("Uhr", 0, 0, 4, 4), card("Regler", 4, 0, 20, 12, "mixer")]);
    const to = over("Regler", .9);
    await take("Uhr");
    await moveTo(to); await rest();
    expect(now().Regler).toEqual([0, 0, 20, 12]);
    expect(mark()).toBeNull();
    await drop(to);
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toEqual({ Uhr: [20, 4, 4, 4], Regler: [0, 0, 20, 12] });
  });

  it("says why it is not possible and changes nothing: one of the two would get too small, and there is no room for both", async () => {
    const widgets = [card("Uhr", 0, 0, 4, 6), ...[4, 8, 12].map((x) => card(`Uhr ${x}`, x, 0, 4, 6)), card("Medien", 16, 0, 8, 6), card("Werte", 0, 6, 10, 6), card("Regler", 10, 6, 14, 6, "mixer")], before = placesOf(widgets);
    await editor(widgets);
    const to = over("Regler");
    await take("Uhr");
    await moveTo(to); await rest();
    expect(now()).toEqual(before);
    expect(mark()).toEqual({ kind: "small", text: "Kein Tausch: „Regler“ passt nicht auf den anderen Platz." });
    await drop(to);
    expect(saved).not.toHaveBeenCalled();
    expect(now()).toEqual(before);
    // The reason can still be read after it, then it goes.
    expect(getByRole("status", /Kein Tausch/)).not.toBeNull();
    await rest(2300);
    expect(mark()).toBeNull();
  });
});

describe("letting a card go at the edge of another one", () => {
  const row = () => [card("A", 0, 0, 8, 12), card("B", 8, 0, 8, 12), card("C", 16, 0, 8, 12)];

  it("puts it in between at its size; the others move up", async () => {
    await editor(row());
    await drag("A", over("C", .97));
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toEqual({ B: [0, 0, 8, 12], C: [8, 0, 8, 12], A: [16, 0, 8, 12] });
  });

  it("says that there is no room where there is none", async () => {
    const widgets = [card("A", 0, 6, 10, 6), card("B", 0, 0, 12, 6), card("C", 12, 0, 12, 6), card("E", 10, 6, 14, 6)], before = placesOf(widgets);
    await editor(widgets);
    const to = over("C", .02);
    await take("A"); await moveTo(to); await rest();
    expect(mark()).toEqual({ kind: "full", text: "Kein Platz" });
    await drop(to);
    expect(now()).toEqual(before);
    expect(saved).not.toHaveBeenCalled();
  });
});

describe("letting a card go over free cells", () => {
  it("puts it there at once, and nothing else moves", async () => {
    await editor([card("A", 0, 0, 6, 6), card("B", 12, 0, 6, 6)]);
    const to = { x: page.left + 9 * 50 + 10, y: page.top + 9 * 50 + 5 };
    await take("A"); await moveTo(to);
    // No rest needed: only the empty frame moves.
    expect(now()).toEqual({ A: [6, 6, 6, 6], B: [12, 0, 6, 6] });
    await drop(to);
    expect(placesOf(saved.mock.calls[0][0])).toEqual({ A: [6, 6, 6, 6], B: [12, 0, 6, 6] });
  });
});

describe("every raster", () => {
  it("six columns: two columns of the page are one", async () => {
    await editor([card("A", 0, 0, 4, 3), card("B", 4, 0, 8, 3), card("C", 0, 3, 12, 3)], { columns: 6 });
    expect(gridOf().dataset.raster).toBe("6x6");
    expect(now()).toEqual({ A: [0, 0, 2, 3], B: [2, 0, 4, 3], C: [0, 3, 6, 3] });
    await drag("A", over("B"));
    expect(placesOf(saved.mock.calls[0][0])).toEqual({ A: [4, 0, 8, 3], B: [0, 0, 4, 3], C: [0, 3, 12, 3] });
  });

  it("twelve columns", async () => {
    await editor([card("A", 0, 0, 4, 3), card("B", 4, 0, 8, 3), card("C", 0, 3, 12, 3)], { columns: 12 });
    await drag("B", over("C"));
    expect(placesOf(saved.mock.calls[0][0])).toEqual({ A: [0, 0, 4, 3], B: [0, 3, 12, 3], C: [4, 0, 8, 3] });
  });

  it("upright only the upright places change", async () => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets, { orientation: "portrait" });
    expect(gridOf().dataset.raster).toBe("12x24");
    const shown = now(), [held, other] = ["Uhr", "Werte"];
    expect(shown[held]).not.toEqual(shown[other]);
    await drag(held, over(other));
    const after = saved.mock.calls[0][0];
    expect(placesOf(after)).toEqual(before);
    const upright = Object.fromEntries(after.map((w) => [w.id, [w.portrait!.x, w.portrait!.y, w.portrait!.w, w.portrait!.h]]));
    expect(upright).toEqual({ ...shown, [held]: shown[other], [other]: shown[held] });
  });

  it("chosen while arranging, too: upright 12 and 6 columns are the same cells", async () => {
    const widgets = [card("A", 0, 0, 4, 3), card("B", 4, 0, 8, 3), card("C", 0, 3, 12, 3)];
    await editor(widgets, { columns: 12, orientation: "portrait" });
    const raster = gridOf().dataset.raster;
    await editor(widgets, { columns: 6, orientation: "portrait" });
    expect(gridOf().dataset.raster).toBe(raster);
    const shown = now(), to = over("C");
    await take("A"); await moveTo(to); await rest();
    expect(mark()).toMatchObject({ kind: "swap" });
    await drop(to);
    expect(now()).toEqual({ ...shown, A: shown.C, C: shown.A });
    expect(saved).toHaveBeenCalledOnce();
  });
});

describe("ways back", () => {
  it("Escape puts everything back and ends only the drag", async () => {
    const widgets = full(), before = placesOf(widgets), leave = vi.fn();
    await editor(widgets);
    // As App.tsx's editor keys listen (shell/useHotkeys.ts).
    window.addEventListener("keydown", leave);
    const to = over("Tasten");
    await take("Uhr"); await moveTo(to); await rest();
    expect(now()).not.toEqual(before);
    for (const key of ["z", "r"]) await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: key === "z", bubbles: true })); });
    expect(now().Uhr).toEqual(before.Tasten);
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(leave).not.toHaveBeenCalled();
    expect(now()).toEqual(before);
    expect(mark()).toBeNull();
    expect(itemOf("Uhr").classList.contains("ui-draggable-dragging")).toBe(false);
    await drop(to);
    expect(now()).toEqual(before);
    expect(saved).not.toHaveBeenCalled();
    // Without a card in the hand the key is the editor's again.
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(leave).toHaveBeenCalledOnce();
    window.removeEventListener("keydown", leave);
  });

  const fingerAt = (identifier: number, target: EventTarget, { x, y }: Point) => new Touch({ identifier, target, clientX: x, clientY: y });
  /** One finger does something while `others` lie on the screen. */
  const touch = (type: string, target: EventTarget, at: Point, identifier = 1, others: Touch[] = []) => act(async () => {
    const point = fingerAt(identifier, target, at);
    target.dispatchEvent(new TouchEvent(type, { touches: type === "touchend" || type === "touchcancel" ? others : [...others, point], changedTouches: [point], bubbles: true, cancelable: true }));
  });

  it("a finger does the same as the mouse; a touch the system takes away changes nothing", async () => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets);
    const from = over("Uhr"), to = over("Tasten"), finger = async (end: string) => {
      const target = itemOf("Uhr").querySelector("p")!;
      await touch("touchstart", target, from);
      await touch("touchmove", document, { x: from.x + 6, y: from.y });
      await touch("touchmove", document, to);
      await rest();
      expect(now()).toMatchObject({ Uhr: before.Tasten, Tasten: before.Uhr });
      await touch(end, document, to);
    };
    await finger("touchcancel");
    expect(now()).toEqual(before);
    expect(saved).not.toHaveBeenCalled();
    await finger("touchend");
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toMatchObject({ Uhr: before.Tasten, Tasten: before.Uhr });
  });

  it("a second finger neither moves the card nor lets it go", async () => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets);
    const target = itemOf("Uhr").querySelector("p")!, from = over("Uhr"), to = over("Tasten"), elsewhere = over("Start");
    await touch("touchstart", target, from);
    await touch("touchmove", document, { x: from.x + 6, y: from.y });
    await touch("touchmove", document, to);
    const first = fingerAt(1, target, to);
    await touch("touchstart", itemOf("Start").querySelector("p")!, elsewhere, 2, [first]);
    await touch("touchmove", document, { x: elsewhere.x + 30, y: elsewhere.y }, 2, [first]);
    await touch("touchend", document, elsewhere, 2, [first]);
    await rest();
    expect(saved).not.toHaveBeenCalled();
    expect(now()).toMatchObject({ Uhr: before.Tasten, Tasten: before.Uhr });
    await touch("touchend", document, to);
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toEqual({ ...before, Uhr: before.Tasten, Tasten: before.Uhr });
  });

  /** As the browser sends it: a device's pointer event, then its mouse event. */
  const device = (pointerId: number, type: "down" | "move" | "up", target: EventTarget, at: Point, buttons = type === "up" ? 0 : 1) => act(async () => {
    target.dispatchEvent(new PointerEvent(`pointer${type}`, { pointerId, bubbles: true, cancelable: true }));
    mouse(`mouse${type}`, target, at, { buttons });
  });
  const click = async (id: string, pointerId = 1) => {
    const target = itemOf(id).querySelector("p")!, at = over(id);
    await device(pointerId, "move", document, at, 0);
    await device(pointerId, "down", target, at);
    await device(pointerId, "up", target, at);
  };

  it.each([
    ["the mouse comes back without a button", () => { mouse("mousemove", document, over("Start"), { buttons: 0 }); }],
    ["the mouse is pressed again on the spot", (spot: Point) => { mouse("mousedown", gridOf(), spot); mouse("mouseup", document, spot); }],
    ["another program comes to the front", () => { window.dispatchEvent(new Event("blur")); }],
  ])("let go where nobody heard it, then %s: the card goes back and editing goes on", async (_, sign) => {
    const widgets = full(), before = placesOf(widgets), leave = vi.fn();
    await editor(widgets);
    window.addEventListener("keydown", leave);
    const to = over("Tasten");
    await take("Uhr"); await moveTo(to); await rest();
    expect(now()).not.toEqual(before);
    await act(async () => { sign(to); });
    expect(now()).toEqual(before);
    expect(mark()).toBeNull();
    expect(itemOf("Uhr").classList.contains("ui-draggable-dragging")).toBe(false);
    // Nothing is left in the hand: a click elsewhere drops nothing there.
    await click("Start");
    expect(now()).toEqual(before);
    expect(saved).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
    window.removeEventListener("keydown", leave);
    await drag("Uhr", over("Tasten"));
    expect(saved).toHaveBeenCalledOnce();
  });

  it("a corner or a card only pressed is let go the same way", async () => {
    const widgets = [card("A", 0, 0, 8, 8), card("B", 12, 0, 6, 6)], before = placesOf(widgets);
    await editor(widgets);
    const grip = itemOf("A").querySelector(".ui-resizable-se")!, corner = { x: page.left + 400, y: page.top + 400 };
    await act(async () => { mouse("mousedown", grip, corner); });
    await moveTo({ x: corner.x - 60, y: corner.y - 60 }, { x: corner.x - 100, y: corner.y - 100 });
    expect(now()).not.toEqual(before);
    await act(async () => { mouse("mousemove", document, corner, { buttons: 0 }); });
    expect(now()).toEqual(before);
    await act(async () => { mouse("mousedown", itemOf("B").querySelector("p")!, over("B")); mouse("mousemove", document, over("B"), { buttons: 0 }); });
    await moveTo({ x: page.left + 700, y: page.top + 500 });
    expect(itemOf("B").classList.contains("ui-draggable-dragging")).toBe(false);
    expect(now()).toEqual(before);
    expect(saved).not.toHaveBeenCalled();
  });

  it("while the mouse holds a card, a finger, a palm or a pen changes nothing", async () => {
    const widgets = full(), before = placesOf(widgets), to = { x: 1000, y: 500 };
    await editor(widgets);
    await device(1, "down", itemOf("Uhr").querySelector("p")!, over("Uhr"));
    await device(1, "move", document, over("Start")); await device(1, "move", document, to); await rest();
    const swapped = { ...before, Uhr: before.Tasten, Tasten: before.Uhr }, still = () => {
      expect(now()).toEqual(swapped);
      expect(mark()).toMatchObject({ kind: "swap" });
      expect(saved).not.toHaveBeenCalled();
    };
    // A finger on another card, moved and lifted.
    const target = itemOf("Medien").querySelector("p")!, medien = over("Medien");
    await touch("touchstart", target, medien, 5);
    await touch("touchmove", document, { x: medien.x + 40, y: medien.y }, 5);
    await touch("touchend", document, medien, 5);
    await rest(); still();
    // A pen: near the screen, then on a card.
    await click("Start", 7); await rest(); still();
    // A palm beside the page: the browser makes a click of it, and the mouse may have moved in between.
    await device(1, "move", document, to);
    await act(async () => {
      for (const type of ["mousemove", "mousedown", "mouseup"]) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, buttons: type === "mousedown" ? 1 : 0, clientX: 20, clientY: 20 });
        document.body.dispatchEvent(Object.defineProperty(event, "sourceCapabilities", { value: { firesTouchEvents: true } }));
      }
    });
    await rest(); still();
    await device(1, "up", document, to);
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toEqual(swapped);
  });

  it("while a finger holds a card, the mouse changes nothing, resting or clicking, and no program in front does", async () => {
    const widgets = full(), before = placesOf(widgets), swapped = { ...before, Uhr: before.Tasten, Tasten: before.Uhr };
    await editor(widgets);
    const from = over("Uhr"), to = over("Tasten"), target = itemOf("Uhr").querySelector("p")!;
    await touch("touchstart", target, from);
    await touch("touchmove", document, { x: from.x + 6, y: from.y });
    await touch("touchmove", document, to); await rest();
    // Windows sends a resting cursor's place when the window repaints.
    await device(1, "move", document, { x: 300, y: 80 }, 0);
    await act(async () => { window.dispatchEvent(new Event("blur")); });
    await click("Medien");
    await rest();
    expect(now()).toEqual(swapped);
    expect(saved).not.toHaveBeenCalled();
    await touch("touchend", document, to);
    expect(saved).toHaveBeenCalledOnce();
    expect(placesOf(saved.mock.calls[0][0])).toEqual(swapped);
    expect(now()).toEqual(swapped);
  });

  it("a page written anew meanwhile: the same places go on, others end the drag", async () => {
    const widgets = full(), before = placesOf(widgets);
    await editor(widgets);
    const to = over("Tasten");
    await take("Uhr"); await moveTo(to); await rest();
    const shown = now();
    await editor(full());
    expect(now()).toEqual(shown);
    expect(mark()).toMatchObject({ kind: "swap" });
    const changed = full().map((w) => (w.id === "Medien" ? { ...w, x: 16 } : w.id === "Start" ? { ...w, x: 8 } : w));
    await editor(changed);
    expect(now()).toEqual({ ...before, Medien: before.Start, Start: before.Medien });
    expect(mark()).toBeNull();
    await drop(to);
    expect(saved).not.toHaveBeenCalled();
    // And the next drag begins from there.
    await drag("Uhr", over("Medien"));
    expect(placesOf(saved.mock.calls[0][0])).toMatchObject({ Uhr: [16, 0, 8, 6], Medien: [0, 0, 8, 6] });
  });

  it("the end of editing in the middle of a drag: the card goes back", async () => {
    const widgets = full(), before = placesOf(widgets), shown = (editing: boolean) => render(<WidgetGrid page={pageWith(widgets)} editing={editing} gap={12} columns={24}
      onLayout={saved} onConfigure={vi.fn()} onOpenWidget={vi.fn()} />);
    await shown(true);
    const to = over("Tasten");
    await take("Uhr"); await moveTo(to); await rest();
    await shown(false);
    expect(now()).toEqual(before);
    await drop(to);
    expect(saved).not.toHaveBeenCalled();
    expect(queryByRole("status")).toBeNull();
  });
});

it("a page that goes away with a card in the hand: nothing breaks and nothing is saved", async () => {
  const failed = vi.fn();
  window.addEventListener("error", failed);
  const widgets = full();
  await editor(widgets);
  const to = over("Tasten");
  await take("Uhr"); await moveTo(to); await rest();
  await render(<p>Eine andere Ansicht</p>);
  await moveTo(to); await drop(to);
  // The same with other cards on the page: a new GridStack.
  await editor(widgets);
  await take("Uhr"); await moveTo(to); await rest();
  await editor([...widgets.filter((w) => w.id !== "Tasten"), card("Neu", 12, 6, 6, 6)]);
  await moveTo(to); await drop(to);
  expect(now()).toEqual({ ...placesOf(widgets.filter((w) => w.id !== "Tasten")), Neu: [12, 6, 6, 6] });
  expect(saved).not.toHaveBeenCalled();
  expect(failed).not.toHaveBeenCalled();
  window.removeEventListener("error", failed);
  // It works on: the next drag is one of the new page.
  await drag("Uhr", over("Neu"));
  expect(placesOf(saved.mock.calls[0][0])).toMatchObject({ Uhr: [12, 6, 6, 6], Neu: [0, 0, 8, 6] });
});

describe("how cards move", () => {
  const glides: { id: string | null; from: string }[] = [];
  beforeEach(() => {
    glides.length = 0;
    Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[]) { glides.push({ id: this.getAttribute("gs-id"), from: String(frames[0].translate) }); return { cancel: () => undefined } as Animation; }) as never;
  });
  afterEach(() => { delete (Element.prototype as { animate?: unknown }).animate; });

  it("glide from where they are seen, the card in the hand from there", async () => {
    await editor(full());
    const to = over("Tasten");
    await take("Uhr"); await moveTo(to); await rest();
    // From the middle of its place, 18 × 9 cells of 50 px, to the middle of the clock's, 4 × 3.
    expect(glides).toEqual([{ id: "Tasten", from: "700px 300px" }]);
    // The card follows from where the drag began, 5 px beside its middle.
    const beside = { x: to.x - 20, y: to.y - 10 };
    await moveTo(beside); await drop(beside);
    expect(glides[1]).toEqual({ id: "Uhr", from: "-25px -10px" });
    expect(glides).toHaveLength(2);
  });

  it("are there at once with reduced motion", async () => {
    await editor(full(), { calm: true });
    await drag("Uhr", over("Tasten"));
    expect(saved).toHaveBeenCalledOnce();
    expect(glides).toEqual([]);
  });
});

it("pulling a card's corner is GridStack's as before", async () => {
  await editor([card("A", 0, 0, 6, 6), card("B", 12, 0, 6, 6)]);
  const { engine } = gridOf().gridstack, node = engine.nodes.find((n) => n.id === "A")!;
  await take("B");
  expect(engine.moveNodeCheck(node, { x: 0, y: 0, w: 8, h: 6 })).toBe(false);
  expect(engine.moveNodeCheck(node, { x: 0, y: 0, w: 8, h: 6, resizing: true } as never)).toBe(true);
});