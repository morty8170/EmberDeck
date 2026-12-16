// Direct gestures on a widget's own content (lane L9a "Das Ding selbst ist der Knopf"): tap, long press, a value dragged
// along one axis, a swipe sideways – with Pointer Events, so a finger, a pen and a mouse behave alike (Safari 17 on
// iPhone/iPad, Chrome and the Android WebView, the PC's preview). Every gesture keeps an accessible way: the tap is the
// element's own click (keyboard Enter/Space and screen readers activate it), the long press also answers the context-menu
// key, Shift+F10 and a right click, a dragged value is a real slider with arrow, page, Home and End keys. A swipe needs
// its own buttons in the widget as well (e.g. "Nächster Titel"), the hook gives it no keys.
//
// Rules it follows
// - The tap is the click, never pointerup: one activation per tap, no ghost click on what appears under the finger.
//   A long press, a drag, a swipe, a finger that moved more than TAP_SLOP px or a touch the browser took over
//   (pointercancel) swallows the click that follows it (keyboard and screen reader clicks, detail 0, are never
//   swallowed).
// - Scroll intent cancels: a drag starts only when the finger moves along its axis first, a swipe only sideways first;
//   moving the other way first leaves the touch to the page (a page swipe, a scrolling sheet). touch-action says the
//   same to the browser: "manipulation" for taps (no double-tap zoom delay), "pan-x" for a vertical value, "pan-y" for a
//   horizontal value or a swipe. Elements with a sideways gesture carry data-direct-sideways: the page swipe
//   (shell/useSwipes.ts) does not start on them.
// - A drag is relative, like the iPhone's control centre: the value moves by the finger's way over the element's length
//   (up and right raise it), in the drag's steps, and onChange only sees new values; release (or a cancel by the
//   browser) commits the last one.
// - drag + onSwipe: with a vertical value, moving sideways first is the swipe (touch-action "none"); with a horizontal
//   value the drag takes sideways and the swipe never comes – give such a widget buttons for previous/next instead.
// - Only the primary pointer and the main mouse button count.
// - One hook per surface. A surface inside another one's (an avatar on a swipeable card) takes the touches, taps and
//   long presses that start on it; the outer surface leaves them alone (each event acts once, innermost first). Events
//   from a portal rendered as a child (a sheet, a dialog) never count for the surface.
//
// API
//   const g = useDirectGesture({ onTap?, onLongPress?, onSwipe?(step: 1 | -1), drag?, label?, disabled?, longPressMs? });
//   g.surface   spread on the element that is touched (pointer handlers, touch-action, click guard)
//   g.button    spread on a real <button> (the surface itself, or a separate one): type, aria-label, onClick, disabled
//   g.slider    with `drag`: spread on the element that is the value (role slider, aria-value*, keys); else null
//   g.dragging  a drag is under way; g.dragValue its live value (null otherwise) – draw the fill from it
//
//   tap (+ long press): one element
//     <button className="voice-avatar" {...g.surface} {...g.button} aria-pressed={muted}>…</button>
//   a dial (the timer's ring): drag: { axis: "angle", value, min, max, step?, turn?, center? } – the value follows the
//   finger round the element's centre, clockwise up, `turn` per full turn; the same slider fallback and keys
//   drag + its switch (the lamp): surface on a role-less wrapper, slider and button as siblings – never a button inside
//   the role="slider" element
//     <div className="lamp" {...g.surface}><div className="lamp-level" {...g.slider} /><button {...g.button}>An/Aus</button></div>
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

/** Movement in px up to which a touch is still a tap or a long press. */
export const TAP_SLOP = 10;
/** Sideways way in px of a swipe (and clearly more sideways than up or down, as the page swipe). */
export const SWIPE_MIN = 40;
/** Hold time of a long press in ms. */
export const LONG_PRESS_MS = 500;
/** How long after a gesture its click is swallowed at most (ms). */
const SWALLOW_MS = 1000;

export interface DirectDrag {
  /** "x"/"y": along the element (up and right raise the value). "angle": round the element's centre like a dial (the
   * timer's ring): clockwise raises the value by `turn` per full turn, as far as the finger turns – no jump at 12
   * o'clock, more than one turn allowed. A dial takes every direction (touch-action "none"): not inside a sheet. */
  axis: "x" | "y" | "angle";
  /** "angle": the value of one full turn (default max − min). */
  turn?: number;
  /** "angle": the centre as fractions of the element's box (default { x: 0.5, y: 0.5 }). */
  center?: { x: number; y: number };
  value: number;
  min: number;
  max: number;
  /** Default 1. */
  step?: number;
  /** Accessible name of the slider, e.g. "Helligkeit Schreibtisch". */
  label: string;
  /** Spoken value, e.g. (v) => `${v} Prozent`. */
  valueText?: (value: number) => string;
  /** Every new value while dragging (and each key press): show it, send it throttled. */
  onChange: (value: number) => void;
  /** The value at release (and each key press). */
  onCommit?: (value: number) => void;
}

export interface DirectGestureOptions {
  onTap?: () => void;
  onLongPress?: () => void;
  /** 1 = next (the finger moved left), -1 = previous (right). */
  onSwipe?: (step: 1 | -1) => void;
  drag?: DirectDrag;
  /** Accessible name of the button (the tap's action, e.g. "Mikrofon stummschalten"). */
  label?: string;
  disabled?: boolean;
  longPressMs?: number;
}

export interface DirectSurfaceProps {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: MouseEvent<HTMLElement>) => void;
  onClick: (event: MouseEvent<HTMLElement>) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  style: CSSProperties;
  "data-direct-sideways"?: "";
  "data-direct-hold"?: "";
}
export interface DirectButtonProps {
  type: "button";
  "aria-label"?: string;
  disabled?: boolean;
  onClick: (event: MouseEvent<HTMLElement>) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>) => void;
}
export interface DirectSliderProps {
  role: "slider";
  tabIndex: number;
  "aria-label": string;
  "aria-valuemin": number;
  "aria-valuemax": number;
  "aria-valuenow": number;
  "aria-valuetext"?: string;
  /** Missing for a dial (axis "angle"). */
  "aria-orientation"?: "horizontal" | "vertical";
  "aria-disabled"?: true;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}
export interface DirectGesture {
  surface: DirectSurfaceProps;
  button: DirectButtonProps;
  slider: DirectSliderProps | null;
  dragging: boolean;
  dragValue: number | null;
}

/** A value kept between min and max, on its steps (counted from min). */
export function stepValue(raw: number, min: number, max: number, step = 1): number {
  const stepped = Math.round((raw - min) / step) * step + min;
  return Math.min(max, Math.max(min, Number(stepped.toFixed(10))));
}

/** Events a surface already acted on, for every surface of the page: `surface` and `button` of one hook may sit on
 * nested elements (a tile with its switch), and a surface may lie inside another one's (a card with an avatar). An event
 * bubbles from the inside out, so the innermost surface acts and the ones around it leave it alone. */
const handled = new WeakSet<Event>();

type Mode = "pending" | "drag" | "swipe" | "cancel" | "done";
/** One press. `cx`/`cy`, `angle` and `turned`: a dial's centre, the finger's last angle and the degrees turned since
 * the press (clockwise positive). */
interface Touch { id: number; x: number; y: number; mode: Mode; size: number; start: number; last: number; cx: number; cy: number; angle: number; turned: number }

/** Controls of their own inside a surface: a click on one of them is that control's, not the surface's tap. */
const interactive = "button, a[href], input, select, textarea, [role=button], [role=switch], [role=checkbox], [role=link]";

/** The angle of a point round a centre in degrees: 0 at 12 o'clock, clockwise positive (−180 … 180). */
const angleAt = (x: number, y: number, cx: number, cy: number) => Math.atan2(x - cx, cy - y) * 180 / Math.PI;

export function useDirectGesture(options: DirectGestureOptions): DirectGesture {
  const latest = useRef(options);
  latest.current = options;
  const touch = useRef<Touch | null>(null);
  const timer = useRef(0);
  const swallowAt = useRef(0);
  const [dragValue, setDragValue] = useState<number | null>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handlers = useMemo(() => {
    const swallow = () => { swallowAt.current = performance.now(); };
    /** An event from a portal drawn elsewhere (a sheet or dialog rendered as a child): React passes it up the component
     * tree to this element although it happened outside it in the page. Never a gesture of this surface. */
    const outside = (event: { currentTarget: EventTarget; target: EventTarget }) =>
      !(event.target instanceof Node) || !(event.currentTarget as Node).contains(event.target);
    /** True the first time any surface sees the event (see `handled`). */
    const first = (event: { nativeEvent: Event }) => {
      if (handled.has(event.nativeEvent)) return false;
      handled.add(event.nativeEvent);
      return true;
    };
    const stopTimer = () => window.clearTimeout(timer.current);
    const longPress = () => { swallow(); latest.current.onLongPress?.(); };
    const endDrag = (t: Touch, commit: boolean) => {
      if (t.mode !== "drag") return;
      if (commit) latest.current.drag?.onCommit?.(t.last);
      setDragValue(null);
    };
    const capture = (event: PointerEvent<HTMLElement>) => {
      try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* the pointer is already gone */ }
    };
    /** The browser took the touch over (it scrolls), or the surface lost its capture: no tap; a drag commits. */
    const cancel = (event: PointerEvent<HTMLElement>) => {
      const t = touch.current;
      if (!t || event.pointerId !== t.id) return;
      stopTimer();
      touch.current = null;
      swallow();
      endDrag(t, true);
    };
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        const o = latest.current;
        if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0) || outside(event)) return;
        stopTimer();
        swallowAt.current = 0;
        // A surface inside this one took the touch first (events bubble from the inside): it is that surface's gesture.
        // A disabled surface still claims it, so the surface around it does not start its own long press through it.
        if (!first(event) || o.disabled) { touch.current = null; return; }
        const box = event.currentTarget.getBoundingClientRect();
        const value = o.drag?.value ?? 0;
        const center = o.drag?.center ?? { x: 0.5, y: 0.5 };
        const cx = box.left + box.width * center.x, cy = box.top + box.height * center.y;
        const t: Touch = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: "pending", size: o.drag?.axis === "x" ? box.width : box.height,
          start: value, last: value, cx, cy, angle: angleAt(event.clientX, event.clientY, cx, cy), turned: 0 };
        touch.current = t;
        if (o.onLongPress) timer.current = window.setTimeout(() => {
          if (touch.current !== t || t.mode !== "pending") return;
          t.mode = "done";
          longPress();
        }, o.longPressMs ?? LONG_PRESS_MS);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const t = touch.current, o = latest.current;
        if (!t || event.pointerId !== t.id) return;
        const dx = event.clientX - t.x, dy = event.clientY - t.y;
        if (t.mode === "pending") {
          if (Math.hypot(dx, dy) <= TAP_SLOP) return;
          stopTimer();
          // Whatever it becomes, it is no tap any more.
          swallow();
          if (o.drag?.axis === "angle") t.mode = "drag"; // a dial turns in every direction
          else if (o.drag) {
            const along = o.drag.axis === "x" ? dx : dy, across = o.drag.axis === "x" ? dy : dx;
            // A vertical value with a swipe: sideways first is the swipe. A horizontal value takes sideways itself.
            t.mode = Math.abs(along) >= Math.abs(across) ? "drag" : o.onSwipe && o.drag.axis === "y" ? "swipe" : "cancel";
          } else if (o.onSwipe) t.mode = Math.abs(dx) >= Math.abs(dy) ? "swipe" : "cancel";
          else t.mode = "cancel";
          if (t.mode === "drag" || t.mode === "swipe") capture(event);
          if (t.mode === "drag") setDragValue(t.last);
        }
        if (t.mode === "drag" && o.drag) {
          const { axis, min, max, step } = o.drag;
          let raw: number;
          if (axis === "angle") {
            // Add the turn since the last move (the shorter way round), so 12 o'clock is no jump.
            const angle = angleAt(event.clientX, event.clientY, t.cx, t.cy);
            let delta = angle - t.angle;
            if (delta > 180) delta -= 360; else if (delta <= -180) delta += 360;
            t.angle = angle;
            t.turned += delta;
            raw = t.start + (t.turned / 360) * (o.drag.turn ?? max - min);
          } else {
            const way = axis === "x" ? dx : -dy;
            raw = t.start + (way / Math.max(1, t.size)) * (max - min);
          }
          const next = stepValue(raw, min, max, step);
          if (next !== t.last) { t.last = next; setDragValue(next); o.drag.onChange(next); }
        }
      },
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        const t = touch.current, o = latest.current;
        if (!t || event.pointerId !== t.id) return;
        stopTimer();
        touch.current = null;
        if (t.mode === "drag") endDrag(t, true);
        else if (t.mode === "swipe") {
          const dx = event.clientX - t.x, dy = event.clientY - t.y;
          if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dy) <= Math.abs(dx) * 0.6) o.onSwipe?.(dx < 0 ? 1 : -1);
        }
        // A tap: the click that follows calls onTap.
      },
      onPointerCancel: cancel,
      onPointerLeave: (event: PointerEvent<HTMLElement>) => {
        // A mouse that leaves before anything started (no drag, no swipe holds it): no long press, no tap.
        const t = touch.current;
        if (event.pointerType === "mouse" && t && t.id === event.pointerId && t.mode === "pending") cancel(event);
      },
      onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
        // Only the surface's own capture: taking it over from a child (a touch is captured by the picture under the
        // finger first) makes the child lose it, and that event bubbles up here.
        if (event.target === event.currentTarget) cancel(event);
      },
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        if (outside(event)) return;
        // A pointer click right after another gesture is not a tap (keyboard and screen readers click with detail 0).
        if (swallowAt.current && event.detail !== 0 && performance.now() - swallowAt.current < SWALLOW_MS) {
          event.preventDefault();
          event.stopPropagation();
        }
        swallowAt.current = 0;
      },
      onClick: (event: MouseEvent<HTMLElement>) => {
        const o = latest.current;
        if (o.disabled || outside(event) || !first(event)) return;
        // A plain button inside the surface (a cover in a swipeable card) acts itself: its click is no tap of the card.
        const control = event.target instanceof Element ? event.target.closest(interactive) : null;
        if (control && control !== event.currentTarget && event.currentTarget.contains(control)) return;
        o.onTap?.();
      },
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        if (outside(event)) return;
        // Never the browser's own menu on a direct control (Android offers "save picture" on an avatar).
        event.preventDefault();
        const o = latest.current;
        // Claimed first, also by a surface without a long press (a tap-only avatar on a card with one): a hold on it
        // never opens the long press of the surface around it.
        if (!first(event) || o.disabled || !o.onLongPress) return;
        const t = touch.current;
        if (t && t.mode === "done") return; // the hold already fired
        if (t) { stopTimer(); t.mode = "done"; }
        longPress();
      },
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const o = latest.current, drag = o.drag;
        if (o.disabled || !drag || outside(event)) return;
        const step = drag.step ?? 1, page = Math.max(step, (drag.max - drag.min) / 10);
        const moves: Record<string, number> = { ArrowUp: drag.value + step, ArrowRight: drag.value + step, ArrowDown: drag.value - step, ArrowLeft: drag.value - step,
          PageUp: drag.value + page, PageDown: drag.value - page, Home: drag.min, End: drag.max };
        if (!(event.key in moves)) return;
        event.preventDefault();
        const next = stepValue(moves[event.key], drag.min, drag.max, step);
        if (next === drag.value) return;
        drag.onChange(next);
        drag.onCommit?.(next);
      },
    };
  }, []);

  const { drag, onSwipe, disabled, label } = options;
  const sideways = drag?.axis === "x" || drag?.axis === "angle" || !!onSwipe;
  // A vertical value with a swipe and a dial use both directions: the browser pans neither way over them.
  const touchAction = drag ? (drag.axis === "angle" ? "none" : drag.axis === "x" ? "pan-y" : onSwipe ? "none" : "pan-x")
    : onSwipe ? "pan-y" : "manipulation";
  const surface: DirectSurfaceProps = {
    onPointerDown: handlers.onPointerDown, onPointerMove: handlers.onPointerMove, onPointerUp: handlers.onPointerUp,
    onPointerCancel: handlers.onPointerCancel, onLostPointerCapture: handlers.onLostPointerCapture, onPointerLeave: handlers.onPointerLeave,
    onClickCapture: handlers.onClickCapture, onClick: handlers.onClick, onContextMenu: handlers.onContextMenu,
    // No text selection and no iOS callout ("save picture", link preview) while holding (Safari needs the prefixed names).
    style: { touchAction, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" },
    ...(sideways ? { "data-direct-sideways": "" as const } : {}),
    // Its own long press: the rim hold of the phone page (RemoteApp.tsx, device sheet) leaves it alone.
    ...(options.onLongPress ? { "data-direct-hold": "" as const } : {}),
  };
  const button: DirectButtonProps = {
    type: "button", onClick: handlers.onClick, onContextMenu: handlers.onContextMenu,
    ...(label ? { "aria-label": label } : {}), ...(disabled ? { disabled: true } : {}),
  };
  const shown = dragValue ?? drag?.value ?? 0;
  const slider: DirectSliderProps | null = drag ? {
    role: "slider", tabIndex: disabled ? -1 : 0, "aria-label": drag.label,
    "aria-valuemin": drag.min, "aria-valuemax": drag.max, "aria-valuenow": shown,
    ...(drag.valueText ? { "aria-valuetext": drag.valueText(shown) } : {}),
    ...(drag.axis === "angle" ? {} : { "aria-orientation": drag.axis === "x" ? "horizontal" as const : "vertical" as const }),
    ...(disabled ? { "aria-disabled": true as const } : {}),
    onKeyDown: handlers.onKeyDown,
  } : null;
  return { surface, button, slider, dragging: dragValue !== null, dragValue };
}
