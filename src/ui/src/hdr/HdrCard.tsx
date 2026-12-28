// 0.36 base: the hdr lane builds this card
// "HDR" on the PC, loaded with the first such card (widgets.tsx). It asks the host for nothing yet.
import { Sun } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-hdr";
import { Nothing } from "../widgets/Nothing";

export function HdrCard() {
  return <Nothing icon={Sun} title={t("Noch nichts zu schalten")} />;
}
