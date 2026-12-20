// Index for the search in the settings: every entry names where the control is (a settings section, or a card for the
// options each widget has on its own), the label as the interface shows it (used to scroll to and highlight the
// control) and extra words people might type. Labels are catalog texts, so the search works in German and English;
// matching is forgiving (search.ts). `settingHomes` says for every profile setting where it is changed, so a new
// global option cannot be left out of the settings and the search (settingsSearch.test.ts).
import { msg } from "./i18n";
import "./locales/en-vpn34";
import type { Page, Profile, WidgetKind } from "./types";

export type SettingKey = keyof Profile["settings"];
export interface SettingEntry {
  /** Settings section (tab id) with the control. */
  tab?: string;
  /** Instead of a section: an option each card of this kind has on its own ("card": every card). The search opens the
   *  settings of such a card on the Start pages and says that it applies to that card only. */
  widget?: WidgetKind | "card";
  label: string;
  words?: string;
  /** Profile settings this control reads and writes. */
  keys?: SettingKey[];
}

export const settingIndex: SettingEntry[] = [
  { tab: "themes", label: msg("Themes"), words: "Vorlage eigenes Theme Farben Stil preset", keys: ["style", "decor", "themes"] },
  { tab: "themes", label: msg("Eigenes Theme"), words: "Theme Editor Fensterfarbe Kartenfarbe Hintergrundfarbe Partikelfarbe custom", keys: ["colors"] },
  { tab: "themes", label: msg("Akzentfarbe"), words: "Farbe Akzent accent eigene Farbe speichern", keys: ["accent", "savedAccents"] },
  { tab: "appearance", label: msg("Sprache · Language"), words: "Sprache Deutsch Englisch language", keys: ["language"] },
  { tab: "appearance", label: msg("Anzeigegröße"), words: "Skalierung zoom groß klein scale", keys: ["uiScale"] },
  { tab: "appearance", label: msg("Schriftgröße"), words: "Text Schrift font", keys: ["fontScale"] },
  { tab: "appearance", label: msg("Kartenabrundung"), words: "Ecken rund radius", keys: ["radius"] },
  { tab: "appearance", label: msg("Kartenabstand"), words: "Abstand Lücke gap", keys: ["gap"] },
  { tab: "appearance", label: msg("Deckkraft der Menüleiste"), words: "Transparenz Leiste dock", keys: ["transparency"] },
  { tab: "appearance", label: msg("Transparenz reduzieren"), words: "Glas blur", keys: ["reducedTransparency"] },
  { tab: "appearance", label: msg("Bewegung reduzieren"), words: "Animationen Bewegung motion", keys: ["reducedMotion"] },
  { tab: "appearance", label: msg("Startanimation"), words: "Splash Start Logo", keys: ["splash"] },
  { tab: "appearance", label: msg("Audio-Insel"), words: "Insel Dynamic Island Musik Pille island ausblenden", keys: ["audioIsland"] },
  { tab: "appearance", label: msg("Formate"), words: "Format Uhrzeit 12 24 Stunden AM PM Netzwerk Mbit MB/s Einheit", keys: ["rateUnit"] },
  { tab: "appearance", label: msg("Uhrzeit"), words: "Uhr 12 24 Stunden Zeitformat clock", keys: ["clock24"] },
  { tab: "appearance", label: msg("Ping-Ziel"), words: "Ping Internet Latenz 1.1.1.1 8.8.8.8 Quad9 Cloudflare Google offline", keys: ["pingTarget"] },
  // Card style and fonts are under "Darstellung" (LookSettings); the search used to open "Themes" for them.
  { tab: "appearance", label: msg("Kartenstil"), words: "Karten Stil flach Glas card style", keys: ["cardStyle"] },
  { tab: "appearance", label: msg("Schriften"), words: "Schriftart Uhrschrift font family", keys: ["fontFamily", "clockFont"] },
  { tab: "themes", label: msg("Theme je Ansicht"), words: "Ansicht Modus Theme pro view", keys: ["modeThemes"] },
  { tab: "themes", label: msg("Akzentfarbe automatisch"), words: "automatisch Akzent Hintergrund Cover", keys: ["autoAccent"] },
  { tab: "background", label: msg("Hintergründe"), words: "Hintergrund Motiv Bild Video Wallpaper Engine Partikel" },
  { tab: "background", label: msg("Quelle"), words: "Hintergrund eigenes Bild Video Diashow Wallpaper Engine Webseite", keys: ["backgroundMedia"] },
  { tab: "background", label: msg("Motiv"), words: "Hintergrund Motiv Helligkeit Akzentintensität Abdunkelung Unschärfe",
    keys: ["background", "backgroundBrightness", "backgroundTint", "backgroundDim", "backgroundBlur"] },
  { tab: "background", label: msg("Albumcover als Hintergrund"), words: "Cover Musik", keys: ["dynamicBackground"] },
  { tab: "background", label: msg("Abendprofil"), words: "Abend Nacht dunkler", keys: ["evening"] },
  { tab: "navigation", label: msg("Deine Menüleiste"), words: "Menüleiste Leiste unten dock Knöpfe Herunterfahren Neustart Sperren Power", keys: ["dockItems"] },
  { tab: "display", label: msg("EmberDeck zeigen auf"), words: "Nutzung Nutzungsart zweiter Bildschirm Panel Handy Tablet Beides umschalten usage" },
  { tab: "display", label: msg("Dashboard-Monitor"), words: "Bildschirm Monitor Panel", keys: ["displayId"] },
  { tab: "display", label: msg("Vollbild ohne Titelleiste"), words: "Vollbild Fenster fullscreen", keys: ["fullscreen"] },
  { tab: "display", label: msg("Monitorhelligkeit"), words: "Helligkeit brightness DDC" },
  { tab: "display", label: msg("Mauszeiger bleibt auf dem Hauptmonitor"), words: "Maus Cursor Touch", keys: ["keepCursor"] },
  { tab: "display", label: msg("Keine Windows-Taskleiste auf dem Panel"), words: "Taskleiste taskbar", keys: ["hideTaskbar"] },
  { tab: "display", label: msg("Auch in der Taskleiste anzeigen"), words: "Taskleiste taskbar Infobereich tray hintergrund minimiert symbol notification area", keys: ["taskbarButton"] },
  { tab: "display", label: msg("EmberDeck mit Windows starten"), words: "Autostart starten boot" },
  // "Handy & Tablet": phones and tablets as a screen. The host keeps these (remote.json, remote-devices.bin), never the
  // profile, so they name no profile setting.
  { tab: "remote", label: msg("Handy & Tablet"), words: "Handy Tablet iPhone iPad Android Smartphone Fernanzeige Fernzugriff WLAN Server Status Adresse unverschlüsselt Heimnetz phone" },
  { tab: "remote", label: msg("Gekoppelte Geräte"), words: "Gerät koppeln QR Code verbinden entfernen vergessen Rechte Gerätezentrale Layouts pairing" },
  { tab: "remote", label: msg("Firewall-Freigabe"), words: "Firewall Windows Freigabe Regel freigeben entfernen Netzwerk öffentlich privat" },
  { tab: "remote", label: msg("Unsichtbar im Infobereich starten"), words: "Autostart Infobereich Tray versteckt unsichtbar ohne Fenster" },
  { tab: "remote", label: msg("Port"), words: "Port Netzwerkadapter Schnittstelle Erweitert 47823 Adapter" },
  // "Unterwegs (über Tailscale)", the sub-area of Handy & Tablet: the paired devices from the road over a private VPN;
  // host-kept (remote.json) like the above.
  { tab: "remote", label: msg("Auch unterwegs erreichbar"), words: "Fernzugriff unterwegs VPN Tailscale mobil mobile Daten außer Haus Internet remote access" },
  { tab: "remote", label: msg("So richtest du Tailscale ein"), words: "Fernzugriff Tailscale VPN Anleitung installieren Download Firewall Freigabe unterwegs" },
  { tab: "remote", label: msg("Tailscale-Name des PCs"), words: "Fernzugriff MagicDNS Name ts.net Tailscale VPN Adresse unterwegs Erweitert" },
  { tab: "layouts", label: msg("Raster"), words: "Spalten Zeilen grid 24 12 6 fein feiner kleiner halbe Höhe", keys: ["columns"] },
  { tab: "layouts", label: msg("Ausrichtung"), words: "Hochformat Querformat portrait landscape drehen", keys: ["orientation"] },
  { tab: "layouts", label: msg("Hochformat neu anordnen"), words: "Hochformat zurücksetzen" },
  { tab: "layouts", label: msg("Seitenname"), words: "Seite umbenennen" },
  { tab: "layouts", label: msg("Dein Profil mitnehmen"), words: "Export Import Sicherung Backup Profil" },
  { tab: "layouts", label: msg("Profile"), words: "Profil Person wechseln mehrere anlegen Lara" },
  { tab: "layouts", label: msg("Automatische Sicherungen"), words: "Sicherung Backup wiederherstellen Tag zurück restore" },
  { tab: "pages", label: msg("Feste Seiten"), words: "Gaming Werte Standby Medien Development" },
  { tab: "pages", label: msg("Schnellschalter"), words: "Gaming Mikro stumm Nicht stören OLED quick Weitere Spiele", keys: ["pages"] },
  { tab: "pages", label: msg("Medien und Discord"), words: "Ausgabegerät Lautstärke Medien-Seite Discord-Seite Standby Sekunden Termine" },
  { tab: "pages", label: msg("Visualizer auf der Medien-Seite"), words: "Visualizer Spektrum Säulen Balken Linie Blöcke Welle Equalizer Musik", keys: ["visualizer"] },
  { tab: "pages", label: msg("Panel-Helligkeit je Ansicht"), words: "Helligkeit DDC Standby dunkel brightness", keys: ["viewBrightness"] },
  // Standby (0.34): its template, "Anpassen", background and drift (standby/StandbySettings.tsx).
  { tab: "pages", label: msg("Standby-Vorlage"), words: "Standby Vorlage Klassisch Nachttisch Uhr Wetter Info-Wand Minimal OLED Fotorahmen anpassen Widgets Layout Seite template", keys: ["standby"] },
  { tab: "pages", label: msg("Hintergrund im Standby"), words: "Standby Hintergrund Schwarz Farbverlauf Fotos Diashow Bilder background" },
  { tab: "pages", label: msg("Albumcover bei Musik"), words: "Standby Cover Album Musik unscharf Hintergrund" },
  { tab: "pages", label: msg("Langsam wandern"), words: "Standby wandern Drift OLED Einbrennen burn-in bewegen Pixelverschiebung" },
  { tab: "shortcuts", label: msg("Shortcuts"), words: "Programme Ordner Webseiten Verknüpfung starten" },
  { tab: "hotkeys", label: msg("Tastenkürzel"), words: "Hotkey Tasten global keyboard", keys: ["hotkeys"] },
  { tab: "hotkeys", label: msg("Tastenkürzel aktiv"), words: "Hotkey einschalten ausschalten AltGr" },
  { tab: "weather", label: msg("Wetter"), words: "Ort Standort Einheit Celsius Fahrenheit", keys: ["weather"] },
  { tab: "automation", label: msg("Ansicht automatisch wechseln"), words: "automatisch Modus Gaming Medien Standby wechseln", keys: ["autoMode"] },
  { tab: "automation", label: msg("Reihenfolge und Regeln"), words: "Regel Reihenfolge Modus Programme Uhrzeit Zeitfenster Spiel Editor Sprachkanal", keys: ["modeRules"] },
  { tab: "automation", label: msg("Weitere Spielprozesse (nicht in der Bibliothek)"), words: "Spiel Prozess exe Gaming erkennen", keys: ["gameProcesses"] },
  { tab: "automation", label: msg("Nach Inaktivität"), words: "Standby Minuten Inaktivität untätig", keys: ["standbyAfter"] },
  { tab: "automation", label: msg("Wechselverzögerung"), words: "Verzögerung Sekunden wechseln springen", keys: ["modeDelay"] },
  { tab: "automation", label: msg("Auch OLED-Schutz einschalten"), words: "OLED Standby schwarz Einbrennen burn-in Bildschirm" },
  { tab: "automation", label: msg("Audioprofile"), words: "Audio Ausgabe Mikrofon Lautstärke Headset Lautsprecher Ansicht Profil Mixer", keys: ["audioProfiles"] },
  { tab: "integrations", label: msg("Discord-Anwendung"), words: "Discord Client ID Secret" },
  { tab: "integrations", label: msg("Spiele & Artwork"), words: "SteamGridDB Cover API Schlüssel Steam Epic" },
  { tab: "integrations", label: msg("Spielebibliothek öffnen"), words: "Spiele Bibliothek ausblenden umbenennen Favorit hinzufügen EXE Ordner durchsuchen", keys: ["games"] },
  { tab: "integrations", label: msg("Online-Dienste (optional)"), words: "GitHub Token Spotify Steam Freunde Kurse Aktien Krypto CoinGecko Twelve Data Schlüssel API" },
  { tab: "integrations", label: msg("GitHub-Token"), words: "GitHub Token Issues Repository Rate Limit" },
  { tab: "integrations", label: msg("Steam-Web-API-Schlüssel"), words: "Steam Freunde friends SteamID" },
  { tab: "integrations", label: msg("Mit Spotify verbinden"), words: "Spotify Playlists Warteschlange Client-ID Premium" },
  { tab: "integrations", label: msg("Twelve-Data-Schlüssel"), words: "Kurse Aktien ETF Börse CoinGecko Krypto" },
  { tab: "integrations", label: msg("Textkanäle in EmberDeck zeigen"), words: "Discord Text Nachrichten Chat Erwähnungen", keys: ["discordText"] },
  { tab: "agents", label: msg("KI-Agenten"), words: "KI Agent Codex Claude Code KI-Center Limits Freigaben" },
  { tab: "agents", label: msg("Lokales Claude anbinden"), words: "Claude Code Hooks Statuszeile Terminal Desktop beobachten Sitzungen anbinden entfernen" },
  { tab: "agents", label: msg("Jede Antwort beobachteter Sitzungen melden"), words: "Claude Antwort fertig Mitteilung melden", keys: ["claudeTurnNotices"] },
  { tab: "agents", label: msg("Freigaben externer Claude-Sitzungen am Panel beantworten"), words: "Claude Freigabe erlauben ablehnen Terminal IDE Hook Berechtigung" },
  { tab: "agents", label: msg("Claude-Limits automatisch aktualisieren"), words: "Claude Limits Nutzungslimits automatisch aktualisieren Abo Tokens Abfrage", keys: ["claudeLimitsAuto"] },
  { tab: "ha", label: msg("Home Assistant verbinden"), words: "Smart Home Licht Token Adresse" },
  { tab: "notifications", label: msg("Mitteilungen"), words: "Pop-up Ton Nicht stören Benachrichtigung" },
  { tab: "notifications", label: msg("Nicht stören"), words: "Ruhe stumm Benachrichtigung dnd", keys: ["dnd"] },
  { tab: "notifications", label: msg("Anzeigedauer der Pop-ups"), words: "Pop-up Dauer Sekunden Hinweis lange", keys: ["popupSeconds"] },
  { tab: "notifications", label: msg("Quellen für Pop-ups"), words: "Quellen Home Assistant Hardware Codex Claude Windows Mitteilungsquellen", keys: ["notificationSources"] },
  { tab: "notifications", label: msg("Hinweiston"), words: "Ton Sound Klang", keys: ["sound"] },
  { tab: "security", label: msg("Intelligente App-Steuerung"), words: "Smart App Control SAC blockiert blocked Windows-Sicherheit Defender Schutz Anwendungssteuerung" },
  { tab: "security", label: msg("Code-Signatur"), words: "Signatur Zertifikat signiert signed certificate" },
  { tab: "security", label: msg("EmberDeck-Teile"), words: "blockiert startet nicht Dienst Deinstallation Update Kompatibilität" },
  // "Problem melden" (0.27): report, detailed log and the system overview that used to be under Hilfe & Info.
  { tab: "report", label: msg("Problem melden"), words: "Fehlerbericht Fehler melden Bericht Bug Diagnose Diagnosebericht Absturz abgestürzt Problem Discord Forum report crash error" },
  { tab: "report", label: msg("Ausführliches Protokoll für die nächste Sitzung"), words: "Log Protokoll ausführlich Fehlersuche verbose debug logging" },
  { tab: "report", label: msg("Systemübersicht"), words: "Diagnose System Version Installation Monitore Sensoren RAM Log Protokoll öffnen" },
  { tab: "help", label: msg("Updates"), words: "Update aktualisieren Version automatisch manuell", keys: ["updateMode"] },
  { tab: "help", label: msg("Nutzungszahlen"), words: "Nutzungszahlen anonym Statistik Telemetrie zählen Datenschutz Zustimmung Einwilligung Community usage statistics telemetry privacy consent" },
  { tab: "help", label: msg("Hilfe & Info"), words: "Tour Einrichtung Neuigkeiten Hilfe" },
  // Options of a single card (WidgetSettings.tsx, FeatureSettings.tsx): they stay with the card.
  { widget: "card", label: msg("Beschriftung"), words: "Titel Name Karte umbenennen Widget" },
  { widget: "card", label: msg("Titelzeile ausblenden"), words: "Titel Kopfzeile verstecken Karte Widget" },
  { widget: "card", label: msg("Kartenstil"), words: "Karte Widget Glas flach Stil eigene Akzentfarbe" },
  { widget: "card", label: msg("Lang drücken auf die Karte"), words: "lange drücken Geste Aktion Karte Widget" },
  { widget: "card", label: msg("Position und Größe"), words: "verschieben Größe Spalte Zeile Breite Höhe Karte Widget" },
  { widget: "controls", label: msg("Kacheln"), words: "PC-Steuerung Kachel Lautstärke OLED Mikro Sperren Energieplan Helligkeit Schnellschalter" },
  { widget: "mixer", label: msg("Apps im Mixer"), words: "Mixer Apps alle wichtig ausblenden Lautstärke" },
  { widget: "power", label: msg("Aktion"), words: "Herunterfahren Neustart Sperren Energiesparen Knopf Power" },
  { widget: "sensors", label: msg("Modellnamen zeigen"), words: "CPU GPU RAM Prozessor Grafikkarte Namen Hardware" },
  { widget: "media", label: msg("Visualizer"), words: "Visualizer Spektrum Säulen Balken Linie Blöcke Welle Equalizer Musik Medien" },
  { widget: "sensors", label: msg("Min/Max-Temperatur zeigen"), words: "Temperatur Minimum Maximum Höchstwert Tiefstwert Spitze zurücksetzen Hardware" },
  { widget: "sensors", label: msg("Sensoren auswählen"), words: "Sensor Hardware Temperatur Lüfter Auswahl" },
  { widget: "sensors", label: msg("Warnschwelle für % und °C"), words: "Temperatur Warnung Sensor Grenze" },
  { widget: "sensors", label: msg("Anzeige alle"), words: "Sensor Intervall Sekunden aktualisieren" },
  { widget: "limits", label: msg("Anzeigen"), words: "Nutzungslimits Codex Claude nur" },
  { widget: "agents", label: msg("Sitzung anheften"), words: "Codex Claude Agent Sitzung" },
  { widget: "shortcuts", label: msg("Gruppe"), words: "Shortcuts Gruppe" },
  { widget: "media", label: msg("Wetter zeigen, solange nichts läuft"), words: "Medien Musik Wetter pausiert" },
  { widget: "timer", label: msg("Art"), words: "Timer Sleep-Timer Kurzzeitwecker Musik" },
  { widget: "timer", label: msg("Nicht stören während der Timer läuft"), words: "Timer Ruhe stumm" },
  { widget: "oled", label: msg("Zu schützender Monitor"), words: "OLED Monitor Bildschirm schwarz" },
  { widget: "oled", label: msg("Notfall-Hotkey"), words: "OLED Hotkey Taste Notfall" },
  { widget: "oled", label: msg("Bei Maus- oder Tastaturaktivität beenden"), words: "OLED Maus Tastatur beenden" },
  { widget: "homecontrols", label: msg("Geräte suchen"), words: "Home Assistant Licht Schalter Steckdose Szene Skript auswählen" },
  { widget: "clock", label: msg("Design"), words: "Uhr Uhrdesign analog digital Flip Wortuhr LED LCD Punktmatrix Minimal Kontur Outline Gestapelt Ringe Binär Tagesbogen Sonne Weltuhr Zifferblatt Zeiger Sekunden Zeitzone Farbe Schrift Leuchten Animation clock" },
  { widget: "clock", label: msg("Datum"), words: "Uhr Datum Wochentag Kalenderwoche KW" },
  { widget: "photos", label: msg("Wechsel alle"), words: "Bilder Fotos Diashow Übergang Reihenfolge" },
  { widget: "photos", label: msg("Bildinformationen"), words: "Bilder Fotos Name Datum" },
  { widget: "storage", label: msg("Warnen ab Belegung"), words: "Laufwerk voll Speicher Warnung" },
  { widget: "batteries", label: msg("Mitteilung bei niedrigem Akku"), words: "Akku Batterie Maus Headset Warnung" },
  { widget: "news", label: msg("Nur Ungelesenes"), words: "News Feed RSS Nachrichten" },
  { widget: "markets", label: msg("Zeitraum des Verlaufs"), words: "Kurse Aktien Krypto Währung Kurswarnung" },
  { widget: "friends", label: msg("Zeigen"), words: "Steam Freunde online im Spiel" },
  { widget: "notes", label: msg("Linien wie auf Papier"), words: "Notizen Schrift Papier" },
  { widget: "checklist", label: msg("Erledigte Aufgaben anzeigen"), words: "Checkliste Aufgaben Fortschritt" },
];

/** Where each profile setting is changed: a settings section (tab id, whose control the index names with `keys`),
 * "content" for lists made where they are used (pinned Discord channels, saved widget-builder templates), or null for
 * bookkeeping without a control (migration state, answered hints, the setup and tour). The type lists every setting, so
 * a new one has to be placed here. */
export const settingHomes: Record<SettingKey, string | "content" | null> = {
  language: "appearance", background: "background", backgroundBrightness: "background", backgroundTint: "background",
  backgroundDim: "background", accent: "themes", fontScale: "appearance", uiScale: "appearance", keepCursor: "display",
  radius: "appearance", gap: "appearance", transparency: "appearance", reducedTransparency: "appearance",
  reducedMotion: "appearance", hideTaskbar: "display", taskbarButton: "display", securityHintDismissed: null,
  splash: "appearance", audioIsland: "appearance", displayId: "display", fullscreen: "display", weather: "weather",
  dockItems: "navigation", autoMode: "automation", autoModeReviewed: null, colors: "themes", savedAccents: "themes",
  gameProcesses: "automation", modeDelay: "automation", standbyAfter: "automation", dnd: "notifications",
  sound: "notifications", popupSeconds: "notifications", notificationSources: "notifications", columns: "layouts",
  orientation: "layouts", evening: "background", modeRules: "automation", discordText: "integrations",
  discordTextFavorites: "content", claudeLimitsAuto: "agents", claudeTurnNotices: "agents", games: "integrations",
  discordFavorites: "content", backgroundMedia: "background", backgroundBlur: "background", fontFamily: "appearance",
  clockFont: "appearance", cardStyle: "appearance", style: "themes", decor: "themes", autoAccent: "themes",
  dynamicBackground: "background", themes: "themes", modeThemes: "themes", hotkeys: "hotkeys", clock24: "appearance",
  rateUnit: "appearance", pingTarget: "appearance", savedBy: null, schema: null, pages: "pages", viewBrightness: "pages", visualizer: "pages", standby: "pages",
  widgetTemplates: "content", audioProfiles: "automation", updateMode: "help", updateCheck: null, updateSkip: null, usageStats: null,
  onboarding: null,
};

/** The card a card option leads to: the first card of that kind on the Start pages ("card": the first card at all). */
export function cardFor(pages: Page[], widget: WidgetKind | "card"): string | null {
  for (const page of pages) for (const w of page.widgets) if (widget === "card" || w.kind === widget) return w.id;
  return null;
}
