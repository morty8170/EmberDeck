// Index for the search in the settings: every entry names where the control is (a settings section, or a card for the
// options each widget has on its own), the label as the interface shows it (used to scroll to and highlight the
// control) and extra words people might type. Labels are catalog texts, so the search works in German and English;
// matching is forgiving (search.ts). `settingHomes` says for every profile setting where it is changed, so a new
// global option cannot be left out of the settings and the search (settingsSearch.test.ts).
import { msg, t } from "./i18n";
import { fold, searchItems, searchScore } from "./search";
import "./locales/en-claude-options";
import "./locales/en-development-pc";
import "./locales/en-glass";
import "./locales/en-remote-pc";
import "./locales/en-settings35";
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
  { tab: "themes", label: msg("Themes"), words: "Vorlage eigenes deine your Theme Farben Stil preset", keys: ["style", "decor", "themes"] },
  { tab: "themes", label: msg("Eigenes Theme"), words: "Theme Editor Fensterfarbe Kartenfarbe Hintergrundfarbe Partikelfarbe custom window colour card colour", keys: ["colors"] },
  { tab: "themes", label: msg("Akzentfarbe"), words: "Farbe Akzent accent eigene Farbe speichern", keys: ["accent", "savedAccents"] },
  { tab: "appearance", label: msg("Sprache · Language"), words: "Sprache Deutsch Englisch language", keys: ["language"] },
  { tab: "appearance", label: msg("Anzeigegröße"), words: "Skalierung zoom groß klein scale scaling large small", keys: ["uiScale"] },
  { tab: "appearance", label: msg("Schriftgröße"), words: "Text Schrift font Textgröße text size", keys: ["fontScale"] },
  { tab: "appearance", label: msg("Kartenabrundung"), words: "Ecken rund radius rounded", keys: ["radius"] },
  { tab: "appearance", label: msg("Kartenabstand"), words: "Abstand Lücke gap", keys: ["gap"] },
  { tab: "appearance", label: msg("Deckkraft der Menüleiste"), words: "Transparenz Leiste dock", keys: ["transparency"] },
  { tab: "appearance", label: msg("Transparenz reduzieren"), words: "Glas blur", keys: ["reducedTransparency"] },
  { tab: "appearance", label: msg("Bewegung reduzieren"), words: "Animationen Bewegung motion", keys: ["reducedMotion"] },
  { tab: "appearance", label: msg("Startanimation"), words: "Splash Start Logo", keys: ["splash"] },
  { tab: "appearance", label: msg("Audio-Insel"), words: "Insel Dynamic Island Musik Pille island ausblenden hide pill", keys: ["audioIsland"] },
  { tab: "appearance", label: msg("Formate"), words: "Format Uhrzeit 12 24 Stunden AM PM Netzwerk Mbit MB/s Einheit units hours", keys: ["rateUnit"] },
  { tab: "appearance", label: msg("Uhrzeit"), words: "Uhr 12 24 Stunden Zeitformat clock hours time format", keys: ["clock24"] },
  { tab: "appearance", label: msg("Ping-Ziel"), words: "Ping Internet Latenz 1.1.1.1 8.8.8.8 Quad9 Cloudflare Google offline", keys: ["pingTarget"] },
  // Card style and fonts are under "Darstellung" (LookSettings); the search used to open "Themes" for them.
  { tab: "appearance", label: msg("Kartenstil"), words: "Karten Stil flach Glas card style flat", keys: ["cardStyle"] },
  { tab: "appearance", label: msg("Schriften"), words: "Schriftart Uhrschrift font family", keys: ["fontFamily", "clockFont"] },
  { tab: "themes", label: msg("Oberflächendesign"), words: "Classic Glass Klassisch Glas Design interface Glasstärke Glass strength durchsichtig milchig Unschärfe Transparenz blur opacity frosted see-through", keys: ["interfaceDesign", "glassStrength"] },
  { tab: "themes", label: msg("Theme je Ansicht"), words: "Ansicht Modus Theme pro view", keys: ["modeThemes"] },
  { tab: "themes", label: msg("Akzentfarbe automatisch"), words: "automatisch Akzent Hintergrund Cover", keys: ["autoAccent"] },
  { tab: "background", label: msg("Hintergründe"), words: "Hintergrund Motiv Bild Video Wallpaper Engine Partikel picture image" },
  { tab: "background", label: msg("Quelle"), words: "Hintergrund eigenes Bild Video Diashow Wallpaper Engine Webseite own picture website", keys: ["backgroundMedia"] },
  { tab: "background", label: msg("Motiv"), words: "Hintergrund Motiv Helligkeit Akzentintensität Abdunkelung Unschärfe dim blur",
    keys: ["background", "backgroundBrightness", "backgroundTint", "backgroundDim", "backgroundBlur"] },
  { tab: "background", label: msg("Albumcover als Hintergrund"), words: "Cover Musik", keys: ["dynamicBackground"] },
  { tab: "background", label: msg("Abendprofil"), words: "Abends Nacht dunkler darker in the evening night", keys: ["evening"] },
  { tab: "navigation", label: msg("Deine Menüleiste"), words: "Menüleiste Leiste unten dock Knöpfe In der Leiste Verfügbar hinzufügen entfernen on the bar available Herunterfahren Neustart Sperren Power add remove", keys: ["dockItems"] },
  { tab: "display", label: msg("EmberDeck zeigen auf"), words: "Nutzung Nutzungsart zweiter Bildschirm Panel Handy Tablet Beides umschalten usage second screen phone both" },
  { tab: "display", label: msg("Dashboard-Monitor"), words: "Bildschirm Monitor Panel", keys: ["displayId"] },
  { tab: "display", label: msg("Vollbild ohne Titelleiste"), words: "Vollbild Fenster fullscreen", keys: ["fullscreen"] },
  // The heading: the slider itself is only there once the monitor has answered.
  { tab: "display", label: msg("Hardwarehelligkeit"), words: "Monitorhelligkeit Bildschirmhelligkeit Helligkeit brightness DDC dimmen dim" },
  { tab: "display", label: msg("Fenster und Taskleiste"), words: "Taskleiste Infobereich tray Symbol Fenster" },
  { tab: "display", label: msg("Mauszeiger bleibt auf dem Hauptmonitor"), words: "Maus Cursor Touch", keys: ["keepCursor"] },
  { tab: "display", label: msg("Keine Windows-Taskleiste auf dem Panel"), words: "Taskleiste taskbar", keys: ["hideTaskbar"] },
  { tab: "display", label: msg("Auch in der Taskleiste anzeigen"), words: "Taskleiste taskbar Infobereich tray hintergrund minimiert symbol notification area", keys: ["taskbarButton"] },
  { tab: "display", label: msg("EmberDeck mit Windows starten"), words: "Autostart starten boot startup" },
  // "Handy & Tablet": phones and tablets as a screen. The host keeps these (remote.json, remote-devices.bin), never the
  // profile, so they name no profile setting. The words also hold what these places were called before 0.35 ("Geräte &
  // Layouts", "Gerätezentrale", "Zugriff im Heimnetz"), in both languages.
  { tab: "remote", label: msg("Handy & Tablet"), words: "Handy Tablet iPhone iPad Android Smartphone Fernanzeige Fernzugriff WLAN Server Status Heimnetz Zugriff im Heimnetz Geräte & Layouts Gerätezentrale Weitere Einstellungen phone home network access devices & layouts device centre center remote display more settings Es klappt nicht verbindet nicht not working does not connect troubleshoot" },
  { tab: "remote", label: msg("Gekoppelte Geräte"), words: "Gerät koppeln QR Code verbinden entfernen vergessen Rechte ändern Gestalten Anordnung Gerätezentrale Geräte & Layouts Layout bearbeiten design arrangement edit layout pairing pair a device rights permissions remove forget devices & layouts device centre center Gerätename umbenennen trennen Layout verwenden Testgrößen device name rename unpair disconnect use layout test sizes" },
  { tab: "remote", label: msg("Standardrechte für neue Geräte"), words: "Rechte Berechtigungen Datenbereiche neues Gerät Standard Freigaben Alles erlauben Nur ansehen permissions rights defaults allow everything view only" },
  { tab: "remote", label: msg("Ordner für Empfangenes"), words: "Handy iPhone Android Fotos Bilder Dateien senden empfangen Downloads Zielordner Speicherort phone photos files send received folder" },
  { tab: "remote", label: msg("Per USB (Android)"), words: "USB Kabel Android App installieren adb Erweitert eigenes adb verwenden advanced use your own adb Entwickleroptionen Debugging Samsung Google Pixel Xiaomi Redmi Andere Other cable developer options install app aktualisieren App-Update" },
  { tab: "remote", label: msg("Adresse und Verschlüsselung"), words: "Adresse unverschlüsselt verschlüsselt mitlesen Zugriff im Heimnetz WLAN Safari Netzwerk address encryption unencrypted home network access Wi-Fi" },
  { tab: "remote", label: msg("Firewall-Freigabe"), words: "Firewall Windows Freigabe Regel freigeben entfernen Netzwerk öffentlich privat allow rule network public private" },
  { tab: "remote", label: msg("Unsichtbar im Infobereich starten"), words: "Autostart Infobereich Tray versteckt unsichtbar ohne Fenster" },
  { tab: "remote", label: msg("Erweitert: Port und Netzwerkadapter"), words: "Port Netzwerkadapter Schnittstelle 47823 Adapter" },
  { tab: "remote", label: msg("Port"), words: "Port Netzwerkadapter Schnittstelle Erweitert 47823 Adapter" },
  // "Unterwegs (über Tailscale)", the sub-area of Handy & Tablet: the paired devices from the road over a private VPN;
  // host-kept (remote.json) like the above.
  { tab: "remote", label: msg("Unterwegs (über Tailscale)"), words: "Fernzugriff unterwegs VPN Tailscale remote access" },
  { tab: "remote", label: msg("Auch unterwegs erreichbar"), words: "Fernzugriff unterwegs VPN Tailscale mobil mobile Daten außer Haus Internet remote access" },
  { tab: "remote", label: msg("So richtest du Tailscale ein"), words: "Fernzugriff Tailscale VPN Anleitung installieren Download Firewall Freigabe unterwegs" },
  { tab: "remote", label: msg("Tailscale-Name des PCs"), words: "Fernzugriff MagicDNS Name ts.net Tailscale VPN Adresse unterwegs Erweitert" },
  { tab: "layouts", label: msg("Raster"), words: "Spalten Zeilen grid 24 12 6 fein feiner kleiner halbe Höhe columns rows", keys: ["columns"] },
  { tab: "layouts", label: msg("Ausrichtung"), words: "Hochformat Querformat portrait landscape drehen rotate", keys: ["orientation"] },
  { tab: "layouts", label: msg("Hochformat neu anordnen"), words: "Hochformat zurücksetzen reset" },
  { tab: "layouts", label: msg("Seitenname"), words: "Seite umbenennen Seiten Start pages home Startseite rename start page" },
  { tab: "layouts", label: msg("Dein Profil mitnehmen"), words: "Export Import Sicherung Backup Profil" },
  { tab: "layouts", label: msg("Profile"), words: "Profil Person wechseln mehrere anlegen Lara people create" },
  { tab: "layouts", label: msg("Automatische Sicherungen"), words: "Sicherung Backup wiederherstellen Tag zurück restore" },
  { tab: "pages", label: msg("Feste Seiten"), words: "Gaming Werte Standby Medien Development" },
  { tab: "pages", label: msg("Schnellschalter"), words: "Gaming Mikro stumm Nicht stören OLED quick Weitere Spiele", keys: ["pages"] },
  { tab: "pages", label: msg("Hinweise zu KI-Agenten, die nicht eingerichtet sind"), words: "Development Codex Claude KI Hinweis einrichten ausblenden Nicht mehr zeigen hint AI agents set up hide" },
  { tab: "pages", label: msg("Medien und Discord"), words: "Ausgabegerät Lautstärke Medien-Seite Discord-Seite Standby Sekunden Termine output device" },
  { tab: "pages", label: msg("Visualizer auf der Medien-Seite"), words: "Visualizer Spektrum Säulen Balken Linie Blöcke Welle Equalizer Musik bars line blocks wave", keys: ["visualizer"] },
  { tab: "pages", label: msg("Panel-Helligkeit je Ansicht"), words: "Helligkeit DDC Standby dunkel brightness", keys: ["viewBrightness"] },
  // Standby (0.34): its template, "Anpassen", background and drift (standby/StandbySettings.tsx).
  { tab: "pages", label: msg("Standby-Vorlage"), words: "Standby Vorlage Klassisch Nachttisch Uhr Wetter Info-Wand Minimal OLED Fotorahmen anpassen Widgets Layout Seite template Bildschirmschoner screensaver", keys: ["standby"] },
  { tab: "pages", label: msg("Hintergrund im Standby"), words: "Standby Hintergrund Schwarz Farbverlauf Fotos Diashow Bilder background black gradient" },
  { tab: "pages", label: msg("Albumcover bei Musik"), words: "Standby Cover Album Musik unscharf Hintergrund" },
  { tab: "pages", label: msg("Langsam wandern"), words: "Standby wandern Drift OLED Einbrennen burn-in bewegen Pixelverschiebung pixel shift" },
  { tab: "shortcuts", label: msg("Shortcuts"), words: "Programme Apps Ordner Webseiten Verknüpfung starten Knöpfe Tasten Symbol mehrere Schritte je Programm programs folders websites links buttons keys steps" },
  { tab: "hotkeys", label: msg("Tastenkürzel"), words: "Hotkey Tasten global keyboard keys", keys: ["hotkeys"] },
  { tab: "capture", label: msg("Gleich kopieren"), words: "Aufnahme Screenshot Bildschirmfoto Zwischenablage einfügen clipboard copy paste capture record" },
  { tab: "capture", label: msg("Speicherort"), words: "Aufnahme Screenshot Bildschirmfoto Ordner speichern Aufzeichnung folder save location capture" },
  { tab: "capture", label: msg("Letzte Sekunden bereithalten"), words: "Aufnahme Clip Video Replay Rückblick aufnehmen Aufzeichnung Bildschirmaufnahme record capture screen recording" },
  { tab: "capture", label: msg("Ton vom PC"), words: "Aufnahme Clip Ton Mikrofon Stimmen Bildschirmaufnahme sound audio microphone voices screen recording" },
  { tab: "capture", label: msg("Qualität der Clips"), words: "Aufnahme Clip Video Größe Bildrate quality record capture" },
  { tab: "capture", label: msg("Letzte Aufnahmen ansehen"), words: "Screenshot Bildschirmfoto aufnehmen Galerie recent captures" },
  { tab: "hotkeys", label: msg("Tastenkürzel aktiv"), words: "Hotkey einschalten ausschalten AltGr" },
  { tab: "weather", label: msg("Wetter"), words: "Dein Wetter your weather Ort Standort Einheit Celsius Fahrenheit location place city unit", keys: ["weather"] },
  { tab: "automation", label: msg("Ansicht automatisch wechseln"), words: "automatisch Der passende Modus the right mode Gaming Medien Standby wechseln", keys: ["autoMode"] },
  { tab: "automation", label: msg("Reihenfolge und Regeln"), words: "Regel Reihenfolge Modus Programme Uhrzeit Zeitfenster Spiel Editor Sprachkanal programs time window game voice channel", keys: ["modeRules"] },
  { tab: "automation", label: msg("Eigene Auslöser"), words: "Auslöser Trigger Programm Uhrzeit Ansicht wechseln program time" },
  { tab: "automation", label: msg("Weitere Spielprozesse (nicht in der Bibliothek)"), words: "Spiel Prozess exe Gaming erkennen", keys: ["gameProcesses"] },
  { tab: "automation", label: msg("Nach Inaktivität"), words: "Standby Minuten Inaktivität untätig idle minutes", keys: ["standbyAfter"] },
  { tab: "automation", label: msg("Wechselverzögerung"), words: "Verzögerung Sekunden wechseln springen seconds", keys: ["modeDelay"] },
  { tab: "automation", label: msg("Auch OLED-Schutz einschalten"), words: "OLED Standby schwarz Einbrennen burn-in Bildschirm" },
  { tab: "automation", label: msg("Audioprofile"), words: "Audio Ausgabe Mikrofon Lautstärke Headset Lautsprecher Ansicht Profil Mixer output", keys: ["audioProfiles"] },
  { tab: "integrations", label: msg("Discord-Anwendung"), words: "Discord Client ID Secret" },
  { tab: "integrations", label: msg("Spiele & Artwork"), words: "SteamGridDB Cover API Schlüssel Steam Epic key" },
  { tab: "integrations", label: msg("Spielebibliothek öffnen"), words: "Spiele Bibliothek ausblenden umbenennen Favorit hinzufügen EXE Ordner durchsuchen hide rename favourite add folder scan", keys: ["games"] },
  { tab: "integrations", label: msg("Online-Dienste (optional)"), words: "GitHub Token Spotify Steam Freunde Kurse Aktien Krypto CoinGecko Twelve Data Schlüssel API" },
  { tab: "integrations", label: msg("GitHub-Token"), words: "GitHub Token Issues Repository Rate Limit" },
  { tab: "integrations", label: msg("Steam-Web-API-Schlüssel"), words: "Steam Freunde friends SteamID" },
  { tab: "integrations", label: msg("Mit Spotify verbinden"), words: "Spotify Playlists Warteschlange Client-ID Premium queue" },
  { tab: "integrations", label: msg("Twelve-Data-Schlüssel"), words: "Kurse Aktien ETF Börse CoinGecko Krypto stocks prices" },
  { tab: "integrations", label: msg("Textkanäle in EmberDeck zeigen"), words: "Discord Text Nachrichten Chat Erwähnungen messages mentions", keys: ["discordText"] },
  { tab: "agents", label: msg("KI-Agenten"), words: "KI Agent Codex Claude Code KI-Center Limits Freigaben" },
  { tab: "agents", label: msg("Codex"), words: "Codex verbinden anmelden Anmeldung installieren einrichten nicht verbunden ChatGPT OpenAI Konto Code KI-Center einloggen connect connected sign in install set up account" },
  { tab: "agents", label: msg("Claude Code"), words: "Claude Code verbinden anmelden Anmeldung installieren einrichten nicht verbunden Anthropic Konto Abo KI-Center einloggen connect connected sign in install set up account" },
  { tab: "agents", label: msg("Claude im Terminal und im Editor"), words: "Claude Code Terminal IDE Editor Gespräche Sitzungen extern external sessions" },
  { tab: "agents", label: msg("Gespräche hier zeigen"), words: "Lokales Claude anbinden Anbindung entfernen Claude Code Hooks Statuszeile Terminal Desktop beobachten beobachtete Sitzungen connect local remove connection status line watch observed sessions conversations" },
  { tab: "agents", label: msg("Bei jeder Antwort melden"), words: "Jede Antwort beobachteter Sitzungen melden Claude Antwort fertig Mitteilung melden answer finished", keys: ["claudeTurnNotices"] },
  { tab: "agents", label: msg("Freigaben hier beantworten"), words: "Freigaben externer Claude-Sitzungen am Panel beantworten Claude approvals external sessions panel Freigabe erlauben ablehnen Terminal IDE Hook Berechtigung allow deny permission" },
  { tab: "agents", label: msg("Limits von Claude"), words: "Claude Nutzungslimits Kontolimits Abo jetzt aktualisieren gelesen usage limits refresh now" },
  { tab: "agents", label: msg("Limits von selbst aktualisieren"), words: "Claude-Limits automatisch aktualisieren Claude Limits refresh automatically Nutzungslimits automatisch aktualisieren Abo Tokens Abfrage usage limits", keys: ["claudeLimitsAuto"] },
  { tab: "ha", label: msg("Home Assistant verbinden"), words: "Smart Home Licht Token Adresse light address" },
  { tab: "ha", label: msg("Meldungen von Home Assistant"), words: "Meldungen Mitteilungen Ereignis emberdeck_notification Automationen Haushalt Testmeldung notifications" },
  { tab: "notifications", label: msg("Meldungen"), words: "Mitteilungen Mitteilungszentrale Pop-up Ton Nicht stören Benachrichtigung" },
  { tab: "notifications", label: msg("Nicht stören"), words: "Du bestimmst die Ruhe you decide when it is quiet stumm Benachrichtigung dnd", keys: ["dnd"] },
  { tab: "notifications", label: msg("Anzeigedauer der Pop-ups"), words: "Pop-up Dauer Sekunden Hinweis lange duration seconds", keys: ["popupSeconds"] },
  { tab: "notifications", label: msg("Quellen für Pop-ups"), words: "Quellen Home Assistant Hardware Codex Claude Windows Mitteilungsquellen", keys: ["notificationSources"] },
  { tab: "notifications", label: msg("Hinweiston"), words: "Ton Sound Klang", keys: ["sound"] },
  { tab: "security", label: msg("Intelligente App-Steuerung"), words: "Smart App Control SAC blockiert blocked Windows-Sicherheit Defender Schutz Anwendungssteuerung" },
  { tab: "security", label: msg("Code-Signatur"), words: "Signatur Zertifikat signiert signed certificate" },
  { tab: "security", label: msg("EmberDeck-Teile"), words: "blockiert startet nicht Dienst Deinstallation Update Kompatibilität service compatibility" },
  // "Problem melden" (0.27): report, detailed log and the system overview that used to be under Hilfe & Info.
  { tab: "report", label: msg("Problem melden"), words: "Fehlerbericht Fehler melden Bericht Bug Diagnose Diagnosebericht Absturz abgestürzt Problem Discord Forum report crash error" },
  { tab: "report", label: msg("Ausführliches Protokoll für die nächste Sitzung"), words: "Log Protokoll ausführlich Fehlersuche verbose debug logging" },
  { tab: "report", label: msg("Systemübersicht"), words: "Diagnose System Version Installation Monitore Sensoren RAM Log Protokoll öffnen open log" },
  { tab: "help", label: msg("Updates"), words: "Update aktualisieren Version automatisch manuell check for updates automatic manual", keys: ["updateMode"] },
  { tab: "help", label: msg("Nutzungszahlen"), words: "Nutzungszahlen anonym Statistik Telemetrie zählen Datenschutz Zustimmung Einwilligung Community usage statistics telemetry privacy consent" },
  { tab: "help", label: msg("Hilfe & Info"), words: "Tour Einrichtung Neuigkeiten Hilfe what's new" },
  { tab: "help", label: msg("Erste Schritte"), words: "Einrichtung Tour neu starten setup" },
  { tab: "help", label: msg("Verbindungen prüfen"), words: "Verbindung Test Status prüfen Home Assistant Discord Codex Claude" },
  { tab: "help", label: msg("Zurücksetzen"), words: "Design Layout alles zurücksetzen reset löschen deinstallieren entfernen delete uninstall" },
  { tab: "help", label: msg("Mehr zum Datenschutz"), words: "Datenschutz Privatsphäre privacy" },
  { tab: "help", label: msg("Über EmberDeck"), words: "Version Lizenz GitHub Discord about licence license" },
  // Options of a single card (WidgetSettings.tsx, FeatureSettings.tsx): they stay with the card.
  { widget: "card", label: msg("Beschriftung"), words: "Titel Name Karte umbenennen Widget title rename" },
  { widget: "card", label: msg("Titelzeile ausblenden"), words: "Titel Kopfzeile verstecken Karte Widget header" },
  { widget: "card", label: msg("Kartenstil"), words: "Karte Widget Glas flach Stil eigene Akzentfarbe flat" },
  { widget: "card", label: msg("Lang drücken auf die Karte"), words: "lange drücken Geste Aktion Karte Widget gesture action" },
  { widget: "card", label: msg("Position und Größe"), words: "verschieben Größe Spalte Zeile Breite Höhe Karte Widget move column row width height" },
  { widget: "controls", label: msg("Kacheln"), words: "PC-Steuerung Kachel Lautstärke OLED Mikro Sperren Energieplan Helligkeit Schnellschalter PC controls" },
  { widget: "mixer", label: msg("Apps im Mixer"), words: "Mixer Apps alle wichtig ausblenden Lautstärke hide" },
  { widget: "power", label: msg("Aktion"), words: "Herunterfahren Neustart Sperren Energiesparen Knopf Power" },
  { widget: "sensors", label: msg("Modellnamen zeigen"), words: "CPU GPU RAM Prozessor Grafikkarte Namen Hardware processor graphics card names" },
  { widget: "media", label: msg("Visualizer"), words: "Visualizer Spektrum Säulen Balken Linie Blöcke Welle Equalizer Musik Medien bars line blocks wave" },
  { widget: "media", label: msg("Musik-Apps"), words: "Medien Musik Spotify iTunes Apple Music Amazon Music VLC öffnen starten Player open launch" },
  { widget: "media", label: msg("Tasten für 5 Sekunden zurück und vor"), words: "Medien Musik Video YouTube spulen vorspulen zurückspulen springen überspringen Sekunden seconds skip forward backward rewind" },
  { widget: "sensors", label: msg("Min/Max-Temperatur zeigen"), words: "Temperatur Minimum Maximum Höchstwert Tiefstwert Spitze zurücksetzen Hardware peak reset" },
  { widget: "sensors", label: msg("Sensoren auswählen"), words: "Sensor Hardware Temperatur Lüfter Auswahl fan" },
  { widget: "sensors", label: msg("Warnschwelle für % und °C"), words: "Temperatur Warnung Sensor Grenze alert" },
  { widget: "sensors", label: msg("Anzeige alle"), words: "Sensor Intervall Sekunden aktualisieren interval seconds refresh" },
  { widget: "limits", label: msg("Anzeigen"), words: "Nutzungslimits Codex Claude nur usage limits" },
  { widget: "agents", label: msg("Sitzung anheften"), words: "Codex Claude Agent Sitzung" },
  { widget: "shortcuts", label: msg("Zeigt"), words: "Shortcuts Gruppe Auswahl group choice" },
  { widget: "media", label: msg("Wetter zeigen, solange nichts läuft"), words: "Medien Musik Wetter pausiert" },
  { widget: "timer", label: msg("Art"), words: "Timer Sleep-Timer Kurzzeitwecker Musik" },
  { widget: "timer", label: msg("Nicht stören während der Timer läuft"), words: "Timer Ruhe stumm" },
  { widget: "oled", label: msg("Zu schützender Monitor"), words: "OLED Monitor Bildschirm schwarz" },
  { widget: "oled", label: msg("Notfall-Hotkey"), words: "OLED Hotkey Taste Notfall" },
  { widget: "oled", label: msg("Bei Maus- oder Tastaturaktivität beenden"), words: "OLED Maus Tastatur beenden" },
  { widget: "homecontrols", label: msg("Geräte suchen"), words: "Home Assistant Licht Schalter Steckdose Szene Skript auswählen socket scene script" },
  { widget: "clock", label: msg("Design"), words: "Uhr Uhrdesign analog digital Flip Wortuhr LED LCD Punktmatrix Minimal Kontur Outline Gestapelt Ringe Binär Tagesbogen Sonne Weltuhr Zifferblatt Zeiger Sekunden Zeitzone Farbe Schrift Leuchten Animation clock word clock world" },
  { widget: "clock", label: msg("Datum"), words: "Uhr Datum Wochentag Kalenderwoche KW weekday calendar week" },
  { widget: "photos", label: msg("Wechsel alle"), words: "Bilder Fotos Diashow Übergang Reihenfolge pictures transition order" },
  { widget: "photos", label: msg("Bildinformationen"), words: "Bilder Fotos Name Datum" },
  { widget: "storage", label: msg("Warnen ab Belegung"), words: "Laufwerk voll Speicher Warnung full" },
  { widget: "batteries", label: msg("Akkustand von Funkempfängern abfragen"), words: "Akku Batterie Empfänger Dongle Logitech Razer Flydigi Funktastatur HID" },
  { widget: "batteries", label: msg("Meldung bei niedrigem Akku"), words: "Akku Batterie Maus Headset Warnung" },
  { widget: "news", label: msg("Nur Ungelesenes"), words: "News Feed RSS Nachrichten" },
  { widget: "markets", label: msg("Zeitraum des Verlaufs"), words: "Kurse Aktien Krypto Währung Kurswarnung currency price alert" },
  { widget: "friends", label: msg("Zeigen"), words: "Steam Freunde online im Spiel" },
  { widget: "phone", label: msg("Ordner für Empfangenes"), words: "Handy iPhone Android Fotos Bilder Dateien empfangen Downloads Zielordner phone photos files received folder" },
  { widget: "notes", label: msg("Linien wie auf Papier"), words: "Notizen Schrift Papier" },
  { widget: "checklist", label: msg("Erledigte Aufgaben anzeigen"), words: "Checkliste Aufgaben Fortschritt" },
];

/** The settings a query finds, best first: a setting whose own name answers it comes before one only its words answer
 * ("Update" finds "Updates" before the update of the phone app). 8: each word of the query begins a word of the name
 * (search.ts). */
export function searchSettings(query: string): SettingEntry[] {
  const terms = fold(query).split(" ").length;
  const named = (e: SettingEntry) => searchScore(query, `${t(e.label)} ${e.label}`) >= 8 * terms;
  const hits = searchItems(settingIndex, query, (e) => `${t(e.label)} ${e.label} ${e.words ?? ""}`);
  return [...hits.filter(named), ...hits.filter((e) => !named(e))].slice(0, 12);
}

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
  discordTextFavorites: "content", claudeLimitsAuto: "agents", batteryReceivers: "content", claudeTurnNotices: "agents", games: "integrations",
  discordFavorites: "content", backgroundMedia: "background", backgroundBlur: "background", fontFamily: "appearance",
  clockFont: "appearance", cardStyle: "appearance", interfaceDesign: "themes", glassStrength: "themes", style: "themes", decor: "themes", autoAccent: "themes",
  dynamicBackground: "background", themes: "themes", modeThemes: "themes", beforeSeason: null, hotkeys: "hotkeys", clock24: "appearance",
  rateUnit: "appearance", pingTarget: "appearance", savedBy: null, schema: null, pages: "pages", viewBrightness: "pages", visualizer: "pages", musicAppsHidden: "content", standby: "pages",
  widgetTemplates: "content", audioProfiles: "automation", updateMode: "help", updateCheck: null, updateSkip: null, usageStats: null,
  onboarding: null,
};

/** The card a card option leads to: the first card of that kind on the Start pages ("card": the first card at all). */
export function cardFor(pages: Page[], widget: WidgetKind | "card"): string | null {
  for (const page of pages) for (const w of page.widgets) if (widget === "card" || w.kind === widget) return w.id;
  return null;
}
