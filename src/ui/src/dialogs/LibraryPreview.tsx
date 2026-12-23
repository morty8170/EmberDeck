// The widget library's preview (0.34): the chosen widget as the dashboard will draw it – the same WidgetGrid card and
// WidgetContent with the real data, in the current theme – at the size it gets in the raster shown, scaled down into the
// box (never enlarged) and inert (no taps, no focus, hidden from screen readers; the library says the size in words).
// The card is laid out on a stage as large as the dashboard, so it gets exactly its real pixel size; the box shows only
// the card. Only the chosen widget reads its data (its demand leases end when it unmounts); the list's small pictures
// (`miniature`) ask the host for nothing. Beside it the small map of the page shows where the widget goes.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FilePlus2 } from "lucide-react";
import { WidgetGrid } from "../Grid";
import { rasterSize, rasterUnit, type Raster } from "../layoutEdit";
import type { Page, Widget } from "../types";
import { WidgetIcon } from "../widgets";
import { t } from "../i18n";
import { StillPreviewContext } from "../widgetContext";
import { cellsOnPage } from "./librarySizes";

const noop = () => undefined;

/** Pixel size of the dashboard's grid on the panel (what a new widget's cells are measured against); before the grid is
 * there (tests, another view) the window minus the menu bar, in the shape of the raster. */
export function useDashboardArea(raster: Raster) {
  const read = () => {
    const grid = document.querySelector<HTMLElement>(".app .workspace .dashboard > .grid-stack");
    if (grid && grid.clientWidth > 200 && grid.clientHeight > 120) return { w: grid.clientWidth, h: grid.clientHeight };
    const w = Math.max(640, window.innerWidth - 28), h = Math.max(360, window.innerHeight - 96);
    return raster.portrait === (h > w * 1.05) ? { w, h } : { w: h, h: w };
  };
  const [area, setArea] = useState(read);
  useEffect(() => {
    const on = () => setArea((old) => { const next = read(); return next.w === old.w && next.h === old.h ? old : next; });
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
    // read() depends on the raster's orientation only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raster.portrait]);
  return area;
}

/** Cells of the widget in the raster shown (portrait: its own portrait place). */
function widgetCells(widget: Widget, raster: Raster) {
  if (raster.portrait && widget.portrait) return { w: widget.portrait.w, h: widget.portrait.h };
  const { scale } = rasterSize(raster);
  return { w: widget.w / scale, h: widget.h };
}

export function LivePreview({ widget, raster, gap, area, label, miniature = false }: {
  miniature?: boolean;
  /** The widget as it would be added, at x 0, y 0 (portrait: with its portrait place at 0, 0). */
  widget: Widget;
  raster: Raster;
  gap: number;
  /** The dashboard's size in CSS pixels. */
  area: { w: number; h: number };
  /** Name of the widget (for the card's own accessible name inside the hidden stage). */
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setSpace((old) => old.w === element.clientWidth && old.h === element.clientHeight ? old : { w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { cols, rows } = rasterSize(raster);
  const cells = widgetCells(widget, raster);
  const card = { w: area.w / cols * cells.w, h: area.h / rows * cells.h };
  // Whole card visible, centred; never larger than on the dashboard (it is shown at its real size where it fits).
  const inset = miniature ? 4 : 24;
  const room = { w: Math.max(0, space.w - inset), h: Math.max(0, space.h - inset) };
  const scale = card.w > 0 && card.h > 0 && room.w > 0 && room.h > 0 ? Math.min(1, room.w / card.w, room.h / card.h) : 0;
  const x = (space.w - card.w * scale) / 2, y = (space.h - card.h * scale) / 2;
  const page: Page = { id: "library-preview", name: label, widgets: [widget], ...(rasterUnit(raster).fine ? { fine: true as const } : {}) };
  return <div ref={box} className="library-preview-box" data-scale={scale ? scale.toFixed(2) : undefined}>
    {scale > 0 && <StillPreviewContext value={miniature}><div className="library-stage" inert aria-hidden="true"
      style={{ width: area.w, height: area.h, transform: `translate(${x}px, ${y}px) scale(${scale})` }}>
      <WidgetGrid key={`${widget.kind}:${raster.portrait ? "p" : "l"}:${raster.columns}:${cells.w}x${cells.h}`} page={page} editing={false} gap={gap} columns={raster.columns}
        orientation={raster.portrait ? "portrait" : "landscape"} onLayout={noop} onConfigure={noop} onOpenWidget={noop} />
    </div></StillPreviewContext>}
  </div>;
}

/** The box without a live widget, while the choice settles (moving through the list). */
export function PreviewStandIn({ widget, label }: { widget: Widget; label: string }) {
  return <div className="library-preview-box stand-in">
    <div className="library-stand-in" aria-hidden="true">
      <span className="library-icon big" aria-hidden="true"><WidgetIcon kind={widget.kind} /></span>
      <strong aria-hidden="true">{label}</strong>
    </div>
  </div>;
}

/** Small map of the page in the raster shown: the widgets there as calm blocks, the new one in the accent at the place it
 * gets, or alone on a new page. Decoration for the eye; the library says the same in words. */
export function PageMap({ widgets, placed, raster, area, newPage }: {
  /** The page's widgets now. */
  widgets: Widget[];
  /** The new widget at its place (on the page, or on the new page). */
  placed: Widget;
  raster: Raster;
  area: { w: number; h: number };
  newPage: boolean;
}) {
  const { cols, rows } = rasterSize(raster);
  const others = newPage ? [] : cellsOnPage(widgets, raster);
  const own = cellsOnPage([placed], raster)[0] ?? { x: 0, y: 0, ...widgetCells(placed, raster) };
  // In the shape of the dashboard, at most 168 px wide and 120 px high (a portrait page stays a small upright map).
  const width = Math.round(Math.min(168, 120 * area.w / Math.max(1, area.h)));
  return <div className={`library-map ${newPage ? "new-page" : ""}`} aria-hidden="true"
    style={{ width: `min(100%, ${width}px)`, aspectRatio: `${area.w} / ${area.h}`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
    {others.map((cell) => <i key={cell.id} style={{ gridColumn: `${cell.x + 1} / span ${cell.w}`, gridRow: `${cell.y + 1} / span ${cell.h}` }} />)}
    <b style={{ gridColumn: `${own.x + 1} / span ${own.w}`, gridRow: `${own.y + 1} / span ${own.h}` }}><WidgetIcon kind={placed.kind} /></b>
    {newPage && <span className="library-map-new"><FilePlus2 size={14} />{t("Neue Seite")}</span>}
  </div>;
}
