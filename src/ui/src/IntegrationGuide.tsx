// Optional step-by-step guides for the integrations that need something from outside EmberDeck: a token from
// Home Assistant and an own Discord application. Collapsed until someone asks for it, so nobody is pushed into an
// integration; the full guide (English or German, after the interface language) opens in the browser. The host only
// opens fixed pages by name (LauncherService.WebTarget), never a URL sent from here.
import type { ReactNode } from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { language, msg, t } from "./i18n";
import { openGuidePage } from "./guidePages";

export type GuideTopic = "ha" | "discord";
/** Where the fields are: next to the guide in the first-run setup or in the settings, or "elsewhere" (widgets). */
export type GuidePlace = "setup" | "settings" | "elsewhere";

const steps: Record<GuideTopic, (place: GuidePlace) => string[]> = {
  ha: (place) => [
    msg("Home Assistant im Browser öffnen, unten links auf deinen Namen tippen (Profil) und oben den Reiter „Sicherheit“ wählen."),
    msg("Ganz unten bei den langlebigen Zugangstoken (Long-lived access tokens) „Token erstellen“ wählen, einen Namen wie „EmberDeck“ vergeben und den Token kopieren. Home Assistant zeigt ihn nur dieses eine Mal."),
    place === "setup"
      ? msg("Hier die Adresse deines Home Assistant eintragen (zum Beispiel http://homeassistant.local:8123), den Token einfügen und „Verbinden“ wählen.")
      : place === "settings"
        ? msg("Hier „Home Assistant verbinden“ einschalten, die Adresse eintragen (zum Beispiel http://homeassistant.local:8123), den Token einfügen und „Verbindung speichern“ wählen.")
        : msg("In EmberDeck unter Einstellungen → Home Assistant „Home Assistant verbinden“ einschalten, die Adresse eintragen (zum Beispiel http://homeassistant.local:8123), den Token einfügen und „Verbindung speichern“ wählen."),
    msg("Danach ein Widget „Home-Schalter“ hinzufügen und im Bearbeiten-Modus über „Konfigurieren“ Lichter, Schalter oder Szenen wählen. Termine zeigt das Widget „Kalender“."),
  ],
  discord: (place) => [
    msg("Im Discord Developer Portal mit demselben Konto anmelden, das in deiner Discord-App angemeldet ist, und „New Application“ wählen. Der Name ist frei, zum Beispiel „EmberDeck“."),
    msg("Links „OAuth2“ öffnen. Die „Client ID“ kopieren, bei „Client Secret“ auf „Reset Secret“ tippen und den neuen Schlüssel kopieren."),
    place !== "elsewhere"
      ? msg("Beide Werte hier einfügen und „Discord verbinden“ wählen.")
      : msg("In EmberDeck unter Einstellungen → Integrationen → Discord-Anwendung beide Werte einfügen und „Discord verbinden“ wählen."),
    msg("Die Discord-App auf diesem PC geöffnet lassen. EmberDeck verbindet sich dann von selbst mit deinem Sprachkanal."),
  ],
};

const intro: Record<GuideTopic, string> = {
  ha: msg("Optional. Du brauchst die Adresse deines Home Assistant und einen Zugangstoken. Das dauert etwa zwei Minuten."),
  discord: msg("Optional. Discord lässt nur eigene Anwendungen an die lokale Schnittstelle. Du legst deshalb einmal eine kostenlose Anwendung an, das dauert etwa drei Minuten."),
};

const safety: Record<GuideTopic, string> = {
  ha: msg("Der Token wird verschlüsselt nur auf diesem PC gespeichert. Löschen kannst du ihn jederzeit unter Einstellungen → Home Assistant und in Home Assistant selbst."),
  discord: msg("Client-ID und Secret liegen nur in der Windows-Anmeldeinformationsverwaltung. Dein persönlicher Discord-Zugang wird nie verwendet."),
};

/** Opens a section of the settings from anywhere (widgets, dialogs); App listens for it. */
export const openSettingsEvent = "emberdeck:open-settings";
export function openSettingsTab(tab: string) {
  window.dispatchEvent(new CustomEvent<string>(openSettingsEvent, { detail: tab }));
}

export function IntegrationGuide({ topic, place = "settings", children }: { topic: GuideTopic; place?: GuidePlace; children?: ReactNode }) {
  const { run } = useDeckActions();
  const page = `guide-${topic}${language() === "de" ? "-de" : ""}`;
  return <details className="integration-guide">
    <summary><BookOpen size={18} aria-hidden="true" />{topic === "ha" ? t("Anleitung: Home Assistant verbinden") : t("Anleitung: Discord verbinden")}</summary>
    <p>{t(intro[topic])}</p>
    <ol>{steps[topic](place).map((step) => <li key={step}>{t(step)}</li>)}</ol>
    <p className="muted"><small>{t(safety[topic])}</small></p>
    {children}
    <div className="button-row">
      <button className="primary-button" onClick={() => openGuidePage(topic)}>{t("Anleitung als eigene Seite öffnen")}</button>
      {topic === "discord" && <button className="secondary-button" onClick={() => void run("system.open", { name: "discord-portal" })}>
        {t("Discord Developer Portal öffnen")}<ExternalLink size={16} aria-hidden="true" /></button>}
      <button className="secondary-button" onClick={() => void run("system.open", { name: page })}>
        {t("Ausführliche Anleitung im Browser")}<ExternalLink size={16} aria-hidden="true" /></button>
    </div>
  </details>;
}
