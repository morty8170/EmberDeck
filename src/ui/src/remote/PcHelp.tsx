// The next step when the phone cannot get going (3.3): where the help on the PC is ("Es klappt nicht?" in the settings
// area "Handy & Tablet", dialogs/RemoteTroubleshoot.tsx) and the way to this device's own diagnosis view (#diag, drawn by
// public/assets/boot.js without pairing or signing in). Used on the connection cards and the pairing screen.
import { t } from "../i18n";
import { openDiagnosis } from "./bootLog";

export function PcHelp({ open = openDiagnosis }: { open?: () => void }) {
  return <>
    <p className="remote-card-help">{t("Klappt es weiter nicht? Am PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“ prüft die Verbindung.")}</p>
    <button type="button" className="remote-diag-link" onClick={() => open()}>{t("Diagnose anzeigen")}</button>
  </>;
}
