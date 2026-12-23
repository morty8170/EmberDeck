// The small card top right (tour offer, what's new, update notice and countdown, community invitation). It is not a
// dialog: it takes no focus and blocks nothing, so it is a named region that screen readers announce politely when it
// appears. Escape while the focus is inside answers it like its first quiet button ("Später", "Schließen"). It lies
// below every dialog (--z-hint in styles/base.css), so it never covers a dialog's X.
//
// A card with `autoClose` (what's new) answers itself the same way after that time. The time left shows as a thin line
// along the bottom edge that runs out, never as a number. It waits while the pointer or the focus is on the card and
// while EmberDeck is hidden. With reduced motion (the setting or Windows) the line does not move but jumps in steps,
// and the time still counts.
//
// It fits any window (onboarding/setup.css): never taller than the space between the top edge and the dock. When that is
// short, heading and text (`children`) shrink and scroll inside the card; the buttons (`actions`) stay below them, whole,
// and wrap to a second row on a narrow window.
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";
import { t } from "./i18n";
import { confirmArmMs } from "./twoStep";

/** Steps of the line with reduced motion (25 s: one step every 5 s). */
export const autoCloseSteps = 5;
const reducedQuery = "(prefers-reduced-motion: reduce)";
const systemReduced = () => typeof window.matchMedia === "function" && window.matchMedia(reducedQuery).matches;

/** Counts `ms` down while not paused and calls `onTimeout` once at the end. A pause keeps what is left, measured with
 *  the clock rather than by counting ticks. `step` is the share left in whole steps (for the stepped line), from
 *  `autoCloseSteps` down to 1. */
function useAutoClose(ms: number, paused: boolean, stepped: boolean, onTimeout: () => void) {
  const left = useRef(ms);
  const [step, setStep] = useState(autoCloseSteps);
  const timeout = useEffectEvent(onTimeout);
  // The time starts when it is given, also on a card that was open without one (the design question before what's new).
  useEffect(() => { left.current = ms; setStep(autoCloseSteps); }, [ms]);
  useEffect(() => {
    if (!ms || paused) return;
    const start = Date.now();
    const remaining = () => Math.max(0, left.current - (Date.now() - start));
    const done = window.setTimeout(() => timeout(), left.current);
    const tick = stepped ? window.setInterval(() => setStep(Math.max(1, Math.ceil(remaining() / (ms / autoCloseSteps)))), 500) : 0;
    return () => { window.clearTimeout(done); window.clearInterval(tick); left.current = remaining(); };
  }, [ms, paused, stepped]);
  return step;
}

export function HintCard({ label, onDismiss, onBeside = onDismiss, autoClose, actions, children, className = "", backdrop = false }: {
  label: string;
  onDismiss: () => void;
  /** Closes the card by itself (like `onDismiss`) after `ms`; `reducedMotion` is the app's "Bewegung reduzieren". */
  autoClose?: { ms: number; reducedMotion: boolean };
  /** The buttons, the quiet answer first; never in the part that scrolls. */
  actions: ReactNode;
  /** Heading and text: the part that scrolls when the window is short. */
  children: ReactNode;
  /** A variant of the card (the large "Neu in EmberDeck" over the deck: onboarding/NewsSpotlight.tsx). */
  className?: string;
  /** A dimmed layer over the deck behind the card; a tap on it answers like the quiet button, or as `onBeside` says. Not in
   * the first moment (confirmArmMs, as in a dialog): a tap meant for the deck when the card appears does nothing. Still no
   * dialog: the card takes no focus and blocks no update or dialog above it. */
  backdrop?: boolean;
  onBeside?: () => void;
}) {
  const opened = useRef(0);
  useEffect(() => { opened.current = performance.now(); }, []);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(() => document.visibilityState === "hidden");
  const timed = !!autoClose;
  useEffect(() => {
    if (!timed) return;
    const visibility = () => setHidden(document.visibilityState === "hidden");
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [timed]);
  const paused = hover || focus || hidden;
  const stepped = !!autoClose && (autoClose.reducedMotion || systemReduced());
  const step = useAutoClose(autoClose?.ms ?? 0, paused, stepped, onDismiss);
  const descriptionId = useId();
  const card = <div className={`hint-card${className ? ` ${className}` : ""}`} role="region" aria-live="polite" aria-label={label}
    aria-describedby={autoClose ? descriptionId : undefined} data-paused={autoClose && paused ? "" : undefined}
    onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
    onFocus={() => setFocus(true)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocus(false); }}
    onKeyDown={(event) => { if (event.key !== "Escape") return; event.stopPropagation(); onDismiss(); }}>
    <div className="hint-card-body">{children}</div>
    <div className="hint-card-actions">{actions}</div>
    {autoClose && <>
      <span id={descriptionId} hidden>{t("Schließt sich nach kurzer Zeit von selbst; solange Zeiger oder Fokus auf der Karte sind, bleibt sie offen.")}</span>
      <span className={`hint-timer${stepped ? " stepped" : ""}`} aria-hidden="true">
        <i style={stepped ? { transform: `scaleX(${step / autoCloseSteps})` } : { animationDuration: `${autoClose.ms}ms` }} />
      </span>
    </>}
  </div>;
  if (!backdrop) return card;
  return <>
    <div className="hint-backdrop" aria-hidden="true" onClick={() => { if (performance.now() - opened.current >= confirmArmMs) onBeside(); }} />
    {card}
  </>;
}
