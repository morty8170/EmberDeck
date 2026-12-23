// The tools of the chosen card in the layout editor (Grid.tsx): its name, its settings and removing it. They stand beside
// the card (editToolsPlace.ts), one card at a time: the content keeps the size and look of the dashboard, and the resize grip
// in the card's corner stays free. They belong to the card's element, so they move and are dragged with it.
import "./design/cardTools.css";
import { useLayoutEffect, useRef } from "react";
import { GripHorizontal, Settings2, Trash2 } from "lucide-react";
import { toolsPlace } from "./editToolsPlace";
import type { Placement } from "./portrait";
import { t } from "./i18n";

export { DropMark } from "./DropMark";
export { EditHint } from "./EditHint";

export function CardTools({ place, others, cols, rows, gap, label, onConfigure, onRemove }: {
  /** The card's cells and those of the other cards, in the raster shown. */
  place: Placement;
  others: Placement[];
  cols: number;
  rows: number;
  gap: number;
  label: string;
  onConfigure: () => void;
  /** Asks before it removes the card; without it the tools offer the settings only. */
  onRemove?: () => void;
}) {
  const tools = useRef<HTMLDivElement>(null);
  // From the cells, not from the card on screen: GridStack moves the cards after this effect. On every render (a new
  // place, a longer name) and when the window changes.
  useLayoutEffect(() => {
    const el = tools.current, area = el?.closest(".grid-stack");
    if (!area || !el) return;
    const follow = () => {
      const w = area.clientWidth / cols, h = area.clientHeight / rows;
      const box = (p: Placement): Placement => ({ x: p.x * w, y: p.y * h, w: p.w * w, h: p.h * h });
      const card = box(place);
      const at = toolsPlace(card, others.map(box), { w: area.clientWidth, h: area.clientHeight }, { w: el.offsetWidth, h: el.offsetHeight }, gap / 2);
      el.style.left = `${at.x - card.x}px`;
      el.style.top = `${at.y - card.y}px`;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(area);
    observer.observe(el);
    return () => observer.disconnect();
  });
  return <div ref={tools} className="widget-edit-tools" role="group" aria-label={label}>
    <GripHorizontal size={20} className="drag-grip" aria-hidden="true" />
    <span className="widget-edit-name" aria-hidden="true">{label}</span>
    <button className="icon-button small" aria-label={t("{name} konfigurieren", { name: label })} title={t("{name} konfigurieren", { name: label })} data-tour="widget-config" onClick={onConfigure}>
      <Settings2 size={20} aria-hidden="true" />
    </button>
    {onRemove && <button className="icon-button small catalog-remove" aria-label={t("{name} entfernen", { name: label })} title={t("{name} entfernen", { name: label })} onClick={onRemove}>
      <Trash2 size={19} aria-hidden="true" />
    </button>}
  </div>;
}