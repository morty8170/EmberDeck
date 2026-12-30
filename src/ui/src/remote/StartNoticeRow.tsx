// The switch for "… wird gestartet" in the device's menu (DeviceSheet.tsx), for a device that may start something.
import { useId, useState } from "react";
import { MessageSquareMore } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-webapp";
import "./sheetEntry.css";
import { saysStart, setSaysStart } from "./startNotice";

export function StartNoticeRow() {
  const [on, setOn] = useState(saysStart), detail = useId();
  const change = () => { setSaysStart(!on); setOn(!on); };
  return <button type="button" role="switch" className="sheet-switch" aria-checked={on} aria-label={t("Meldung beim Starten")} aria-describedby={detail} onClick={change}>
    <MessageSquareMore size={24} strokeWidth={1.8} aria-hidden="true" />
    <span><strong>{t("Meldung beim Starten")}</strong><small id={detail}>{t("Zeigt nach dem Tippen kurz „… wird gestartet“. Fehler siehst du immer.")}</small></span>
    <i aria-hidden="true" />
  </button>;
}
