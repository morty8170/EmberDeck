// How many tiles of a card's grid fit without scrolling (Home switches): when more are chosen, the last place becomes
// "+N" with a list of all, like the mixer ("+N") and the shortcuts ("Alle N"), instead of tiles hidden below the edge.
import { useEffect, useState } from "react";

/** Columns as rendered times the rows of at least `rowHeight` px. Infinity while the grid has no height yet (not laid
 * out, or a test without layout), so nothing is hidden by mistake. */
export function gridCapacity(height: number, columns: string, rowGap: string, rowHeight: number): number {
  if (!(height > 0)) return Infinity;
  const cols = Math.max(1, columns.split(" ").filter(Boolean).length);
  const gap = parseFloat(rowGap) || 8;
  return cols * Math.max(1, Math.floor((height + gap) / (rowHeight + gap)));
}

/** Tiles that fit into `element` (a CSS grid), measured again whenever its size changes. */
export function useGridCapacity(element: HTMLElement | null, rowHeight: number): number {
  const [capacity, setCapacity] = useState(Infinity);
  useEffect(() => {
    if (!element) return;
    const measure = () => {
      const style = getComputedStyle(element);
      setCapacity(gridCapacity(element.getBoundingClientRect().height, style.gridTemplateColumns, style.rowGap, rowHeight));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [element, rowHeight]);
  return capacity;
}

/** The tiles to show and how many go behind "+N" (that tile takes the last place). */
export function overflowSplit<T>(items: T[], capacity: number): { shown: T[]; more: number } {
  if (items.length <= capacity) return { shown: items, more: 0 };
  const shown = items.slice(0, Math.max(0, capacity - 1));
  return { shown, more: items.length - shown.length };
}
