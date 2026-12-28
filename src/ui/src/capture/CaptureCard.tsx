// 0.36 base: the capture lane builds this card
// "Aufnahme" on the PC, loaded with the first such card (widgets.tsx). It asks the host for nothing yet.
import { Camera } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-capture";
import { Nothing } from "../widgets/Nothing";

export function CaptureCard() {
  return <Nothing icon={Camera} title={t("Noch nichts aufgenommen")} />;
}
