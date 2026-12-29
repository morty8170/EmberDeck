// The two ways into an editor that stand on a card of the PC (Grid.tsx): the small menu of a long press or a right click, and
// the pencil while the layout is arranged.
import "../locales/en-editors";
import { useLayoutEffect, useRef, useState } from "react";
import { Pencil, Plus, Settings2 } from "lucide-react";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import type { MenuAt } from "./lazyEditor";
import { Menu } from "./Menu";
import "./cardWays.css";

export function CardMenu({ at, onClose, onEdit, onSettings }: { at: MenuAt; onClose: () => void; onEdit: () => void; onSettings: () => void }) {
  const go = (then: () => void) => () => { onClose(); then(); };
  return <Menu anchor={() => new DOMRect(at.x, at.y, 0, 0)} label={at.name} onClose={onClose} className="card-menu">
    <strong className="card-menu-name" aria-hidden="true">{at.name}</strong>
    <button type="button" data-autofocus onClick={go(onEdit)}><Pencil size={20} aria-hidden="true" />{at.kind === "shortcuts" ? t("Shortcuts bearbeiten") : t("Widget bearbeiten")}</button>
    <button type="button" onClick={go(onSettings)}><Settings2 size={20} aria-hidden="true" />{t("Einstellungen dieser Karte")}</button>
  </Menu>;
}
export function CardPencil({ label, onEdit }: { label: string; onEdit: () => void }) {
  // On a small card its circle is smaller, so nothing of the card lies below it; the place a finger hits stays as large.
  const name = t("{name} bearbeiten", { name: label }), card = useRef<HTMLElement | null>(null), { width, height } = useElementSize(card), small = width > 0 && Math.min(width, height) < 190;
  return <button ref={(element) => { card.current = element?.parentElement ?? null; }} type="button" className="card-pencil" data-small={small || undefined} aria-label={name} title={name} onClick={onEdit}><span><Pencil size={small ? 14 : 18} aria-hidden="true" /></span></button>;
}
/** The place a shortcuts card has free anyway, while the layout is arranged: it leads to its editor. A full card has the pencil. It
 * never makes room for itself. */
export function CardPlus({ label, onEdit }: { label: string; onEdit: () => void }) {
  const button = useRef<HTMLButtonElement>(null), [place, setPlace] = useState<{ left: number; top: number; width: number; height: number; round: string } | null>(null);
  useLayoutEffect(() => {
    const card = button.current?.parentElement, grid = card?.querySelector<HTMLElement>(".shortcut-grid");
    if (!card || !grid) return;
    const read = () => {
      const tiles = [...grid.children].filter((one) => one.matches("button")), last = tiles.at(-1)?.getBoundingClientRect(), own = card.getBoundingClientRect(), style = getComputedStyle(grid), columns = style.gridTemplateColumns.split(" ").length;
      const free = last && grid.dataset.free && tiles.length % columns !== 0 && own.width ? last : null, k = own.width / card.offsetWidth || 1, gap = (parseFloat(style.columnGap) || 0) * k;
      setPlace((old) => { const next = free && { left: (free.right + gap - own.left) / k, top: (free.top - own.top) / k, width: free.width / k, height: free.height / k, round: getComputedStyle(tiles.at(-1)!).borderRadius }; return JSON.stringify(old) === JSON.stringify(next) ? old : next; });
    };
    read();
    const size = new ResizeObserver(read), more = new MutationObserver(read);
    size.observe(grid);
    more.observe(grid, { childList: true, attributes: true });
    return () => { size.disconnect(); more.disconnect(); };
  }, []);
  const name = t("Shortcut zu {name} hinzufügen", { name: label });
  return <button ref={button} type="button" className="card-plus" hidden={!place} aria-label={name} title={name} style={place ? { left: place.left, top: place.top, width: place.width, height: place.height, borderRadius: place.round } : undefined} onClick={onEdit}><Plus size={26} aria-hidden="true" /></button>;
}
