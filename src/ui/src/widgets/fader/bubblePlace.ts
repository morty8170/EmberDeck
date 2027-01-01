// Where the bubble with the number stands while a level is set (Bubble.tsx): above the finger, never under it and never cut
// at the screen's edge. At the top, where there is no room above, it stands beside the finger. Pure: no React, no page.

/** In px of the page. */
export interface Box { left: number; top: number; right: number; bottom: number }
export type Side = "above" | "right" | "left";
/** The bubble's upper left corner, the side of the finger it stands on, and how far its tail is from its middle (sideways above
 * the finger, up and down beside it). */
export interface BubblePlace { x: number; y: number; side: Side; tail: number }

/** From the screen's edge, and from what it points at; how near to a corner its tail may come. */
const EDGE = 8, GAP = 10, CORNER = 20;
/** Once beside the finger, it goes back above it only with this much room to spare: a finger that rests there trembles. */
const TREMBLE = 14;
/** What a fingertip hides around the point it reports. */
export const fingerBox = (x: number, y: number): Box => ({ left: x - 33, top: y - 30, right: x + 33, bottom: y + 30 });

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));

/** `free`: what it must not cover (the fingertip, or without one the fader itself); `x`: where it points at from above;
 * `before`: the side it is on already. */
export function bubblePlace({ free, x = (free.left + free.right) / 2, size, view, before }: { free: Box; x?: number; size: { width: number; height: number }; view: Box; before?: Side }): BubblePlace {
  const { width, height } = size, above = free.top - GAP - height, spare = above - view.top - EDGE;
  if (spare >= (before === undefined || before === "above" ? 0 : TREMBLE)) {
    const left = between(view.left + EDGE, x - width / 2, view.right - EDGE - width), most = Math.max(0, width / 2 - CORNER);
    return { x: left, y: Math.min(above, view.bottom - EDGE - height), side: "above", tail: between(-most, x - left - width / 2, most) };
  }
  const right = view.right - EDGE - free.right - GAP - width, other = free.left - GAP - width - view.left - EDGE;
  const side = right >= 0 || right >= other ? "right" : "left", middle = (free.top + free.bottom) / 2, most = Math.max(0, height / 2 - CORNER);
  const top = between(view.top + EDGE, middle - height / 2, view.bottom - EDGE - height);
  return { x: between(view.left + EDGE, side === "right" ? free.right + GAP : free.left - GAP - width, view.right - EDGE - width), y: top, side, tail: between(-most, middle - top - height / 2, most) };
}