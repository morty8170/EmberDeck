// What both faces of the USB assistant share: the checklist in the settings (RemoteUsb.tsx) and the pairing, which shows one
// step at a time (devices/pair, in its dialog and in the setup). The words for Google's tool and its download, where each
// brand hides USB debugging, the line that says what is true now, and the phone on the cable as the host reports it.
import "../locales/en-pair35";
import "../locales/en-remote-pc";
import "../locales/en-usb";
import { useEffect, useState } from "react";
import type { RemoteDeviceInfo, RemoteStatus, RemoteUsbStatus } from "../commands";
import { isAppClient } from "../devices/appCodes";
import { notListeningReason } from "../devices/statusLine";
import { locale, msg, t } from "../i18n";

export const LICENCE_URL = "https://developer.android.com/studio/terms";
export const DRIVERS = [
  [msg("USB-Treiber von Samsung"), "https://developer.samsung.com/android-usb-driver"],
  [msg("USB-Treiber anderer Hersteller"), "https://developer.android.com/studio/run/oem-usb"],
] as const;
/** How long the assistant waits for a phone on the cable before it shows the driver hint. */
export const NO_DEVICE_HINT_MS = 20_000;

export const sourceTexts: Record<NonNullable<RemoteUsbStatus["source"]>, string> = {
  chosen: msg("Gefunden im gewählten Ordner."), emberdeck: msg("Von Google geladen und geprüft."), androidSdk: msg("Gefunden im Android SDK."),
  installed: msg("Gefunden in einer Installation (winget, scoop oder Chocolatey)."), path: msg("Gefunden über PATH."),
};
const downloadErrors: Record<string, string> = {
  offline: msg("Keine Verbindung zu Google. Internet prüfen und erneut versuchen."),
  checksum: msg("Die Prüfsumme stimmt nicht mit Googles Angabe überein. Nichts wurde installiert."),
  size: msg("Die Größe stimmt nicht mit Googles Angabe überein. Nichts wurde installiert."),
  signature: msg("adb.exe trägt keine gültige Signatur von Google. Nichts wurde installiert."),
  redirect: msg("Der Download wurde auf eine fremde Adresse umgeleitet und abgebrochen."),
  manifest: msg("Googles Liste der Werkzeuge ließ sich nicht lesen."),
  archive: msg("Das Archiv ist unvollständig oder enthält Unerwartetes. Nichts wurde installiert."),
  disk: msg("Das Werkzeug ließ sich nicht speichern."),
};
const downloadFailed = msg("Das Android-Werkzeug ließ sich nicht laden.");
/** Why the download failed, in one sentence. */
export const downloadProblem = (code: string | null | undefined) => t(downloadErrors[code ?? ""] ?? downloadFailed);

/** Where a brand hides USB debugging, one tap after the other. The words to look for on the phone stand between **. */
export interface DebuggingBrand { id: string; name: string; steps: readonly string[] }
const underAbout = msg("Öffne **Einstellungen → Über das Telefon**."), buildNumber = msg("Tippe siebenmal auf **Build-Nummer**.");
export const debuggingBrands: readonly DebuggingBrand[] = [
  { id: "samsung", name: msg("Samsung"), steps: [msg("Öffne **Einstellungen → Telefoninfo → Softwareinformationen**."), msg("Tippe siebenmal auf **Buildnummer**."),
    msg("Öffne **Einstellungen → Entwickleroptionen** und schalte **USB-Debugging** ein.")] },
  { id: "pixel", name: msg("Google Pixel"), steps: [underAbout, buildNumber, msg("Öffne **Einstellungen → System → Entwickleroptionen** und schalte **USB-Debugging** ein.")] },
  { id: "xiaomi", name: msg("Xiaomi / Redmi"), steps: [underAbout, msg("Tippe siebenmal auf **OS-Version** (älter: **MIUI-Version**)."),
    msg("Öffne **Weitere Einstellungen → Entwickleroptionen** und schalte **USB-Debugging** ein.")] },
  { id: "other", name: msg("Andere"), steps: [underAbout, buildNumber, msg("Öffne **Entwickleroptionen** (meist unter **System**) und schalte **USB-Debugging** ein.")] },
];

/** Bytes as megabytes with one decimal, in the interface's language ("3,1" in German, "3.1" in English). */
export const megabytes = (bytes: number) => (bytes / 1e6).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** The USB line: what is true now (the switch shows the wish). "Bereit" only once adb is there as well. */
export function usbLine(s: RemoteStatus): { tone: "ok" | "off" | "warn"; text: string } {
  const usb = s.usb;
  if (!usb.enabled) return { tone: "off", text: t("Aus.") };
  if (s.usage === "panel" || !s.enabled) return { tone: "off", text: t("Pausiert, solange Handy & Tablet aus ist.") };
  if (usb.listening && usb.adb !== "ok") {
    if (usb.download?.state === "running") return { tone: "off", text: t("Lädt das Android-Werkzeug …") };
    if (usb.adb === "unknown") return { tone: "off", text: t("Startet …") };
    return { tone: "warn", text: usb.adb === "missing" ? t("Eingeschaltet, aber das Android-Werkzeug fehlt noch.") : t("Eingeschaltet, aber das Android-Werkzeug ist nicht bereit.") };
  }
  if (usb.listening) return { tone: "ok", text: t("Bereit für ein Android-Gerät am USB-Kabel.") };
  if (usb.reason === null) return { tone: "off", text: t("Startet …") };
  const reason = notListeningReason({ ...s, reason: usb.reason });
  return { tone: "warn", text: reason ? t("Eingeschaltet, aber noch nicht erreichbar: {reason}", { reason }) : t("Eingeschaltet, aber noch nicht erreichbar.") };
}

/** A phone or tablet adb lists (one paired over the network is listed too, but never used: "Nur per USB-Kabel."). */
export type CableDevice = RemoteUsbStatus["devices"][number];

/** The phones on the cable as adb sees them, and whether the assistant has waited so long for one that a hint helps.
 * `watching`: it asks for the cable right now (the time starts then). */
export function useCable(status: RemoteStatus | null, watching = true) {
  const usb = status?.usb;
  const onCable = (usb?.devices ?? []).filter((d) => d.state !== "wireless");
  const running = !!usb && usb.enabled && usb.listening, toolReady = usb?.adb === "ok";
  // No phone on the cable for a while: the calm driver hint.
  const waiting = watching && running && toolReady && onCable.length === 0;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => setSlow(true), NO_DEVICE_HINT_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  return { onCable, ready: onCable.filter((d) => d.state === "device"), asking: onCable.some((d) => d.state === "unauthorized"), running, toolReady, slow };
}

/** Which paired device the phone on the cable is. `done`: one that was not there `before` (just paired, whatever it says it
 * runs as), else one whose app is connected over the cable. `browser`: a phone paired in the browser earlier; it works on,
 * but it does not have the app yet. `apps`: how many are connected through their app – of several phones on the cable
 * nobody but the person knows which of them is which. */
export function deviceOnCable(devices: readonly RemoteDeviceInfo[], before: ReadonlySet<string>) {
  const connected = devices.filter((d) => d.connected && d.secure), apps = connected.filter((d) => isAppClient(d.lastClient));
  const done = connected.find((d) => !before.has(d.id)) ?? apps[0];
  return { done, browser: done ? undefined : connected[0], apps: apps.length };
}
