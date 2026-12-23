// The menu bar shows icon and name per button while every name fits its button completely; otherwise (narrow or portrait
// screens, high scaling, long names in another language) all buttons show only their icon, never "Vi…" or a name on two
// lines. The names stay as accessible labels. Measured with the real font, again whenever the bar changes size. The layout
// editor's bar has more to say: there the names go below their icons before they go away.
import { useLayoutEffect, useState, type RefObject } from "react";
import { textWidth } from "./textWidth";

/** One button: the width its icon, gap, padding and name need on one line, and the width it has. */
export interface DockMeasure { need: number; width: number }

/** Names are shown only when every one of them fits (all or none: a mixed bar looks broken). */
export const dockFitsNames = (items: DockMeasure[]) => items.every((i) => i.need <= i.width);

/** Measures the buttons of the bar. Hidden names are measured too (their font is still computed), so switching to
 * icons only does not change the result and the bar never flips back and forth. */
export function measureDock(dock: HTMLElement): DockMeasure[] {
  return [...dock.querySelectorAll<HTMLElement>(":scope > .touch-action")].flatMap((button) => {
    const label = button.querySelector<HTMLElement>(":scope > span:not(.badge):not(.unread-dot)");
    const text = label?.textContent?.trim();
    if (!label || !text) return [];
    const style = getComputedStyle(button);
    const icon = button.querySelector("svg")?.getBoundingClientRect().width ?? 0;
    const gap = parseFloat(style.columnGap) || 0;
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    // The font shorthand can be empty for a variable font with tabular figures.
    // Canvas would then silently measure with its default 10px sans-serif.
    const face = getComputedStyle(label);
    const font = `${face.fontStyle} ${face.fontWeight} ${face.fontSize} ${face.fontFamily}`;
    return [{ need: icon + gap + padding + textWidth(text, font) + 4, width: button.clientWidth }];
  });
}

/** A button of the layout editor's bar: the width it needs with its name beside the icon, and with the name below it.
 * `minor`: undo, redo and discard, whose icons say enough on their own. */
export interface EditMeasure { beside: number; below: number; minor: boolean }
/** Where the names of the layout editor's bar stand: beside their icons, below them, below those of the main steps only, or
 * nowhere. The buttons are equally wide and share `room`; a minor one without its name takes `small`. */
export type EditNames = "beside" | "below" | "main" | "none";
export function editNames(items: readonly EditMeasure[], room: number, small: number): EditNames {
  const main = items.filter((i) => !i.minor);
  const widest = (list: readonly EditMeasure[], where: "beside" | "below") => Math.max(0, ...list.map((i) => i[where]));
  if (widest(items, "beside") * items.length <= room) return "beside";
  if (widest(items, "below") * items.length <= room) return "below";
  return widest(main, "below") * main.length + small * (items.length - main.length) <= room ? "main" : "none";
}

/** Counted from the whole bar and both text sizes (design/cardTools.css), not from the buttons as they stand, so the answer
 * is the same whatever the bar shows now. */
function measureEditBar(dock: HTMLElement): EditNames {
  const style = getComputedStyle(dock), px = (value: string) => parseFloat(value) || 0, scale = px(style.getPropertyValue("--font-scale")) || 1;
  const wide = (text: string, size: number) => textWidth(text, `600 ${size}px ${style.fontFamily}`);
  const buttons = [...dock.querySelectorAll<HTMLElement>(":scope > .touch-action")];
  const title = dock.querySelector<HTMLElement>(":scope > .edit-title")?.offsetWidth ?? 0;
  const room = dock.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - title - px(style.columnGap) * buttons.length;
  return editNames(buttons.map((button) => {
    const name = button.querySelector(":scope > span")?.textContent ?? "";
    return { beside: wide(name, Math.min(25, Math.max(14, 13 * scale))) + 56, below: wide(name, Math.max(12, 12 * scale)) + 12, minor: button.classList.contains("edit-minor") };
  }), room, 50);
}

/** The bar's class for what its buttons can show: "icons-only" for the menu bar when a name does not fit, "names-below" and
 * "names-main" for the layout editor's. `key` names what changes the names (items, language, editing, text size). */
export function useDockNames(ref: RefObject<HTMLElement | null>, key: string, editing: boolean): string {
  const [names, setNames] = useState<EditNames>("beside");
  useLayoutEffect(() => {
    const dock = ref.current;
    if (!dock) return;
    const update = () => setNames(editing ? measureEditBar(dock) : dockFitsNames(measureDock(dock)) ? "beside" : "none");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [ref, key, editing]);
  return { beside: "", below: "names-below", main: "names-below names-main", none: "icons-only" }[names];
}
/** The menu bar's sample in the settings (dialogs/DashboardSettings.tsx): true while it has room for icons only. */
export const useDockIconsOnly = (ref: RefObject<HTMLElement | null>, key: string) => useDockNames(ref, key, false) === "icons-only";
