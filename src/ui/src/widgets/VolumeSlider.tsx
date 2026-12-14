// A sideways volume bar for touch (the volume tile, the mixer sheet on a phone or tablet): 40 px high to touch, a thin
// bar to see. A tap on the bar sets that level and dragging follows the finger, like the mixer's faders (a range input
// on iOS only moves when its small thumb is hit); a vertical move still scrolls a list (touch-action: pan-y) and the
// page swipe leaves it alone ([role=slider], shell/useSwipes.ts). Arrow keys, Page Up/Down, Home/End and the mouse
// wheel work too. While dragging the volume is sent at most every 140 ms, so the change is audible right away.
import { useEffect, useRef, useState } from "react";

const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));

export function VolumeSlider({ label, value, onCommit, readOnly = false, onRefused, muted = false, showValue = false }: {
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
  const dragging = useRef(false);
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
      aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct} %`}
      aria-disabled={readOnly || undefined}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        if (readOnly) { onRefused?.(); return; }
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* the pointer is gone already */ }
        dragging.current = true;
        const v = at(e.clientX); setDraft(v); send(v, true);
      }}
      onPointerMove={(e) => { if (!dragging.current) return; const v = at(e.clientX); setDraft(v); send(v); }}
      onPointerUp={() => { if (!dragging.current) return; dragging.current = false; if (latest.current !== sentValue.current) send(latest.current, true); }}
      onPointerCancel={() => { dragging.current = false; setDraft(value); }}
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
      {showValue && <output className="volume-slider-value" aria-hidden="true">{pct} %</output>}
    </div>
  );
}
