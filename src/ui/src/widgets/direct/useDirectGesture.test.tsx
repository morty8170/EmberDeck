// useDirectGesture (lane L9a): tap, long press, drag along one axis and swipe sideways with Pointer Events, the same on
// a finger, a pen and a mouse; the tap comes from the element's click (so keyboard and screen readers work and no ghost
// click follows), every other gesture swallows the click after it, and each gesture has its accessible way (a real
// button, a real slider with arrow keys, the context-menu key for the long press). Page swipes leave sideways controls
// alone.
import { act, useState } from "react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, getByRole, render } from "../../test/dom";
import { usePageSwipe } from "../../shell/useSwipes";
import { WidgetSheet } from "../sheet/WidgetSheet";
import { LONG_PRESS_MS, SWIPE_MIN, TAP_SLOP, useDirectGesture, type DirectGestureOptions } from "./useDirectGesture";

const makeSpies = () => ({ onTap: vi.fn<() => void>(), onLongPress: vi.fn<() => void>(), onSwipe: vi.fn<(step: 1 | -1) => void>(),
  onChange: vi.fn<(value: number) => void>(), onCommit: vi.fn<(value: number) => void>() });
type Spies = ReturnType<typeof makeSpies>;
let spies: Spies;

/** A tile with the gesture: tap/long press/swipe on a real button, or a vertical (or horizontal) value as a slider whose
 * committed value comes back as a widget's state would (after the spies saw it). */
function Tile({ options, as = "button" }: { options: (s: Spies, value: number) => DirectGestureOptions; as?: "button" | "slider" }) {
  const [value, setValue] = useState(40);
  const given = options(spies, value);
  const g = useDirectGesture(given.drag ? { ...given, drag: { ...given.drag, onCommit: (v) => { given.drag!.onCommit?.(v); setValue(v); } } } : given);
  if (as === "slider") return <div className="tile" {...g.surface} {...g.slider} data-dragging={g.dragging || undefined} data-shown={g.dragValue ?? value}>
    <span className="fill">{value}</span></div>;
  return <button className="tile" {...g.surface} {...g.button}>Avatar</button>;
}

const tile = () => document.querySelector<HTMLElement>(".tile")!;
const pointer = (type: string, x: number, y: number, over: Partial<PointerEventInit> = {}) =>
  act(async () => { tile().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, isPrimary: true, pointerType: "touch", button: 0, ...over })); });
/** A click as a pointer makes it (detail 1); a keyboard or screen reader activation has detail 0. */
const pointerClick = () => act(async () => { tile().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
const keyClick = () => act(async () => { tile().click(); });
const tap = async (x = 50, y = 50, over: Partial<PointerEventInit> = {}) => { await pointer("pointerdown", x, y, over); await pointer("pointerup", x, y, over); await pointerClick(); };
const sized = (width: number, height: number) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width, height, right: width, bottom: height, toJSON: () => ({}) } as DOMRect);

beforeEach(() => {
  spies = makeSpies();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("whose value a drag sets", () => {
  /** A tile whose place another one takes: 40 is the first one's value, 10 the second one's. */
  const of = (of: string) => (s: Spies): DirectGestureOptions => ({ drag: { of, axis: "y", value: of === "a" ? 40 : 10, min: 0, max: 100, label: "Lautstärke", onChange: s.onChange, onCommit: s.onCommit } });
  const move = (type: string, y: number, over: Partial<PointerEventInit> = {}) => pointer(type, 50, y, over);

  it("is the one it began on, however it ends: nothing of it goes to another one", async () => {
    for (const end of ["pointerup", "pointercancel", "gone", "turned"]) {
      sized(100, 200);
      await render(<Tile as="slider" options={of("a")} />);
      await move("pointerdown", 150); await move("pointermove", 110);
      expect(spies.onChange.mock.calls).toEqual([[60]]);
      await render(<Tile as="slider" options={of("b")} />);
      // A second finger or the palm comes down on it, too.
      await move("pointerdown", 100, { pointerId: 9, isPrimary: false });
      await move("pointermove", 90);
      if (end === "gone") cleanup();
      else if (end === "turned") { const width = window.innerWidth; Object.assign(window, { innerWidth: width + 400 }); await act(async () => { window.dispatchEvent(new Event("resize")); }); Object.assign(window, { innerWidth: width }); }
      else await move(end, 90);
      expect([spies.onChange.mock.calls, spies.onCommit.mock.calls], end).toEqual([[[60]], []]);
      cleanup();
      spies = makeSpies();
    }
  });

  it("goes on for the finger that began it while a mouse is pressed beside it; a lost end does not hold the next one up", async () => {
    sized(100, 200);
    await render(<Tile as="slider" options={of("a")} />);
    await move("pointerdown", 150); await move("pointermove", 110);
    await move("pointerdown", 20, { pointerId: 1, pointerType: "mouse" }); await move("pointermove", 190, { pointerId: 1, pointerType: "mouse" }); await move("pointerup", 190, { pointerId: 1, pointerType: "mouse" });
    expect([tile().dataset.shown, spies.onCommit.mock.calls]).toEqual(["60", []]);
    // The next finger, though nobody said that the last one had lifted: that one ends with what it had set.
    await move("pointerdown", 150, { pointerId: 8 });
    expect(spies.onCommit.mock.calls).toEqual([[60]]);
    await move("pointermove", 130, { pointerId: 8 }); await move("pointerup", 130, { pointerId: 8 });
    expect(spies.onCommit).toHaveBeenLastCalledWith(50);
  });
});

describe("turning the device while a value is dragged", () => {
  const options = (s: Spies, value: number): DirectGestureOptions => ({ drag: { axis: "y", value, min: 0, max: 100, label: "Lautstärke", onChange: s.onChange, onCommit: s.onCommit } });
  const widthOf = (width: number) => { Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width }); };
  const resize = () => act(async () => { window.dispatchEvent(new Event("resize")); });
  const before = window.innerWidth;
  afterEach(() => { widthOf(before); });
  /** Dragged from 40 to 60. */
  const dragged = async () => { sized(100, 200); widthOf(390); await render(<Tile as="slider" options={options} />); await pointer("pointerdown", 50, 150); await pointer("pointermove", 50, 110); expect(tile().dataset.shown).toBe("60"); };

  it("lets go: the last value counts, and the finger's place on the turned page moves nothing", async () => {
    await dragged();
    widthOf(844);
    await resize();
    expect([spies.onCommit.mock.calls, tile().dataset.dragging, tile().dataset.shown]).toEqual([[[60]], undefined, "60"]);
    await pointer("pointermove", 300, 20);
    await pointer("pointerup", 300, 20);
    expect([spies.onCommit.mock.calls.length, spies.onChange.mock.calls.length, tile().dataset.shown]).toEqual([1, 1, "60"]);
    // The next touch counts again.
    await pointer("pointerdown", 50, 150);
    await pointer("pointermove", 50, 130);
    await pointer("pointerup", 50, 130);
    expect(spies.onCommit).toHaveBeenLastCalledWith(70);
  });

  it("also when the finger's next move comes before the window says so, or its end", async () => {
    for (const next of ["pointermove", "pointerup"]) {
      await dragged();
      widthOf(844);
      await pointer(next, 300, 20);
      expect([spies.onCommit.mock.calls, tile().dataset.shown], next).toEqual([[[60]], "60"]);
      cleanup();
      spies = makeSpies();
    }
  });

  it("goes on when only the height changes (a browser's bar), and commits when the surface leaves the page under the finger", async () => {
    await dragged();
    await resize();
    await pointer("pointermove", 50, 90);
    expect([spies.onCommit.mock.calls.length, tile().dataset.shown]).toEqual([0, "70"]);
    cleanup();
    expect(spies.onCommit.mock.calls).toEqual([[70]]);
  });
});

describe("tap", () => {
  it("taps once by finger, pen or mouse, and by keyboard or screen reader through the real button", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress, label: "Mikrofon stummschalten" })} />);
    const button = getByRole("button", "Mikrofon stummschalten");
    expect(button.getAttribute("type")).toBe("button");
    await tap();
    await tap(50, 50, { pointerType: "mouse" });
    await tap(50, 50, { pointerType: "pen" });
    await keyClick();
    expect(spies.onTap).toHaveBeenCalledTimes(4);
    expect(spies.onLongPress).not.toHaveBeenCalled();
  });

  it("is no tap when the finger moved away first (the start of a scroll or a page swipe)", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress })} />);
    await pointer("pointerdown", 50, 50);
    await pointer("pointermove", 50 + TAP_SLOP + 2, 50);
    await pointer("pointerup", 50 + TAP_SLOP + 2, 50);
    await pointerClick();
    expect(spies.onTap).not.toHaveBeenCalled();
    // The next tap counts again.
    await tap();
    expect(spies.onTap).toHaveBeenCalledTimes(1);
  });

  it("is cancelled when the browser takes the touch over (pointercancel: it scrolls a sheet)", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap })} />);
    await pointer("pointerdown", 50, 50);
    await pointer("pointercancel", 50, 50);
    await pointerClick();
    expect(spies.onTap).not.toHaveBeenCalled();
  });

  it("ignores a second finger and other mouse buttons", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress, longPressMs: 300 })} />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50, { isPrimary: false, pointerId: 8 });
    await pointer("pointerdown", 50, 50, { pointerType: "mouse", button: 1 });
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(spies.onLongPress).not.toHaveBeenCalled();
  });

  it("does nothing while disabled", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress, disabled: true })} />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50);
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS + 50); });
    await keyClick();
    expect([spies.onTap.mock.calls.length, spies.onLongPress.mock.calls.length]).toEqual([0, 0]);
    expect((tile() as HTMLButtonElement).disabled).toBe(true);
  });

  it("acts once with the lamp pattern: surface on a role-less tile, the slider and the switch as siblings inside", async () => {
    function Lamp() {
      const g = useDirectGesture({ onTap: spies.onTap, onLongPress: spies.onLongPress, label: "Lampe schalten",
        drag: { axis: "y", value: 40, min: 0, max: 100, label: "Helligkeit", onChange: spies.onChange } });
      return <div className="tile" {...g.surface}>
        <div className="lamp-level" {...g.slider} />
        <button {...g.button}>An/Aus</button>
      </div>;
    }
    await render(<Lamp />);
    // Never a button inside a slider (an interactive element inside another's role); the tile itself has no role.
    expect(document.querySelector('[role="slider"] button')).toBeNull();
    expect(tile().getAttribute("role")).toBeNull();
    expect(getByRole("slider", "Helligkeit").parentElement).toBe(tile());
    const button = getByRole("button", "Lampe schalten");
    expect(button.parentElement).toBe(tile());
    // The slider's keys work on its own element inside the surface.
    await act(async () => { getByRole("slider", "Helligkeit").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true })); });
    expect(spies.onChange).toHaveBeenLastCalledWith(41);
    await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    await act(async () => { button.click(); });
    expect(spies.onTap).toHaveBeenCalledTimes(2);
    await act(async () => { button.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    expect(spies.onLongPress).toHaveBeenCalledTimes(1);
    // A tap on the tile beside the switch still taps.
    await tap();
    expect(spies.onTap).toHaveBeenCalledTimes(3);
  });

  it("keeps iOS from selecting text or showing its callout (save picture …) while holding", async () => {
    let style: Record<string, unknown> = {};
    function Probe() { style = useDirectGesture({ onLongPress: spies.onLongPress }).surface.style as Record<string, unknown>; return null; }
    await render(<Probe />);
    expect(style).toMatchObject({ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" });
  });

  it("lets the browser keep its own touch handling only for taps (no double-tap zoom delay)", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap })} />);
    expect(tile().style.touchAction).toBe("manipulation");
    expect(tile().dataset.directSideways).toBeUndefined();
  });
});

describe("one hook per surface; a surface inside another", () => {
  it("lets the inner surface take its tap, long press and hold – the outer one stays still", async () => {
    const outer = makeSpies();
    function Nested() {
      const o = useDirectGesture({ onTap: outer.onTap, onLongPress: outer.onLongPress, onSwipe: outer.onSwipe, label: "Karte" });
      const i = useDirectGesture({ onTap: spies.onTap, onLongPress: spies.onLongPress, label: "Avatar" });
      return <div className="outer" {...o.surface}><button className="tile" {...i.surface} {...i.button}>A</button></div>;
    }
    await render(<Nested />);
    vi.useFakeTimers();
    // A swipe on the outer surface first: its click guard must not swallow the inner tap that follows.
    const outerEl = document.querySelector(".outer")!;
    const at = (el: Element, type: string, x: number) => act(async () => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 50, pointerId: 9, isPrimary: true, pointerType: "touch", button: 0 })); });
    await at(outerEl, "pointerdown", 200); await at(outerEl, "pointermove", 120); await at(outerEl, "pointerup", 120);
    expect(outer.onSwipe).toHaveBeenCalledWith(1);
    await tap();
    expect([spies.onTap.mock.calls.length, outer.onTap.mock.calls.length]).toEqual([1, 0]);
    await pointer("pointerdown", 50, 50);
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS + 50); });
    await pointer("pointerup", 50, 50);
    await act(async () => { tile().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    expect([spies.onLongPress.mock.calls.length, outer.onLongPress.mock.calls.length]).toEqual([2, 0]);
  });
});

describe("a plain button inside a swipe or drag tile (the prescribed pattern for tap targets in a tile)", () => {
  it("cover in a swipeable card: a tap plays (and never also taps the card), a swipe that starts on the cover only swipes", async () => {
    const play = vi.fn();
    function Card() {
      const g = useDirectGesture({ onSwipe: spies.onSwipe, onTap: spies.onTap, label: "Karte" });
      return <div className="tile" {...g.surface}><button className="cover" onClick={play}>Cover</button></div>;
    }
    await render(<Card />);
    const cover = document.querySelector(".cover")!;
    const at = (type: string, x: number) => act(async () => { cover.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 50, pointerId: 5, isPrimary: true, pointerType: "touch", button: 0 })); });
    const clickCover = () => act(async () => { cover.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    await at("pointerdown", 100); await at("pointerup", 100); await clickCover();
    expect([play.mock.calls.length, spies.onTap.mock.calls.length]).toEqual([1, 0]);
    await at("pointerdown", 200); await at("pointermove", 150); await at("pointermove", 120); await at("pointerup", 120); await clickCover();
    expect([spies.onSwipe.mock.calls.map(([s]) => s), play.mock.calls.length]).toEqual([[1], 1]);
    // Beside the cover the card's own tap still works.
    await tap();
    expect(spies.onTap).toHaveBeenCalledTimes(1);
  });

  it("app icon in a volume tile: a drag that starts on the icon sets the volume, a tap on it mutes the app", async () => {
    sized(80, 200);
    const mute = vi.fn();
    function Volume() {
      const [value, setValue] = useState(40);
      const g = useDirectGesture({ drag: { axis: "y", value, min: 0, max: 100, label: "Lautstärke Spiel", onChange: spies.onChange, onCommit: setValue } });
      return <div className="tile" {...g.surface}><div {...g.slider} /><button className="icon" onClick={mute}>Spiel</button></div>;
    }
    await render(<Volume />);
    const icon = document.querySelector(".icon")!;
    const at = (type: string, y: number) => act(async () => { icon.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 40, clientY: y, pointerId: 6, isPrimary: true, pointerType: "touch", button: 0 })); });
    const clickIcon = () => act(async () => { icon.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); });
    await at("pointerdown", 150); await at("pointermove", 120); await at("pointermove", 100); await at("pointerup", 100); await clickIcon();
    expect([spies.onChange.mock.calls.at(-1)?.[0], mute.mock.calls.length]).toEqual([65, 0]);
    await at("pointerdown", 150); await at("pointerup", 150); await clickIcon();
    expect(mute).toHaveBeenCalledTimes(1);
  });
});

describe("a tap-only surface inside a long-press surface", () => {
  it("claims its holds: Android's hold, a right click or the menu key on it never open the outer long press", async () => {
    const outerHold = vi.fn();
    function Nested() {
      const o = useDirectGesture({ onLongPress: outerHold, label: "Karte" });
      const i = useDirectGesture({ onTap: spies.onTap, label: "Nur tippen" });
      return <div className="outer" {...o.surface}><button className="tile" {...i.surface} {...i.button}>A</button></div>;
    }
    await render(<Nested />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50);
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS * 2); });
    await pointer("pointerup", 50, 50);
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { tile().dispatchEvent(menu); });
    expect(outerHold).not.toHaveBeenCalled();
    expect(menu.defaultPrevented).toBe(true);
    // Beside the inner surface the outer long press still works.
    await act(async () => { document.querySelector(".outer")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    expect(outerHold).toHaveBeenCalledTimes(1);
  });

  it("claims them also while it is disabled (no outer long press through a greyed-out control)", async () => {
    const outerHold = vi.fn();
    function Nested() {
      const o = useDirectGesture({ onLongPress: outerHold, label: "Karte" });
      const i = useDirectGesture({ onTap: spies.onTap, label: "Gesperrt", disabled: true });
      return <div className="outer" {...o.surface}><span className="tile" {...i.surface}>A</span></div>;
    }
    await render(<Nested />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50);
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS * 2); });
    await act(async () => { tile().dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); });
    expect(outerHold).not.toHaveBeenCalled();
  });
});

describe("portals inside a surface (React passes their events up the component tree)", () => {
  /** A long-press surface whose child is drawn elsewhere in the page: a plain portal or the widget sheet. */
  function Holder({ sheet }: { sheet: boolean }) {
    const g = useDirectGesture({ onTap: spies.onTap, onLongPress: spies.onLongPress, label: "Avatar" });
    return <button className="tile" {...g.surface} {...g.button}>
      {sheet ? <WidgetSheet title="Alle" onClose={() => undefined}><button className="inside">Bea</button></WidgetSheet>
        : createPortal(<button className="inside">Bea</button>, document.body)}
    </button>;
  }
  const inside = () => document.querySelector<HTMLElement>(".inside")!;
  const at = (el: Element, type: string) => act(async () => {
    el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 3, isPrimary: true, pointerType: "touch", button: 0 })
      : new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1 }));
  });
  for (const sheet of [false, true]) {
    it(`never taps or holds the surface from inside ${sheet ? "a sheet rendered as its child" : "a portal"}`, async () => {
      await render(<Holder sheet={sheet} />);
      expect(tile().contains(inside())).toBe(false);
      vi.useFakeTimers();
      await at(inside(), "pointerdown");
      await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS * 2); });
      await at(inside(), "pointerup");
      await at(inside(), "click");
      await at(inside(), "contextmenu");
      expect([spies.onTap.mock.calls.length, spies.onLongPress.mock.calls.length]).toEqual([0, 0]);
      // The surface itself still works.
      await at(tile(), "click");
      expect(spies.onTap).toHaveBeenCalledTimes(1);
    });
  }
});

describe("long press", () => {
  it("fires once after holding still; the click at the end is no tap and the browser's menu stays shut", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress })} />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50);
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS - 10); });
    expect(spies.onLongPress).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(20); });
    expect(spies.onLongPress).toHaveBeenCalledTimes(1);
    // Android's own long press follows as a context menu: kept shut, not a second long press.
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { tile().dispatchEvent(menu); });
    expect(menu.defaultPrevented).toBe(true);
    await pointer("pointerup", 50, 50);
    await pointerClick();
    expect(spies.onLongPress).toHaveBeenCalledTimes(1);
    expect(spies.onTap).not.toHaveBeenCalled();
  });

  it("is cancelled when the mouse leaves the surface before it fired", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress })} />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50, { pointerType: "mouse" });
    // React makes its pointerleave from pointerout towards an element outside (as a browser sends both).
    await pointer("pointerout", 50, 50, { pointerType: "mouse", relatedTarget: document.body });
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS * 2); });
    expect(spies.onLongPress).not.toHaveBeenCalled();
  });

  it("is cancelled by moving the finger", async () => {
    await render(<Tile options={(s) => ({ onLongPress: s.onLongPress })} />);
    vi.useFakeTimers();
    await pointer("pointerdown", 50, 50);
    await pointer("pointermove", 50, 50 + TAP_SLOP + 1);
    await act(async () => { vi.advanceTimersByTime(LONG_PRESS_MS * 2); });
    expect(spies.onLongPress).not.toHaveBeenCalled();
  });

  it("has a way without holding: the context-menu key, Shift+F10 or a right click", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onLongPress: s.onLongPress })} />);
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    await act(async () => { tile().dispatchEvent(menu); });
    expect(spies.onLongPress).toHaveBeenCalledTimes(1);
    expect(menu.defaultPrevented).toBe(true);
    // A keyboard activation right after it still taps (it is no pointer click).
    await keyClick();
    expect(spies.onTap).toHaveBeenCalledTimes(1);
  });
});

describe("drag (a value along one axis)", () => {
  it("vertical: up raises, relative to where the finger started (like the iPhone's control centre); release commits", async () => {
    sized(80, 200);
    await render(<Tile as="slider" options={(s, value) => ({ drag: { axis: "y", value, min: 0, max: 100, label: "Helligkeit Schreibtisch", onChange: s.onChange, onCommit: s.onCommit } })} />);
    const slider = getByRole("slider", "Helligkeit Schreibtisch");
    expect([slider.getAttribute("aria-valuenow"), slider.getAttribute("aria-valuemin"), slider.getAttribute("aria-valuemax"), slider.getAttribute("aria-orientation")])
      .toEqual(["40", "0", "100", "vertical"]);
    expect(tile().style.touchAction).toBe("pan-x");
    await pointer("pointerdown", 40, 150);
    await pointer("pointermove", 40, 100);
    // 50 px of 200 = a quarter of the range.
    expect(spies.onChange).toHaveBeenLastCalledWith(65);
    expect(tile().dataset.dragging).toBe("true");
    expect(tile().dataset.shown).toBe("65");
    expect(slider.getAttribute("aria-valuenow")).toBe("65");
    await pointer("pointermove", 40, -500);
    expect(spies.onChange).toHaveBeenLastCalledWith(100);
    await pointer("pointermove", 40, 130);
    expect(spies.onChange).toHaveBeenLastCalledWith(50);
    await pointer("pointerup", 40, 130);
    await pointerClick();
    expect(spies.onCommit).toHaveBeenCalledTimes(1);
    expect(spies.onCommit).toHaveBeenCalledWith(50);
    expect(tile().dataset.dragging).toBeUndefined();
    expect(tile().dataset.shown).toBe("50");
  });

  it("sends a value only when it changes, in its steps", async () => {
    sized(200, 80);
    await render(<Tile as="slider" options={(s, value) => ({ drag: { axis: "x", value, min: 0, max: 100, step: 10, label: "Lautstärke", onChange: s.onChange, onCommit: s.onCommit } })} />);
    expect(tile().style.touchAction).toBe("pan-y");
    expect(tile().dataset.directSideways).toBe("");
    await pointer("pointerdown", 100, 40);
    await pointer("pointermove", 100 + TAP_SLOP + 1, 40);
    await pointer("pointermove", 100 + TAP_SLOP + 3, 40);
    await pointer("pointermove", 130, 40);
    expect(spies.onChange.mock.calls.map(([v]) => v)).toEqual([50, 60]);
  });

  it("leaves the gesture to the page when the other axis moves first (a page swipe over a lamp)", async () => {
    sized(80, 200);
    await render(<Tile as="slider" options={(s, value) => ({ onTap: s.onTap, drag: { axis: "y", value, min: 0, max: 100, label: "Helligkeit", onChange: s.onChange, onCommit: s.onCommit } })} />);
    await pointer("pointerdown", 40, 100);
    await pointer("pointermove", 80, 102);
    await pointer("pointermove", 80, 20);
    await pointer("pointerup", 80, 20);
    await pointerClick();
    expect([spies.onChange.mock.calls.length, spies.onCommit.mock.calls.length, spies.onTap.mock.calls.length]).toEqual([0, 0, 0]);
  });

  it("keeps dragging when it takes the touch over from a child (the child's lost capture bubbles up)", async () => {
    sized(80, 200);
    await render(<Tile as="slider" options={(s, value) => ({ drag: { axis: "y", value, min: 0, max: 100, label: "Helligkeit", onChange: s.onChange, onCommit: s.onCommit } })} />);
    await pointer("pointerdown", 40, 150);
    await pointer("pointermove", 40, 130);
    await act(async () => { tile().querySelector(".fill")!.dispatchEvent(new PointerEvent("lostpointercapture", { bubbles: true, pointerId: 7, isPrimary: true })); });
    await pointer("pointermove", 40, 100);
    expect(spies.onChange).toHaveBeenLastCalledWith(65);
    expect(spies.onCommit).not.toHaveBeenCalled();
    // The surface's own lost capture ends it like a cancel.
    await act(async () => { tile().dispatchEvent(new PointerEvent("lostpointercapture", { bubbles: true, pointerId: 7, isPrimary: true })); });
    expect(spies.onCommit).toHaveBeenCalledWith(65);
  });

  it("commits what it showed when the browser cancels the drag", async () => {
    sized(80, 200);
    await render(<Tile as="slider" options={(s, value) => ({ drag: { axis: "y", value, min: 0, max: 100, label: "Helligkeit", onChange: s.onChange, onCommit: s.onCommit } })} />);
    await pointer("pointerdown", 40, 150);
    await pointer("pointermove", 40, 110);
    await pointer("pointercancel", 40, 110);
    expect(spies.onCommit).toHaveBeenCalledWith(60);
  });

  it("is a real slider for keyboard and screen readers: arrows, page keys, Home and End", async () => {
    await render(<Tile as="slider" options={(s, value) => ({ drag: { axis: "y", value, min: 0, max: 100, step: 5, label: "Helligkeit", valueText: (v) => `${v} Prozent`,
      onChange: s.onChange, onCommit: s.onCommit } })} />);
    const slider = getByRole("slider", "Helligkeit");
    expect(slider.tabIndex).toBe(0);
    expect(slider.getAttribute("aria-valuetext")).toBe("40 Prozent");
    const press = (key: string) => act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
    await press("ArrowUp");
    expect(spies.onCommit).toHaveBeenLastCalledWith(45);
    await press("ArrowLeft");
    expect(spies.onCommit).toHaveBeenLastCalledWith(40);
    await press("PageUp");
    expect(spies.onCommit).toHaveBeenLastCalledWith(50);
    await press("End");
    expect(spies.onCommit).toHaveBeenLastCalledWith(100);
    await press("End");
    expect(spies.onCommit).toHaveBeenCalledTimes(4);
    await press("Home");
    expect(spies.onCommit).toHaveBeenLastCalledWith(0);
    expect(spies.onChange.mock.calls.map(([v]) => v)).toEqual([45, 40, 50, 100, 0]);
  });
});

describe("drag around the centre (the timer's dial)", () => {
  const dial = (value = 10) => (s: Spies, v: number) => ({ drag: { axis: "angle" as const, value: v === 40 ? value : v, min: 0, max: 120, turn: 60, label: "Minuten",
    valueText: (m: number) => `${m} Minuten`, onChange: s.onChange, onCommit: s.onCommit } });

  it("turns the value with the finger's angle around the element's centre – clockwise up, more than one turn, no jump at 12", async () => {
    sized(200, 200);
    await render(<Tile as="slider" options={dial(10)} />);
    const slider = getByRole("slider", "Minuten");
    expect(slider.getAttribute("aria-orientation")).toBeNull();
    expect(slider.getAttribute("aria-valuetext")).toBe("10 Minuten");
    expect(tile().style.touchAction).toBe("none");
    expect(tile().dataset.directSideways).toBe("");
    // From 12 o'clock clockwise round the centre (100, 100); 60 minutes per turn.
    await pointer("pointerdown", 100, 0);
    const path: [number, number, number][] = [[171, 29, 18], [200, 100, 25], [171, 171, 33], [100, 200, 40], [29, 171, 48], [0, 100, 55], [29, 29, 63], [100, 1, 70], [171, 29, 78]];
    for (const [x, y, minutes] of path) {
      await pointer("pointermove", x, y);
      expect([x, y, spies.onChange.mock.calls.at(-1)?.[0]]).toEqual([x, y, minutes]);
    }
    // Back the other way.
    await pointer("pointermove", 100, 1);
    await pointer("pointermove", 29, 29);
    expect(spies.onChange).toHaveBeenLastCalledWith(63);
    await pointer("pointerup", 29, 29);
    expect(spies.onCommit).toHaveBeenCalledWith(63);
  });

  it("stops at its ends and is a real slider for keys", async () => {
    sized(200, 200);
    await render(<Tile as="slider" options={dial(10)} />);
    await pointer("pointerdown", 100, 0);
    await pointer("pointermove", 29, 29);
    await pointer("pointermove", 0, 100);
    expect(spies.onChange).toHaveBeenLastCalledWith(0);
    await pointer("pointerup", 0, 100);
    const slider = getByRole("slider", "Minuten");
    await act(async () => { slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true })); });
    expect(spies.onCommit).toHaveBeenLastCalledWith(1);
  });
});

describe("swipe (sideways)", () => {
  it("left is the next one, right the previous one; short or steep moves are none, and none of them is a tap", async () => {
    await render(<Tile options={(s) => ({ onTap: s.onTap, onSwipe: s.onSwipe })} />);
    expect(tile().style.touchAction).toBe("pan-y");
    expect(tile().dataset.directSideways).toBe("");
    const swipe = async (dx: number, dy: number) => {
      await pointer("pointerdown", 200, 100);
      await pointer("pointermove", 200 + dx / 2, 100 + dy / 2);
      await pointer("pointermove", 200 + dx, 100 + dy);
      await pointer("pointerup", 200 + dx, 100 + dy);
      await pointerClick();
    };
    await swipe(-(SWIPE_MIN + 20), 6);
    await swipe(SWIPE_MIN + 20, -6);
    await swipe(-(SWIPE_MIN - 10), 0);
    await swipe(-(SWIPE_MIN + 20), 50);
    await swipe(10, 80);
    expect(spies.onSwipe.mock.calls.map(([step]) => step)).toEqual([1, -1]);
    expect(spies.onTap).not.toHaveBeenCalled();
  });

  it("combines with a vertical value (a cover: up/down the volume, sideways the next title); a horizontal value wins over it", async () => {
    sized(80, 200);
    await render(<Tile as="slider" options={(s, value) => ({ onSwipe: s.onSwipe, drag: { axis: "y", value, min: 0, max: 100, label: "Lautstärke", onChange: s.onChange, onCommit: s.onCommit } })} />);
    // The browser may pan neither way over it; the page swipe passes it by.
    expect(tile().style.touchAction).toBe("none");
    expect(tile().dataset.directSideways).toBe("");
    await pointer("pointerdown", 40, 100); await pointer("pointermove", -20, 104); await pointer("pointerup", -20, 104);
    expect(spies.onSwipe).toHaveBeenCalledWith(1);
    await pointer("pointerdown", 40, 150); await pointer("pointermove", 41, 100); await pointer("pointerup", 41, 100);
    expect(spies.onCommit).toHaveBeenCalledWith(65);
    cleanup();
    spies = makeSpies();
    sized(200, 80);
    await render(<Tile as="slider" options={(s, value) => ({ onSwipe: s.onSwipe, drag: { axis: "x", value, min: 0, max: 100, label: "Lautstärke", onChange: s.onChange } })} />);
    await pointer("pointerdown", 100, 40); await pointer("pointermove", 40, 42); await pointer("pointerup", 40, 42);
    expect(spies.onSwipe).not.toHaveBeenCalled();
    expect(spies.onChange).toHaveBeenCalled();
  });

  it("keeps the page from turning when the swipe starts on it (usePageSwipe passes sideways controls by)", async () => {
    const turned = vi.fn();
    function Page() {
      const swipe = usePageSwipe(true, turned);
      const g = useDirectGesture({ onSwipe: spies.onSwipe });
      return <div className="page" {...swipe}><button className="tile" {...g.surface} {...g.button}>Cover</button><p className="free">frei</p></div>;
    }
    await render(<Page />);
    const touch = (target: Element, type: string, x: number) => act(async () => {
      const t = { identifier: 1, target, clientX: x, clientY: 100 } as unknown as Touch;
      target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [t], changedTouches: [t] }));
    });
    await touch(tile(), "touchstart", 300);
    await touch(tile(), "touchend", 100);
    expect(turned).not.toHaveBeenCalled();
    const free = document.querySelector(".free")!;
    await touch(free, "touchstart", 300);
    await touch(free, "touchend", 100);
    expect(turned).toHaveBeenCalledWith(1);
  });
});
