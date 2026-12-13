// Why the paired devices cannot reach the PC right now, under the device center's bar: the server is off or stopped
// (the settings' status line with its reason and the way there), and the lasting hint after the PC's address changed
// (ruling R21, `addressChangedAt`): paired devices look for the old address until they are paired again or scan the
// new code; the host clears it with the next pairing.
import type { RemoteStatus } from "../commands";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { openPairing } from "./openDeviceCenter";
import { remoteStatusLine } from "./statusLine";

export function CenterHints({ status }: { status: RemoteStatus }) {
  const changed = !!status.addressChangedAt;
  if (status.listening && !changed) return null;
  const line = remoteStatusLine(status);
  // Switched off or EmberDeck on the second screen only: the devices wait, nothing of them is lost.
  const paused = (status.usage === "panel" || !status.enabled) && status.devices.length > 0;
  // Only the Wi-Fi does not reach the PC: a device on the USB cable goes on working (its own listener runs).
  const cable = !paused && status.usb.listening;
  const text = paused ? `${line.text} ${t("Gekoppelte Geräte sind pausiert und bleiben gekoppelt.")}`
    : cable ? `${line.text} ${t("Per USB-Kabel verbundene Geräte funktionieren weiter.")}` : line.text;
  return <div className="device-hints">
    {!status.listening && <div className={`device-hint ${line.tone}`} role="status">
      <span className="device-hint-dot" aria-hidden="true" />
      <span className="device-hint-text">{text}</span>
      <button className="secondary-button" onClick={() => openSettingsTab("remote")}>{t("Handy & Tablet öffnen")}</button>
    </div>}
    {changed && <div className="device-hint warn" role="note">
      <span className="device-hint-dot" aria-hidden="true" />
      <span className="device-hint-text">{t("Die Adresse des PCs hat sich geändert. Gekoppelte Geräte finden den PC erst wieder, wenn sie neu gekoppelt werden oder den neuen QR-Code scannen.")}</span>
      <button className="secondary-button" onClick={openPairing}>{t("Gerät koppeln")}</button>
    </div>}
  </div>;
}
