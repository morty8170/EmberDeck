import { useSnapshotOf } from "../DeckContext";
import { t } from "../i18n";
import { num } from "../numberFormat";

/** "Direkt von diesem PC" in Problem melden → Systemübersicht (until 0.26 in Hilfe & Info): host memory and CPU time
 * change with every update, so only this block follows them (not the whole settings dialog). */
export function HostDiagnostics({ version }: { version: string }) {
  const snapshot = useSnapshotOf("claude", "codex", "haStatus", "monitors", "resources", "sensorError", "sensors");
  return (
    <>
      <h3>{t("Direkt von diesem PC")}</h3>
      <dl className="diagnostic-list">
        <dt>{t("Version")}</dt>
        <dd>{version || t("Browser-Vorschau")}</dd>
        <dt>{t("Monitore")}</dt>
        <dd>
          {snapshot.monitors
            .map((m) => `${m.width} × ${m.height}`)
            .join(", ") || t("Nicht verbunden")}
        </dd>
        <dt>{t("Sensoren")}</dt>
        <dd>
          {snapshot.sensors.length} {" "}{t("erkannt ·")}{" "}
          {snapshot.sensors.filter((s) => s.value !== null).length} {" "}{t("mit Messwert")}</dd>
        <dt>{t("Windows-Host RAM")}</dt>
        <dd>
          {snapshot.resources
            ? `${num(snapshot.resources.workingSetMB, 1)} MB`
            : t("Nicht verfügbar")}
        </dd>
        <dt>{t("Windows-Host CPU-Zeit")}</dt>
        <dd>
          {snapshot.resources
            ? `${num(snapshot.resources.cpuSeconds, 1)} s`
            : t("Nicht verfügbar")}
        </dd>
        <dt>Codex</dt>
        <dd>{t(snapshot.codex.status)}</dd>
        <dt>Claude Code</dt>
        <dd>{t(snapshot.claude.status)}</dd>
        <dt>Home Assistant</dt>
        <dd>{t(snapshot.haStatus)}</dd>
      </dl>
      <p className="info-box">
        {t("RAM-Wert umfasst den .NET-Host. WebView2-Unterprozesse sind zusätzlich zu messen. Noch keine Gaming-Performancefreigabe. Logs und automatische Profilsicherung liegen unter %LOCALAPPDATA%\\EmberDeck.")}</p>
      {snapshot.sensorError && (
        <p className="muted">{t(snapshot.sensorError)}</p>
      )}
    </>
  );
}
