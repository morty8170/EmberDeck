// Optional tour of what is new after an update. Only versions that add something to find or change a menu have one;
// a version with fixes alone has none, and then the "Neu in EmberDeck" card offers no tour. Several skipped versions
// are shown together, oldest first. The tour is offered on that card and can be repeated in Hilfe & Info.
import type { TourChapter, TourStep } from "./tourChapters";
import { localize, msg, t } from "../i18n";

const tours: Record<string, TourStep[]> = {
  "0.23.0": [
    { enter: "edit", target: '[data-tour="add-widget"]', title: msg("Neue Widgets"), text: msg("Notizen, Checkliste, Bilderrahmen, Laufwerke, Akkus, Energieplan, Nachrichten, Kurse, GitHub und Steam-Freunde findest du in der Widget-Bibliothek.") },
    { enter: "settings-integrations", target: '[data-tour="settings-tab-integrations"]', title: msg("Online-Dienste (optional)"), text: msg("GitHub, Kurse, Steam-Freunde, Spotify und Discord-Textkanäle richtest du unter Integrationen ein. Ohne Einrichtung bleibt alles wie gewohnt.") },
  ],
  "0.24.0": [
    { enter: "settings-integrations", target: ".online-services", title: msg("Verbunden auf einen Blick"), text: msg("Eingerichtete Dienste zeigen jetzt „Verbunden“ mit grünem Haken. Einen Schlüssel ersetzt oder entfernst du mit einem Tipp, statt in ein leeres Feld zu tippen; Home Assistant und die Discord-Anwendung genauso.") },
    { enter: "start", target: '[data-widget-kind="media"]', title: msg("Spotify auf der Karte"), text: msg("Mit verbundenem Spotify hat das Medien-Widget ein Herz und die Spotify-Bibliothek, wo Platz ist; große Karten zeigen die nächsten drei Titel.") },
    { enter: "mode-discord", target: ".discord-text-card", title: msg("Discord-Textkanäle"), text: msg("In der Discord-Ansicht schaltest du das Mitlesen von Textkanälen direkt ein. Lädt eine Liste nicht, versucht EmberDeck es von selbst noch einmal.") },
    { enter: "start", title: msg("Ruhiger und sparsamer"), text: msg("Hintergrund-Animationen laufen mit ruhiger Bildrate und Album-Cover werden nur einmal übertragen statt mit jeder Positionsänderung. EmberDeck braucht dadurch deutlich weniger Rechenleistung.") },
    { enter: "settings-help", target: '[data-tour="settings-tab-help"]', title: msg("Später noch einmal"), text: msg("Diese Neuheiten-Tour startest du jederzeit wieder unter Hilfe & Info.") },
  ],
  "0.25.0": [
    { enter: "start", target: '[data-widget-kind="sensors"]', title: msg("Modellnamen"), text: msg("Das Hardware-Widget zeigt jetzt, welcher Prozessor, welche Grafikkarte und welcher Arbeitsspeicher es sind. Kleine Karten kürzen den Namen; abschalten kannst du das in den Widget-Einstellungen.") },
    { enter: "settings-themes", target: '[data-tour="settings-tab-themes"]', title: msg("Theme „Schlicht“"), text: msg("Neu unter den Themes: flach und dunkel, mit feinem Rand und einem orangen Akzent, ohne Glas und Effekte.") },
    { enter: "settings", target: '[data-tour="settings-tab-appearance"]', title: msg("Audio-Insel abschaltbar"), text: msg("Nutzt du schon eine eigene Insel, schaltest du die Audio-Insel unter Darstellung aus.") },
    { enter: "settings", target: '[data-tour="settings-tab-automation"]', title: msg("Standby mit OLED-Schutz"), text: msg("Unter Automatische Modi → Standby kann EmberDeck nach der Inaktivität auch den OLED-Schutz einschalten, aber nie, während Musik, ein Video oder ein Spiel läuft.") },
    { enter: "settings-help", target: '[data-tour="settings-tab-help"]', title: msg("Später noch einmal"), text: msg("Diese Neuheiten-Tour startest du jederzeit wieder unter Hilfe & Info.") },
  ],
};
for (const steps of Object.values(tours)) for (const step of steps) localize(step, ["title", "text"]);

/** Compares two versions like 0.23.0 (missing parts count as 0); negative when a is older. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0), pb = b.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/** Versions after `seen` up to and including `current` that bring a tour, oldest first. Without `seen` (nothing
 * recorded yet) only the current version counts. */
export function newsVersions(seen: string | undefined, current: string): string[] {
  if (!current) return [];
  return Object.keys(tours)
    .filter((v) => compareVersions(v, current) <= 0 && (seen ? compareVersions(v, seen) > 0 : v === current))
    .sort(compareVersions);
}

/** The tour for an update from `seen` to `current`, or null when no version in between changed anything to find. */
export function newsTour(seen: string | undefined, current: string): TourChapter | null {
  const versions = newsVersions(seen, current);
  const steps = versions.flatMap((v) => tours[v]);
  if (!steps.length) return null;
  return { id: `news-${current}`, name: t("Neu in {version}", { version: versions.length > 1 ? `${versions[0]}–${current}` : current }), summary: "", steps, exit: "start" };
}

/** A chapter of the what's-new tour. Its progress is never saved: the onboarding state accepts only the regular
 * chapter names, and an unknown one would make the whole saved state invalid. */
export const isNewsChapter = (id: string) => id.startsWith("news-");

/** Whether this version has a tour of its own (for "Neuheiten-Tour" in Hilfe & Info). */
export const hasNewsTour = (version: string) => !!tours[version]?.length;
