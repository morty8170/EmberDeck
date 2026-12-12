// Touch gestures of the dashboard: swipes from the screen edges open the notifications or the views, swipes sideways
// change the page of the Start view.
import { useRef, type MouseEvent, type TouchEvent } from "react";

type Edge = { from: "top" | "bottom"; y: number };

/** Where an edge swipe starts: in the top 56 pixels or the bottom 110 (the dock); elsewhere no edge swipe. */
export function edgeStart(y: number, height: number): Edge | null {
  return y <= 56 ? { from: "top", y } : y >= height - 110 ? { from: "bottom", y } : null;
}
/** What an edge swipe opens once the finger has moved 60 pixels away from its edge. */
export function edgeTarget(start: Edge, endY: number): "notifications" | "views" | null {
  const dy = endY - start.y;
  if (start.from === "top" && dy > 60) return "notifications";
  if (start.from === "bottom" && dy < -60) return "views";
  return null;
}
/** A page swipe: at least 80 pixels sideways and clearly more sideways than up or down. 1 = next page, -1 = previous,
 * 0 = no swipe. */
export function swipeDirection(dx: number, dy: number): 1 | -1 | 0 {
  if (Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * .6) return 0;
  return dx < 0 ? 1 : -1;
}

/** Edge gestures for the app root: down from the top edge opens the notifications, up from the dock opens the views.
 * On the root element, because a swipe from the very edge starts in the app's outer padding, outside the workspace
 * (Windows hands edge swipes to the full-screen window, see EdgeGestures in the host). Not while `blocked` (editing,
 * a dialog open) and not with more than one finger. */
export function useEdgeSwipe(blocked: boolean, onOpen: (panel: "notifications" | "views") => void) {
  const edge = useRef<Edge | null>(null);
  return {
    onTouchStart: (event: TouchEvent) => {
      edge.current = blocked || event.touches.length > 1 ? null : edgeStart(event.touches[0].clientY, window.innerHeight);
    },
    onTouchEnd: (event: TouchEvent) => {
      const start = edge.current; edge.current = null;
      if (!start) return;
      const target = edgeTarget(start, event.changedTouches[0].clientY);
      if (target) onOpen(target);
    },
  };
}

/** Controls that move sideways themselves keep their swipes. */
const sideways = "input,select,textarea,[role=slider],.np-track,.ui-resizable-handle,.gaming-library-list,.np-strip-list,.scroll-x";

/** Swipes left and right between pages (only while `enabled`). A swipe may start on a widget (most of a widget is
 * buttons); a recognised swipe swallows the tap that would otherwise follow on the widget under the finger. */
export function usePageSwipe(enabled: boolean, onSwipe: (direction: 1 | -1) => void) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swallowTap = useRef(0);
  return {
    onTouchStart: (event: TouchEvent) => {
      if (!enabled || event.touches.length > 1 || (event.target instanceof Element && event.target.closest(sideways)))
        { touch.current = null; return; }
      touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    },
    onTouchEnd: (event: TouchEvent) => {
      if (!touch.current) return;
      const dx = event.changedTouches[0].clientX - touch.current.x,
        dy = event.changedTouches[0].clientY - touch.current.y;
      touch.current = null;
      const direction = swipeDirection(dx, dy);
      if (!direction) return;
      swallowTap.current = Date.now();
      onSwipe(direction);
    },
    onClickCapture: (event: MouseEvent) => {
      if (Date.now() - swallowTap.current < 450) { event.preventDefault(); event.stopPropagation(); swallowTap.current = 0; }
    },
  };
}
