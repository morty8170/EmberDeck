// Setup step "Wach halten": over the home network a web page may not keep the screen on by itself, so the device's own
// settings do it. The steps fit the paired device (iPhone/iPad or Android, from the name it gave itself); with no device
// or a name that says neither, both are shown. Hints on brightness, OLED screens and charging limits follow.
import { BatteryCharging, Lock, Sun } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { msg, t } from "../i18n";
import { devicePlatform } from "./setupRemote";

type Guide = { title: string; steps: string[] };
/** The device's own ways to keep the screen on, per platform (German; translated where shown). */
export const keepAwakeGuides: Record<"ios" | "android", Guide[]> = {
  ios: [
    { title: msg("Automatische Sperre: Nie"), steps: [msg("Einstellungen → Anzeige & Helligkeit → Automatische Sperre → „Nie“.")] },
    { title: msg("Oder: Geführter Zugriff"), steps: [
      msg("Einstellungen → Bedienungshilfen → Geführter Zugriff einschalten."),
      msg("EmberDeck öffnen, dreimal die Seitentaste drücken (bei Geräten mit Home-Taste: die Home-Taste) und „Starten“ tippen. Das Gerät bleibt dann bei EmberDeck."),
    ] },
  ],
  android: [
    { title: msg("Aktiv lassen"), steps: [
      msg("Einstellungen → Entwickleroptionen → „Aktiv lassen“: Der Bildschirm bleibt an, solange das Gerät lädt."),
      msg("Entwickleroptionen fehlen? Unter „Telefoninfo“ siebenmal auf „Build-Nummer“ tippen."),
    ] },
    { title: msg("Oder: App fixieren"), steps: [msg("Einstellungen → Sicherheit → „App fixieren“ (je nach Hersteller „Bildschirm fixieren“) einschalten, dann EmberDeck in der Übersicht der geöffneten Apps fixieren.")] },
  ],
};

export function KeepAwakeStep({ device }: { device: RemoteDeviceInfo | null }) {
  const platform = devicePlatform(device);
  const shown: ("ios" | "android")[] = platform === "other" ? ["ios", "android"] : [platform];
  const both = shown.length > 1;
  return <div className="keepawake-step">
    {device && <p className="setup-note">{t("Für „{name}“:", { name: device.name })}</p>}
    <div className="integration-grid">
      {shown.flatMap((p) => keepAwakeGuides[p].map((guide) => <div key={`${p}-${guide.title}`} className="integration-card">
        <h3><Lock size={20} />{t(guide.title)}{both && <small className="muted"> · {p === "ios" ? "iPhone & iPad" : "Android"}</small>}</h3>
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
