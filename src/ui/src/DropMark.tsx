// What letting go of a card would do, written on the page while it is in the hand (Grid.tsx): the card it changes places with,
// or why nothing is possible there. Where it lands shows GridStack's empty frame, and the others lie as they would then. Comes
// with the editor's tools (CardTools.tsx) and brings the drag itself with it (gridDrag.ts).
import "./locales/en-grid-drop";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { GridStack } from "gridstack";
import { ArrowLeftRight } from "lucide-react";
import { dragByAim, type GridDrag, type Mark, type Raster } from "./gridDrag";
import { t } from "./i18n";
import type { Placement } from "./portrait";

export function DropMark({ grid, places, cols, rows, factor, least }: {
  grid: RefObject<GridStack | null>;
  /** Every card shown, in the raster shown. */
  places: ReadonlyMap<string, Placement>;
  cols: number;
  rows: number;
  /** Cells of this raster in a coarse one (gridUnit.ts). */
  factor: 1 | 2;
  least: ReadonlyMap<string, { minW: number; minH: number }>;
}) {
  const [mark, setMark] = useState<Mark | null>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const raster = useRef<Raster>(null!);
  raster.current = { board: { cols, rows, factor }, least: (id) => { const own = least.get(id); return { w: own?.minW ?? 1, h: own?.minH ?? 1 }; } };
  const drag = useRef<GridDrag | null>(null);
  // Before Grid.tsx compares the page with GridStack's places (a layout effect of its own, after this one).
  useLayoutEffect(() => { drag.current?.update(places); }, [places]);
  // Grid.tsx has made its GridStack by now, in a layout effect. Another one comes with another `key` of this part.
  useEffect(() => {
    if (!grid.current) return;
    const own = drag.current = dragByAim(grid.current, () => raster.current, setMark);
    return () => { drag.current = null; own.end(); };
  }, [grid]);
  // The words stand on the other card, or above the pointer where a finger does not cover them; always inside the page.
  useLayoutEffect(() => {
    const el = note.current, area = el?.closest<HTMLElement>(".grid-stack");
    if (!mark || !el || !area) return;
    const { clientWidth, clientHeight } = area, { x, y, w, h } = mark.place, left = x * clientWidth / cols, top = y * clientHeight / rows;
    const inside = (at: number, size: number, all: number) => Math.max(6, Math.min(all - size - 6, at));
    const above = Math.min(top + 14, mark.pointer.y - el.offsetHeight - 34), below = Math.max(top + h * clientHeight / rows - el.offsetHeight - 14, mark.pointer.y + 34);
    el.style.left = `${inside(left + (w * clientWidth / cols - el.offsetWidth) / 2, el.offsetWidth, clientWidth) - left}px`;
    el.style.top = `${inside(mark.kind === "swap" ? top + (h * clientHeight / rows - el.offsetHeight) / 2 : above >= 6 ? above : below, el.offsetHeight, clientHeight) - top}px`;
  }, [mark, cols, rows]);
  if (!mark) return null;
  const { x, y, w, h } = mark.place;
  return <div className="grid-drop-mark" data-kind={mark.kind} style={{ "--x": x, "--y": y, "--w": w, "--h": h } as CSSProperties}>
    <p ref={note} className="grid-drop-badge" role="status">{mark.kind === "swap" ? <><ArrowLeftRight size={19} aria-hidden="true" />{t("Tauschen")}</>
      : mark.kind === "small" ? t("Kein Tausch: „{name}“ passt nicht auf den anderen Platz.", { name: mark.name }) : t("Kein Platz")}</p>
  </div>;
}
