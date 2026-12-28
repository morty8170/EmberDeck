// The two ways into an editor that stand on a card of the PC (Grid.tsx): the small menu of a long press or a right click, and
// the pencil while the layout is arranged.
import "../locales/en-editors";
import { Pencil, Settings2 } from "lucide-react";
import { Popover } from "../devices/studio/ui";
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
  const name = t("{name} bearbeiten", { name: label });
  return <button type="button" className="card-pencil" aria-label={name} title={name} onClick={onEdit}><span><Pencil size={18} aria-hidden="true" /></span></button>;
}
