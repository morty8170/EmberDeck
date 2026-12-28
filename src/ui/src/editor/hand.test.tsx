// From a press to a tap or a drag (hand.ts), with pointer events as the browser sends them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followHand, HOLD_MS, pressHand, quietAt, type PressOptions } from "./hand";

const events: string[] = [];
let tile: HTMLButtonElement;
const fire = (type: string, x: number, y: number, over: Partial<PointerEventInit> = {}, on: EventTarget = window) =>
  on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: "touch", clientX: x, clientY: y, ...over }));
/** The click a browser sends after the button or finger goes up. */
const click = () => tile.click();
const options = (over: Partial<PressOptions> = {}): PressOptions => ({ slop: 5, hold: true, start: () => events.push("start"), ...over });
const down = (over: Partial<PressOptions> = {}, init: Partial<PointerEventInit> = {}) => {
  const event = new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, isPrimary: true, button: 0, pointerType: "touch", clientX: 100, clientY: 100, ...init });
  return pressHand(event, tile, options(over));
};

beforeEach(() => {
  vi.useFakeTimers();
  events.length = 0;
  tile = document.createElement("button");
  tile.addEventListener("click", () => events.push("click"));
  document.body.replaceChildren(tile);
});
afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); });

describe("a press", () => {
  it("with a finger takes something up only after a rest; moving away before is a scroll", () => {
    down();
    fire("pointermove", 100, 130);
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(events).toEqual([]);
    down();
    vi.advanceTimersByTime(HOLD_MS);
    expect(events).toEqual(["start"]);
  });
  it("with a mouse takes something up after a few px, and stays a click before", () => {
    down({}, { pointerType: "mouse" });
    fire("pointermove", 103, 100, { pointerType: "mouse" });
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(events).toEqual([]);
    fire("pointermove", 107, 100, { pointerType: "mouse" });
    expect(events).toEqual(["start"]);
  });
  it("in a list that scrolls up and down, a finger that moves sideways takes the tile at once", () => {
    down({ across: true });
    fire("pointermove", 112, 103);
    expect(events).toEqual(["start"]);
    events.length = 0;
    down({ across: true });
    fire("pointermove", 103, 112);
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(events).toEqual([]);
  });
  it("of a second finger or another button counts for nothing", () => {
    down({}, { isPrimary: false });
    down({}, { button: 2, pointerType: "mouse" });
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(events).toEqual([]);
  });
});

describe("a gesture", () => {
  const follow = () => followHand(1, null, { move: ({ x, y }) => events.push(`move ${x},${y}`), up: () => events.push("up"), cancel: () => events.push("cancel") });
  it("follows its own finger only, and swallows the click that ends it", () => {
    const stop = follow();
    fire("pointermove", 10, 20, { pointerId: 2 });
    fire("pointermove", 11, 21);
    fire("pointerup", 12, 22);
    stop();
    click();
    expect(events).toEqual(["move 11,21", "move 12,22", "up"]);
    vi.advanceTimersByTime(40);
    click();
    expect(events.at(-1)).toBe("click");
  });
  it("ends without a change on Escape and when Windows takes the touch away", () => {
    follow();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(events).toEqual(["cancel"]);
    events.length = 0;
    follow();
    fire("pointercancel", 0, 0);
    expect(events).toContain("cancel");
  });
});

describe("a second tap right after the one that closed something", () => {
  /** A whole tap as the browser sends it. */
  const tap = (x: number, y: number) => { fire("pointerdown", x, y, {}, tile); fire("pointerup", x, y, {}, tile); tile.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 })); };
  const pressed: string[] = [], clicks = () => events.filter((event) => event === "click").length;
  beforeEach(() => { pressed.length = 0; tile.addEventListener("pointerdown", () => pressed.push("down")); });
  it("does nothing at that place for a moment, also when it comes late in it", () => {
    quietAt({ x: 100, y: 100 });
    for (const wait of [0, 150, 380]) { vi.advanceTimersByTime(wait); tap(104, 97); }
    expect([clicks(), pressed]).toEqual([0, []]);
    vi.advanceTimersByTime(700);
    tap(104, 97);
    expect([clicks(), pressed]).toEqual([1, ["down"]]);
  });
  it("counts everywhere else, and at once", () => {
    quietAt({ x: 100, y: 100 });
    tap(400, 300);
    expect([clicks(), pressed]).toEqual([1, ["down"]]);
  });
  it("a finger still down when the moment ends presses nothing either", () => {
    quietAt({ x: 100, y: 100 });
    vi.advanceTimersByTime(600);
    fire("pointerdown", 100, 100, {}, tile);
    vi.advanceTimersByTime(300);
    fire("pointerup", 100, 100, {}, tile);
    click();
    expect([clicks(), pressed]).toEqual([0, []]);
  });
});
