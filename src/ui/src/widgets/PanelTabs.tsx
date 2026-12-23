// The names of several notes or lists above their card on the PC (NotesWidgets.tsx): as many as fit whole, the open one
// always among them, and a button for the others – with only one other list it switches to it. A device scrolls the row.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeftRight, Plus } from "lucide-react";
import { Dialog } from "../dialogs";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { fitTabs } from "./panelRoom";

export function PanelTabs({ label, icon, entries, active, onPick, add }: {
  label: string; icon: ReactNode; entries: { id: string; name: string }[]; active: string; onPick: (id: string) => void; add?: { label: string; onAdd: (opener: HTMLElement) => void };
}) {
  const row = useRef<HTMLDivElement>(null), size = useElementSize(row), [all, setAll] = useState(false), panel = hostRole() === "panel";
  useLayoutEffect(() => { if (panel) fitTabs(row.current); }, [panel, size, entries, active]);
  const tab = ({ id, name }: { id: string; name: string }, done?: () => void) => <button key={id} role="tab" aria-selected={id === active} className={id === active ? "active" : ""} title={name}
    onClick={() => { onPick(id); done?.(); }}>{name}</button>;
  const others = () => {
    const hidden = row.current?.querySelectorAll<HTMLElement>("[role=tab][hidden]") ?? [];
    if (hidden.length === 1 && !add) hidden[0].click(); else setAll(true);
  };
  return <>
    <div ref={row} className="notes-tabs" role="tablist" aria-label={label}>
      {entries.map((entry) => tab(entry))}
      {add && <button className="notes-add" aria-label={add.label} onClick={(e) => add.onAdd(e.currentTarget)}><Plus size={17} /></button>}
      {panel && entries.length > 1 && <button className="tabs-more" hidden aria-label={t("Alle zeigen")} onClick={others}>{!add && <ArrowLeftRight size={17} />}</button>}
    </div>
    {all && <Dialog title={label} icon={icon} onClose={() => setAll(false)}>
      <div className="notes-tabs tabs-all" role="tablist" aria-label={label}>{entries.map((entry) => tab(entry, () => setAll(false)))}</div>
      {add && <button className="secondary-button" onClick={(e) => { setAll(false); add.onAdd(e.currentTarget); }}><Plus size={16} />{add.label}</button>}
    </Dialog>}
  </>;
}
