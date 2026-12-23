// Tasks and notes of a device's card. A phone or tablet adds them and ticks tasks off; everything else (renaming, sorting,
// deleting) is done at the PC. A card that stands only on a device is on no page of the PC, so its settings open the card
// here as the PC shows it, in a window of its own with room to write.
import { useState } from "react";
import { ListChecks, Pencil, StickyNote } from "lucide-react";
import { Dialog } from "../../dialogs/Dialog";
import { t } from "../../i18n";
import { ChecklistWidget, NotesWidget } from "../../NotesWidgets";
import type { Widget } from "../../types";
import { widgetName } from "../HiddenWidgets";
import { useStudio } from "./contract";
import "../../locales/en-studio-shelf";

export function WrittenContent({ widget }: { widget: Widget }) {
  const { device, savedId } = useStudio(), [open, setOpen] = useState(false);
  // A typical screen without a device only tries things out: nothing written there would be kept.
  if (!device.info || (widget.kind !== "checklist" && widget.kind !== "notes")) return null;
  const notes = widget.kind === "notes", Card = notes ? NotesWidget : ChecklistWidget;
  return <>
    <button type="button" className="secondary-button written-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Pencil size={16} aria-hidden="true" />{notes ? t("Notizen bearbeiten") : t("Aufgaben bearbeiten")}</button>
    {/* Written where the card is kept, as on the PC's own pages: no step of the arrangement, and a device that shows the PC's
        pages goes on showing them. */}
    {open && <Dialog className="written-content" title={widgetName(widget)} subtitle={t("Speichert von selbst")}
      icon={notes ? <StickyNote size={22} /> : <ListChecks size={22} />} onClose={() => setOpen(false)}>
      <Card widget={{ ...widget, id: savedId(widget.id) }} />
    </Dialog>}
  </>;
}
