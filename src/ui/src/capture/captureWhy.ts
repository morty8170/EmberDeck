// Why a key does nothing right now, or why clips do not work on this PC at all: a title, one sentence, and the one thing that can be done
// about it. For the quiet layer of the card (CaptureLayers.tsx) and the settings; a phone cannot do anything about it (deviceKeys.ts).
import { t } from "../i18n";
import "../locales/en-capture-pc";
import type { WhyTopic } from "./captureKeys";
import type { CaptureMode } from "./captureTypes";

/** `way`: the button that helps: another choice about the last seconds, or the settings. */
export interface WhyWords { title: string; text: string; way?: { name: string; mode?: CaptureMode | "last"; settings?: true } }

export function whyWords(topic: WhyTopic): WhyWords {
  switch (topic) {
    case "waiting": return { title: t("Gerade läuft kein Spiel."), text: t("Sobald eins startet, geht es von selbst los."), way: { name: t("Immer bereithalten"), mode: "always" } };
    case "battery": return { title: t("Pause im Akkubetrieb."), text: t("Am Netzteil geht es von selbst weiter.") };
    case "noScreen": return { title: t("Der Bildschirm für Clips fehlt."), text: t("Schließ ihn an, oder nimm in den Einstellungen einen anderen."), way: { name: t("Einstellungen"), settings: true } };
    case "noPicture": return { title: t("Das Spiel gibt kein Bild her."), text: t("Stell es auf „Randloses Fenster“, dann klappt es meistens.") };
    case "busy": return { title: t("Die Grafikkarte ist belegt."), text: t("Ein anderes Programm nutzt sie gerade. EmberDeck versucht es weiter.") };
    case "crashed": return { title: t("Clips sind aus."), text: t("Beim letzten Einschalten ist EmberDeck abgestürzt."), way: { name: t("Nochmal versuchen"), mode: "last" } };
    case "failed": return { title: t("Clips laufen gerade nicht."), text: t("Es ist mehrmals abgebrochen."), way: { name: t("Nochmal versuchen"), mode: "last" } };
    case "windows11": return { title: t("Clips brauchen Windows 11."), text: t("Screenshots gehen auch hier.") };
    case "noEncoder": return { title: t("Keine passende Grafikkarte."), text: t("Clips würden diesen PC bremsen. Screenshots gehen.") };
    case "mediaPack": return { title: t("Windows fehlt ein Baustein."), text: t("Installier das „Media Feature Pack“ unter „Optionale Features“.") };
    case "remoteSession": return { title: t("Nicht über Remotedesktop."), text: t("Direkt am PC geht es wieder.") };
    case "testCopy": return { title: t("Testkopie."), text: t("Diese Kopie nimmt nichts auf.") };
  }
}
