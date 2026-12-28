// A sideways volume bar for touch (the volume tile, the mixer sheet on a phone or tablet): 40 px high to touch, a thin
// bar to see. A tap on the bar sets that level when the finger lifts, and a sideways drag follows the finger once it is
// clearly sideways (a range input on iOS only moves when its small thumb is hit). A vertical move is left to the page:
// it scrolls a list (touch-action: pan-y; the browser then ends the touch with pointercancel) and never changes a level,
// so scrolling the mixer sheet over its bars sets nothing (review U3, I2). The page swipe leaves the bar alone
// ([role=slider], shell/useSwipes.ts). Arrow keys, Page Up/Down, Home/End and the mouse wheel work too. While dragging
// the volume is sent at most every 140 ms, so the change is audible right away.
import { useEffect, useRef, useState } from "react";
import { percent } from "../numberFormat";

const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));
/** CSS pixels a finger moves before a touch counts as a sideways drag (or, mostly vertical, as the page's scroll). */
const DRAG_SLOP = 8;

export function VolumeSlider({ target, label, value, onCommit, readOnly = false, onRefused, muted = false, showValue = false }: {
  /** Whose level it is, where that can change: a finger sets only the one it came down on. Headphones that become the output
   * meanwhile keep their volume. */
  target?: string;
  label: string;
  value: number;
  onCommit: (value: number) => void;
  /** Shown, never changed: a touch, a key or the wheel calls onRefused instead (the page says why). */
  readOnly?: boolean;
  onRefused?: () => void;
  /** Muted output or app: the fill turns grey, the level stays visible. */
  muted?: boolean;
  /** The percentage beside the bar. */
  showValue?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(draft);
  latest.current = draft;
  const dragging = useRef(false), held = useRef(target);
  // The touch in progress: where it began and whether it became a sideways drag (null: none, or the page scrolls).
  const gesture = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const sent = useRef(0);
  // The last value sent while dragging: letting go sends only a level that was not sent yet (a tap sends once).
  const sentValue = useRef<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const hit = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!dragging.current) setDraft(value); }, [value]);
  const at = (x: number) => {
    const r = track.current?.getBoundingClientRect();
    return r && r.width > 0 ? clamp((x - r.left) / r.width) : latest.current;
  };
  const send = (v: number, force = false) => {
    if (held.current !== target) return;
    const now = performance.now();
    if (force || now - sent.current > 140) { sent.current = now; sentValue.current = v; onCommit(v); }
  };
  const set = (v: number) => { const next = clamp(v); setDraft(next); onCommit(next); };
  // Mouse wheel: 2 % per notch, with a native listener (React's is passive and the page must not scroll meanwhile).
  const wheelState = useRef({ readOnly, onRefused, onCommit });
  wheelState.current = { readOnly, onRefused, onCommit };
  useEffect(() => {
    const el = hit.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const state = wheelState.current;
      if (e.deltaY === 0) return;
      e.preventDefault();
      if (state.readOnly) { state.onRefused?.(); return; }
      const next = clamp(latest.current + (e.deltaY < 0 ? .02 : -.02));
      setDraft(next); state.onCommit(next);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const pct = Math.round(draft * 100);
  return (
    <div className={`volume-slider${muted ? " muted" : ""}`} ref={hit} role="slider" tabIndex={0} aria-label={label}
      aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={percent(pct)}
      aria-disabled={readOnly || undefined}
      // Touching down only notes where: nothing is sent before it is clear whether this is a tap, a drag or a scroll.
      onPointerDown={(e) => { if (e.button > 0) return; held.current = target; gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false }; }}
      onPointerMove={(e) => {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        // A mouse moving without a pressed button: the button was let go outside the bar before a drag began (no
        // pointerup here), so this is no gesture any more – hovering never sets a level.
        if (e.pointerType === "mouse" && e.buttons === 0) {
          gesture.current = null;
          if (g.dragging) { dragging.current = false; setDraft(value); }
          return;
        }
        if (!g.dragging) {
          const dx = Math.abs(e.clientX - g.x), dy = Math.abs(e.clientY - g.y);
          // Mostly vertical: the page's scroll, not this bar (also where the page cannot scroll: no level then either).
          if (dy >= DRAG_SLOP && dy >= dx) { gesture.current = null; return; }
          if (dx < DRAG_SLOP) return;
          if (readOnly) { gesture.current = null; onRefused?.(); return; }
          g.dragging = true;
          dragging.current = true;
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* the pointer is gone already */ }
          const v = at(e.clientX); setDraft(v); send(v, true);
          return;
        }
        const v = at(e.clientX); setDraft(v); send(v);
      }}
      onPointerUp={(e) => {
        const g = gesture.current;
        gesture.current = null;
        if (!g || g.id !== e.pointerId) return;
        if (held.current !== target) { dragging.current = false; setDraft(value); return; }
        if (!g.dragging) {
          // A tap: the level where the finger lifts, once.
          if (readOnly) { onRefused?.(); return; }
          const v = at(e.clientX); setDraft(v); send(v, true);
          return;
        }
        dragging.current = false;
        if (latest.current !== sentValue.current) send(latest.current, true);
      }}
      // The browser took the touch over (a scroll): nothing is sent; a drag that had begun shows the confirmed level again.
      onPointerCancel={() => { const g = gesture.current; gesture.current = null; dragging.current = false; if (g?.dragging) setDraft(value); }}
      onKeyDown={(e) => {
        const step = ({ ArrowUp: .01, ArrowRight: .01, ArrowDown: -.01, ArrowLeft: -.01, PageUp: .1, PageDown: -.1 } as Record<string, number>)[e.key];
        const edge = e.key === "Home" ? 0 : e.key === "End" ? 1 : undefined;
        if (step === undefined && edge === undefined) return;
        e.preventDefault();
        if (readOnly) { onRefused?.(); return; }
        set(edge ?? draft + step!);
      }}>
      <div className="volume-slider-track" ref={track}>
        <div className="volume-slider-fill" style={{ width: `${pct}%` }} />
        <div className="volume-slider-knob" style={{ left: `${pct}%` }} />
      </div>
      {showValue && <output className="volume-slider-value" aria-hidden="true">{percent(pct)}</output>}
    </div>
  );
}
