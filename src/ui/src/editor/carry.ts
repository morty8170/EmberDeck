// One thing in the hand of an editor: from the shelf into the widget, inside the widget from place to place, or onto the bin
// at the lower edge of the left side, the only place that removes something.
//
// - Letting go without having moved is always a tap, however long the press was: fingers are slow (`tap`).
// - Over the widget anywhere is enough; the place opens where it will land. It counts once the hand stayed there for a
//   moment, measured from the boxes before the drag, so what makes room never flickers.
// - The picture in the hand is moved directly, once per frame; React only hears when the place is another one.
import type { ReactNode } from "react";
import { followHand, pressHand, TOUCH_SLOP, type Point } from "./hand";
import { indexAt, inOneRow, type Box } from "./places";

const MOUSE_SLOP = 5, SETTLE_MS = 55, LAND_MS = 170;
/** A finger would cover it: it is held a little above. */
const FINGER_LIFT = 26;

export interface Load<T> {
  what: T;
  /** The part of the widget it is, null: something from the shelf. */
  part: string | null;
  /** What shows in the hand. */
  picture: ReactNode;
}
export interface Carried<T> extends Load<T> {
  /** Its place in the widget as it would be now; null: not over it. */
  index: number | null;
  bin: boolean;
}
export interface CarryPorts<T> {
  layer(): HTMLElement | null;
  ghost(): HTMLElement | null;
  /** The side with the widget, and the field that removes. */
  bench(): DOMRect | null;
  bin(): DOMRect | null;
  /** The parts in the window, in their order. */
  boxes(): Box[];
  drop(load: Load<T>, index: number): void;
  remove(load: Load<T>): void;
  /** Where it lies once it is dropped (for the way there). */
  landing(load: Load<T>): DOMRect | null;
  reduced(): boolean;
}
export type Carrying<T> = ReturnType<typeof createCarry<T>>;

const inside = (r: DOMRect | null, { x, y }: Point) => !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export function createCarry<T>(ports: () => CarryPorts<T>) {
  let carried: Carried<T> | null = null, waiting: (() => void) | null = null, end: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const put = (next: Carried<T> | null) => { carried = next; for (const listener of [...listeners]) listener(); };

  const begin = (pointer: number, load: Load<T>, from: Point, start: Point, touch: boolean, tap: () => void) => {
    const { layer, boxes } = ports(), all = boxes(), others = all.filter((box) => box.id !== load.part), own = load.part === null ? null : all.findIndex((box) => box.id === load.part), row = load.part === null ? undefined : inOneRow(all);
    let hand = start, moved = Math.hypot(start.x - from.x, start.y - from.y) > TOUCH_SLOP, frame = 0, next: { key: string; since: number } | null = null;
    const draw = () => {
      const ghost = ports().ghost();
      if (ghost) ghost.style.transform = `translate3d(${hand.x}px, ${hand.y - (touch ? FINGER_LIFT : 0)}px, 0) translate(-50%, -50%)`;
    };
    const aim = (): Pick<Carried<T>, "index" | "bin"> => {
      // Not moved yet: nothing makes room for it.
      if (!moved) return { index: own, bin: false };
      const { bench, bin } = ports();
      if (load.part !== null && inside(bin(), hand)) return { index: null, bin: true };
      return { index: inside(bench(), hand) ? indexAt(others, hand, row) : null, bin: false };
    };
    const step = () => {
      if (!carried) return;
      const spot = aim(), key = `${spot.index} ${spot.bin}`;
      draw();
      if (key === `${carried.index} ${carried.bin}`) next = null;
      else {
        const now = performance.now();
        if (next?.key !== key) next = { key, since: now };
        if (spot.index === null || carried.index === null || now - next.since >= SETTLE_MS) { next = null; put({ ...carried, ...spot }); }
      }
      frame = requestAnimationFrame(step);
    };
    const over = () => { cancelAnimationFrame(frame); stop(); end = null; };
    const stop = followHand(pointer, layer(), {
      move: (to) => { hand = to; moved ||= Math.hypot(to.x - from.x, to.y - from.y) > TOUCH_SLOP; },
      cancel: () => { over(); put(null); },
      up: () => {
        // The newest place counts, also when the hand was faster than it settles.
        const spot = aim(), ghost = ports().ghost();
        over();
        if (!moved) { put(null); tap(); return; }
        if (spot.bin) ports().remove(load); else if (spot.index !== null) ports().drop(load, spot.index);
        const to = spot.index !== null && ghost?.animate && !ports().reduced() ? ports().landing(load) : null;
        // The part itself is there already; what was in the hand goes to it and fades. The next press never waits for that.
        if (to && ghost) {
          const copy = ghost.cloneNode(true) as HTMLElement, y = hand.y - (touch ? FINGER_LIFT : 0);
          ghost.after(copy);
          const way = copy.animate([{ transform: `translate3d(${hand.x}px, ${y}px, 0) translate(-50%, -50%)`, opacity: 1 }, { transform: `translate3d(${to.left + to.width / 2}px, ${to.top + to.height / 2}px, 0) translate(-50%, -50%) scale(.7)`, opacity: 0 }],
            { duration: LAND_MS, easing: "cubic-bezier(.23,1,.32,1)", fill: "forwards" });
          way.onfinish = way.oncancel = () => copy.remove();
          window.setTimeout(() => copy.remove(), 3 * LAND_MS);
        }
        put(null);
      },
    });
    end = () => { over(); put(null); };
    put({ ...load, ...aim() });
    draw();
    if (touch) navigator.vibrate?.(8);
    frame = requestAnimationFrame(step);
  };

  return {
    get: () => carried,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** pointerdown on something that can be taken. `across`: it stands in a list that scrolls up and down. */
    press: (event: PointerEvent, source: HTMLElement | null, load: () => Load<T> | null, tap: () => void, across = false) => {
      if (carried) return;
      waiting?.();
      waiting = pressHand(event, source, { slop: MOUSE_SLOP, hold: true, across, over: () => { waiting = null; }, start: (at, touch, from) => { const what = load(); if (what) begin(event.pointerId, what, from, at, touch, tap); } });
    },
    /** A press may still become a gesture, or one runs: the system opens no menu. */
    busy: () => !!waiting || !!carried,
    /** Back where it came from; true when something was in the hand. */
    cancel: () => { waiting?.(); const held = !!end; end?.(); return held; },
  };
}
