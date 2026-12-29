// What is written and marked in a card itself: tasks, notes and the favourites among the Steam friends. A phone or tablet adds
// tasks and notes and ticks tasks off; everything else (renaming, sorting, deleting, the stars) is done at the PC. A card that
// stands only on a device is on no page of the PC, so its settings open the card here as the PC shows it, in a window of its
// own with room.
import { useState } from "react";
import { ListChecks, Pencil, Star, StickyNote } from "lucide-react";
import { Dialog } from "../../dialogs/Dialog";
import { t } from "../../i18n";
import { ChecklistWidget, NotesWidget } from "../../NotesWidgets";
import { FriendsWidget } from "../../SteamFriends";
import type { Widget, WidgetKind } from "../../types";
import { widgetName } from "../HiddenWidgets";
import { useStudio } from "./contract";
import "../../locales/en-studio-shelf";

/** A star can be given to everybody, also to somebody who is offline: the list shows them all, whatever the card is set to. */
const Friends = ({ widget }: { widget: Widget }) => <FriendsWidget widget={{ ...widget, config: { ...widget.config, friendsFilter: "all" } }} />;
const written = {
  notes: { Card: NotesWidget, Sign: StickyNote, Mark: Pencil, label: () => t("Notizen bearbeiten") },
  checklist: { Card: ChecklistWidget, Sign: ListChecks, Mark: Pencil, label: () => t("Aufgaben bearbeiten") },
  friends: { Card: Friends, Sign: Star, Mark: Star, label: () => t("Favoriten wählen") },
};
const isWritten = (kind: WidgetKind): kind is keyof typeof written => kind in written;

export function WrittenContent({ widget }: { widget: Widget }) {
  const { device, savedId } = useStudio(), [open, setOpen] = useState(false);
  // A typical screen without a device only tries things out: nothing written there would be kept.
  if (!device.info || !isWritten(widget.kind)) return null;
  const { Card, Sign, Mark, label } = written[widget.kind];
  return <>
    <button type="button" className="secondary-button written-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Mark size={16} aria-hidden="true" />{label()}</button>
    {/* Written where the card is kept, as on the PC's own pages: no step of the arrangement, and a device that shows the PC's
        pages goes on showing them. */}
    {open && <Dialog className="written-content" title={widgetName(widget)} subtitle={t("Speichert von selbst")}
      icon={<Sign size={22} />} onClose={() => setOpen(false)}>
      <Card widget={{ ...widget, id: savedId(widget.id) }} />
    </Dialog>}
  </>;
}
