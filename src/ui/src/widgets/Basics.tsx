// Building blocks of the widgets: the empty state with an optional setup action, and the touch slider.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BookOpen, Minus, Plus, Radio, type LucideIcon } from "lucide-react";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import { hostRole } from "../transport";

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
      <Icon size={30} strokeWidth={1.4} />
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
  value,
  onCommit,
  disabled = false,
  stepButtons = false,
  volume = false,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  disabled?: boolean;
  stepButtons?: boolean;
  volume?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const dragging = useRef(false);
  const changed = useRef(false);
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
  const send = (next: number) => {
    onCommit(next);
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
    <div className={`slider-control ${stepButtons?"with-steps":""} ${volume ? "volume-bar" : ""}`}>
    {stepButtons&&<button className="slider-step" disabled={disabled||draft<=0} aria-label={t("{label} verringern", { label })} onClick={()=>step(-.01)}><Minus size={24}/></button>}
    <input
      className="touch-slider"
      type="range"
      aria-label={label}
      min="0"
      max="100"
      step="1"
      value={Math.round(draft * 100)}
      style={{ "--slider-fill": `${Math.round(draft * 100)}%` } as CSSProperties}
      disabled={disabled}
      onPointerDown={() => {
        dragging.current = true;
      }}
      onChange={(event) => {
        changed.current = true;
        setDraft(Number(event.target.value) / 100);
      }}
      onPointerUp={commit}
      onPointerCancel={() => {
        dragging.current = false;
        changed.current = false;
        setDraft(value);
      }}
      onKeyUp={commit}
      onBlur={commit}
    />
    {stepButtons&&<button className="slider-step" disabled={disabled||draft>=1} aria-label={t("{label} erhöhen", { label: label })} onClick={()=>step(.01)}><Plus size={24}/></button>}
    {volume && <output aria-hidden="true">{percent(draft*100, 0)}</output>}
    </div>
  );
}
