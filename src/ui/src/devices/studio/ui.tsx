// Small controls every part of the studio uses, in the app's colours: one of a few (Segmented), a search field and a panel
// at an element (Popover). Every target is at least 44 px, choices of one rank are equally wide (evenRow.ts), and the keys
// work as everywhere in the app (radioGroup.ts, overlayStack.ts).
import "../../locales/en-studio-shelf";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { freeHeight } from "../../freeHeight";
import { evenRow, nameWidth } from "../../evenRow";
import { t } from "../../i18n";
import { isTopOverlay, keepTabInside, registerOverlay } from "../../overlayStack";
import { useRadioGroup } from "../../radioGroup";
import "./ui.css";

export type Icon = ComponentType<{ size?: number | string; "aria-hidden"?: boolean | "true" }>;
export interface Option<T extends string> { id: T; label: string; icon?: Icon; disabled?: boolean; /** Why it cannot be chosen, or what it does. */ title?: string }

/** One of two to four: a bar with one field per option. Where the names do not fit beside each other, the fields stand in
 * rows; with `oneRow` the letters get a little smaller instead. */
export function Segmented<T extends string>({ label, options, value, onChange, oneRow = false, className = "" }: {
  /** What is chosen here (for screen readers). */
  label: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (id: T) => void;
  oneRow?: boolean;
  className?: string;
}) {
  const group = useRadioGroup(options.map((o) => o.id), value ?? undefined);
  return <div className={`studio-ui studio-segmented even-row ${className}`} role="radiogroup" aria-label={label} data-row={oneRow || undefined}
    style={evenRow(options.map((o) => (o.icon ? `${o.label}mmm` : o.label)))} onKeyDown={group.onKeyDown}>
    {options.map(({ id, label: name, icon: Symbol, disabled, title }, index) => <button key={id} type="button" role="radio" aria-checked={id === value} aria-disabled={disabled || undefined} title={title}
      tabIndex={group.tabIndex(index)} onClick={() => { if (!disabled && id !== value) onChange(id); }}>{Symbol && <Symbol size={18} aria-hidden="true" />}<span>{name}</span></button>)}
  </div>;
}

export function SearchField({ value, onChange, label, placeholder = label, className = "", ref }: {
  value: string; onChange: (value: string) => void; label: string; placeholder?: string; className?: string; ref?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  return <div className={`studio-ui studio-search ${className}`} style={{ "--search-em": nameWidth(placeholder, 1).toFixed(2) } as CSSProperties}>
    <Search size={18} aria-hidden="true" />
    <label htmlFor={id} className="sr-only">{label}</label>
    <input id={id} ref={ref} type="search" value={value} placeholder={placeholder} autoComplete="off" spellCheck={false} enterKeyHint="search" onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Escape" && value) { event.stopPropagation(); onChange(""); } }} />
    {value && <button type="button" aria-label={t("Suche leeren")} title={t("Suche leeren")} onClick={() => onChange("")}><X size={18} aria-hidden="true" /></button>}
  </div>;
}

export type Placement = "top" | "bottom" | "left" | "right";
interface Spot { left: number; top: number; placement: Placement }
const opposite: Record<Placement, Placement> = { top: "bottom", bottom: "top", left: "right", right: "left" };
/** Beside `at`, on the wanted side if there is room, else on another one; never outside the window. `level`: at its left or
 * right it starts at the same height instead of lying around its middle. */
export function spotFor(at: { left: number; top: number; width: number; height: number }, size: { width: number; height: number }, wanted: Placement, screen: { width: number; height: number }, level = false): Spot {
  const edge = 8, gap = 8, right = at.left + at.width, bottom = at.top + at.height;
  const room: Record<Placement, number> = { top: at.top - size.height - gap, bottom: screen.height - bottom - size.height - gap, left: at.left - size.width - gap, right: screen.width - right - size.width - gap };
  const placement = ([wanted, opposite[wanted], "bottom", "top", "right", "left"] as const).find((side) => room[side] >= edge) ?? (Object.keys(room) as Placement[]).reduce((best, side) => (room[side] > room[best] ? side : best));
  const inside = (value: number, own: number, all: number) => Math.max(edge, Math.min(all - own - edge, value));
  const beside = placement === "left" || placement === "right";
  return { placement,
    left: inside(beside ? (placement === "right" ? right + gap : at.left - size.width - gap) : at.left + at.width / 2 - size.width / 2, size.width, screen.width),
    top: inside(beside ? (level ? at.top : at.top + at.height / 2 - size.height / 2) : placement === "bottom" ? bottom + gap : at.top - size.height - gap, size.height, screen.height) };
}

export interface PopoverProps {
  open: boolean;
  /** The element it belongs to, or its place in the window. */
  anchor: RefObject<Element | null> | (() => DOMRect | null);
  label: string;
  onClose: () => void;
  placement?: Placement;
  /** At the left or right: starts at the height of its element (a menu), instead of lying around its middle. */
  level?: boolean;
  className?: string;
  children: ReactNode;
}
/** A small panel at an element. A press beside it, Escape and its element's own button close it; the focus goes back. Tab
 * stays inside while it is open. */
export function Popover({ open, ...props }: PopoverProps) {
  return open ? createPortal(<Panel {...props} />, document.querySelector(".app") ?? document.body) : null;
}
function Panel({ anchor, label, onClose, placement = "bottom", level = false, className = "", children }: Omit<PopoverProps, "open">) {
  const root = useRef<HTMLDivElement>(null), close = useRef(onClose), from = useRef(anchor);
  const [spot, setSpot] = useState<Spot | null>(null);
  useLayoutEffect(() => { close.current = onClose; from.current = anchor; });
  useLayoutEffect(() => {
    let frame = 0;
    const own = () => (typeof from.current === "function" ? from.current() : from.current.current?.getBoundingClientRect() ?? null);
    // It stays at its element while that moves or its own content grows.
    const follow = () => {
      const at = own(), box = root.current;
      if (at && box) {
        // A panel that can be higher than what a keyboard leaves takes this as its limit (ki-pop).
        const free = freeHeight();
        if (box.style.getPropertyValue("--free-height") !== `${free}px`) box.style.setProperty("--free-height", `${free}px`);
        const next = spotFor(at, { width: box.offsetWidth, height: box.offsetHeight }, placement, { width: window.innerWidth, height: free }, level);
        setSpot((old) => (old && old.left === next.left && old.top === next.top && old.placement === next.placement ? old : next));
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [placement, level]);
  const shown = !!spot;
  useEffect(() => {
    const box = root.current;
    if (!box || !shown) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null, unregister = registerOverlay(box);
    (box.querySelector<HTMLElement>("[data-autofocus]") ?? box).focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (!isTopOverlay(box)) return;
      if (event.key === "Tab" && !event.defaultPrevented) keepTabInside(box, event);
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      close.current();
    };
    const press = (event: PointerEvent) => {
      const target = event.target as Node, own = typeof from.current === "function" ? null : from.current.current;
      if (!box.contains(target) && !own?.contains(target)) close.current();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press, true);
      // Only when nothing else took the focus meanwhile (a press beside it on another control).
      const inside = !document.activeElement || document.activeElement === document.body || box.contains(document.activeElement);
      unregister();
      if (inside && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [shown]);
  return <div ref={root} className={`studio-ui studio-popover ${className}`} role="dialog" aria-label={label} tabIndex={-1} data-placement={spot?.placement}
    style={{ left: spot?.left ?? 0, top: spot?.top ?? 0, visibility: spot ? undefined : "hidden" } as CSSProperties}>{children}</div>;
}
