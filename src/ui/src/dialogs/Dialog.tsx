// The frame every dialog is built on (portal, title bar, Tab and Escape through the overlay stack, error boundary),
// the confirm row of confirmation dialogs, and the switch to full-screen dialogs on small panels.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import { DialogBoundary } from "../ErrorBoundary";
import { GlassSurface } from "../GlassSurface";
import { isTopOverlay, keepTabInside, registerOverlay, topOverlay } from "../overlayStack";
import { BrandMark } from "../Splash";
import { confirmArmMs } from "../twoStep";
import { t } from "../i18n";

/** True on 7-10" panels (up to 1100 px wide or 650 px high): dialogs go full screen. */
export function useCompactScreen() {
  const query = "(max-width: 1100px), (max-height: 650px)";
  const [compact, setCompact] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setCompact(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return compact;
}
export function Dialog({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  bare = false,
  onBack,
  className = "",
  backdropClassName = "",
  icon,
  headerExtra,
  closable = true,
}: {
  /** Extra class on the backdrop, which carries the layer (e.g. "approval-backdrop": above every other dialog). */
  backdropClassName?: string;
  /** Controls in the title bar, left of the close button (e.g. the search of the settings). */
  headerExtra?: ReactNode;
  /** false for a decision that has to be made (unreadable profile): no X, Escape and a tap beside it do nothing. */
  closable?: boolean;
  /** Symbol of the window (mixer, the playing app, the Discord server …); without it the EmberDeck mark. */
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  /** A window that draws itself completely ("Handy & Tablet"): the frame's work (name, close button, Tab, Escape) without
   * the class "dialog", so no rule for what stands in a dialog (its buttons, its fields) reaches it. */
  bare?: boolean;
  /** Shows a back button left of the title (sub-pages on small screens). */
  onBack?: () => void;
  /** Extra class on the dialog (e.g. the large approval dialog). */
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = closable ? onClose : () => undefined;
  const opened = useRef(performance.now());
  const titleId = useId(), subtitleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Every modal layer registers (overlayStack.ts); only the one on top answers Escape and keeps Tab inside.
    const unregister = root.current ? registerOverlay(root.current) : () => undefined;
    if (isTopOverlay(root.current)) root.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (!root.current || !isTopOverlay(root.current)) return;
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        closeRef.current();
      }
      // Focus left outside this layer (e.g. in the dialog below) comes back in with the next Tab.
      if (event.key === "Tab") keepTabInside(root.current, event);
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      unregister();
      // Back to what had the focus before; if that is gone, to the layer that is on top now.
      if (previous?.isConnected) previous.focus();
      else topOverlay()?.focus();
    };
  }, []);
  // Rendered into the app root: a dialog opened inside a card or another dialog would otherwise be
  // clipped by that container (transforms and container queries make it the fixed-position frame).
  return createPortal(
    <div
      className={`dialog-backdrop ${backdropClassName}`}
      onMouseDown={(event) => {
        // A tap on the backdrop closes, but not in the first moment: the second tap of a double tap on the button
        // that opened the dialog would otherwise close it again before anyone sees it.
        if (closable && event.target === event.currentTarget && performance.now() - opened.current >= confirmArmMs) onClose();
      }}
    >
      <GlassSurface
        className={`${bare ? "window-dialog" : `dialog ${wide ? "wide" : ""}`} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        ref={root}
      >
        <header className="dialog-header">
          {onBack && <button className="icon-button dialog-back" aria-label={t("Zurück")} onClick={onBack}><ArrowLeft size={22} /></button>}
          {/* The window's own symbol in a tile that follows the theme; the EmberDeck mark where nothing fits better. */}
          {icon ? <span className="dialog-icon" aria-hidden="true">{icon}</span> : <BrandMark size={26} className="dialog-logo" />}
          <div className="dialog-title">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p id={subtitleId}>{subtitle}</p>}
          </div>
          {headerExtra}
          {closable && <button
            className="icon-button"
            aria-label={t("Schließen")}
            onClick={onClose}
          >
            <X size={21} />
          </button>}
        </header>
        <div className="dialog-content"><DialogBoundary>{children}</DialogBoundary></div>
      </GlassSurface>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
/** Cancel / confirm row of a confirmation dialog. The confirm button only becomes active after a moment (confirmArmMs),
 *  so a double tap on the button that opened the dialog (touch screens report those easily) cannot confirm by accident;
 *  Cancel has the focus. A press that began before that moment never confirms, however long it is held. */
export function ConfirmActions({ label, danger = false, onCancel, onConfirm }: {
  label: string; danger?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const pressedTooSoon = useRef(false);
  const forgetPress = () => { pressedTooSoon.current = false; };
  useEffect(() => {
    const focus = window.setTimeout(() => cancel.current?.focus(), 0);
    const arm = window.setTimeout(() => setArmed(true), confirmArmMs);
    return () => { window.clearTimeout(focus); window.clearTimeout(arm); };
  }, []);
  return <div className="power-confirm">
    <button ref={cancel} className="secondary-button" onClick={onCancel}>{t("Abbrechen")}</button>
    <button className={`primary-button ${danger ? "danger" : ""}`} data-armed={armed} aria-disabled={!armed}
      onPointerDown={() => { pressedTooSoon.current = !armed; }}
      // A press that ends without a click (scrolled away, dragged off the button) must not count for the next one.
      onPointerCancel={forgetPress} onPointerLeave={(event) => { if (event.buttons) forgetPress(); }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        // A held key repeats: only a new press confirms.
        if (event.repeat) event.preventDefault(); else pressedTooSoon.current = !armed;
      }}
      onClick={() => {
        if (armed && !pressedTooSoon.current) onConfirm();
        forgetPress();
      }}>{label}</button>
  </div>;
}
