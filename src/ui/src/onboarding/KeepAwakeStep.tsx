// Setup step "Wach halten": over the home network a web page may not keep the screen on by itself, so the device's own
// settings do it: auto-lock "Never" (iOS), "Stay awake" while charging or a long screen timeout (Android). Guided Access
// and app pinning only hold the device on EmberDeck; they are offered as an addition, never instead. The steps fit the
// device of this run (iPhone/iPad or Android: the kind chosen in the setup, else from the name it gave itself); with neither or a name that says
// neither, both are shown. Hints on brightness, OLED screens and charging limits follow.
import "../locales/en-remote-pc";
import { BatteryCharging, Lock, Sun } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { msg, t } from "../i18n";
import type { SetupDeviceKind } from "../types";
import { devicePlatform } from "./setupRemote";

type Guide = { title: string; steps: string[] };
/** The device's own ways to keep the screen on, per platform (German; translated where shown). The first one keeps the
 * screen on; the second only holds the device on EmberDeck and needs the first one as well. */
export const keepAwakeGuides: Record<"ios" | "android", Guide[]> = {
  ios: [
    { title: msg("Automatische Sperre: Nie"), steps: [msg("Einstellungen → Anzeige & Helligkeit → Automatische Sperre → „Nie“.")] },
    { title: msg("Zusätzlich: Gerät auf EmberDeck festhalten"), steps: [
      msg("Einstellungen → Bedienungshilfen → Geführter Zugriff einschalten."),
      msg("EmberDeck öffnen, dreimal die Seitentaste drücken (bei Geräten mit Home-Taste: die Home-Taste) und „Starten“ tippen."),
      msg("Das hält nur EmberDeck im Vordergrund. In den Optionen des Geführten Zugriffs die automatische Sperre auf „Nie“ stellen, sonst geht der Bildschirm trotzdem aus."),
    ] },
  ],
  android: [
    { title: msg("Aktiv lassen (beim Laden)"), steps: [
      msg("Einstellungen → Entwickleroptionen → „Aktiv lassen“: Der Bildschirm bleibt an, solange das Gerät lädt."),
      msg("Entwickleroptionen fehlen? Unter „Telefoninfo“ siebenmal auf „Build-Nummer“ tippen."),
      msg("Ohne Entwickleroptionen: Einstellungen → Display → „Bildschirm-Timeout“ (je nach Hersteller anders benannt) auf den längsten Wert stellen."),
      msg("Per USB-Kabel bleibt der Bildschirm von selbst an (am PC: Einstellungen → Handy & Tablet → „Per USB (Android)“)."),
    ] },
    { title: msg("Zusätzlich: Gerät auf EmberDeck festhalten"), steps: [
      msg("Einstellungen → Sicherheit → „App fixieren“ (je nach Hersteller „Bildschirm fixieren“) einschalten, dann EmberDeck in der Übersicht der geöffneten Apps fixieren."),
      msg("Das hält nur EmberDeck im Vordergrund. Damit der Bildschirm an bleibt, braucht es weiterhin „Aktiv lassen“ oder einen langen Bildschirm-Timeout."),
    ] },
  ],
};

/** `kind`: the kind of device chosen in the setup, which wins over the name. */
export function KeepAwakeStep({ device, kind }: { device: RemoteDeviceInfo | null; kind?: SetupDeviceKind }) {
  const platform = devicePlatform(device, kind);
  const shown: ("ios" | "android")[] = platform === "other" ? ["ios", "android"] : [platform];
  const both = shown.length > 1;
  return <div className="keepawake-step">
    {device && <p className="setup-note">{t("Für „{name}“:", { name: device.name })}</p>}
    <div className="integration-grid">
      {shown.flatMap((p) => keepAwakeGuides[p].map((guide, index) => <div key={`${p}-${guide.title}`} className="integration-card">
        <h3>{index === 0 ? <Sun size={20} /> : <Lock size={20} />}{t(guide.title)}{both && <span className="platform-chip">{p === "ios" ? "iPhone & iPad" : "Android"}</span>}</h3>
        {guide.steps.map((step) => <p key={step}>{t(step)}</p>)}
      </div>))}
      <div className="integration-card">
        <h3><Sun size={20} />{t("Helligkeit und OLED")}</h3>
        <p>{t("Eine etwas geringere Helligkeit schont Akku und Bildschirm.")}</p>
        <p>{t("Viele Handys haben einen OLED-Bildschirm: Ein stundenlang gleiches Bild kann sich einbrennen. Ein dunkles Theme und weniger Helligkeit helfen.")}</p>
      </div>
      <div className="integration-card">
        <h3><BatteryCharging size={20} />{t("Dauerhaft am Ladekabel")}</h3>
        {shown.includes("ios") && <p>{t("iPhone und iPad: Einstellungen → Batterie → Laden: eine Ladegrenze (z. B. 80 %) oder „Optimiertes Laden“ schont den Akku.")}</p>}
        {shown.includes("android") && <p>{t("Android: unter Einstellungen → Akku den Akkuschutz einschalten (je nach Hersteller „Akku schützen“ oder „Laden auf 80 % begrenzen“).")}</p>}
      </div>
    </div>
    <p className="setup-note">{t("Über WLAN darf eine Webseite den Bildschirm nicht selbst wach halten; dafür sind diese Einstellungen am Gerät da.")}</p>
  </div>;
}
