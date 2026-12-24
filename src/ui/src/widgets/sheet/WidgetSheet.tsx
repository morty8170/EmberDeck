// The widget sheet (lane L9a "Das Ding selbst ist der Knopf", rule 2 "Nur Blätter scrollen"): what does not fit a card
// on a phone or tablet becomes "+N", and tapping it opens this sheet with everything – the only place a widget's
// content may scroll (cards never scroll, decision E8). Inside it the same direct gestures apply as on the card.
//
// - Placement: from the bottom on a phone (upright or turned) and on a tablet held upright; a side panel at the right on
//   a tablet held across (sheetPlacement: short side 600 CSS px or more, wider than high). Follows turning at once.
// - A modal dialog (role dialog, aria-modal, named by its title): the focus moves into it, Tab stays inside, and when it
//   closes the focus goes back to what opened it (or `returnFocus`). It registers in the overlay stack (overlayStack.ts)
//   like every Dialog, so a confirmation opened from it lies above it and answers Escape first.
// - Closes with Escape, its close button (44 px, „Schließen“), a tap beside it (not in its first 450 ms: the second tap
//   of a double tap on "+N" must not close it at once) and the phone's back: on a phone or tablet (role "remote") it
//   adds one browser history entry while open, so the browser's back leaves the sheet first; closed otherwise, it takes
//   that entry back. The Android app owns its back button and asks the page first with the window event
//   SHEET_BACK_EVENT ("emberdeck-back", cancelable): the top sheet closes and marks it handled (preventDefault). With a
//   dialog over the sheet (a confirmation opened from it) back closes that dialog first (Escape through the overlay
//   stack) and the sheet keeps its entry. Never a history entry on the panel or in the device centre's preview (a frame
//   of the panel).
// - A second level in the same sheet (a server's voice channels, remote/DiscordSheet.tsx): while `onBack` is given, the head
//   begins with a back button (44 px, „Zurück“), which has the focus, and every way back above leads there first instead of
//   closing. It has a history entry of its own, added by the tap that opened it: browsers skip entries a page adds while
//   it goes back. The content puts the focus and its scroll position back.
// - A field to type in stands in `foot`, below the part that scrolls: always in reach, and the last entry right above it.
//   The sheet keeps to the room an on-screen keyboard leaves (window.visualViewport; the page itself keeps its height
//   then), with a low head where that is little (a phone held sideways).
// - Rendered into the page's root (.app) like Dialog, so it has the theme, the text size (--font-scale) and the safe
//   area (--safe-*, remote.css) of the page. Its taps, touches and clicks never reach the card it belongs to (React
//   passes a portal's events to its parents). Layer: --z-sheet, below the dialogs (base.css). Motion only without
//   "reduce motion" (the system's and EmberDeck's own .reduce-motion). Solid surface, no glass (DESIGN_SYSTEM.md).
//
// API
//   <WidgetSheet title subtitle? icon? headerExtra? foot? returnFocus? className? onBack? onClose>{children}</WidgetSheet>
//   sheetPlacement(width, height): "bottom" | "side"
//   SHEET_BACK_EVENT
//   useInSheet(): boolean   true inside a sheet's body – values dragged there go sideways (axis "x"), the body scrolls
//                           up and down; on a card (never scrolls) a value may go up and down (decision of fix round 1)
//
// Example ("+5" of the Discord card, widgets/direct/README.md):
//   const [open, setOpen] = useState(false);
//   const more = useRef<HTMLButtonElement>(null);
//   <button ref={more} onClick={() => setOpen(true)} aria-label={moreLabel}>+5</button>
//   {open && <WidgetSheet title={channel} subtitle={countText} returnFocus={more} onClose={() => setOpen(false)}>…</WidgetSheet>}
//   (Safari does not focus a tapped button: pass `returnFocus` so the focus still goes back to "+5".)
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";
import { t } from "../../i18n";
import { isTextField } from "../../keyboardFocus";
import { isTopOverlay, keepTabInside, registerOverlay, topOverlay } from "../../overlayStack";
import { pageSize } from "../../pageSize";
import { APP_BACK_EVENT } from "../../remote/appBack";
import { viewportForm } from "../../remote/device";
import { hostRole } from "../../transport";
import "./sheet.css";

/** The window event the Android app dispatches (cancelable) before its own back handling (remote/appBack.ts); a sheet
 * that closes on it calls preventDefault, so `!dispatchEvent(...)` tells the app it was handled. */
export const SHEET_BACK_EVENT = APP_BACK_EVENT;

export type SheetPlacement = "bottom" | "side";
/** Side panel on a tablet held across (short side 600 CSS px or more, remote/device.ts viewportForm), else from the
 * bottom. */
export const sheetPlacement = (width: number, height: number): SheetPlacement =>
  viewportForm(width, height) === "tablet" && width > height ? "side" : "bottom";

const placementNow = () => { const { width, height } = pageSize(); return sheetPlacement(width, height); };

/** What the on-screen keyboard covers of the page above and below, in CSS px: nothing while no text field has the focus or
 * the page is enlarged with two fingers. */
function covered(): { top: number; bottom: number } {
  const view = window.visualViewport;
  if (!view || Math.abs(view.scale - 1) > .02 || !isTextField(document.activeElement as HTMLElement | null)) return { top: 0, bottom: 0 };
  return { top: Math.max(0, Math.round(view.offsetTop)), bottom: Math.max(0, Math.round(window.innerHeight - view.offsetTop - view.height)) };
}
/** Below this height (CSS px) the sheet's head gets low. */
const LOW = 270;

const InSheet = createContext(false);
/** True inside a sheet's body. The sheet scrolls up and down, so a value dragged there goes sideways
 * (useDirectGesture `drag.axis: useInSheet() ? "x" : "y"`); on the card, which never scrolls, it may go up and down. */
export const useInSheet = () => useContext(InSheet);
/** The first moment after opening in which a tap beside the sheet does not close it (ms). */
const OPEN_GUARD_MS = 450;

export interface WidgetSheetProps {
  title: string;
  subtitle?: string;
  /** A small symbol before the title (the widget's). */
  icon?: ReactNode;
  /** Controls in the head left of the close button (e.g. the call's small red "Verlassen"). */
  headerExtra?: ReactNode;
  /** Below the part that scrolls (a field for a new entry). */
  foot?: ReactNode;
  /** Where the focus goes when it closes; default: what had the focus when it opened. */
  returnFocus?: RefObject<HTMLElement | null>;
  className?: string;
  /** The sheet shows a second level: the way back to the first one. */
  onBack?: () => void;
  onClose: () => void;
  children: ReactNode;
}

let sheetCount = 0;
/** Back steps (popstate) one open sheet already answered: with sheets over each other only one acts on it. */
const answeredBacks = new WeakSet<Event>();

export function WidgetSheet({ title, subtitle, icon, headerExtra, foot, returnFocus, className = "", onBack, onClose, children }: WidgetSheetProps) {
  const panel = useRef<HTMLElement>(null), backdrop = useRef<HTMLDivElement>(null), below = useRef<HTMLDivElement>(null), backButton = useRef<HTMLButtonElement>(null);
  const titleId = useId(), subtitleId = useId();
  const [placement, setPlacement] = useState<SheetPlacement>(placementNow);
  const opened = useRef(performance.now());
  const close = useRef(onClose), back = useRef(onBack), deeper = !!onBack;
  close.current = onClose;
  back.current = onBack;
  // What opened it, taken before the focus moves in (StrictMode runs the effect twice; the first value counts).
  const opener = useRef<HTMLElement | null>(null);
  if (opener.current === null && typeof document !== "undefined" && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
  /** A field in it that took the focus as it opened: it keeps it (also after StrictMode's test run of the effects). */
  const first = useRef<HTMLElement | null>(null);

  // Layer, focus, Escape and Tab (as Dialog), turning.
  useEffect(() => {
    const root = panel.current;
    const unregister = root ? registerOverlay(root) : () => undefined;
    if (root?.contains(document.activeElement)) first.current = document.activeElement as HTMLElement;
    else if (isTopOverlay(root)) (first.current ?? root)?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (!root || !isTopOverlay(root)) return;
      if (event.key === "Escape") { event.stopImmediatePropagation(); (back.current ?? close.current)(); }
      if (event.key === "Tab") keepTabInside(root, event);
    };
    const turned = () => setPlacement(placementNow());
    document.addEventListener("keydown", key);
    window.addEventListener("resize", turned);
    window.addEventListener("orientationchange", turned);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", turned);
      window.removeEventListener("orientationchange", turned);
      unregister();
    };
  }, []);

  // The room beside an on-screen keyboard: right on the element, it follows the keyboard's movement.
  useEffect(() => {
    const view = window.visualViewport, el = backdrop.current, page = document.documentElement.style;
    if (!el) return;
    const follow = () => {
      const { top, bottom } = covered();
      el.style.setProperty("--covered-top", `${top}px`);
      el.style.setProperty("--covered-bottom", `${bottom}px`);
      // Messages stand above both (sheet.css).
      page.setProperty("--sheet-covers", `${bottom + (below.current?.offsetHeight ?? 0)}px`);
      el.toggleAttribute("data-covered", top + bottom > 0);
      el.toggleAttribute("data-low", window.innerHeight - top - bottom < LOW);
    };
    follow();
    view?.addEventListener("resize", follow);
    view?.addEventListener("scroll", follow);
    window.addEventListener("resize", follow);
    el.addEventListener("focusin", follow);
    el.addEventListener("focusout", follow);
    return () => {
      page.removeProperty("--sheet-covers");
      view?.removeEventListener("resize", follow);
      view?.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
      el.removeEventListener("focusin", follow);
      el.removeEventListener("focusout", follow);
    };
  }, []);

  // Back. One history entry on a phone or tablet, pushed a moment after opening (so StrictMode's test run of the
  // effect pushes nothing), taken back when the sheet closes in another way; the Android app's event. The second level
  // has one more (`level`), taken back when it is left in another way; closing from there takes both back at once.
  const level = useRef<(entered: boolean) => void>(() => undefined);
  useEffect(() => {
    const token = `sheet-${++sheetCount}`;
    let pushed = false, popped = false, second = false, entering = 0;
    const entry = () => history.state as { emberdeckSheet?: string; emberdeckSheetLevel?: string } | null;
    const ownEntry = () => entry()?.emberdeckSheet === token, ownSecond = () => entry()?.emberdeckSheetLevel === token;
    const push = () => {
      try { history.pushState({ ...entry(), emberdeckSheet: token }, ""); pushed = true; } catch { /* no history here */ }
    };
    const pushSecond = () => {
      try { history.pushState({ ...entry(), emberdeckSheetLevel: token }, ""); second = true; } catch { /* no history here */ }
    };
    level.current = (entered) => {
      window.clearTimeout(entering);
      if (entered && !second && hostRole() === "remote") entering = window.setTimeout(() => { if (ownEntry()) pushSecond(); }, 0);
      if (entered || !second) return;
      second = false;
      if (ownSecond()) history.back();
    };
    const timer = hostRole() === "remote" ? window.setTimeout(push, 0) : 0;
    // A dialog over the sheet (a confirmation opened from it) is closed by back first: it answers Escape like every
    // Dialog in the overlay stack, and the sheet keeps its entry for the next back.
    const coveredByDialog = () => {
      const top = topOverlay();
      return !!top && top !== panel.current && !top.classList.contains("widget-sheet");
    };
    const closeDialogOnTop = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    const popstate = (event: PopStateEvent) => {
      if (!pushed || answeredBacks.has(event)) return;
      if (ownEntry()) {
        if (!second || ownSecond()) return;
        answeredBacks.add(event);
        if (coveredByDialog()) { closeDialogOnTop(); pushSecond(); return; }
        second = false;
        back.current?.();
        return;
      }
      answeredBacks.add(event);
      if (coveredByDialog()) { closeDialogOnTop(); push(); return; }
      popped = true;
      close.current();
    };
    const appBack = (event: Event) => {
      if (event.defaultPrevented || !panel.current) return;
      const top = topOverlay();
      if (top !== panel.current && !coveredByDialog()) return;
      event.preventDefault();
      if (top !== panel.current) closeDialogOnTop(); else (back.current ?? close.current)();
    };
    window.addEventListener("popstate", popstate);
    window.addEventListener(SHEET_BACK_EVENT, appBack);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(entering);
      window.removeEventListener("popstate", popstate);
      window.removeEventListener(SHEET_BACK_EVENT, appBack);
      if (pushed && !popped && ownEntry()) { if (ownSecond()) history.go(-2); else history.back(); }
    };
  }, []);
  useEffect(() => {
    level.current(deeper);
    if (!deeper) return;
    const root = panel.current;
    backButton.current?.focus({ preventScroll: true });
    // The button goes with its level: the focus stays in the sheet until the content places it.
    return () => { if (root?.isConnected && !root.contains(document.activeElement)) root.focus({ preventScroll: true }); };
  }, [deeper]);

  // The focus goes back to what opened it.
  useEffect(() => () => {
    const target = returnFocus?.current ?? opener.current;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }, [returnFocus]);

  // A portal passes its events to the React parents (the card, the grid, the page swipe): they end here.
  const keep = (event: SyntheticEvent) => event.stopPropagation();
  const host = typeof document === "undefined" ? null : document.querySelector(".app") ?? document.body;
  if (!host) return null;
  return createPortal(
    <div ref={backdrop} className="widget-sheet-backdrop" data-placement={placement}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && performance.now() - opened.current > OPEN_GUARD_MS) close.current();
      }}
      onPointerDown={keep} onPointerUp={keep} onMouseDown={keep} onTouchStart={keep} onTouchMove={keep} onTouchEnd={keep} onContextMenu={keep}>
      <section ref={panel} className={`widget-sheet ${className}`.trim()} data-placement={placement} role="dialog" aria-modal="true"
        aria-labelledby={titleId} aria-describedby={subtitle ? subtitleId : undefined} tabIndex={-1}>
        <header className="widget-sheet-head">
          {onBack && <button ref={backButton} type="button" className="widget-sheet-back" aria-label={t("Zurück")} onClick={() => back.current?.()}><ChevronLeft size={22} aria-hidden="true" /></button>}
          {icon && <span className="widget-sheet-icon" aria-hidden="true">{icon}</span>}
          <div className="widget-sheet-heading">
            <h2 id={titleId} className="widget-sheet-title">{title}</h2>
            {subtitle && <p id={subtitleId} className="widget-sheet-subtitle">{subtitle}</p>}
          </div>
          {headerExtra}
          <button type="button" className="widget-sheet-close" aria-label={t("Schließen")} onClick={() => close.current()}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="widget-sheet-body"><InSheet.Provider value={true}>{children}</InSheet.Provider></div>
        {foot && <div ref={below} className="widget-sheet-foot"><InSheet.Provider value={true}>{foot}</InSheet.Provider></div>}
      </section>
    </div>,
    host,
  );
}
