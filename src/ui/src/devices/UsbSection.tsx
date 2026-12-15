// The device centre's part of "Per USB (Android)" (rulings R25, R30): how the chosen device is connected ("per USB" for a
// secure session over the cable, otherwise "WLAN (unverschlüsselt)"), and the warning beside the tier "Programme
// starten" (DevicePanel.tsx, the USB assistant RemoteUsb.tsx; set like every tier with remote.device.set): since ruling
// R44 it takes effect over Wi-Fi as over the cable, and over Wi-Fi the connection is unencrypted (threat model T31).
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import { TriangleAlert } from "lucide-react";
import type { RemoteDeviceInfo, RemoteTierName } from "../commands";
import { t } from "../i18n";
import { isAppClient } from "./appCodes";

/** How the device is connected right now (null while it is not). The Android app says so: "per USB (App)", and over
 * Wi-Fi it stays unencrypted ("WLAN (App, unverschlüsselt)"). */
export const connectionLabel = (device: RemoteDeviceInfo) =>
  !device.connected ? null
    : isAppClient(device.lastClient) ? (device.secure ? t("per USB (App)") : t("WLAN (App, unverschlüsselt)"))
    : device.secure ? t("per USB") : t("WLAN (unverschlüsselt)");

/** Over Wi-Fi the page and its commands travel unencrypted: shown beside every right that acts on the PC while it is on
 * ("Programme starten", "PC-Aktionen"; threat model T31). */
export function WifiWarning() {
  return <p className="info-box warn" role="note"><TriangleAlert size={16} aria-hidden="true" />
    <span>{t("Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.")}</span></p>;
}

/** Shown while "Programme starten" is on. */
export function LaunchWarning({ tier }: { tier: RemoteTierName }) {
  return tier === "launch" ? <WifiWarning /> : null;
}
