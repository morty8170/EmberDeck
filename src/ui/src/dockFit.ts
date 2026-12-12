// The menu bar shows icon and name per button while every name fits its button completely; otherwise (narrow or portrait
// screens, high scaling, long names in another language) all buttons show only their icon, never "Vi…" or a name on two
// lines. The names stay as accessible labels. Measured with the real font, again whenever the bar changes size.
import { useLayoutEffect, useState, type RefObject } from "react";

/** One button: the width its icon, gap, padding and name need on one line, and the width it has. */
export interface DockMeasure { need: number; width: number }

/** Names are shown only when every one of them fits (all or none: a mixed bar looks broken). */
export const dockFitsNames = (items: DockMeasure[]) => items.every((i) => i.need <= i.width);

let canvas: HTMLCanvasElement | undefined;
function textWidth(text: string, font: string): number {
  const context = (canvas ??= document.createElement("canvas")).getContext("2d");
  if (!context) return 0;
  context.font = font;
  return context.measureText(text).width;
}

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
    return [{ need: icon + gap + padding + textWidth(text, getComputedStyle(label).font) + 4, width: button.clientWidth }];
  });
}

/** True while the bar has to show icons only. `key` names what changes the names (items, language, editing, text size). */
export function useDockIconsOnly(ref: RefObject<HTMLElement | null>, key: string): boolean {
  const [iconsOnly, setIconsOnly] = useState(false);
  useLayoutEffect(() => {
    const dock = ref.current;
    if (!dock) return;
    const update = () => setIconsOnly(!dockFitsNames(measureDock(dock)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    return () => observer.disconnect();
  }, [ref, key]);
  return iconsOnly;
}
