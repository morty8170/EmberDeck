import { Activity } from "lucide-react";
import { useSnapshotOf } from "../DeckContext";
import { Dialog } from "../dialogs";
import { useDemand } from "../featureHooks";
import { locale, t } from "../i18n";
import { SensorServiceStart } from "../sensorServiceHint";

/** Sensor status dialog (menu "Sensorstatus"): reads the sensors itself, so only it follows the 2-second updates. */
export function HardwareDialog({ onClose }: { onClose: () => void }) {
  useDemand("sensors");
  const snapshot = useSnapshotOf("sensorsAt", "cpuTemperatureIssue", "sensors", "sensorError");
  return <Dialog icon={<Activity size={24}/>} title={t("Sensorstatus")} onClose={onClose}>
    {snapshot.sensorError && <p className="info-box warn" role="status">{t(snapshot.sensorError)}</p>}
    <h3>{t("CPU-Temperatur")}</h3>
    {snapshot.sensorsAt && <p className="muted">{t("Letzter Sensorabruf:")}{" "}{new Date(snapshot.sensorsAt).toLocaleTimeString(locale())}</p>}
    <p className="info-box">{snapshot.cpuTemperatureIssue
      ? t(snapshot.cpuTemperatureIssue)
      : t("Erkannte Werte werden regelmäßig aktualisiert. Nicht verfügbare Sensoren liefern keinen Ersatzwert.")}</p>
    <SensorServiceStart issue={snapshot.cpuTemperatureIssue} />
    <div className="hardware-detail-list">
      {snapshot.sensors.filter((s) => s.kind === "Temperature" && /\/(intelcpu|amdcpu)\//.test(s.id)).map((s) => <div key={s.id}>
        <span>{t(s.name)}</span>
        <strong>{s.value == null ? t("Nicht verfügbar") : `${s.value.toLocaleString(locale(), { maximumFractionDigits: 0 })} °C`}</strong>
      </div>)}
    </div>
  </Dialog>;
}
