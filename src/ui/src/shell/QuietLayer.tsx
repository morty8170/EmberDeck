// A layer over the dashboard that never takes the game's keyboard. An ordinary dialog does: the host makes EmberDeck the window
// in front as soon as something inside role="dialog" has the focus (keyboardFocus.ts), and a game in exclusive full screen then
// goes to the taskbar. This one is a named region without that role and leaves the focus where it is while a finger or the mouse
// opens it. Opened with the keyboard its first button gets the focus, which goes back when it closes.
//
// A tap beside it closes it (not in the first moment, as in a dialog), Escape does too. One at a time: a new one closes the one
// before (but for a `guest`). It belongs to the card that opened it, so another page, view or Standby takes it along. The PC's only
// (bundleBudget.ts, notOnPhoneParts); it lies below every dialog and above the hint cards (--z-sheet).
import { useEffect, useEffectEvent, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { t } from "../i18n";
import { topOverlay } from "../overlayStack";
import { confirmArmMs } from "../twoStep";
import "./quietLayer.css";

let closeOpenOne: (() => void) | null = null;

export function QuietLayer({ title, icon, onClose, actions, children, className = "", onKey, guest }: {
  title: string;
  /** Its symbol in the head, as every window has one (24 px). */
  icon: ReactNode; onClose: () => void;
  /** It came by itself: it closes no layer the person has open and is closed by none. Who shows it takes it away as long as another one is there. */
  guest?: boolean;
  /** The buttons at the lower end, all equally wide; they stay whole when the window is low. */
  actions?: ReactNode;
  /** The part that gives way and scrolls. */
  children?: ReactNode; className?: string;
  /** Other keys than Escape, while no window lies above it. True: done, nobody else gets it. */
  onKey?: (event: KeyboardEvent) => boolean;
}) {
  const root = useRef<HTMLDivElement>(null), opened = useRef(0), titleId = useId();
  const close = useEffectEvent(onClose), key = useEffectEvent((event: KeyboardEvent) => onKey?.(event) ?? false);
  useEffect(() => {
    opened.current = performance.now();
    const mine = () => close();
    if (!guest) {
      closeOpenOne?.();
      closeOpenOne = mine;
    }
    const press = (event: KeyboardEvent) => {
      // A window above it (an approval) has the keys; a text field keeps its own.
      if (topOverlay() || (event.target as Element | null)?.closest?.("input, textarea, select")) return;
      if (event.key === "Escape") close();
      else if (!key(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    document.addEventListener("keydown", press);
    // data-ring: the keyboard moves about the page (inputKind.ts).
    const from = document.documentElement.hasAttribute("data-ring") ? document.activeElement as HTMLElement | null : null;
    if (from) root.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("keydown", press);
      if (closeOpenOne === mine) closeOpenOne = null;
      if (from?.isConnected) from.focus();
    };
  }, [guest]);
  return createPortal(<>
    <div className="quiet-backdrop" aria-hidden="true" onClick={() => { if (performance.now() - opened.current >= confirmArmMs) onClose(); }} />
    <div ref={root} className={`quiet-layer ${className}`} role="region" aria-labelledby={titleId}>
      <header>
        <span className="quiet-icon" aria-hidden="true">{icon}</span>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="quiet-close" aria-label={t("Schließen")} onClick={onClose}><X size={22} aria-hidden="true" /></button>
      </header>
      {children !== undefined && <div className="quiet-body">{children}</div>}
      {actions && <div className="quiet-actions">{actions}</div>}
    </div>
  </>, document.querySelector(".app") ?? document.body);
}
