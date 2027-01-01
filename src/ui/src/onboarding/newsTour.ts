// Optional tour of what is new after an update. Only versions that add something to find or change a menu have one;
// a version with fixes alone has none, and then the "Neu in EmberDeck" card offers no tour. Several skipped versions
// are shown together, oldest first. The tour is offered on that card and can be repeated in Hilfe & Info.
import { stageDevice, type TourChapter, type TourStep } from "./tourChapters";
import { localize, msg, t } from "../i18n";
import type { Onboarding, Profile, Usage } from "../types";

/** The closing step several versions end with: one object, so an update across them shows it once, at the end. */
const later: TourStep = { enter: "settings-help", target: '[data-tour="settings-tab-help"]', title: msg("Später noch einmal"), text: msg("Diese Neuheiten-Tour startest du jederzeit wieder unter Hilfe & Info.") };

/** Entries of the menu bar. */
const dockSettings = '[data-tour="dock"] [aria-label="Einstellungen"]', dockMixer = '[data-tour="dock"] [aria-label="Mixer"]';

/** The tours by version. A new version with something to find adds its steps here and its short name to `tourTitles`
 * (exported so the tests can add a tour of their own). */
export const tours: Record<string, TourStep[]> = {
  "0.23.0": [
    { enter: "edit", target: '[data-tour="add-widget"]', title: msg("Neue Widgets"), text: msg("Notizen, Checkliste, Bilderrahmen, Laufwerke, Akkus, Energieplan, Nachrichten, Kurse, GitHub und Steam-Freunde findest du in der Widget-Bibliothek.") },
    { enter: "settings-integrations", target: '[data-tour="settings-tab-integrations"]', title: msg("Online-Dienste (optional)"), text: msg("GitHub, Kurse, Steam-Freunde, Spotify und Discord-Textkanäle richtest du unter Integrationen ein. Ohne Einrichtung bleibt alles wie gewohnt.") },
  ],
  "0.24.0": [
    { enter: "settings-integrations", target: ".online-services", title: msg("Verbunden auf einen Blick"), text: msg("Eingerichtete Dienste zeigen jetzt „Verbunden“ mit grünem Haken. Einen Schlüssel ersetzt oder entfernst du mit einem Tipp, statt in ein leeres Feld zu tippen; Home Assistant und die Discord-Anwendung genauso.") },
    { enter: "start", target: '[data-widget-kind="media"]', title: msg("Spotify auf der Karte"), text: msg("Mit verbundenem Spotify hat das Medien-Widget ein Herz und die Spotify-Bibliothek, wo Platz ist; große Karten zeigen die nächsten drei Titel.") },
    // (The chat of the Discord view, or the key that switches it on; without a connection there is neither.)
    { enter: "mode-discord", target: ".discord-page :is(.dp-chat, .dc-chat-on)", fallback: ".discord-page .dp-call", title: msg("Discord-Textkanäle"), text: msg("Textkanäle liest du hier im „Chat“ mit. Ein- und ausschalten kannst du ihn auch unter Einstellungen → Integrationen."),
      fallbackText: msg("Ist Discord verbunden, liest du Textkanäle hier im „Chat“ mit. Einschalten kannst du ihn unter Einstellungen → Integrationen.") },
    { enter: "start", title: msg("Ruhiger und sparsamer"), text: msg("Hintergrund-Animationen laufen mit ruhiger Bildrate und Album-Cover werden nur einmal übertragen statt mit jeder Positionsänderung. EmberDeck braucht dadurch deutlich weniger Rechenleistung.") },
    later,
  ],
  "0.25.0": [
    { enter: "start", target: '[data-widget-kind="sensors"]', title: msg("Modellnamen"), text: msg("Das Hardware-Widget zeigt jetzt, welcher Prozessor, welche Grafikkarte und welcher Arbeitsspeicher es sind. Kleine Karten kürzen den Namen; abschalten kannst du das in den Widget-Einstellungen.") },
    { enter: "settings-themes", target: '[data-tour="settings-tab-themes"]', title: msg("Theme „Schlicht“"), text: msg("Neu unter den Themes: flach und dunkel, mit feinem Rand und einem orangen Akzent, ohne Glas und Effekte.") },
    { enter: "settings", target: '[data-tour="settings-tab-appearance"]', title: msg("Audio-Insel abschaltbar"), text: msg("Nutzt du schon eine eigene Insel, schaltest du die Audio-Insel unter Darstellung aus.") },
    { enter: "settings-automation", target: '[data-tour="settings-tab-automation"]', title: msg("Standby mit OLED-Schutz"), text: msg("Unter Automatische Modi → Standby kann EmberDeck nach der Inaktivität auch den OLED-Schutz einschalten, aber nie, während Musik, ein Video oder ein Spiel läuft.") },
    later,
  ],
  // Where 0.26 put new and moved things. Every step highlights a real control (the targets carry data-tour);
  // "EmberDeck vollständig entfernen" exists only in copies installed by Setup; elsewhere that step's card is centred.
  "0.26.0": [
    { enter: "settings", target: '[data-tour="settings-groups"]', title: msg("Einstellungen in fünf Gruppen"), text: msg("Aussehen, Dashboard, System, Verbindungen sowie Hilfe & Sicherheit. Dazu kommen die Schnellaktionen; „EmberDeck beenden“ fragt jetzt vorher nach.") },
    { target: '[data-tour="settings-search"]', title: msg("Einstellungen suchen"), text: msg("Die Lupe durchsucht alle Einstellungen, etwa nach „Helligkeit“ oder „Update“, und springt direkt an die Stelle.") },
    { enter: "settings-automation", target: '[data-tour="mode-triggers"]', title: msg("Eigene Auslöser"), text: msg("Unter Automatische Modi schaltet jede Ansicht auch bei Programmen deiner Wahl im Vordergrund oder täglich zu festen Uhrzeiten um, auch über Mitternacht.") },
    { enter: "mixer", target: '[data-tour="audio-profiles"]', title: msg("Audioprofile im Mixer"), text: msg("Ausgabe, Mikrofon und Lautstärken speicherst du hier unter einem Namen. Anwenden per Tipp, mit einer Ansicht, als Knopf oder als Schritt eines Shortcuts.") },
    { enter: "settings-layouts", target: '[data-tour="profile-export"]', title: msg("Profil teilen ohne Persönliches"), text: msg("Beim Export unter Seiten & Profile lässt „Persönliches weglassen“ Wetterort, Pfade, Notizen und Geräte weg. Ausgeschaltet entsteht eine vollständige Sicherung nur für dich.") },
    { enter: "settings-ha", target: '[data-tour="settings-tab-ha"]', title: msg("Home Assistant per HTTPS (optional)"), text: msg("Mit eigenem Zertifikat verbindet sich EmberDeck erst, nachdem du dessen Fingerabdruck verglichen hast. Lichter, Lüfter, Rollläden und Thermostate steuerst du feiner; Tore und Schlösser bietet EmberDeck nie an.") },
    { enter: "settings-help", target: '[data-tour="uninstall"]', title: msg("EmberDeck vollständig entfernen"), text: msg("Bei einer installierten Kopie ganz unten in Hilfe & Info: Es nimmt zuerst zurück, was EmberDeck in Windows geändert hat, und löscht gewählte Daten erst, wenn EmberDeck wirklich entfernt ist.") },
    later,
  ],
  // 0.27: the new settings section "Problem melden" (side list on wide panels, a tile on the overview of small ones).
  "0.27.0": [
    { enter: "settings-report", target: '[data-tour="settings-tab-report"]', title: msg("Problem melden"), text: msg("Etwas klappt nicht? Unter Einstellungen → Problem melden sucht EmberDeck bekannte Ursachen und erstellt einen Bericht ohne persönliche Daten, den du im Discord-Forum teilen kannst. Hochgeladen wird nichts.") },
    later,
  ],
  // 0.28: phone and tablet (optional, off), the renamed area "Anzeige & Geräte" and the volume tile that sets the volume.
  // The setup itself is offered by the card "Neu: EmberDeck auf Handy oder Tablet" after this tour (remoteOffer.ts);
  // the tour only names it. The volume tile may not be on the first page: then its card is centred.
  "0.28.0": [
    { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', title: msg("Handy & Tablet (optional)"), text: msg("Neu: iPhone, iPad oder Android zeigen dein Dashboard. Standardmäßig aus; hier schaltest du es ein. iPhone und iPad koppelst du per QR-Code im WLAN, Android zuerst per USB-Kabel. Die Karte „Neu: EmberDeck auf Handy oder Tablet“ führt dich auf Wunsch durch die Einrichtung. Die WLAN-Verbindung ist unverschlüsselt.") },
    { enter: "settings-display", target: '[data-tour="settings-tab-display"]', title: msg("Anzeige & Geräte"), text: msg("„Windows & Monitor“ heißt jetzt „Anzeige & Geräte“. Unter „EmberDeck zeigen auf“ wählst du zweiten Bildschirm, Handy & Tablet oder beides.") },
    { enter: "start", target: ".volume-tile", title: msg("Lautstärke auf der Kachel"), text: msg("Die ganze Lautstärke-Kachel ist jetzt der Regler: Ziehen stellt ein, antippen schaltet stumm. Der Knopf mit den drei Reglern öffnet den Mixer.") },
    later,
  ],
  // 0.29: the phone connection's help "Es klappt nicht?" and the setup by device, both in the area Handy & Tablet. The
  // panel fixes of the never-published 0.28.1 change nothing visible, so they need no step.
  "0.29.0": [
    { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', title: msg("Handy & Tablet: Hilfe, wenn es nicht klappt"), text: msg("Kommt ein Handy oder Tablet nicht durch, hilft hier „Es klappt nicht?“: Du wählst, was das Gerät zeigt, EmberDeck prüft Netzwerk, Firewall, Adapter und Kabel und nennt den nächsten Schritt. Die Einrichtung fragt zuerst nach dem Gerät und zeigt dann den passenden Weg.") },
    later,
  ],
  // 0.30: three community wishes – the finer grid, min/max temperature and the media widget's visualizer. The widgets may
  // not be on the first page: then their card is centred.
  "0.30.0": [
    { enter: "settings-layouts", target: '[data-tour="raster"]', title: msg("Feineres Raster"), text: msg("Mit „24 Spalten · sehr fein“ hat jede Start-Seite 24 × 12 Zellen: Widgets lassen sich in halben Schritten setzen, Uhr, Hardware und Netzwerk auch niedriger. Deine Seiten sehen nach dem Umschalten genauso aus wie vorher.") },
    { enter: "start", target: '[data-widget-kind="sensors"]', title: msg("Min/Max-Temperatur"), text: msg("In den Einstellungen des Hardware-Widgets zeigt „Min/Max-Temperatur zeigen“ den Tiefst- und Höchstwert jeder Temperatur seit dem Start von EmberDeck.") },
    { enter: "start", target: '[data-widget-kind="media"]', title: msg("Visualizer im Media-Widget"), text: msg("Im Media-Widget bewegt sich die Musik rund um das Cover: als Säulen, Linie, Blöcke oder Welle. Das wählst du in seinen Einstellungen. Die Medien-Seite stellst du unter Feste Seiten ein.") },
    later,
  ],
  // 0.31: the Android app (USB assistant in the settings area Handy & Tablet), everything allowed by default (a device's
  // "Rechte") and the direct controls ("Bedienung" and, for tablets, "Audio-Insel" under "Aussehen" → "Mehr anzeigen").
  // Both groups exist only for a paired device; without one the place of the settings is highlighted and the card says what
  // is there once one is paired (`fallbackText`, like the chapter "Handy & Tablet" in tourChapters.ts).
  "0.31.0": [
    { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', title: msg("EmberDeck-App für Android"), text: msg("Unter Handy & Tablet → „Per USB (Android)“ richtet der USB-Assistent jetzt die EmberDeck-App ein: das Dashboard im Vollbild, ohne Browserleisten, gleich gekoppelt. Installiert und aktualisiert wird sie nur per USB-Kabel.") },
    { enter: "devices-rights", target: '[data-tour="device-rights"]', fallback: '[data-tour="device-settings"]', also: stageDevice, title: msg("Standardmäßig alles erlaubt"),
      text: msg("Handys und Tablets dürfen jetzt standardmäßig alles, einmalig auch die schon gekoppelten. Hier unter „Rechte“ schaltest du für jedes Gerät ab, was es nicht braucht. Die WLAN-Verbindung ist unverschlüsselt."),
      fallbackText: msg("Handys und Tablets dürfen jetzt standardmäßig alles. Ist ein Gerät gekoppelt, schaltest du in dieser Spalte unter „Rechte“ ab, was es nicht braucht. Die WLAN-Verbindung ist unverschlüsselt.") },
    { enter: "devices-look", target: '[data-tour="device-controls"]', fallback: '[data-tour="device-settings"]', also: stageDevice, title: msg("Der Inhalt ist der Knopf"),
      text: msg("Auf dem Handy bedienst du die Karten direkt. Tippe auf das Cover, ziehe auf einer Lampe oder drehe den Timerring. „+N“ zeigt weitere Einträge. Unter „Aussehen“ → „Mehr anzeigen“ wählst du die „Bedienung“. Auf Tablets kannst du dort auch die Audio-Insel einschalten."),
      fallbackText: msg("Auf dem Handy bedienst du die Karten direkt. Tippe auf das Cover, ziehe auf einer Lampe oder drehe den Timerring. „+N“ zeigt weitere Einträge. Nach dem Koppeln findest du unter „Aussehen“ → „Mehr anzeigen“ die „Bedienung“ und bei Tablets auch die Audio-Insel.") },
    later,
  ],
  // 0.34: the widget library with its live preview (and the clock design chosen there), the hardware card's detail views
  // with the speed test, the Standby's template picker and the optional way for paired devices on the road. The hardware card may not be on the first page: then its card is centred.
  "0.34.0": [
    { enter: "edit", target: '[data-tour="add-widget"]', title: msg("Widget-Bibliothek mit Vorschau"), text: msg("Die Bibliothek zeigt jedes Widget vor dem Hinzufügen live mit deinen Daten, in drei Größen. Bei der Uhr wählst du gleich eines der 14 Designs.") },
    { enter: "start", target: '[data-widget-kind="sensors"]', title: msg("Hardware-Details und Speedtest"), text: msg("Ein Tipp auf eine Zeile der Hardware-Karte öffnet die Details: die letzte Stunde, Takt und Temperatur und die Programme mit der größten Last. In der Netzwerk-Ansicht misst „Speedtest starten“ deinen Anschluss, nur auf deinen Tipp.") },
    { enter: "settings-pages", target: '[data-tour="standby-templates"]', fallback: '[data-tour="settings-tab-pages"]', title: msg("Standby zum Gestalten"), text: msg("Unter Feste Seiten → Standby wählst du eine Vorlage mit Live-Vorschau: Klassisch, Nachttisch, Uhr + Wetter, Info-Wand, Minimal OLED oder Fotorahmen. „Anpassen“ öffnet sie im Layout-Editor.") },
    { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', title: msg("Unterwegs über Tailscale (optional)"), text: msg("Unter Handy & Tablet erreichen gekoppelte Geräte EmberDeck auch außerhalb deines WLANs, über dein eigenes Tailscale. Standardmäßig aus; Tailscale richtest du selbst ein. Bisher nur mit automatischen Tests geprüft.") },
    later,
  ],
  // 0.35: the designs Classic and Glass (asked for on the card before this tour), the settings' groups, cards that fit every
  // size, the new "Handy & Tablet" (its shelf, and a device's settings in one place) and Android's way from the cable to the
  // Wi-Fi. Every target is there with each usage that shows the step (forUsage). An empty Start page has no gear: then the
  // editor's button stands in. Without a paired device its settings' place says so, and the card says what comes there.
  "0.35.0": [
    { enter: "settings-themes", target: '[data-tour="design-choice"]', title: msg("Classic oder Glass"), text: msg("Hier wechselst du das Design, wann du willst. Theme und Farben bleiben, wie du sie gewählt hast.") },
    { enter: "settings", target: '[data-tour="settings-groups"]', title: msg("Einstellungen, klarer gegliedert"), text: msg("Erst die Gruppe, dann der Bereich. Öffnest du die Einstellungen innerhalb von fünf Minuten wieder, bist du an derselben Stelle.") },
    { enter: "edit", target: '.grid-stack [data-tour="widget-config"]', fallback: '[data-tour="add-widget"]', title: msg("Karten anpassen und tauschen"), text: msg("Tippst du beim Bearbeiten eine Karte an, stellst du sie gleich daneben ein. Zieh eine auf die Mitte einer anderen, und beide tauschen den Platz. Am runden Griff änderst du die Größe.") },
    { enter: "devices", target: '[data-tour="device-shelf"]', also: stageDevice, title: msg("Handy & Tablet, ganz neu"), text: msg("Zieh Widgets aus dem Regal auf dein Gerät oder tippe sie an. Hoch und quer passen von selbst, gespeichert wird sofort.") },
    { enter: "devices-look", target: '.device-settings[data-tour="device-settings"]', fallback: '[data-tour="device-settings"]', also: stageDevice, devicesOnly: true, title: msg("Alles zum Gerät an einem Ort"),
      text: msg("Aussehen, Standby, Rechte und Layout stellst du jetzt hier ein. Das Gerät daneben zeigt jede Änderung sofort."),
      fallbackText: msg("Ist ein Gerät gekoppelt, stellst du hier Aussehen, Standby, Rechte und Layout ein. Daneben siehst du jede Änderung sofort.") },
    { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', devicesOnly: true, title: msg("Android: einmal Kabel, dann WLAN"), text: msg("Hier koppelst du Geräte und öffnest „Handy & Tablet“ wieder. Android bekommt die App einmal per USB-Kabel und läuft danach auch über WLAN.") },
    later,
  ],
  // 0.36: three widgets for the library, the way into the shortcuts' editor (a long press on the card), the mixer that shows
  // what is heard, the section "Aufnahme", and what comes from a phone. The shortcuts and the mixer card can be on another
  // page (`card` turns to it) or nowhere: then the menu bar shows the way. So it does for a shortcuts card whose long press does
  // something of its own: the pencil in the layout editor is there for every card. Its mixer entry can be missing as well, the
  // settings never are. A low mixer card has no title row, so no button there: the menu bar stands in, too, and the card
  // stays in sight either way.
  "0.36.0": [
    { enter: "edit", target: '[data-tour="add-widget"]', title: msg("Drei neue Widgets"), text: msg("„Aufnahme“, „HDR“ und „Vom Handy“ kommen erst auf dein Dashboard, wenn du sie hier hinzufügst. Hierher führt Einstellungen → Layout anpassen.") },
    { enter: "start", card: "shortcuts", target: '[data-widget-kind="shortcuts"]:not([data-own-hold])', fallback: dockSettings, title: msg("Shortcuts auf dem Dashboard bauen"),
      text: msg("Drück lange auf die Karte, tippe auf „Shortcuts bearbeiten“ und wähle, was ein Knopf tun soll. Deine eigenen Widgets bearbeitest du genauso."),
      fallbackText: msg("Unter Einstellungen → Layout anpassen hat die Karte „Shortcuts“ einen Stift. Tippe darauf und wähle, was ein Knopf tun soll. Noch keine Karte? Füge sie dort hinzu.") },
    { enter: "start", card: "mixer", target: '[data-widget-kind="mixer"] .widget-options', fallback: `${dockMixer}, [data-tour="dock"]:not(:has([aria-label="Mixer"])) [aria-label="Einstellungen"]`, also: '[data-widget-kind="mixer"] > .widget', title: msg("Der Mixer zeigt, was du hörst"),
      text: msg("Er zeigt nur noch dein Spiel und Apps, die gerade Ton machen. Mit diesem Knopf bestimmst du, welche immer da ist und welche nie."),
      fallbackText: msg("Er zeigt nur noch dein Spiel und Apps, die gerade Ton machen. Welche immer da ist und welche nie, bestimmst du oben rechts auf der Karte oder in ihren Einstellungen.") },
    { enter: "settings-capture", target: '[data-tour="settings-tab-capture"]', title: msg("Aufnahme einstellen"), text: msg("Hier wählst du Ordner und Tastenkürzel. Auf Wunsch speichert ein Tipp auch die letzten Sekunden als Clip, wenn dein PC das kann. Das ist aus, bis du es einschaltest.") },
    { enter: "devices-rights", target: '[data-tour="device-rights"]', fallback: '[data-tour="device-settings"]', also: stageDevice, devicesOnly: true, title: msg("Fotos und Mitteilungen vom Handy"),
      text: msg("Hier erlaubst du einem Gerät, Dateien zu senden, und einem Android-Handy, Mitteilungen zu zeigen. Am Handy steht „An den PC senden“ unten links im Menü."),
      fallbackText: msg("Ist ein Handy gekoppelt, erlaubst du ihm hier, Fotos und Dateien an den PC zu senden. Ein Android-Handy kann auch seine Mitteilungen am PC zeigen.") },
    { enter: "settings-remote", target: '[data-tour="settings-tab-remote"]', devicesOnly: true, title: msg("iPhone und iPad: QR-Code fotografieren"), text: msg("Hier koppelst du neue Geräte. Auf iPhone und iPad fotografierst du in EmberDeck einfach den QR-Code am PC. Abtippen geht weiter.") },
    later,
  ],
  // 0.37: the way to the five new views, the record, the one fader (the output's in the large mixer), where the AI agents are connected
  // and the strength of the glass, which is only there with the design Glass (else the design's own choice stands in). The menu bar
  // can be without "Ansichten": then the settings stand in. The last one is for a phone's or tablet's media card.
  "0.37.0": [
    { enter: "start", target: '[data-tour="dock"] [aria-label="Ansichten"]', fallback: dockSettings, title: msg("Fünf neue Ansichten"),
      text: msg("Gaming, Medien, Development, Discord und Standby sehen neu aus. Hier wechselst du zwischen ihnen. Handy und Tablet zeigen dieselben."),
      fallbackText: msg("Gaming, Medien, Development, Discord und Standby sehen neu aus. Den Knopf „Ansichten“ holst du dir unter Einstellungen → Menüleiste.") },
    { enter: "mode-media", target: ".mp-plate", title: msg("Das Cover ist eine Schallplatte"), text: msg("Antippen spielt oder pausiert, am Ring ziehst du zu einer anderen Stelle. Daneben öffnest du andere Musik-Apps. Mit dem Stift wählst du, welche dort stehen.") },
    { enter: "mixer", target: ".mix-strips .fader", title: msg("Ein Regler für jede Lautstärke"), text: msg("Die ganze Säule ist der Regler: Ziehen stellt ein, antippen schaltet stumm. So geht es jetzt bei jeder Lautstärke, am PC, am Handy und am Tablet.") },
    { enter: "settings-integrations", target: '[data-tour="settings-tab-agents"]', title: msg("Codex und Claude Code (optional)"), text: msg("Hier verbindest du sie mit einem Knopf. Das KI-Center zeigt dann jede Aufgabe mit dem ganzen Gespräch.") },
    { enter: "settings-themes", target: '[data-tour="glass-strength"]', fallback: '[data-tour="design-choice"]', title: msg("Glas, wie du es magst"), text: msg("Von „Klar“ bis „Dicht“: Hier stellst du ein, wie viel vom Hintergrund durch die Karten scheint. Es gilt auch für Handy und Tablet."),
      fallbackText: msg("Mit dem Design „Glass“ wählst du hier jetzt auch die Glasstärke: wie viel vom Hintergrund durch die Karten scheint, von klar bis dicht.") },
    { enter: "devices", target: '[data-tour="device-shelf"]', also: stageDevice, devicesOnly: true, title: msg("Player wechseln am Handy"), text: msg("Tippe am Handy oder Tablet auf der Medienkarte auf „⋯“. Dort wechselst du den Player und öffnest andere Musik-Apps. Welche, wählst du hier in den Optionen der Karte.") },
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

// ---- Skipped tours: which ones were offered, what the card adds, what Hilfe & Info lists --------------------------------
// `onboarding.toursOffered` records the tour versions (keys of `tours`) that were put in front of the person: shown on the
// "Neu in EmberDeck" card (also when it was closed), or started from Hilfe & Info. It is separate from `seenVersion`:
// a quiet release (whatsNew.ts) moves `seenVersion` on without showing anything, so the version number alone cannot say
// what was offered. A profile without the marker counts every tour up to `seenVersion` as offered (migration 9 in
// profile.ts writes it), except when `seenVersion` is a quiet version: what came before is unknown, so older tours are
// then only listed in Hilfe & Info and never come on the card.

/** Releases that show no card (`quiet` in whatsNew.ts; a test keeps both lists equal). */
export const quietVersions: readonly string[] = ["0.33.1"];

/** What the card may carry in total: the version's own tour plus at most one skipped one. */
export const maxNewsSteps = 8;
/** How many earlier tours Hilfe & Info lists at most (the newest ones). */
export const earlierToursShown = 5;

/** The tour versions offered so far (see above). */
export function offeredTours(o: Onboarding | undefined): Set<string> {
  if (o?.toursOffered) return new Set(o.toursOffered);
  const seen = o?.seenVersion;
  return new Set(seen && !quietVersions.includes(seen) ? Object.keys(tours).filter((v) => compareVersions(v, seen) <= 0) : []);
}
/** The onboarding state with these tour versions counted as offered. */
export const withToursOffered = (o: Onboarding | undefined, keys: readonly string[]): Onboarding =>
  ({ ...o, toursOffered: [...new Set([...offeredTours(o), ...keys])].sort(compareVersions) });
/** Every tour counted as offered: "Liste ausblenden" in Hilfe & Info. */
export const withAllToursOffered = (o: Onboarding | undefined): Onboarding => withToursOffered(o, Object.keys(tours));

/** Short names of the tours for the list in Hilfe & Info, next to the version ("0.31 – Android-App"). One per tour. */
export const tourTitles: Record<string, string> = {
  "0.23.0": msg("Neue Widgets"),
  "0.24.0": msg("Verbunden auf einen Blick"),
  "0.25.0": msg("Modellnamen und Theme Schlicht"),
  "0.26.0": msg("Einstellungen neu geordnet"),
  "0.27.0": msg("Problem melden"),
  "0.28.0": msg("Handy und Tablet"),
  "0.29.0": msg("Hilfe bei der Handy-Verbindung"),
  "0.30.0": msg("Raster, Min/Max und Visualizer"),
  "0.31.0": msg("Android-App"),
  "0.34.0": msg("Bibliothek, Hardware und unterwegs"),
  "0.35.0": msg("Designs, Karten und Geräte"),
  "0.36.0": msg("Vom Handy, Aufnahme und Shortcuts"),
  "0.37.0": msg("Neue Ansichten, Regler und KI-Center"),
};
tourTitles["0.25.1"] = tourTitles["0.25.0"];
tourTitles["0.26.1"] = tourTitles["0.26.0"];

/** Tours with the same steps (a fix release repeating its feature release's tour) count as one. */
interface TourGroup { keys: string[]; steps: TourStep[] }
function groupsOf(keys: string[]): TourGroup[] {
  const groups: TourGroup[] = [];
  for (const key of keys) {
    const group = groups.find((g) => g.steps === tours[key]);
    if (group) group.keys.push(key); else groups.push({ keys: [key], steps: tours[key] });
  }
  return groups;
}
/** The steps of several tours: each once, oldest first, the closing "Später noch einmal" last. */
function stepsOf(groups: TourGroup[]): TourStep[] {
  const all = [...new Set(groups.flatMap((g) => g.steps))];
  const steps = all.filter((s, i) => all.findIndex((o) => o.title === s.title && o.text === s.text) === i);
  const closing = steps.indexOf(later);
  if (closing >= 0 && closing < steps.length - 1) steps.push(steps.splice(closing, 1)[0]);
  return steps;
}
/** Every key that shares the group's steps up to `current` (one tour, several versions). */
const keysOfGroups = (groups: TourGroup[], current: string) =>
  Object.keys(tours).filter((v) => compareVersions(v, current) <= 0 && groups.some((g) => g.steps === tours[v]));
/** A chapter of tours for `current`. Steps of the tours in `skipped` are left out when their control is no longer there
 * (Tour.tsx: a step that finds neither target nor fallback is skipped), unlike the version's own, which stay centred. */
function chapterOf(groups: TourGroup[], skipped: TourGroup[], current: string): TourChapter | null {
  const steps = stepsOf(groups);
  if (!steps.length) return null;
  const own = new Set(groups.filter((g) => !skipped.includes(g)).flatMap((g) => g.steps));
  const skipMissing = new Set(skipped.flatMap((g) => g.steps).filter((s) => s !== later && !own.has(s)));
  const first = groups[0].keys[0];
  const version = groups.length > 1 ? `${first}–${current}` : skipped.includes(groups[0]) ? minor(first) : current;
  return { id: `news-${current}`, name: t("Neu in {version}", { version }), summary: "", steps, exit: "start", skipMissing };
}

/** What the "Neu in EmberDeck" card of `current` offers: the version's own tour, plus one skipped tour when it fits
 * (`maxNewsSteps`). More skipped tours only get the card's hint line (`earlier`): they wait in Hilfe & Info. `offered` are
 * the tour versions the card puts in front of the person; closing the card records them (`withToursOffered`). Only tours
 * newer than `seenVersion` count: what a quiet release moved past is not brought back on the card. */
export interface NewsOffer { chapter: TourChapter | null; offered: string[]; earlier: boolean }
export function newsOffer(o: Onboarding | undefined, current: string): NewsOffer {
  if (!current) return { chapter: null, offered: [], earlier: false };
  const seen = o?.seenVersion;
  let keys: string[];
  if (!seen) { const latest = latestOfMinor(current); keys = latest ? [latest] : []; }
  else { const done = offeredTours(o); keys = newsVersions(seen, current).filter((v) => !done.has(v)); }
  const groups = groupsOf(keys);
  const isOwn = (g: TourGroup) => minor(g.keys[g.keys.length - 1]) === minor(current);
  const own = groups.filter(isOwn), older = groups.filter((g) => !isOwn(g));
  let chosen = own, earlier = false;
  if (older.length === 1 && stepsOf([...older, ...own]).length <= maxNewsSteps) chosen = [...older, ...own];
  else if (older.length) earlier = true;
  const chapter = chapterOf(chosen, chosen.filter((g) => older.includes(g)), current);
  return { chapter, offered: chapter ? keysOfGroups(chosen, current) : [], earlier };
}

// ---- Classic or Glass: asked once on that card -----------------------------------------------------------------------------
/** The version that brought both interface designs. */
export const designsSince = "0.35.0";
/** The card of an update across `designsSince` asks for the design, unless one was chosen before. Closing it without a
 * choice leaves the setting empty (shown as Classic) and moves `seenVersion` on, so it is asked only once; "Weiter" is
 * remembered as well (`designAsked`). A new installation starts at a later `seenVersion` and chooses in the setup. */
export const designQuestionDue = (settings: Pick<Profile["settings"], "interfaceDesign" | "onboarding">, current: string): boolean =>
  !!current && settings.interfaceDesign === undefined && !settings.onboarding?.designAsked && compareVersions(current, designsSince) >= 0
  && (!settings.onboarding?.seenVersion || compareVersions(settings.onboarding.seenVersion, designsSince) < 0);

/** A tour of an earlier version that was not offered yet, for Hilfe & Info. */
export interface EarlierTour { id: string; version: string; title: string; keys: string[]; chapter: TourChapter }
/** The tours before `current`'s own that were not offered, newest first (at most `earlierToursShown`). Each is
 * startable; steps whose control is gone are skipped while it runs. */
export function earlierTours(o: Onboarding | undefined, current: string): EarlierTour[] {
  if (!current) return [];
  const done = offeredTours(o);
  const keys = Object.keys(tours).filter((v) => minor(v) !== minor(current) && compareVersions(v, current) < 0).sort(compareVersions);
  const entries: EarlierTour[] = [];
  for (const group of groupsOf(keys)) {
    if (group.keys.every((k) => done.has(k))) continue;
    const chapter = chapterOf([group], [group], current);
    if (!chapter) continue;
    const first = group.keys[0];
    entries.push({ id: first, version: minor(first), title: tourTitles[first] ? t(tourTitles[first]) : "", keys: group.keys, chapter: { ...chapter, id: `news-earlier-${first}`, name: t("Neu in {version}", { version: minor(first) }) } });
  }
  return entries.reverse().slice(0, earlierToursShown);
}

/** A step about the panel's dashboard, its editor, mixer or views. */
const onDashboard = (step: TourStep) => step.enter === "start" ? !!step.target : step.enter === "edit" || step.enter === "mixer" || !!step.enter?.startsWith("mode-");
/** What a tour shows with this usage: with "Handy & Tablet" alone the window is that area, so the steps about the dashboard
 * are left out, and it ends with the area as it opens; without phones and tablets (or while the usage is unknown) those
 * about a device's own settings are left out. */
export function forUsage(chapter: TourChapter, usage: Usage | null | undefined): TourChapter {
  if (usage === "devices") return { ...chapter, steps: chapter.steps.filter((step) => !onDashboard(step)), exit: "leave-devices" };
  const steps = usage === "both" ? chapter.steps : chapter.steps.filter((step) => !step.devicesOnly);
  return steps.length === chapter.steps.length ? chapter : { ...chapter, steps };
}

/** A chapter of the what's-new tour. Its progress is never saved: the onboarding state accepts only the regular
 * chapter names, and an unknown one would make the whole saved state invalid. */
export const isNewsChapter = (id: string) => id.startsWith("news-");

/** Whether this version has a tour of its own (for "Neuheiten-Tour" in Hilfe & Info). */
export const hasNewsTour = (version: string) => !!latestOfMinor(version);
