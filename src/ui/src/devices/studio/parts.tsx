// Small parts of the studio's own bars: a page as calm blocks, a row that fades where it goes on.
import { memo, useCallback, useRef } from "react";
import { boxesOf } from "../layout/follow";
import { boardOf, type Side } from "../layout/types";
import type { Page } from "../../types";

/** Where the cards of a page lie on one side, as plain blocks: small, and there at once. */
export const PageBlocks = memo(function PageBlocks({ page, side, width, height }: { page: Page; side: Side; width: number; height: number }) {
  const { cols, rows } = boardOf(page, side), edge = Math.max(2, Math.min(width, height) * .06), gap = Math.max(1, Math.min(width, height) * .035);
  const x = (width - 2 * edge) / cols, y = (height - 2 * edge) / rows;
  return <svg className="st-blocks" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    {boxesOf(page, side).map((box) => <rect key={box.id} x={edge + box.x * x + gap / 2} y={edge + box.y * y + gap / 2} rx={Math.min(width, height) * .05}
      width={Math.max(1, box.w * x - gap)} height={Math.max(1, box.h * y - gap)} />)}
  </svg>;
});

/** For a list that scrolls: it fades where more of it is hidden, so nothing looks cut off. */
export function useFade<T extends HTMLElement>() {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((element: T | null) => {
    stop.current?.();
    stop.current = null;
    if (!element) return;
    const read = () => {
      const x = element.scrollWidth - element.clientWidth > 2, y = !x && element.scrollHeight - element.clientHeight > 2;
      const at = x ? element.scrollLeft : element.scrollTop, rest = x ? element.scrollWidth - element.clientWidth - at : element.scrollHeight - element.clientHeight - at;
      element.dataset.fade = x || y ? `${x ? "x" : "y"}${at > 2 ? "-start" : ""}${rest > 2 ? "-end" : ""}` : "";
    };
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read), list = new MutationObserver(read);
    read();
    size?.observe(element);
    list.observe(element, { childList: true });
    element.addEventListener("scroll", read, { passive: true });
    stop.current = () => { size?.disconnect(); list.disconnect(); element.removeEventListener("scroll", read); };
  }, []);
}
