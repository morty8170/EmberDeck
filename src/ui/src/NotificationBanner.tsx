import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Bell, Bot, ChartCandlestick, Cpu, House, ShieldAlert, Smartphone, Sparkles, Timer as TimerIcon, Trash2, X, type LucideIcon } from "lucide-react";
import type { Notification } from "./types";
import { hostNow } from "./hostClock";
import { locale, t } from "./i18n";
import { toastDuration, type ToastAction } from "./toastQueue";

const sourceIcons: Record<string, LucideIcon> = {
  "Home Assistant": House,
  Hardware: Cpu,
  Codex: Bot,
  "Claude Code": Sparkles,
  Timer: TimerIcon,
  // Price alerts of the Markets widget (same symbol as the widget).
  Kurse: ChartCandlestick,
  // Parts of EmberDeck that Windows blocks (host SecurityCheck); no pop-up unless this source is switched on.
  Windows: ShieldAlert,
  // A phone's notification (phone/PhoneDesk.tsx).
  "Vom Handy": Smartphone,
};
export function SourceIcon({ source }: { source: string }) {
  const Icon = sourceIcons[source] ?? Bell;
  return <span className="banner-icon" data-source={source}><Icon size={20} strokeWidth={2} aria-hidden="true" /></span>;
}

export function relativeTime(time: string, now = hostNow()) {
  const seconds = Math.max(0, Math.round((now - Date.parse(time)) / 1000));
  if (!Number.isFinite(seconds) || seconds < 60) return t("jetzt");
  if (seconds < 3600) return t("vor {n} Min.", { n: Math.floor(seconds / 60) });
  if (seconds < 86_400) return t("vor {n} Std.", { n: Math.floor(seconds / 3600) });
  return new Date(time).toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

type Axis = "x" | "y" | null;
/**
 * Pointer-based swipe tracking for touch, pen and mouse. The first 8 px decide the axis;
 * the caller gets the live offset and decides what a release means.
 */
function useSwipe(onRelease: (dx: number, dy: number, vx: number, vy: number, axis: Axis) => void, onTap?: () => void) {
  const start = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  const last = useRef({ x: 0, y: 0, t: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [axis, setAxis] = useState<Axis>(null);
  const [dragging, setDragging] = useState(false);
  const handlers = {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      if (event.button !== 0 || (event.target as HTMLElement).closest("[data-no-swipe]")) return;
      start.current = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId };
      last.current = { x: event.clientX, y: event.clientY, t: performance.now() };
      setAxis(null); setDragging(true);
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const s = start.current;
      if (!s || event.pointerId !== s.id) return;
      const dx = event.clientX - s.x, dy = event.clientY - s.y;
      let current = axis;
      if (!current && Math.hypot(dx, dy) > 8) {
        current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        setAxis(current);
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      last.current = { x: event.clientX, y: event.clientY, t: performance.now() };
      if (current) setOffset(current === "x" ? { x: dx, y: 0 } : { x: 0, y: dy });
    },
    onPointerUp(event: ReactPointerEvent<HTMLElement>) {
      const s = start.current;
      if (!s || event.pointerId !== s.id) return;
      start.current = null; setDragging(false);
      const dx = event.clientX - s.x, dy = event.clientY - s.y;
      const dt = Math.max(16, performance.now() - s.t);
      if (!axis && Math.hypot(dx, dy) <= 8) { setOffset({ x: 0, y: 0 }); onTap?.(); return; }
      onRelease(dx, dy, dx / dt, dy / dt, axis);
    },
    onPointerCancel() { start.current = null; setDragging(false); setAxis(null); setOffset({ x: 0, y: 0 }); },
  };
  const reset = () => { setAxis(null); setOffset({ x: 0, y: 0 }); };
  return { handlers, offset, axis, dragging, reset, setOffset };
}

/**
 * Deleting from a banner can be undone: the banner goes at once, the message itself only when the toast with
 * "Rückgängig" has run out (as long as a toast with a button stays). Undo keeps it in the notification list.
 */
export function deleteWithUndo(remove: () => void, toast: (text: string, action?: ToastAction) => void) {
  let timer = 0;
  const action: ToastAction = { label: t("Rückgängig"), run: () => window.clearTimeout(timer) };
  timer = window.setTimeout(remove, toastDuration(action));
  toast(t("Meldung gelöscht."), action);
}

type Phase = "enter" | "shown" | "up" | "right";
/**
 * Banner in the style of a phone notification: drops in from the top, swipe up or the X hides it
 * (it stays in the notification list), swipe right deletes it, tap opens the list. It stays while the mouse is
 * over it or it has the keyboard focus. `over`: its occasion has passed (an answered question, no longer in the list): it
 * leaves by itself, once no finger holds it. `from`: the app on a phone it came from; its texts were written by somebody else
 * then and are shown as they are, never through t().
 */
export function NotificationBanner({ item, seconds, over = false, from, onHide, onDelete, onOpen }: {
  item: Notification; seconds: number; over?: boolean; from?: string; onHide: () => void; onDelete: () => void; onOpen: () => void;
}) {
  const say = from === undefined ? t : (text: string) => text;
  const [phase, setPhase] = useState<Phase>("enter");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const leave = (next: "up" | "right") => { setPhase(next); window.setTimeout(next === "up" ? onHide : onDelete, 260); };
  const swipe = useSwipe((dx, dy, vx, vy, axis) => {
    const width = ref.current?.offsetWidth ?? 400;
    if (axis === "y" && (dy < -36 || vy < -0.5)) return leave("up");
    if (axis === "x" && (dx > width * 0.38 || vx > 0.6)) return leave("right");
    swipe.reset();
  }, onOpen);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPhase("shown"));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (swipe.dragging || phase !== "shown" || hovered || focused) return;
    const timer = window.setTimeout(() => leave("up"), seconds * 1000);
    return () => window.clearTimeout(timer);
    // leave is stable for the lifetime of this banner instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swipe.dragging, phase, seconds, hovered, focused]);
  useEffect(() => {
    if (over && phase === "shown" && !swipe.dragging) leave("up");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, phase, swipe.dragging]);
  // Rubber band against the direction that does nothing (down, left).
  const x = swipe.offset.x < 0 ? swipe.offset.x * 0.2 : swipe.offset.x;
  const y = swipe.offset.y > 0 ? Math.sqrt(swipe.offset.y) * 3 : swipe.offset.y;
  const width = ref.current?.offsetWidth ?? 400;
  const style = phase === "shown" && (x || y)
    ? { transform: `translate3d(${x}px, ${y}px, 0)`, opacity: x > 0 ? Math.max(0.35, 1 - x / (width * 1.2)) : 1 } as CSSProperties
    : undefined;
  return (
    <div className="banner-layer" role="status" aria-live="polite">
      <div ref={ref} className={`notification-banner phase-${phase} ${swipe.dragging ? "dragging" : ""} ${item.priority === "high" ? "important" : ""}`}
        style={style} {...swipe.handlers}
        // Hover pauses only for a mouse: a finger "enters" on every tap.
        onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setHovered(false); }}
        onFocus={() => setFocused(true)}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
        <SourceIcon source={item.source} />
        <div className="banner-text">
          <div className="banner-meta">
            <span>{t(item.source)}{from !== undefined && from !== item.title && <> · <bdi>{from}</bdi></>}</span>
            {item.priority === "high" && <span className="banner-flag">{t("Wichtig")}</span>}
            <time dateTime={item.time}>{relativeTime(item.time)}</time>
          </div>
          <strong dir="auto">{say(item.title)}</strong>
          {item.message && <p dir="auto">{say(item.message)}</p>}
        </div>
        <button className="banner-close" data-no-swipe aria-label={t("Ausblenden")} title={t("Ausblenden")} onClick={() => leave("up")}><X size={18} aria-hidden="true" /></button>
        <span className="banner-actions" data-no-swipe>
          <button className="banner-open" onClick={onOpen}>{say(item.title)} {" "}{t("öffnen")}</button>
          <button onClick={() => leave("right")}>{t("Löschen")}</button>
        </span>
      </div>
    </div>
  );
}

/** List row that can be swiped right to delete; the explicit delete button stays for keyboard use. `className`: more
 * classes of the row (calmRows.ts). */
export function SwipeToDelete({ label, onDelete, className = "", children }: { label: string; onDelete: () => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [removing, setRemoving] = useState(false);
  const swipe = useSwipe((dx, _dy, vx, _vy, axis) => {
    const width = ref.current?.offsetWidth ?? 400;
    if (axis === "x" && (dx > width * 0.4 || vx > 0.7)) {
      setRemoving(true);
      window.setTimeout(onDelete, 220);
      return;
    }
    swipe.reset();
  });
  const x = removing ? (ref.current?.offsetWidth ?? 400) * 1.1 : Math.max(0, swipe.axis === "x" ? swipe.offset.x : 0);
  return (
    <div className={`swipe-row ${className} ${removing ? "removing" : ""} ${swipe.dragging ? "dragging" : ""}`} ref={ref}>
      <div className="swipe-delete-bg" aria-hidden="true" style={{ opacity: Math.min(1, x / 90) }}><Trash2 size={22} /><span>{t("Löschen")}</span></div>
      <div className="swipe-content" aria-label={label} style={{ transform: `translate3d(${x}px,0,0)` }} {...swipe.handlers}>
        {children}
      </div>
    </div>
  );
}
