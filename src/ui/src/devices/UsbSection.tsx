// The device centre's part of "Per USB (Android)" (rulings R25, R30): how the chosen device is connected ("per USB" for a
// secure session over the cable, otherwise "WLAN (unverschlüsselt)") and, with the tier "Programme starten (nur per
// USB)" (DevicePanel.tsx, set like every tier with remote.device.set), the note that it acts only over the cable. The
// tier stays selectable over Wi-Fi; the host refuses every start there. The page on the phone's localhost is an origin of
// its own, so over the cable the phone pairs as a device of its own: that entry is the one to allow.
import type { RemoteDeviceInfo } from "../commands";
import { t } from "../i18n";

/** How the device is connected right now (null while it is not). */
export const connectionLabel = (device: RemoteDeviceInfo) =>
  !device.connected ? null : device.secure ? t("per USB") : t("WLAN (unverschlüsselt)");

export function LaunchNote({ device }: { device: RemoteDeviceInfo }) {
  if (device.tier !== "launch" || device.secure) return null;
  return <p className="muted" role="note">{t("Wirkt nur, wenn das Gerät per USB verbunden ist.")}{" "}
    {t("Per USB koppelt sich das Gerät als eigenes Gerät; dort freigeben.")}</p>;
}
