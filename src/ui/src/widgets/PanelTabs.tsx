// The names of several notes or lists above their card on the PC (NotesWidgets.tsx): as many as fit whole, the open one
// always among them, and a button for the others – with only one other list it switches to it. A device scrolls the row.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowLeftRight, Plus } from "lucide-react";
import { Dialog } from "../dialogs";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { fitTabs } from "./panelRoom";

interface Tabs { label: string; entries: { id: string; name: string }[]; active: string; onPick: (id: string) => void; add?: { label: string; onAdd: (opener: HTMLElement) => void } }
/** All names in a window. The card has it, not the row of names: a card that gets small has no such row, and the window stays. */
export function AllTabs({ label, icon, entries, active, onPick, add, onClose }: Tabs & { icon: ReactNode; onClose: () => void }) {
  return <Dialog title={label} icon={icon} onClose={onClose}>
    <div className="notes-tabs tabs-all" role="tablist" aria-label={label}>{entries.map(({ id, name }) => <button key={id} role="tab" aria-selected={id === active} className={id === active ? "active" : ""} title={name}
      onClick={() => { onPick(id); onClose(); }}>{name}</button>)}</div>
    {add && <button className="secondary-button" onClick={(e) => { onClose(); add.onAdd(e.currentTarget); }}><Plus size={16} />{add.label}</button>}
  </Dialog>;
}
export function PanelTabs({ label, entries, active, onPick, add, onAll }: Tabs & { onAll: () => void }) {
  const row = useRef<HTMLDivElement>(null), size = useElementSize(row), panel = hostRole() === "panel";
  useLayoutEffect(() => { if (panel) fitTabs(row.current); }, [panel, size, entries, active]);
  const others = () => {
    const hidden = row.current?.querySelectorAll<HTMLElement>("[role=tab][hidden]") ?? [];
    if (hidden.length === 1 && !add) hidden[0].click(); else onAll();
  };
  return <div ref={row} className="notes-tabs" role="tablist" aria-label={label}>
    {entries.map(({ id, name }) => <button key={id} role="tab" aria-selected={id === active} className={id === active ? "active" : ""} title={name} onClick={() => onPick(id)}>{name}</button>)}
    {add && <button className="notes-add" aria-label={add.label} onClick={(e) => add.onAdd(e.currentTarget)}><Plus size={17} /></button>}
    {panel && entries.length > 1 && <button className="tabs-more" hidden aria-label={t("Alle zeigen")} onClick={others}>{!add && <ArrowLeftRight size={17} />}</button>}
  </div>;
}
