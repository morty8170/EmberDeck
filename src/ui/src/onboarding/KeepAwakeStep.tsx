// Setup step "Wach halten": on an iPhone or iPad a web page may not keep the screen on by itself over the home network, so
// the device's own setting does it (auto-lock "Never"); on Android the EmberDeck app keeps it on. That one thing is the
// step, with its picture, and for an iPhone or iPad how it still locks once the PC is off; everything else waits under "Mehr Tipps": Guided Access and app pinning, which only hold the
// device on EmberDeck (an addition, never instead), brightness, OLED screens and charging limits. The steps fit the
// device of this run (iPhone/iPad or Android: what it reported, else the kind chosen in the setup; never its name); with
// neither, both are shown.
import "../locales/en-remote-pc";
import "../locales/en-setup-device";
import "../locales/en-start35";
import { BatteryCharging, ChevronDown, Lock, Sun } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { platformOf } from "../devices/displayOf";
import { msg, t } from "../i18n";
import type { SetupDeviceKind } from "../types";
import { AwakeArt } from "./SetupArt";

type Guide = { title: string; steps: string[] };
/** The device's own ways to keep the screen on, per platform (German; translated where shown). The first one keeps the
 * screen on; the second only holds the device on EmberDeck and needs the first one as well. */
export const keepAwakeGuides: Record<"ios" | "android", Guide[]> = {
  ios: [
    { title: msg("Automatische Sperre: Nie"), steps: [
      msg("Einstellungen → Anzeige & Helligkeit → Automatische Sperre → „Nie“."),
      msg("Soll es sich sperren, wenn der PC aus ist und nicht mehr lädt: Lege in Apples App „Kurzbefehle“ zwei Automationen für das Ladegerät an: „Getrennt wird“ schaltet den Stromsparmodus ein, „Verbunden wird“ schaltet ihn aus. Im Stromsparmodus sperrt iOS nach 30 Sekunden, auch bei „Nie“."),
    ] },
    { title: msg("Zusätzlich: Gerät auf EmberDeck festhalten"), steps: [
      msg("Einstellungen → Bedienungshilfen → Geführter Zugriff einschalten."),
      msg("EmberDeck öffnen, dreimal die Seitentaste drücken (bei Geräten mit Home-Taste: die Home-Taste) und „Starten“ tippen."),
      msg("Das hält nur EmberDeck im Vordergrund. In den Optionen des Geführten Zugriffs die automatische Sperre auf „Nie“ stellen, sonst geht der Bildschirm trotzdem aus."),
    ] },
  ],
  android: [
    { title: msg("Die App hält den Bildschirm an"), steps: [
      msg("Solange die App mit dem PC verbunden ist, bleibt der Bildschirm an, am Kabel und im WLAN."),
      msg("Ist der PC länger als drei Minuten weg, darf sich das Gerät sperren. So läuft sein Akku nicht leer."),
      msg("Am Gerät musst du dafür nichts einstellen."),
    ] },
    { title: msg("Zusätzlich: Gerät auf EmberDeck festhalten"), steps: [
      msg("Einstellungen → Sicherheit → „App fixieren“ (je nach Hersteller „Bildschirm fixieren“) einschalten, dann EmberDeck in der Übersicht der geöffneten Apps fixieren."),
      msg("So kommt niemand aus Versehen aus der App."),
    ] },
  ],
};
const platformName = (platform: "ios" | "android") => <span className="platform-chip">{platform === "ios" ? "iPhone & iPad" : "Android"}</span>;

/** `kind`: what the paired device is, or the kind chosen in the setup while none has said it. */
export function KeepAwakeStep({ device, kind }: { device: RemoteDeviceInfo | null; kind?: SetupDeviceKind }) {
  const platform = platformOf(device, kind);
  const shown: ("ios" | "android")[] = platform ? [platform] : ["ios", "android"];
  const both = shown.length > 1;
  return <div className="setup-step keepawake-step"><div className="step-split">
    <div className="step-main">
      {device && <p className="setup-note">{t("Für „{name}“:", { name: device.name })}</p>}
      {shown.map((p) => <div key={p} className="integration-card">
        <h3>{t(keepAwakeGuides[p][0].title)}{both && platformName(p)}</h3>
        {keepAwakeGuides[p][0].steps.map((step) => <p key={step}>{t(step)}</p>)}
      </div>)}
      <details className="setup-more">
        <summary>{t("Mehr Tipps")}<ChevronDown size={18} aria-hidden="true" /></summary>
        {shown.map((p) => <div key={p} className="integration-card">
          <h3><Lock size={20} aria-hidden="true" />{t(keepAwakeGuides[p][1].title)}{both && platformName(p)}</h3>
          {keepAwakeGuides[p][1].steps.map((step) => <p key={step}>{t(step)}</p>)}
        </div>)}
        <div className="integration-card">
          <h3><Sun size={20} aria-hidden="true" />{t("Helligkeit und OLED")}</h3>
          <p>{t("Eine etwas geringere Helligkeit schont Akku und Bildschirm.")}</p>
          <p>{t("Viele Handys und manche Tablets haben einen OLED-Bildschirm: Ein stundenlang gleiches Bild kann sich einbrennen. Ein dunkles Theme und weniger Helligkeit helfen.")}</p>
        </div>
        <div className="integration-card">
          <h3><BatteryCharging size={20} aria-hidden="true" />{t("Dauerhaft am Ladekabel")}</h3>
          {shown.includes("ios") && <p>{t("iPhone und iPad: Einstellungen → Batterie → Laden: eine Ladegrenze (z. B. 80 %) oder „Optimiertes Laden“ schont den Akku.")}</p>}
          {shown.includes("android") && <p>{t("Android: unter Einstellungen → Akku den Akkuschutz einschalten (je nach Hersteller „Akku schützen“ oder „Laden auf 80 % begrenzen“).")}</p>}
        </div>
      </details>
    </div>
    <AwakeArt kind={kind} />
  </div></div>;
}
