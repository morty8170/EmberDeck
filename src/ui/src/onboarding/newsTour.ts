// Optional tour of what is new after an update. Only versions that add something to find or change a menu have one;
// a version with fixes alone has none, and then the "Neu in EmberDeck" card offers no tour. Several skipped versions
// are shown together, oldest first. The tour is offered on that card and can be repeated in Hilfe & Info.
import type { TourChapter, TourStep } from "./tourChapters";
import { localize, msg, t } from "../i18n";

/** The closing step several versions end with: one object, so an update across them shows it once, at the end. */
const later: TourStep = { enter: "settings-help", target: '[data-tour="settings-tab-help"]', title: msg("Später noch einmal"), text: msg("Diese Neuheiten-Tour startest du jederzeit wieder unter Hilfe & Info.") };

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
    later,
  ],
  "0.25.0": [
    { enter: "start", target: '[data-widget-kind="sensors"]', title: msg("Modellnamen"), text: msg("Das Hardware-Widget zeigt jetzt, welcher Prozessor, welche Grafikkarte und welcher Arbeitsspeicher es sind. Kleine Karten kürzen den Namen; abschalten kannst du das in den Widget-Einstellungen.") },
    { enter: "settings-themes", target: '[data-tour="settings-tab-themes"]', title: msg("Theme „Schlicht“"), text: msg("Neu unter den Themes: flach und dunkel, mit feinem Rand und einem orangen Akzent, ohne Glas und Effekte.") },
    { enter: "settings", target: '[data-tour="settings-tab-appearance"]', title: msg("Audio-Insel abschaltbar"), text: msg("Nutzt du schon eine eigene Insel, schaltest du die Audio-Insel unter Darstellung aus.") },
    { enter: "settings", target: '[data-tour="settings-tab-automation"]', title: msg("Standby mit OLED-Schutz"), text: msg("Unter Automatische Modi → Standby kann EmberDeck nach der Inaktivität auch den OLED-Schutz einschalten, aber nie, während Musik, ein Video oder ein Spiel läuft.") },
    later,
  ],
  // Where 0.26 put new and moved things. Every step highlights a real control (the targets carry data-tour);
  // "EmberDeck vollständig entfernen" exists only in copies installed by Setup; elsewhere that step's card is centred.
  "0.26.0": [
    { enter: "settings", target: '[data-tour="settings-groups"]', title: msg("Einstellungen in fünf Gruppen"), text: msg("Aussehen, Dashboard, System, Verbindungen sowie Hilfe & Sicherheit. Darüber stehen die Schnellaktionen; „EmberDeck beenden“ fragt jetzt vorher nach.") },
    { target: '[data-tour="settings-search"]', title: msg("Suche in der Titelleiste"), text: msg("Die Lupe durchsucht alle Einstellungen, etwa nach „Helligkeit“ oder „Update“, und springt direkt an die Stelle.") },
    { enter: "settings-automation", target: '[data-tour="mode-triggers"]', title: msg("Eigene Auslöser"), text: msg("Unter Automatische Modi schaltet jede Ansicht auch bei Programmen deiner Wahl im Vordergrund oder täglich zu festen Uhrzeiten um, auch über Mitternacht.") },
    { enter: "mixer", target: '[data-tour="audio-profiles"]', title: msg("Audioprofile im Mixer"), text: msg("Ausgabe, Mikrofon und Lautstärken speicherst du hier unter einem Namen. Anwenden per Tipp, mit einer Ansicht, als Knopf oder als Schritt eines Shortcuts.") },
    { enter: "settings-layouts", target: '[data-tour="profile-export"]', title: msg("Profil teilen ohne Persönliches"), text: msg("Beim Export unter Seiten & Profile lässt „Persönliches weglassen“ Wetterort, Pfade, Notizen und Geräte weg. Ausgeschaltet entsteht eine vollständige Sicherung nur für dich.") },
    { enter: "settings", target: '[data-tour="settings-tab-ha"]', title: msg("Home Assistant per HTTPS (optional)"), text: msg("Mit eigenem Zertifikat verbindet sich EmberDeck erst, nachdem du dessen Fingerabdruck verglichen hast. Lichter, Lüfter, Rollläden und Thermostate steuerst du feiner; Tore und Schlösser bietet EmberDeck nie an.") },
    { enter: "settings-help", target: '[data-tour="uninstall"]', title: msg("EmberDeck vollständig entfernen"), text: msg("Bei einer installierten Kopie ganz unten in Hilfe & Info: Es nimmt zuerst zurück, was EmberDeck in Windows geändert hat, und löscht gewählte Daten erst, wenn EmberDeck wirklich entfernt ist.") },
    later,
  ],
  // 0.27: the new settings section "Problem melden" (side list on wide panels, a tile on the overview of small ones).
  "0.27.0": [
    { enter: "settings", target: '[data-tour="settings-tab-report"]', title: msg("Problem melden"), text: msg("Etwas klappt nicht? Unter Einstellungen → Problem melden sucht EmberDeck bekannte Ursachen und erstellt einen Bericht ohne persönliche Daten, den du im Discord-Forum teilen kannst. Hochgeladen wird nichts.") },
    later,
  ],
  // 0.28: phone and tablet (optional, off), the renamed area "Anzeige & Geräte" and the volume tile that sets the volume.
  // The setup itself is offered by the card "Neu: EmberDeck auf Handy oder Tablet" after this tour (remoteOffer.ts);
  // the tour only names it. The volume tile may not be on the first page: then its card is centred.
  "0.28.0": [
    { enter: "settings", target: '[data-tour="settings-tab-remote"]', title: msg("Handy & Tablet (optional)"), text: msg("Neu: iPhone, iPad oder Android im selben WLAN zeigen dein Dashboard. Standardmäßig aus; hier schaltest du es ein und koppelst ein Gerät per QR-Code. Die Karte „Neu: EmberDeck auf Handy oder Tablet“ führt dich auf Wunsch durch die Einrichtung. Die WLAN-Verbindung ist unverschlüsselt.") },
    { enter: "settings", target: '[data-tour="settings-tab-display"]', title: msg("Anzeige & Geräte"), text: msg("„Windows & Monitor“ heißt jetzt „Anzeige & Geräte“. Unter „EmberDeck zeigen auf“ wählst du zweiten Bildschirm, Handy & Tablet oder beides.") },
    { enter: "start", target: ".volume-tile", title: msg("Lautstärke auf der Kachel"), text: msg("Die Lautstärke-Kachel stellt die Lautstärke jetzt selbst ein: Leiste antippen oder ziehen, auf breiten Kacheln auch − und +. Ihr Name öffnet weiter den Mixer.") },
    later,
  ],
  // 0.29: the phone connection's help "Es klappt nicht?" and the setup by device, both in the area Handy & Tablet. The
  // panel fixes of the never-published 0.28.1 change nothing visible, so they need no step.
  "0.29.0": [
    { enter: "settings", target: '[data-tour="settings-tab-remote"]', title: msg("Handy & Tablet: Hilfe, wenn es nicht klappt"), text: msg("Kommt ein Handy oder Tablet nicht durch, hilft hier „Es klappt nicht?“: Du wählst, was das Gerät zeigt, EmberDeck prüft Netzwerk, Firewall, Adapter und Kabel und nennt den nächsten Schritt. Die Einrichtung fragt jetzt zuerst nach dem Gerät; ein Android-Gerät verbindet sich auch per USB-Kabel.") },
    later,
  ],
  // 0.30: three community wishes – the finer grid, min/max temperature and the media widget's visualizer. The widgets may
  // not be on the first page: then their card is centred.
  "0.30.0": [
    { enter: "settings-layouts", target: '[data-tour="raster"]', title: msg("Feineres Raster"), text: msg("Mit „24 Spalten · sehr fein“ hat jede Start-Seite 24 × 12 Zellen: Widgets lassen sich in halben Schritten setzen, Uhr, Hardware und Netzwerk auch niedriger. Deine Seiten sehen nach dem Umschalten genauso aus wie vorher.") },
    { enter: "start", target: '[data-widget-kind="sensors"]', title: msg("Min/Max-Temperatur"), text: msg("In den Einstellungen des Hardware-Widgets zeigt „Min/Max-Temperatur zeigen“ den Tiefst- und Höchstwert jeder Temperatur seit dem Start von EmberDeck.") },
    { enter: "start", target: '[data-widget-kind="media"]', title: msg("Visualizer im Media-Widget"), text: msg("Das Media-Widget kann das Live-Spektrum hinter Titel und Tasten zeigen: als Säulen, Linie, Blöcke oder Welle. Die Medien-Seite stellst du unter Feste Seiten ein.") },
    later,
  ],
  // 0.31: the Android app (USB assistant in the settings area Handy & Tablet), everything allowed by default (a device's
  // "Rechte" in the device centre) and the direct controls ("Bedienung" and "Audio-Insel" under the device's "Anzeige";
  // the step highlights just those two choices, the whole section is taller than the side panel).
  // "Rechte" and "Anzeige" exist only for a paired device; without one the centre's side panel is highlighted and the
  // card says what is there once one is paired (`fallbackText`, like the chapter "Handy & Tablet" in tourChapters.ts).
  "0.31.0": [
    { enter: "settings", target: '[data-tour="settings-tab-remote"]', title: msg("EmberDeck-App für Android"), text: msg("Unter Handy & Tablet → „Per USB (Android)“ richtet der USB-Assistent jetzt die EmberDeck-App ein: das Dashboard im Vollbild, ohne Browserleisten, gleich gekoppelt. Installiert und aktualisiert wird sie nur per USB-Kabel.") },
    { enter: "devices", target: '[data-tour="device-rights"]', fallback: '[data-tour="device-settings"]', title: msg("Standardmäßig alles erlaubt"),
      text: msg("Handys und Tablets dürfen jetzt standardmäßig alles, einmalig auch die schon gekoppelten. Hier unter „Rechte“ schaltest du für jedes Gerät ab, was es nicht braucht. Die WLAN-Verbindung ist unverschlüsselt."),
      fallbackText: msg("Handys und Tablets dürfen jetzt standardmäßig alles. Ist ein Gerät gekoppelt, schaltest du in dieser Spalte unter „Rechte“ ab, was es nicht braucht. Die WLAN-Verbindung ist unverschlüsselt.") },
    { enter: "devices", target: '[data-tour="device-controls"]', fallback: '[data-tour="device-settings"]', title: msg("Der Inhalt ist der Knopf"),
      text: msg("Auf dem Handy bedienst du eine Karte direkt: Cover antippen, auf einer Lampe ziehen, den Ring des Timers drehen; „+N“ öffnet ein Blatt mit dem Rest. Unter „Anzeige“ wählst du je Gerät die „Bedienung“ und ob es die Audio-Insel zeigt."),
      fallbackText: msg("Auf dem Handy bedienst du eine Karte direkt: Cover antippen, auf einer Lampe ziehen, den Ring des Timers drehen; „+N“ öffnet ein Blatt mit dem Rest. Ist ein Gerät gekoppelt, wählst du in dieser Spalte unter „Anzeige“ seine „Bedienung“ und die Audio-Insel.") },
    later,
  ],
};
// Once per step object: the closing step is shared, and a second call would wrap an already translated text.
for (const step of new Set(Object.values(tours).flat())) localize(step, ["title", "text", "fallbackText"]);
// 0.25.1 fixes the end of the 0.25.0 tour (its card could end up off screen); it shows the whole 0.25 tour again, also
// to people who saw the 0.25.0 notes. The same step objects: an update across both versions shows each step once.
tours["0.25.1"] = tours["0.25.0"];
// 0.26.0 shipped without its tour. The next version (0.26.1, or any later one) offers it to everyone coming from 0.26.0
// or older, also to people who saw the 0.26.0 notes; Hilfe & Info keeps offering it in 0.26.x.
tours["0.26.1"] = tours["0.26.0"];

/** Compares two versions like 0.23.0 (missing parts count as 0); negative when a is older. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0), pb = b.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

const minor = (v: string) => v.split(".").slice(0, 2).join(".");
/** The newest tour of the current minor version up to `current` (0.25.2 has no tour of its own: the 0.25 one). */
const latestOfMinor = (current: string) => Object.keys(tours)
  .filter((v) => minor(v) === minor(current) && compareVersions(v, current) <= 0).sort(compareVersions).pop();

/** Versions after `seen` up to and including `current` that bring a tour, oldest first. Without `seen` (nothing
 * recorded yet, or "Neuheiten-Tour" in Hilfe & Info) the newest tour of the current minor version counts. */
export function newsVersions(seen: string | undefined, current: string): string[] {
  if (!current) return [];
  if (!seen) { const latest = latestOfMinor(current); return latest ? [latest] : []; }
  return Object.keys(tours)
    .filter((v) => compareVersions(v, current) <= 0 && compareVersions(v, seen) > 0)
    .sort(compareVersions);
}

/** The tour for an update from `seen` to `current`, or null when no version in between changed anything to find. */
export function newsTour(seen: string | undefined, current: string): TourChapter | null {
  const versions = newsVersions(seen, current);
  // Shared steps (a fix release repeating its feature release's tour) appear once; so does the closing
  // "Später noch einmal" step that several versions end with, and it moves to the end.
  const all = [...new Set(versions.flatMap((v) => tours[v]))];
  const steps = all.filter((s, i) => all.findIndex((o) => o.title === s.title && o.text === s.text) === i);
  if (!steps.length) return null;
  const closing = steps.indexOf(later);
  if (closing >= 0 && closing < steps.length - 1) steps.push(steps.splice(closing, 1)[0]);
  return { id: `news-${current}`, name: t("Neu in {version}", { version: versions.length > 1 ? `${versions[0]}–${current}` : current }), summary: "", steps, exit: "start" };
}

/** A chapter of the what's-new tour. Its progress is never saved: the onboarding state accepts only the regular
 * chapter names, and an unknown one would make the whole saved state invalid. */
export const isNewsChapter = (id: string) => id.startsWith("news-");

/** Whether this version has a tour of its own (for "Neuheiten-Tour" in Hilfe & Info). */
export const hasNewsTour = (version: string) => !!latestOfMinor(version);
