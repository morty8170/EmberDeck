// The sign in the menu bar, or in the bar of "Handy & Tablet" where that is the whole window (clips.ts), while the last seconds of a screen lie
// in memory: everybody at the deck can see it, on every page, and a tap leads to the switch. Only a symbol, so no word can push another one; it neither blinks nor moves. Loaded as soon as
// clips are switched on, so it is there before the first second is kept.
import { History } from "lucide-react";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import "../locales/en-capture-pc";
import "./clipSign.css";

export function ClipSign({ kept }: { kept: boolean }) {
  return kept ? <button type="button" className="clip-sign" aria-label={t("Die letzten Sekunden werden bereitgehalten. Zu den Einstellungen „Aufnahme“")} onClick={() => openSettingsTab("capture")}><History aria-hidden="true" /></button> : null;
}
