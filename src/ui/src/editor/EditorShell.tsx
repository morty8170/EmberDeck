// The frame both editors share: a layer over the dimmed dashboard, the head with the widget's symbol and name of its kind,
// what is saved, undo, "Fertig", and two places: at the left the shelf or what is chosen, at the right the widget itself.
// Upright, and for a card far wider than high, the widget stands above (places.ts). It is a modal layer like every dialog (overlayStack.ts): Tab stays inside, and Escape goes
// back one step at a time (`onEscape`).
import "../locales/en-editors";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, CloudOff, LoaderCircle, Redo2, Settings2, Undo2, type LucideIcon } from "lucide-react";
import { useSaving } from "../DeckContext";
import { DialogBoundary } from "../ErrorBoundary";
import { t } from "../i18n";
import { isTextField } from "../keyboardFocus";
import { isTopOverlay, keepTabInside, registerOverlay } from "../overlayStack";
import { editorPlaces, type EditorPlaces, type Size } from "./places";
import { quietAt, quietStart } from "./hand";
import "./editor.css";

export interface EditorShellProps {
  /** Which of the two editors it is, for what only one of them has (shortcuts/shortcuts.css). */
  kind?: "shortcuts";
  icon: LucideIcon;
  title: string;
  /** The size of the card on the dashboard: the shelf leaves it as much room as it can. */
  card: Size;
  /** Something was changed here: there is a way back. */
  changed: boolean;
  /** What is seen is what the profile has: it says so. */
  saves: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** The settings of the whole widget. */
  settings?: { label: string; open: boolean; onToggle: () => void };
  onDone: () => void;
  /** One step back: true when there was one, else the editor closes. */
  onEscape: () => boolean;
  /** Said to a screen reader. */
  said: string;
  /** On little height the search stands in the head row: the left side draws it into this element. */
  left: (places: EditorPlaces, head: HTMLElement | null) => ReactNode;
  right: (places: EditorPlaces) => ReactNode;
  children?: ReactNode;
}

/** What was changed is saved by itself; here it says so. */
function Saved() {
  const saving = useSaving(), failed = saving === "Nicht gespeichert", busy = saving === "Speichert …", Icon = failed ? CloudOff : busy ? LoaderCircle : Check;
  // All its words lie on each other, so the place is always as wide as the longest and nothing beside it moves. In a narrow
  // window only the symbol shows, but never when something was not saved (editor.css).
  const now = saving || "Gespeichert";
  return <span className="we-saved" data-failed={failed || undefined} title={t(now)}><span className="sr-only" role="status">{failed ? t(now) : ""}</span><Icon size={17} aria-hidden="true" /><span className="we-saved-words" aria-hidden={failed || undefined}>{["Gespeichert", "Speichert …", "Nicht gespeichert"].map((text) => <span key={text} data-off={text !== now || undefined}>{t(text)}</span>)}</span></span>;
}

export function EditorShell({ kind, icon: Icon, title, card: { width: cardWidth, height: cardHeight }, changed, saves, canUndo, canRedo, onUndo, onRedo, settings, onDone, onEscape, said, left, right, children }: EditorShellProps) {
  const root = useRef<HTMLDivElement>(null), id = useId(), [head, setHead] = useState<HTMLElement | null>(null);
  const [places, setPlaces] = useState(() => editorPlaces(window.innerWidth, window.innerHeight, { width: cardWidth, height: cardHeight }));
  useLayoutEffect(() => {
    const element = root.current!;
    const measure = () => { const { clientWidth: w, clientHeight: h } = element; if (w && h) setPlaces((old) => { const next = editorPlaces(w, h, { width: cardWidth, height: cardHeight }); return JSON.stringify(old) === JSON.stringify(next) ? old : next; }); };
    measure();
    const size = new ResizeObserver(measure);
    size.observe(element);
    return () => size.disconnect();
  }, [cardWidth, cardHeight]);
  useLayoutEffect(() => registerOverlay(root.current!), []);
  useLayoutEffect(quietStart, []);
  // The app's messages stand over the widget, not over the shelf (editor.css).
  const { upright, left: width } = places;
  useLayoutEffect(() => {
    const { style, dataset } = document.documentElement;
    dataset.editor = upright ? "upright" : "";
    style.setProperty("--we-side", `${width}px`);
    return () => { delete dataset.editor; style.removeProperty("--we-side"); };
  }, [upright, width]);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isTopOverlay(root.current)) return;
    if (event.key === "Tab") { keepTabInside(root.current!, event); return; }
    if (event.key === "Escape") { event.stopImmediatePropagation(); if (!onEscape()) onDone(); return; }
    // In a field these keys belong to its text; in a search that has nothing to take back they belong to the widget.
    if (!(event.ctrlKey || event.metaKey) || event.altKey || (event.target instanceof HTMLElement && isTextField(event.target) && !event.target.closest("[data-idle]"))) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    // Not for the layout editor below as well (useEditorKeys listens on the window).
    event.preventDefault();
    event.stopImmediatePropagation();
    if (key === "y" || event.shiftKey) onRedo(); else onUndo();
  });
  useEffect(() => { document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey); }, []);
  return createPortal(<div ref={root} className="dialog-backdrop we-layer studio-ui" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} data-kind={kind} data-upright={places.upright || undefined} data-flat={places.flat || undefined}
    data-calm={places.calm || undefined} data-row={places.row || undefined} style={{ "--we-left": `${places.left}px`, "--we-most": `${places.most}px` } as CSSProperties} onContextMenu={(event) => { if (!isTextField(event.target as HTMLElement)) event.preventDefault(); }}>
    <header className="we-head">
      <Icon className="we-kind" size={26} aria-hidden="true" />
      <h1 id={id}>{title}</h1>
      <div ref={setHead} className="we-head-search" />
      {/* Their places are kept free, so nothing moves with the first change. */}
      <span className="we-status" data-off={!saves || undefined}><Saved /></span>
      <button type="button" className="we-icon" aria-label={t("Rückgängig")} title={t("Rückgängig")} data-off={!changed || undefined} disabled={!canUndo} onClick={onUndo}><Undo2 size={21} aria-hidden="true" /></button>
      <button type="button" className="we-icon" aria-label={t("Wiederholen")} title={t("Wiederholen")} data-off={!canRedo || undefined} disabled={!canRedo} onClick={onRedo}><Redo2 size={21} aria-hidden="true" /></button>
      {settings && <button type="button" className="we-icon" aria-label={settings.label} title={settings.label} aria-pressed={settings.open} onClick={settings.onToggle}><Settings2 size={21} aria-hidden="true" /></button>}
      <button type="button" className="we-done" onClick={(event) => { if (event.detail) quietAt({ x: event.clientX, y: event.clientY }, ".we-layer:not([data-leaving])"); onDone(); }}>{t("Fertig")}</button>
    </header>
    <DialogBoundary>
      <aside className="we-left">{left(places, head)}</aside>
      <section className="we-right" aria-label={t("Dein Widget")}>{right(places)}</section>
      {children}
    </DialogBoundary>
    <p className="sr-only" role="status">{said}</p>
  </div>, document.querySelector(".app") ?? document.body);
}
