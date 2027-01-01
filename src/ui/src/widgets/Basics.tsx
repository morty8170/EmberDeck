// Building blocks of the widgets: the empty state with an optional setup action, and the touch slider.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { BookOpen, LoaderCircle, Minus, Plus, Radio, type LucideIcon } from "lucide-react";
import { t } from "../i18n";
import { usePlaybackSteps } from "../playbackTime";
import { hostRole } from "../transport";
import type { Media } from "../types";

export function Empty({
  icon: Icon = Radio,
  title,
  detail,
  action,
  actionLabel,
  actionIcon: ActionIcon = BookOpen,
}: {
  icon?: LucideIcon;
  title: string;
  detail?: string;
  action?: () => void;
  actionLabel?: string;
  actionIcon?: LucideIcon;
}) {
  // A phone, a tablet or the preview sets nothing up (decision A6): the action belongs to the PC, the device says where.
  const device = hostRole() !== "panel";
  return (
    <div className="empty-state">
      <Icon size={30} strokeWidth={1.4} className={Icon === LoaderCircle ? "spin" : undefined} />
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
      {action && !device && (
        <button className="primary-button setup-cta" onClick={action}>
          <ActionIcon size={18} />{actionLabel ?? t("Anleitung und Einrichtung")}
        </button>
      )}
      {action && device && <small className="empty-state-pc">{t("Am PC einrichten.")}</small>}
    </div>
  );
}
const SLIDER_HOLD_MS = 1500;
export function Slider({
  label,
  of,
  value,
  onCommit,
  disabled = false,
  stepButtons = false,
  track,
}: {
  label: string;
  /** What the value belongs to (a title): with another one, or switched off, a pull ends unsent. */
  of?: string;
  value: number;
  onCommit: (value: number) => void;
  disabled?: boolean;
  stepButtons?: boolean;
  /** It is the timeline of this title and moves with it, without a render for each step (playbackTime.tsx). The place asked for shows at
   * once by itself then (useSeek.ts), so nothing is held here. */
  track?: Media;
}) {
  const [draft, setDraft] = useState(value);
  const dragging = useRef(false);
  const changed = useRef(false);
  /** The window's width when the finger came down, and that the device was turned under it (as in widgets/direct/useDirectGesture.ts). */
  const view = useRef(0);
  const turned = useRef(false);
  // After a change the thumb stays where it was let go until Windows or the player confirms (at most 1.5 s), instead of
  // jumping back to the old value for a moment.
  const latest = useRef(value);
  latest.current = value;
  const holdUntil = useRef(0);
  const holdTimer = useRef(0);
  useEffect(() => {
    if (!dragging.current && Date.now() >= holdUntil.current) setDraft(value);
  }, [value]);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);
  const drop = useEffectEvent(() => {
    // (Until the finger is lifted it says nothing any more.)
    if (dragging.current) turned.current = true;
    dragging.current = changed.current = false;
    holdUntil.current = 0;
    setDraft(value);
  });
  useLayoutEffect(() => { drop(); }, [of, disabled]);
  const line = useRef<HTMLInputElement>(null);
  usePlaybackSteps(track, () => line.current?.clientWidth ?? 0, (seconds) => {
    if (!line.current || dragging.current) return;
    const part = Math.round(seconds / track!.duration! * 1e5) / 1e3;
    line.current.value = String(part);
    line.current.style.setProperty("--slider-fill", `${part}%`);
  });
  const send = (next: number) => {
    onCommit(next);
    if (track) { setDraft(latest.current); return; }
    holdUntil.current = Date.now() + SLIDER_HOLD_MS;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => { if (!dragging.current) setDraft(latest.current); }, SLIDER_HOLD_MS);
  };
  const commit = () => {
    dragging.current = false;
    if (changed.current) {
      changed.current = false;
      send(draft);
    }
  };
  const step = (amount: number) => {const next=Math.max(0,Math.min(1,Math.round((draft+amount)*100)/100));setDraft(next);send(next);};
  return (
    <div className={`slider-control ${stepButtons?"with-steps":""}`}>
    {stepButtons&&<button className="slider-step" disabled={disabled||draft<=0} aria-label={t("{label} verringern", { label })} onClick={()=>step(-.01)}><Minus size={24}/></button>}
    <input
      ref={line}
      className="touch-slider"
      type="range"
      aria-label={label}
      min="0"
      max="100"
      step={track ? "any" : "1"}
      value={track ? draft * 100 : Math.round(draft * 100)}
      style={{ "--slider-fill": `${track ? draft * 100 : Math.round(draft * 100)}%` } as CSSProperties}
      disabled={disabled}
      onPointerDown={() => {
        dragging.current = true;
        turned.current = false;
        view.current = window.innerWidth;
      }}
      onKeyDown={() => { turned.current = false; }}
      onChange={(event) => {
        // Turned under the finger: the last value counts, and until it is lifted its place on the turned page says nothing.
        if (dragging.current && view.current !== window.innerWidth) { turned.current = true; commit(); }
        if (turned.current) return;
        changed.current = true;
        setDraft(Number(event.target.value) / 100);
      }}
      onPointerUp={() => { turned.current = false; commit(); }}
      onPointerCancel={() => {
        dragging.current = turned.current = false;
        changed.current = false;
        setDraft(value);
      }}
      onKeyUp={commit}
      onBlur={commit}
    />
    {stepButtons&&<button className="slider-step" disabled={disabled||draft>=1} aria-label={t("{label} erhöhen", { label: label })} onClick={()=>step(.01)}><Plus size={24}/></button>}
    </div>
  );
}
