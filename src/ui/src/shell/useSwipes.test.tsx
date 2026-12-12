// Touch gestures (shell/useSwipes.ts): where an edge swipe starts and what it opens, when a sideways move is a page
// swipe, and the hooks that keep the start point and swallow the tap after a swipe. Coordinates are invented.
import type { MouseEvent, TouchEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { edgeStart, edgeTarget, swipeDirection, useEdgeSwipe, usePageSwipe } from "./useSwipes";

const touchAt = (x: number, y: number, target: EventTarget = document.body, fingers = 1) =>
  ({ touches: Array.from({ length: fingers }, () => ({ clientX: x, clientY: y })), changedTouches: [{ clientX: x, clientY: y }], target }) as unknown as TouchEvent;
const click = () => { const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() }; return event as typeof event & MouseEvent; };
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("edge swipes", () => {
  it("start only at the top edge or on the dock", () => {
    expect(edgeStart(56, 800)).toEqual({ from: "top", y: 56 });
    expect(edgeStart(57, 800)).toBeNull();
    expect(edgeStart(689, 800)).toBeNull();
    expect(edgeStart(690, 800)).toEqual({ from: "bottom", y: 690 });
  });

  it("open the notifications downwards and the views upwards after 60 pixels", () => {
    expect(edgeTarget({ from: "top", y: 10 }, 70)).toBeNull();
    expect(edgeTarget({ from: "top", y: 10 }, 71)).toBe("notifications");
    expect(edgeTarget({ from: "bottom", y: 750 }, 690)).toBeNull();
    expect(edgeTarget({ from: "bottom", y: 750 }, 689)).toBe("views");
    expect(edgeTarget({ from: "top", y: 10 }, 0)).toBeNull();
  });
});

describe("swipeDirection", () => {
  it("needs 80 pixels sideways and clearly more sideways than up or down", () => {
    expect(swipeDirection(-79, 0)).toBe(0);
    expect(swipeDirection(-80, 0)).toBe(1);
    expect(swipeDirection(120, 0)).toBe(-1);
    expect(swipeDirection(100, 61)).toBe(0);
    expect(swipeDirection(100, 60)).toBe(-1);
  });
});

describe("useEdgeSwipe", () => {
  let swipe: ReturnType<typeof useEdgeSwipe>;
  function Probe({ blocked, onOpen }: { blocked: boolean; onOpen: (panel: "notifications" | "views") => void }) { swipe = useEdgeSwipe(blocked, onOpen); return null; }

  it("opens what the swipe asks for, but not while blocked or with two fingers", async () => {
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    const onOpen = vi.fn();
    await render(<Probe blocked={false} onOpen={onOpen} />);
    swipe.onTouchStart(touchAt(100, 20)); swipe.onTouchEnd(touchAt(100, 200));
    swipe.onTouchStart(touchAt(100, 760)); swipe.onTouchEnd(touchAt(100, 500));
    swipe.onTouchStart(touchAt(100, 20, document.body, 2)); swipe.onTouchEnd(touchAt(100, 200));
    // An end without a start does nothing.
    swipe.onTouchEnd(touchAt(100, 200));
    expect(onOpen.mock.calls).toEqual([["notifications"], ["views"]]);
    await render(<Probe blocked onOpen={onOpen} />);
    swipe.onTouchStart(touchAt(100, 20)); swipe.onTouchEnd(touchAt(100, 200));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe("usePageSwipe", () => {
  let swipe: ReturnType<typeof usePageSwipe>;
  function Probe({ enabled, onSwipe }: { enabled: boolean; onSwipe: (direction: 1 | -1) => void }) { swipe = usePageSwipe(enabled, onSwipe); return null; }

  it("changes the page and swallows the tap that follows within 450 ms", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    const onSwipe = vi.fn();
    await render(<Probe enabled onSwipe={onSwipe} />);
    swipe.onTouchStart(touchAt(400, 300)); swipe.onTouchEnd(touchAt(250, 310));
    expect(onSwipe).toHaveBeenCalledWith(1);
    const swallowed = click();
    swipe.onClickCapture(swallowed);
    expect(swallowed.preventDefault).toHaveBeenCalled();
    expect(swallowed.stopPropagation).toHaveBeenCalled();
    // Only that one tap.
    const next = click();
    swipe.onClickCapture(next);
    expect(next.preventDefault).not.toHaveBeenCalled();
  });

  it("leaves taps alone when the move was no swipe, and later taps after a swipe", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });
    const onSwipe = vi.fn();
    await render(<Probe enabled onSwipe={onSwipe} />);
    swipe.onTouchStart(touchAt(400, 300)); swipe.onTouchEnd(touchAt(380, 300));
    swipe.onTouchStart(touchAt(100, 300)); swipe.onTouchEnd(touchAt(300, 300));
    expect(onSwipe.mock.calls).toEqual([[-1]]);
    vi.setSystemTime(1_000_450);
    const late = click();
    swipe.onClickCapture(late);
    expect(late.preventDefault).not.toHaveBeenCalled();
  });

  it("ignores swipes while switched off, with two fingers and on controls that move sideways", async () => {
    const onSwipe = vi.fn();
    await render(<Probe enabled={false} onSwipe={onSwipe} />);
    swipe.onTouchStart(touchAt(400, 300)); swipe.onTouchEnd(touchAt(200, 300));
    await render(<Probe enabled onSwipe={onSwipe} />);
    swipe.onTouchStart(touchAt(400, 300, document.body, 2)); swipe.onTouchEnd(touchAt(200, 300));
    const slider = document.createElement("div");
    slider.setAttribute("role", "slider");
    const thumb = slider.appendChild(document.createElement("span"));
    swipe.onTouchStart(touchAt(400, 300, thumb)); swipe.onTouchEnd(touchAt(200, 300));
    expect(onSwipe).not.toHaveBeenCalled();
  });
});
