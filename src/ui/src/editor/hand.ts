// From a press to a gesture, and what a gesture hears while it runs. Used by the window "Handy & Tablet"
// (devices/studio/drag.ts) and by the editors (carry.ts), each with places and rules of its own.
//
// - Mouse and pen take something up after a few px, a finger after a rest of 250 ms; less than that stays a click.
// - A gesture hears its own pointer only. Escape, a cancelled touch and a hidden window end it without a change.
import { confirmArmMs } from "../twoStep";

export const HOLD_MS = 250;
/** So far a resting finger may slip; also what still counts as "not moved" when it lets go. */
export const TOUCH_SLOP = 9;
export interface Point { x: number; y: number }

export interface PressOptions {
  /** px a mouse or pen (without `hold` also a finger) moves until it is a gesture. */
  slop: number;
  /** A finger has to rest first; moving away before that ends it (it scrolls). */
  hold: boolean;
  /** In a list that scrolls up and down: a finger that moves sideways means the tile, not the list, and takes it at once. */
  across?: boolean;
  start(at: Point, touch: boolean, from: Point): void;
  /** The press is over, as a gesture or not. */
  over?(): void;
}
/** Waits until a press is a gesture; gives back what ends the waiting. `source` carries data-st-hold while a finger rests. */
export function pressHand(event: PointerEvent, source: HTMLElement | null, { slop, hold, across, start, over }: PressOptions): () => void {
  if (event.button !== 0 || !event.isPrimary) return () => undefined;
  const id = event.pointerId, touch = event.pointerType === "touch", rests = hold && touch, from = { x: event.clientX, y: event.clientY };
  let at = from, timer = 0;
  const stop = () => {
    window.clearTimeout(timer);
    if (source) delete source.dataset.stHold;
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", end, true);
    window.removeEventListener("pointercancel", end, true);
    over?.();
  };
  const go = () => { stop(); start(at, touch, from); };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    at = { x: e.clientX, y: e.clientY };
    const dx = Math.abs(at.x - from.x), dy = Math.abs(at.y - from.y);
    if (Math.hypot(dx, dy) > (rests ? TOUCH_SLOP : slop)) (rests && !(across && dx > 1.6 * dy) ? stop : go)();
  };
  const end = (e: PointerEvent) => { if (e.pointerId === id) stop(); };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", end, true);
  window.addEventListener("pointercancel", end, true);
  if (rests) { if (source) source.dataset.stHold = ""; timer = window.setTimeout(go, HOLD_MS); }
  return stop;
}

/** Where the page was pressed last, until that press has closed or opened something. */
let pressed: (Point & { at: number }) | null = null;
if (typeof window !== "undefined") window.addEventListener("pointerdown", (event) => { if (event.isTrusted) pressed = { x: event.clientX, y: event.clientY, at: performance.now() }; }, { capture: true, passive: true });
/** A second tap right after the one that closed something must not hit what lies below: presses near that place do nothing for a
 * moment. One that began in it is taken to its end. `free`: what may be pressed all the same (it was opened again). */
export function quietAt(place: Point, free = "", ms = 650) {
  pressed = null;
  const until = performance.now() + ms, near = (event: MouseEvent) => Math.hypot(event.clientX - place.x, event.clientY - place.y) < 60, over = new AbortController();
  let held = false;
  const take = (event: MouseEvent) => {
    if (event.type === "pointerdown" ? performance.now() < until && near(event) && !(free && event.target instanceof Element && event.target.closest(free)) : held) { event.preventDefault(); event.stopImmediatePropagation(); if (event.type === "pointerdown") held = true; }
    if (event.type === "click" && held) held = false;
    if (performance.now() >= until && !held) over.abort();
  };
  // The click of the tap that closed it is on its way already: only what begins from now on counts.
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "contextmenu"] as const) window.addEventListener(type, take, { capture: true, signal: over.signal });
  window.setTimeout(() => { if (!held) over.abort(); else window.setTimeout(() => over.abort(), 1000); }, ms);
}
/** The other way round, for something that has just opened below the finger: the second tap of a double tap on what opened it
 * presses nothing in it (as a tap beside a new dialog closes nothing, dialogs/Dialog.tsx). */
export function quietStart() { if (pressed && performance.now() - pressed.at < 1500) quietAt(pressed, "", confirmArmMs); }

/** Once something is in the hand (`busy`), a finger no longer scrolls the list it came from: else the browser takes the movement
 * and ends the gesture. The handler has to be there before the touch begins, on something around the list; until the hold is over
 * the list scrolls as usual. Gives back the end of it. */
export function keepStill(around: HTMLElement, busy: () => boolean): () => void {
  const touch = (event: TouchEvent) => { if (busy() && event.cancelable) event.preventDefault(); };
  around.addEventListener("touchmove", touch, { passive: false });
  return () => around.removeEventListener("touchmove", touch);
}

/** What every gesture hears: its pointer, Escape, a window out of sight. `layer` holds the pointer, so what was pressed may be
 * drawn anew or go meanwhile. Gives back the end of it. */
export function followHand(pointer: number, layer: HTMLElement | null | undefined, on: { move(at: Point): void; up(): void; cancel(): void }): () => void {
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    const last = event.getCoalescedEvents?.().at(-1) ?? event;
    on.move({ x: last.clientX || event.clientX, y: last.clientY || event.clientY });
  };
  const up = (event: PointerEvent) => { if (event.pointerId === pointer) { on.move({ x: event.clientX, y: event.clientY }); on.up(); } };
  const cancel = (event: PointerEvent) => { if (event.pointerId === pointer) on.cancel(); };
  const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); on.cancel(); } };
  const hidden = () => { if (document.hidden) on.cancel(); };
  let over = false;
  // The click that ends a gesture belongs to nothing. It comes right after the button goes up, which may be long after the
  // gesture's end (Escape); the next press has a click of its own.
  const click = new AbortController(), guard = { capture: true, signal: click.signal };
  const released = (event: PointerEvent) => { if (event.pointerId === pointer) window.setTimeout(() => click.abort(), 30); };
  try { layer?.setPointerCapture(pointer); } catch { /* the pointer is gone already */ }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
  window.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); }, guard);
  window.addEventListener("pointerup", released, guard);
  window.addEventListener("pointercancel", released, guard);
  window.addEventListener("pointerdown", () => { if (over) click.abort(); }, guard);
  document.addEventListener("visibilitychange", hidden);
  return () => {
    if (over) return;
    over = true;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    document.removeEventListener("visibilitychange", hidden);
    try { layer?.releasePointerCapture(pointer); } catch { /* released */ }
  };
}
