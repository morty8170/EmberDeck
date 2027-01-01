// The switch for "it worked" after a tap in the device's menu (DeviceSheet.tsx), for a device that may do something on the PC.
import { useId, useState } from "react";
import { MessageSquareMore } from "lucide-react";
import { t } from "../i18n";
import "../locales/en-webapp";
import "./sheetEntry.css";
import { saysWorked, setSaysWorked } from "./workedNotice";

export function WorkedRow() {
  const [on, setOn] = useState(saysWorked), detail = useId();
  const change = () => { setSaysWorked(!on); setOn(!on); };
  return <button type="button" role="switch" className="sheet-switch" aria-checked={on} aria-label={t("Bestätigung nach dem Tippen")} aria-describedby={detail} onClick={change}>
    <MessageSquareMore size={24} strokeWidth={1.8} aria-hidden="true" />
    <span><strong>{t("Bestätigung nach dem Tippen")}</strong><small id={detail}>{t("Sagt kurz, dass es geklappt hat, zum Beispiel „… wird gestartet“. Fehler siehst du immer.")}</small></span>
    <i aria-hidden="true" />
  </button>;
}
