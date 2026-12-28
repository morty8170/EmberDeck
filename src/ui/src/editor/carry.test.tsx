// Carrying in an editor: a slow tap stays a tap, a drop lands where the place opened, only the bin removes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCarry, type Carrying, type CarryPorts } from "./carry";
import { HOLD_MS } from "./hand";

const log: string[] = [];
let carry: Carrying<string>;
const boxes = [{ id: "a", x: 700, y: 100, w: 100, h: 100 }, { id: "b", x: 810, y: 100, w: 100, h: 100 }, { id: "c", x: 920, y: 100, w: 100, h: 100 }];
const ports: CarryPorts<string> = {
  layer: () => null, ghost: () => null, bench: () => new DOMRect(650, 0, 600, 700), bin: () => new DOMRect(0, 640, 600, 60), boxes: () => boxes,
  drop: (load, index) => log.push(`drop ${load.what} ${index}`), remove: (load) => log.push(`remove ${load.what}`), landing: () => null, reduced: () => true,
};
const fire = (type: string, x: number, y: number, touch: boolean) => window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, button: 0, pointerType: touch ? "touch" : "mouse", clientX: x, clientY: y }));
const press = (part: string | null, x: number, y: number, touch = true) =>
  carry.press(new PointerEvent("pointerdown", { pointerId: 1, isPrimary: true, button: 0, pointerType: touch ? "touch" : "mouse", clientX: x, clientY: y }), null, () => ({ what: part ?? "thing", part, picture: null }), () => log.push("tap"));
const wait = (ms: number) => vi.advanceTimersByTime(ms);

beforeEach(() => { vi.useFakeTimers(); log.length = 0; carry = createCarry(() => ports); });
afterEach(() => { carry.cancel(); vi.runOnlyPendingTimers(); vi.useRealTimers(); });

describe("letting go", () => {
  it.each([260, 600, 2500])("without having moved is a tap, also after %i ms", (ms) => {
    press(null, 100, 200);
    wait(ms);
    fire("pointermove", 104, 203, true);
    fire("pointerup", 104, 203, true);
    expect(log).toEqual(["tap"]);
    expect(carry.get()).toBeNull();
  });
  it("of a part that was only held opens it too, and nothing moved meanwhile", () => {
    press("b", 850, 150);
    wait(HOLD_MS + 200);
    expect(carry.get()).toMatchObject({ part: "b", index: 1, bin: false });
    fire("pointerup", 850, 150, true);
    expect(log).toEqual(["tap"]);
  });
  it("anywhere over the widget's side drops it at the place that opened", () => {
    press(null, 100, 200);
    wait(HOLD_MS);
    fire("pointermove", 830, 400, true);
    wait(100);
    expect(carry.get()).toMatchObject({ index: 1 });
    fire("pointerup", 830, 400, true);
    expect(log).toEqual(["drop thing 1"]);
  });
  it("faster than a place settles still counts where the hand is", () => {
    press(null, 100, 200, false);
    fire("pointermove", 110, 200, false);
    fire("pointerup", 1200, 600, false);
    expect(log).toEqual(["drop thing 3"]);
  });
  it("beside everything changes nothing", () => {
    press("a", 750, 150);
    wait(HOLD_MS);
    fire("pointermove", 300, 200, true);
    wait(100);
    expect(carry.get()).toMatchObject({ index: null, bin: false });
    fire("pointerup", 300, 200, true);
    expect(log).toEqual([]);
  });
});

describe("the bin", () => {
  it("removes a part, and only a part", () => {
    press("a", 750, 150);
    wait(HOLD_MS);
    fire("pointermove", 300, 660, true);
    wait(100);
    expect(carry.get()?.bin).toBe(true);
    fire("pointerup", 300, 660, true);
    press(null, 100, 200);
    wait(HOLD_MS);
    fire("pointermove", 300, 660, true);
    wait(100);
    fire("pointerup", 300, 660, true);
    expect(log).toEqual(["remove a"]);
  });
});

it("a part counts its new place without itself", () => {
  press("a", 750, 150, false);
  fire("pointermove", 1010, 150, false);
  wait(100);
  expect(carry.get()?.index).toBe(2);
  fire("pointerup", 1010, 150, false);
  expect(log).toEqual(["drop a 2"]);
});
it("Escape puts everything back", () => {
  press("a", 750, 150, false);
  fire("pointermove", 1010, 150, false);
  wait(100);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  fire("pointerup", 1010, 150, false);
  expect(log).toEqual([]);
  expect(carry.get()).toBeNull();
});
