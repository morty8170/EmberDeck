// Einstellungen → Handy & Tablet → "Per USB (Android)" (rulings R25, R30): an Android phone on the cable reaches
// EmberDeck through adb reverse on localhost, without the Wi-Fi (host: AdbBridge, the 127.0.0.1 listener). The switch
// sends "remote.usb", "adb-Ordner wählen" opens the host's folder dialog ("remote.adb.choose"); both answer with the
// status. The status says what is true: the listener (its reason from devices/statusLine.ts), adb, the devices adb lists
// (one paired over the network is listed but never forwarded: "Nur per USB-Kabel.") and the forwarding. EmberDeck
// downloads nothing: without adb it names Google's platform-tools as text.
import { useId, useState } from "react";
import { FolderOpen } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import type { RemoteStatus, RemoteUsbStatus } from "../commands";
import { notListeningReason } from "../devices/statusLine";
import { msg, t } from "../i18n";
import { Toggle } from "./controls";

const adbTexts: Record<RemoteUsbStatus["adb"], string> = {
  ok: msg("adb gefunden."),
  missing: msg("adb fehlt. Googles „platform-tools“ von developer.android.com/tools/releases/platform-tools entpacken und den Ordner wählen. EmberDeck lädt nichts herunter."),
  hashChanged: msg("Die Dateien im gewählten adb-Ordner haben sich geändert. Hast du sie selbst aktualisiert, den Ordner erneut wählen."),
  versionMismatch: msg("Ein adb in anderer Version läuft schon (zum Beispiel von Android Studio). Dieses beenden oder seinen Ordner wählen."),
  failed: msg("adb ließ sich nicht starten."),
  unknown: msg("adb noch nicht geprüft."),
};
const stateTexts: Record<RemoteUsbStatus["devices"][number]["state"], string> = {
  device: msg("verbunden"), unauthorized: msg("Am Handy erlauben"), offline: msg("offline"), wireless: msg("Nur per USB-Kabel."),
};
const steps = [
  msg("Am Handy die Entwickleroptionen einschalten: Einstellungen → Über das Telefon → siebenmal auf „Build-Nummer“ tippen."),
  msg("In den Entwickleroptionen „USB-Debugging“ einschalten."),
  msg("Mit einem Datenkabel verbinden (ein reines Ladekabel reicht nicht) und beim ersten Verbinden „Immer zulassen“ wählen."),
  msg("Am Handy http://localhost:{port} öffnen, auf den Startbildschirm legen und auf der localhost-Seite mit dem kurzen Code koppeln, nicht per QR."),
];

/** The USB line: what is true now (the switch shows the wish). */
function usbLine(s: RemoteStatus): { tone: "ok" | "off" | "warn"; text: string } {
  const usb = s.usb;
  if (!usb.enabled) return { tone: "off", text: t("Aus.") };
  if (s.usage === "panel" || !s.enabled) return { tone: "off", text: t("Pausiert, solange Handy & Tablet aus ist.") };
  if (usb.listening) return { tone: "ok", text: t("Bereit für ein Android-Gerät am USB-Kabel.") };
  if (usb.reason === null) return { tone: "off", text: t("Startet …") };
  const reason = notListeningReason({ ...s, reason: usb.reason });
  return { tone: "warn", text: reason ? t("Eingeschaltet, aber noch nicht erreichbar: {reason}", { reason }) : t("Eingeschaltet, aber noch nicht erreichbar.") };
}

export function RemoteUsb({ status, take }: { status: RemoteStatus; take: (status: RemoteStatus | undefined) => unknown }) {
  const { run } = useDeckActions();
  const id = useId();
  const usb = status.usb;
  const line = usbLine(status);
  // Open while no device is forwarded when the section appears; afterwards only the person opens or closes it.
  const [stepsOpen, setStepsOpen] = useState(() => !usb.reverse);
  return <section className="remote-usb" aria-labelledby={id}>
    <h3 id={id}>{t("Per USB (Android)")}</h3>
    <Toggle label={t("USB-Verbindung erlauben")} checked={usb.enabled} onChange={(enabled) => void run("remote.usb", { enabled }).then(take)}
      detail={t("Ein Android-Gerät am Kabel verbindet sich ohne WLAN. Nur so lassen sich Programme vom Gerät starten.")} />
    <p className={`remote-status ${line.tone}`} role="status"><span className="remote-status-dot" aria-hidden="true" />{line.text}</p>
    <p className="muted">{t(adbTexts[usb.adb])}</p>
    {usb.enabled && usb.devices.length > 0 && <ul className="remote-usb-devices" aria-label={t("Geräte am Kabel")}>
      {usb.devices.map((d) => <li key={d.serial}><code>{d.serial}</code>{" · "}{t(stateTexts[d.state])}</li>)}
    </ul>}
    {usb.enabled && usb.listening && <p className="muted">{usb.reverse ? t("Weiterleitung aktiv.") : t("Keine Weiterleitung aktiv.")}</p>}
    <button className="secondary-button" onClick={() => void run("remote.adb.choose").then(take)}><FolderOpen size={16} aria-hidden="true" />{t("adb-Ordner wählen")}</button>
    <details className="mode-more" open={stepsOpen} onToggle={(event) => setStepsOpen(event.currentTarget.open)}>
      <summary>{t("Schritt für Schritt")}</summary>
      <ol>{steps.map((step) => <li key={step}>{t(step, { port: status.port })}</li>)}</ol>
    </details>
    <p className="info-box" role="note">{t("USB-Debugging nach Gebrauch abschalten.")}{" "}{t("Manche Banking-Apps starten nicht, solange USB-Debugging an ist.")}</p>
  </section>;
}
