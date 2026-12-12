// "EmberDeck beenden" asks first, like the PC actions (PowerWidget): on a touch panel without a keyboard a stray tap
// would otherwise close the dashboard until EmberDeck is started again in Windows. "Abbrechen" has the focus and
// "Beenden" takes effect only after the 900 ms of ConfirmActions, so a double tap cannot confirm.
import { X } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { ConfirmActions, Dialog } from "./dialogs";
import { t } from "./i18n";

export function QuitDialog({ onClose }: { onClose: () => void }) {
  const { run } = useDeckActions();
  return <Dialog icon={<X size={24} />} title={t("EmberDeck beenden?")}
    subtitle={t("Das Dashboard schließt sich, bis du EmberDeck wieder startest, etwa über das Startmenü.")} onClose={onClose}>
    <ConfirmActions label={t("Beenden")} danger onCancel={onClose} onConfirm={() => { onClose(); void run("window.close"); }} />
  </Dialog>;
}
