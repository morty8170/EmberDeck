// The two ways into an editor that stand on a card of the PC (Grid.tsx): the small menu of a long press or a right click, and
// the pencil while the layout is arranged.
import "../locales/en-editors";
import { useRef } from "react";
import { Pencil, Settings2 } from "lucide-react";
import { Popover } from "../devices/studio/ui";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import type { MenuAt } from "./lazyEditor";
import "./cardWays.css";

export function CardMenu({ at, onClose, onEdit, onSettings }: { at: MenuAt; onClose: () => void; onEdit: () => void; onSettings: () => void }) {
  const go = (then: () => void) => () => { onClose(); then(); };
  return <Popover open anchor={() => new DOMRect(at.x, at.y, 0, 0)} label={at.name} onClose={onClose} className="card-menu">
    <strong className="card-menu-name" aria-hidden="true">{at.name}</strong>
    <button type="button" data-autofocus onClick={go(onEdit)}><Pencil size={20} aria-hidden="true" />{t("Widget bearbeiten")}</button>
    <button type="button" onClick={go(onSettings)}><Settings2 size={20} aria-hidden="true" />{t("Einstellungen dieser Karte")}</button>
  </Popover>;
}
export function CardPencil({ label, onEdit }: { label: string; onEdit: () => void }) {
  // On a small card its circle is smaller, so nothing of the card lies below it; the place a finger hits stays as large.
  const name = t("{name} bearbeiten", { name: label }), card = useRef<HTMLElement | null>(null), { width, height } = useElementSize(card), small = width > 0 && Math.min(width, height) < 190;
  return <button ref={(element) => { card.current = element?.parentElement ?? null; }} type="button" className="card-pencil" data-small={small || undefined} aria-label={name} title={name} onClick={onEdit}><span><Pencil size={small ? 14 : 18} aria-hidden="true" /></span></button>;
}
