// In a device's settings (studio/settings/ManageGroup.tsx): its EmberDeck app needs the USB cable once. An app older than the one
// this EmberDeck ships gets its update over the cable only (by itself, or with the button here while the phone is plugged
// in); an app that does not know the PC's present Wi-Fi address gets it when the phone is plugged in. Both as the host
// says it (RemoteDeviceInfo.appOutdated, appAddressOld); nothing while all is well. With the USB connection switched off or
// without the Android tool plugging in would do nothing: the note says that first, with the way there. The app tells its
// version only when it is opened: after an update the note goes at once where it is clear whose phone is on the cable, else
// it says that opening the app once is enough.
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import { useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { appCodeInfo, isAppClient, isAppCode } from "./appCodes";

/** What the device's app needs the cable for: its update ("ready": its phone hangs on the cable already) or the PC's
 * present Wi-Fi address; null while all is well. */
function cableNeed(device: RemoteDeviceInfo, status: RemoteStatus): "update" | "ready" | "address" | null {
  const ready = status.usb.devices.filter((d) => d.state === "device");
  const updated = !device.connected && ready.length === 1 && (ready[0].app?.state === "current" || ready[0].app?.state === "newer")
    && status.devices.filter((d) => isAppClient(d.lastClient)).length === 1;
  if (!device.appOutdated || updated) return device.appAddressOld ? "address" : null;
  // The phone on the cable is this device only while it is connected over the cable, and alone there.
  return device.connected && device.secure && ready.length === 1 ? "ready" : "update";
}
/** The note's headline alone, for a place that has room for one line (null: nothing to do). */
export function appCableTitle(device: RemoteDeviceInfo, status: RemoteStatus): string | null {
  const need = cableNeed(device, status);
  return need && { update: t("App-Update: Handy per USB anstecken"), ready: t("App-Update bereit"), address: t("Für das WLAN: Handy einmal per USB anstecken") }[need];
}

export function AppCableHint({ device, status, take }: { device: RemoteDeviceInfo; status: RemoteStatus; take: (status: RemoteStatus | undefined) => unknown }) {
  const { run } = useDeckActions();
  const [busy, setBusy] = useState(false);
  const blocked = !status.usb.enabled ? t("Am PC ist „USB-Verbindung erlauben“ aus. Schalte sie zuerst ein, sonst erreicht EmberDeck das Handy am Kabel nicht.")
    : status.usb.adb === "missing" ? t("Am PC fehlt noch das Android-Werkzeug. Lade es zuerst, sonst erreicht EmberDeck das Handy am Kabel nicht.") : null;
  const way = <button className="secondary-button" onClick={() => openSettingsTab("remote")}>{t("Einstellungen öffnen")}</button>;
  const need = cableNeed(device, status);
  if (!need) return null;
  const title = <strong>{appCableTitle(device, status)}</strong>;
  if (need === "address") return <div className="info-box remote-hint app-cable" role="note">
    {title}
    <p>{blocked ?? t("Die App kennt die heutige Adresse des PCs noch nicht. Am Kabel bekommt sie sie von selbst, sobald sie offen ist.")}</p>
    {blocked && way}
  </div>;
  const phone = need === "ready" ? status.usb.devices.find((d) => d.state === "device") : undefined;
  const state = phone?.app?.state;
  if (phone && (busy || state === "installing")) return <p className="info-box app-cable" role="status">
    <LoaderCircle size={16} className="spin" aria-hidden="true" />{t("Die App wird aktualisiert …")}</p>;
  const update = async (serial: string) => {
    setBusy(true);
    try { await run("remote.app.install", { serial }); take(await run("remote.status")); } finally { setBusy(false); }
  };
  const code = state === "failed" ? phone?.app?.code : null;
  return <div className="info-box remote-hint app-cable" role="note">
    {title}
    <p>{code ? `${t(appCodeInfo[isAppCode(code) ? code : "E-APP-INSTALL-FAILED"].title)} (${code}). ${t(appCodeInfo[isAppCode(code) ? code : "E-APP-INSTALL-FAILED"].detail)}`
      : phone ? t("Das Handy hängt am Kabel. Die Aktualisierung dauert nur einen Moment.")
      : blocked ? blocked
      : status.appAutoUpdate !== false ? t("Die App aktualisiert sich dann von selbst. Am Handy muss USB-Debugging an sein.")
      : t("Tippe danach hier auf „App aktualisieren“. Am Handy muss USB-Debugging an sein.")}
      {/* Connected, the app has just said its version: it is old. */}
      {!device.connected && <>{" "}{t("Schon aktualisiert? Öffne die App einmal.")}</>}</p>
    {phone && <button className="secondary-button" onClick={() => void update(phone.serial)}><RefreshCw size={16} aria-hidden="true" />{t("App aktualisieren")}</button>}
    {!phone && blocked && way}
  </div>;
}
