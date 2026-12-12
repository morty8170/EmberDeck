// "EmberDeck beenden" asks first, like the PC actions (PowerWidget): on a touch panel without a keyboard a stray tap
// would otherwise close the dashboard until EmberDeck is started again in Windows. It is a ConfirmDialog like every
// other irreversible action: "Abbrechen" has the focus and "Beenden" takes effect only after 900 ms.
import { X } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { ConfirmDialog } from "./ConfirmDialog";
import { t } from "./i18n";

export function QuitDialog({ onClose }: { onClose: () => void }) {
  const { run } = useDeckActions();
  return <ConfirmDialog icon={<X size={24} />} title={t("EmberDeck beenden?")}
    detail={t("Das Dashboard schließt sich, bis du EmberDeck wieder startest, etwa über das Startmenü.")} label={t("Beenden")}
    onCancel={onClose} onConfirm={() => { onClose(); void run("window.close"); }} />;
}
