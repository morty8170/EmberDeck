// "Gerät": its name (also shown on its own screen for a moment, to find it), what its app needs the cable for, how it is
// connected, back to the settings of a new device, and removing it.
import "../../../locales/en-app-pc";
import "../../../locales/en-device-frame";
import "../../../locales/en-devices35";
import "../../../locales/en-direct-l9i1-sheet";
import "../../../locales/en-remote-pc";
import { useId, useState } from "react";
import { RotateCcw, ScanEye, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../../../ConfirmDialog";
import { useDeckActions } from "../../../DeckContext";
import { t } from "../../../i18n";
import { AppCableHint, appCableTitle } from "../../AppCableHint";
import { deviceKind, kindBeside } from "../../deviceKind";
import { NameField } from "../../NameField";
import { connectionLabel } from "../../UsbSection";
import { Part } from "./parts";
import type { GroupProps } from "./shared";
import { dayAndTime } from "../../../calendarTime";

/** What the group is about, or what the device needs right now. */
export const manageValue = ({ device, status }: Pick<GroupProps, "device" | "status">): string => appCableTitle(device, status) ?? t("Name, Verbindung, entfernen");

export function ManageGroup({ device, status, take, edit, paused }: GroupProps & { paused: boolean }) {
  const { run, toast } = useDeckActions();
  const [removing, setRemoving] = useState(false);
  const why = useId(), about = useId(), what = kindBeside(device.name, deviceKind(device));
  const reachable = device.connected && !paused;
  const seen = new Date(device.lastSeen);
  const changed = !!edit.layout || !!device.interfaceDesign || !!device.preferredOrientation;
  return <>
    <AppCableHint device={device} status={status} take={take} />
    <NameField name={device.name} onSave={(name) => void edit.setDevice({ name })} />
    <div className="device-settings-noted">
      <button type="button" className="secondary-button" disabled={!reachable} aria-describedby={reachable ? undefined : why}
        onClick={() => void run("remote.device.identify", { id: device.id }).then((done) => {
          if (done) toast(t("„{name}“ zeigt jetzt 5 Sekunden lang seinen Namen.", { name: device.name }));
        })}><ScanEye size={18} aria-hidden="true" />{t("Name am Gerät zeigen")}</button>
      {!reachable && <p id={why} className="device-settings-note">{paused ? t("Pausiert, solange Handy & Tablet aus ist.") : t("Nur wenn das Gerät verbunden ist.")}</p>}
    </div>
    <dl className="device-settings-facts">
      {what && <><dt>{t("Erkannt als")}</dt><dd>{what}</dd></>}
      <dt>{t("Verbindung")}</dt><dd>{(!paused && connectionLabel(device)) || t("Nicht verbunden")}</dd>
      {!reachable && !Number.isNaN(seen.getTime()) && <><dt>{t("Zuletzt gesehen")}</dt><dd>{dayAndTime(seen.getTime(), "medium")}</dd></>}
      {/* The PC's log names a device only by the start of its id (never by its name): this is how to find it there. */}
      <dt>{t("Kennung im Protokoll")}</dt><dd>{device.id.slice(0, 8)}</dd>
    </dl>
    <Part title={t("Zurück auf Anfang")}>
      <button type="button" className="secondary-button" disabled={!changed} aria-describedby={about}
        onClick={() => void edit.resetDevice(t("„{name}“ ist eingestellt wie ein neues Gerät.", { name: device.name }))}>
        <RotateCcw size={18} aria-hidden="true" />{t("Einstellungen zurücksetzen")}</button>
      <p id={about} className="device-settings-note">{changed ? t("Aussehen, Standby und Layout wie bei einem neuen Gerät. Name und Rechte bleiben.")
        : t("Aussehen, Standby und Layout sind noch wie bei einem neuen Gerät.")}</p>
    </Part>
    <button type="button" className="danger-button" onClick={() => setRemoving(true)}><Trash2 size={18} aria-hidden="true" />{t("Gerät entfernen")}</button>
    {removing && <ConfirmDialog title={t("„{name}“ entfernen?", { name: device.name })} label={t("Entfernen")}
      detail={t("Das Gerät wird sofort getrennt. Zum erneuten Verbinden muss es neu gekoppelt werden; Geräte-Layouts im Profil bleiben erhalten.")}
      onCancel={() => setRemoving(false)} onConfirm={() => { setRemoving(false); void run("remote.device.remove", { id: device.id }).then(take); }} />}
  </>;
}
