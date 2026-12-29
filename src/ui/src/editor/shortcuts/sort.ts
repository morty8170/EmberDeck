// Sorting a list of cards by its grips: the card follows the hand, the others make room, and it counts once it is let go. A finger
// takes a grip at once, because a grip does nothing else.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { followHand, pressHand } from "../hand";

export interface Held { from: number; to: number; by: number }
/** Where a card that was moved `by` px lies among the others (their middles, in the order before). */
export function placeOf(middles: readonly number[], from: number, by: number): number {
  const at = middles[from]! + by;
  return middles.filter((middle, i) => i !== from && (i < from ? middle < at : middle <= at)).length;
}
/** How the card at `index` lies while one is held; `step`: height of the held card and the gap. */
export function shiftOf({ from, to, by }: Held, index: number, step: number): number {
  if (index === from) return by;
  return index > from && index <= to ? -step : index < from && index >= to ? step : 0;
}

export function useSort(list: RefObject<HTMLElement | null>, selector: string, onMove: (from: number, to: number) => void) {
  const [held, setHeld] = useState<Held | null>(null), step = useRef(0), end = useRef<(() => void) | null>(null), move = useRef(onMove);
  useEffect(() => { move.current = onMove; });
  useEffect(() => () => end.current?.(), []);
  const lift = (event: PointerEvent, from: number) => {
    end.current?.();
    const waits = pressHand(event, null, { slop: 4, hold: false, start: (_at, _touch, start) => {
      const boxes = [...list.current?.querySelectorAll<HTMLElement>(selector) ?? []].map((card) => card.getBoundingClientRect()), own = boxes[from], scroll = list.current?.closest<HTMLElement>(".we-body"), top = scroll?.scrollTop ?? 0;
      if (!own) return;
      const middles = boxes.map((box) => box.top + box.height / 2), gap = boxes.length > 1 ? Math.max(0, boxes[1]!.top - boxes[0]!.bottom) : 0;
      let now: Held = { from, to: from, by: 0 };
      step.current = own.height + gap;
      const stop = followHand(event.pointerId, list.current, {
        move: (at) => {
          // At its ends the list goes on by itself.
          if (scroll) { const { top: above, bottom } = scroll.getBoundingClientRect(); if (at.y < above + 30) scroll.scrollTop -= 8; else if (at.y > bottom - 40) scroll.scrollTop += 8; }
          const by = at.y - start.y + (scroll ? scroll.scrollTop - top : 0);
          now = { from, by, to: placeOf(middles, from, by) };
          setHeld(now);
        },
        up: () => { over(); if (now.to !== from) move.current(from, now.to); },
        cancel: () => over(),
      });
      const over = () => { stop(); end.current = null; setHeld(null); };
      end.current = over;
    } });
    end.current = () => { waits(); end.current = null; };
  };
  const styleOf = (index: number): CSSProperties | undefined => (held ? { transform: `translateY(${shiftOf(held, index, step.current)}px)`, ...(index === held.from ? { position: "relative", zIndex: 1 } : { transition: "transform 150ms cubic-bezier(.23,1,.32,1)" }) } : undefined);
  return { held, lift, styleOf };
}
