// Everything a shortcut can do, once: the picker, the steps, the buttons of built widgets, the long press and the keyboard
// shortcuts read this table and nothing else. It mirrors the host's (src/EmberDeck/Services/Steps/StepTable.cs), which decides
// what runs, what asks and what a device needs; catalogue.test.ts compares every row. What the interface adds: the symbol (one
// line, accent colour like every other) and the everyday words the search finds it by, German and English in one list.
// Loaded with the editor, never with the start: stepCheck.ts is the part the profile validation needs.
import { AppWindow, ArrowRight, AudioLines, BatteryCharging, Bell, BellOff, Bluetooth, Bot, Calculator, Camera, Clock, Code, Download, FileText, Folder, FolderOpen, Gamepad2, Gauge, Globe, HardDrive, HeadphoneOff, Headphones, History, Hourglass, House, Image, Keyboard, LayoutGrid, Lightbulb, ListChecks, ListMusic, Lock, LogOut, MessagesSquare, Mic, MicOff, Monitor, MonitorOff, Moon, MoonStar, Mouse, Music, Network, Package, Palette, PanelTop, PhoneCall, PhoneOff, Play, Power, Printer, RefreshCw, Rocket, RotateCcw, Shield, ShieldCheck, SkipBack, SkipForward, SlidersHorizontal, SlidersVertical, Snowflake, SquareTerminal, Sun, SunDim, Timer, TimerOff, Trash2, Type, Volume1, Volume2, VolumeX, Wifi, Zap, type LucideIcon } from "lucide-react";
import { msg, t } from "../i18n";
import "../locales/en-steps";
import { searchScore } from "../search";
import { foreignParts, type Asking } from "./asking";

/** What a kind does when it came from somebody else's file: it asks once, before its first start, or it is quiet. The person's own
 * never ask (asking.ts). */
export type FromFile = "quiet" | "asks";
/** What a phone or tablet needs besides "Programme und Shortcuts starten"; "pcOnly": never from a device. */
export type Need = "pcOnly" | "media" | "system" | "windows" | "homeAssistant" | "games" | "pcControl" | "pcActions" | "discord";
/** Which control sets the step's value. */
export type ValueKind = "none" | "screen" | "switch" | "percent" | "change" | "seconds" | "timerMinutes" | "sleepMinutes" | "clipSeconds" | "channel" | "deviceName" | "home" | "terminal";
export type GroupId = "open" | "windows" | "keys" | "capture" | "sound" | "screen" | "pc" | "deck" | "discord" | "home" | "ai" | "wait";
export interface Entry {
  /** The kind, or "kind:target" for one of a kind's fixed targets. */
  id: string;
  kind: string;
  /** A fixed target; missing: the person chooses it (a program, a page, a lamp …). */
  target?: string;
  group: GroupId;
  needs: readonly Need[];
  fromFile: FromFile;
  value: ValueKind;
  /** German; t() where it is shown. */
  name: string;
  icon: LucideIcon;
  words: string;
}
const entry = (kind: string, target: string | undefined, group: GroupId, needs: readonly Need[], fromFile: FromFile, value: ValueKind, name: string, icon: LucideIcon, words: string): Entry =>
  ({ id: target ? `${kind}:${target}` : kind, kind, target, group, needs, fromFile, value, name, icon, words });

export const groups: readonly { id: GroupId; name: string }[] = [
  { id: "open", name: msg("Öffnen") },
  { id: "windows", name: msg("Windows-Einstellungen") },
  { id: "keys", name: msg("Tasten") },
  { id: "capture", name: msg("Aufnahme") },
  { id: "sound", name: msg("Musik und Ton") },
  { id: "screen", name: msg("Bildschirm") },
  { id: "pc", name: msg("PC") },
  { id: "deck", name: msg("EmberDeck") },
  { id: "discord", name: msg("Discord") },
  { id: "home", name: msg("Zuhause") },
  { id: "ai", name: msg("KI") },
  { id: "wait", name: msg("Zwischen Schritten") },
];

export const catalogue: readonly Entry[] = [
  entry("app", undefined, "open", [], "asks", "none", msg("Programm starten"), AppWindow, "programm anwendung software exe öffnen launch run program application"),
  entry("package", undefined, "open", [], "asks", "none", msg("App starten"), LayoutGrid, "microsoft store anwendung windows app öffnen launch"),
  entry("game", undefined, "open", ["games"], "asks", "none", msg("Spiel starten"), Gamepad2, "spielen steam epic zocken play launch"),
  entry("url", undefined, "open", [], "asks", "none", msg("Webseite öffnen"), Globe, "internet browser link url adresse seite homepage website web site"),
  entry("folder", undefined, "open", [], "asks", "none", msg("Ordner öffnen"), Folder, "verzeichnis dateien explorer directory files"),
  entry("file", undefined, "open", [], "asks", "none", msg("Datei öffnen"), FileText, "dokument pdf bild tabelle word excel document picture sheet"),
  entry("script", undefined, "open", [], "asks", "none", msg("Skript ausführen"), SquareTerminal, "batch powershell ps1 cmd befehl automation command"),
  entry("focus", undefined, "open", ["windows", "pcControl"], "quiet", "none", msg("Fenster nach vorn holen"), PanelTop, "fenster wechseln aktivieren vordergrund window switch foreground"),
  entry("tool", "taskmgr", "open", [], "quiet", "none", msg("Task-Manager"), ListChecks, "taskmanager prozesse beenden hängt abgestürzt processes kill hung"),
  entry("tool", "explorer", "open", [], "quiet", "none", msg("Datei-Explorer"), FolderOpen, "dateimanager dateien dieser pc file manager this pc"),
  entry("tool", "downloads", "open", [], "quiet", "none", msg("Downloads"), Download, "heruntergeladen ordner download folder"),
  entry("tool", "recyclebin", "open", [], "quiet", "none", msg("Papierkorb"), Trash2, "gelöscht mülleimer müll trash deleted bin"),
  entry("tool", "calculator", "open", [], "quiet", "none", msg("Rechner"), Calculator, "taschenrechner rechnen plus math calc"),
  entry("tool", "keyboard", "open", [], "quiet", "none", msg("Bildschirmtastatur"), Keyboard, "tastatur tippen virtuell osk touch keyboard"),
  entry("tool", "control", "open", [], "quiet", "none", msg("Systemsteuerung"), SlidersHorizontal, "alte einstellungen legacy settings"),
  entry("settings", "sound", "windows", [], "quiet", "none", msg("Windows: Ton"), Volume2, "einstellungen audio lautsprecher ausgabe sound speaker output"),
  entry("settings", "mixer", "windows", [], "quiet", "none", msg("Windows: Lautstärkemixer"), SlidersVertical, "einstellungen lautstärke apps pro programm per app volume"),
  entry("settings", "display", "windows", [], "quiet", "none", msg("Windows: Anzeige"), Monitor, "einstellungen bildschirm auflösung skalierung hertz resolution scale refresh"),
  entry("settings", "nightlight", "windows", [], "quiet", "none", msg("Windows: Nachtmodus"), MoonStar, "einstellungen blaulicht warm abends blue light warm"),
  entry("settings", "bluetooth", "windows", [], "quiet", "none", msg("Windows: Bluetooth und Geräte"), Bluetooth, "einstellungen koppeln kopfhörer geräte pair devices"),
  entry("settings", "wifi", "windows", [], "quiet", "none", msg("Windows: WLAN"), Wifi, "einstellungen funknetz internet verbinden wifi wi-fi wireless connect"),
  entry("settings", "network", "windows", [], "quiet", "none", msg("Windows: Netzwerk"), Network, "einstellungen internet lan verbindung ethernet connection"),
  entry("settings", "vpn", "windows", [], "quiet", "none", msg("Windows: VPN"), ShieldCheck, "einstellungen tunnel verbindung private network"),
  entry("settings", "notifications", "windows", [], "quiet", "none", msg("Windows: Benachrichtigungen"), Bell, "einstellungen mitteilungen meldungen alerts"),
  entry("settings", "power", "windows", [], "quiet", "none", msg("Windows: Netzbetrieb und Akku"), BatteryCharging, "einstellungen energie strom standbyzeit energy sleep time"),
  entry("settings", "storage", "windows", [], "quiet", "none", msg("Windows: Speicher"), HardDrive, "einstellungen festplatte platz aufräumen disk space clean up"),
  entry("settings", "update", "windows", [], "quiet", "none", msg("Windows Update"), RefreshCw, "einstellungen aktualisieren patches updates"),
  entry("settings", "apps", "windows", [], "quiet", "none", msg("Windows: Installierte Apps"), Package, "einstellungen programme entfernen deinstallieren uninstall programs"),
  entry("settings", "defaultapps", "windows", [], "quiet", "none", msg("Windows: Standard-Apps"), AppWindow, "einstellungen standardprogramme browser festlegen default browser"),
  entry("settings", "startup", "windows", [], "quiet", "none", msg("Windows: Autostart"), Rocket, "einstellungen beim start hochfahren boot login"),
  entry("settings", "background", "windows", [], "quiet", "none", msg("Windows: Hintergrund"), Image, "einstellungen hintergrundbild desktop wallpaper"),
  entry("settings", "colors", "windows", [], "quiet", "none", msg("Windows: Farben"), Palette, "einstellungen dunkelmodus hell dunkel dark mode light"),
  entry("settings", "mouse", "windows", [], "quiet", "none", msg("Windows: Maus"), Mouse, "einstellungen zeiger geschwindigkeit touchpad pointer speed"),
  entry("settings", "printers", "windows", [], "quiet", "none", msg("Windows: Drucker und Scanner"), Printer, "einstellungen drucken scannen print scan"),
  entry("settings", "gamemode", "windows", [], "quiet", "none", msg("Windows: Spielmodus"), Gamepad2, "einstellungen spiele leistung gaming performance"),
  entry("settings", "microphone", "windows", [], "quiet", "none", msg("Windows: Mikrofon-Zugriff"), Mic, "einstellungen datenschutz erlauben privacy allow"),
  entry("settings", "camera", "windows", [], "quiet", "none", msg("Windows: Kamera-Zugriff"), Camera, "einstellungen datenschutz webcam erlauben privacy allow"),
  entry("hotkey", undefined, "keys", [], "asks", "none", msg("Tastenkürzel senden"), Keyboard, "tasten kürzel tastenkürzel tastenkombination hotkey strg kopieren einfügen neuer tab keys shortcut hotkey copy paste ctrl"),
  entry("text", undefined, "keys", [], "asks", "none", msg("Text eintippen"), Type, "textbaustein vorlage gruß signatur adresse schreiben snippet template signature write"),
  entry("capture", "screenshot", "capture", ["pcControl"], "asks", "screen", msg("Screenshot machen"), Camera, "bildschirmfoto bild aufnehmen foto print screen snip picture"),
  entry("capture", "replay", "capture", ["pcControl"], "asks", "clipSeconds", msg("Letzte Sekunden speichern"), History, "clip video aufnahme rückblick highlight letzte 30 sekunden replay record instant"),
  entry("media", "toggle", "sound", ["media"], "quiet", "none", msg("Wiedergabe / Pause"), Play, "musik pausieren abspielen anhalten stopp music resume stop"),
  entry("media", "next", "sound", ["media"], "quiet", "none", msg("Nächster Titel"), SkipForward, "nächstes lied song musik weiter überspringen skip music"),
  entry("media", "previous", "sound", ["media"], "quiet", "none", msg("Vorheriger Titel"), SkipBack, "voriges letztes lied song musik zurück back music"),
  entry("spotify", undefined, "sound", ["media"], "asks", "none", msg("Playlist starten"), ListMusic, "musik wiedergabeliste album künstler spotify music album artist"),
  entry("volume", "output", "sound", ["media"], "quiet", "percent", msg("Lautstärke einstellen"), Volume2, "ton laut prozent sound level percent"),
  entry("volume", "up", "sound", ["media"], "quiet", "change", msg("Lauter"), Volume2, "lautstärke erhöhen ton volume up raise sound"),
  entry("volume", "down", "sound", ["media"], "quiet", "change", msg("Leiser"), Volume1, "lautstärke verringern ton volume down lower sound"),
  entry("volume", "mute", "sound", ["media"], "quiet", "switch", msg("Ton stumm"), VolumeX, "lautstärke lautsprecher stummschalten ton aus an ruhe mute unmute silence speaker sound off"),
  entry("mic", "default", "sound", ["media"], "quiet", "switch", msg("Mikrofon an oder aus"), Mic, "mikro stumm stummschalten anruf besprechung microphone mic mute unmute call meeting"),
  entry("audiodevice", undefined, "sound", ["media"], "quiet", "deviceName", msg("Audiogerät wechseln"), Headphones, "kopfhörer headset lautsprecher ausgabe umschalten headphones speaker output switch"),
  entry("audio", undefined, "sound", ["media"], "quiet", "none", msg("Audioprofil anwenden"), AudioLines, "mixer lautstärken geräte zusammen volumes devices together"),
  entry("sleeptimer", "start", "sound", ["media"], "quiet", "sleepMinutes", msg("Musik später stoppen"), Timer, "einschlafen schlafen ausschalten nacht fall asleep night"),
  entry("sleeptimer", "toggle", "sound", ["media"], "quiet", "sleepMinutes", msg("Sleep-Timer an oder aus"), Moon, "einschlafen schlafen nacht musik stoppen fall asleep night music"),
  entry("sleeptimer", "stop", "sound", ["media"], "quiet", "none", msg("Sleep-Timer beenden"), TimerOff, "einschlafen abbrechen musik cancel music"),
  entry("hdr", undefined, "screen", ["pcControl"], "quiet", "switch", msg("HDR an oder aus"), Sun, "bildschirm monitor farben film spiel high dynamic range display colours"),
  entry("brightness", undefined, "screen", ["pcControl"], "quiet", "percent", msg("Helligkeit einstellen"), SunDim, "bildschirm monitor heller dunkler dimmen brighter darker dim display"),
  entry("oled", undefined, "screen", ["pcControl"], "quiet", "switch", msg("OLED-Schutz an oder aus"), Shield, "bildschirm schwarz einbrennen monitor black burn in"),
  entry("power", "displayoff", "screen", ["pcActions"], "quiet", "none", msg("Bildschirme aus"), MonitorOff, "monitor aus schwarz ausschalten turn off screen dark"),
  entry("dnd", "deck", "pc", ["pcControl"], "quiet", "switch", msg("Nicht stören an oder aus"), BellOff, "ruhe stumm meldungen konzentration fokus quiet focus silence"),
  entry("powerplan", undefined, "pc", ["system", "pcControl"], "quiet", "none", msg("Energiesparplan wählen"), Gauge, "energie leistung ausbalanciert höchstleistung energy performance balanced"),
  entry("powerplan", "next", "pc", ["system", "pcControl"], "quiet", "none", msg("Nächster Energiesparplan"), Zap, "energie leistung wechseln energy performance switch"),
  entry("power", "lock", "pc", ["pcActions"], "quiet", "none", msg("PC sperren"), Lock, "sperrbildschirm weggehen lock screen away"),
  entry("power", "sleep", "pc", ["pcActions"], "asks", "none", msg("Energiesparen"), Moon, "standby schlafen stromsparen suspend"),
  entry("power", "hibernate", "pc", ["pcActions"], "asks", "none", msg("Ruhezustand"), Snowflake, "schlafen lange aus deep sleep"),
  entry("power", "logoff", "pc", ["pcActions"], "asks", "none", msg("Abmelden"), LogOut, "ausloggen benutzer wechseln log off log out user"),
  entry("power", "restart", "pc", ["pcActions"], "asks", "none", msg("Neu starten"), RotateCcw, "neustart reboot booten"),
  entry("power", "shutdown", "pc", ["pcActions"], "asks", "none", msg("Herunterfahren"), Power, "ausschalten pc aus feierabend shutdown turn off computer"),
  entry("view", "standard", "deck", ["pcControl"], "quiet", "none", msg("Ansicht Start"), House, "seite dashboard startseite home page"),
  entry("view", "gaming", "deck", ["pcControl"], "quiet", "none", msg("Ansicht Gaming"), Gamepad2, "seite spiele fps games page"),
  entry("view", "media", "deck", ["pcControl"], "quiet", "none", msg("Ansicht Medien"), Music, "seite musik cover page music"),
  entry("view", "discord", "deck", ["pcControl"], "quiet", "none", msg("Ansicht Discord Stream"), MessagesSquare, "seite stream video page"),
  entry("view", "development", "deck", ["pcControl"], "quiet", "none", msg("Ansicht Development"), Code, "seite ki agenten code page agents"),
  entry("view", "standby", "deck", ["pcControl"], "quiet", "none", msg("Ansicht Standby"), Clock, "seite uhr nacht ruhe page clock night"),
  entry("view", "next", "deck", ["pcControl"], "quiet", "none", msg("Nächste Ansicht"), ArrowRight, "seite wechseln weiter umschalten switch page"),
  entry("theme", undefined, "deck", ["pcOnly"], "quiet", "none", msg("Theme wechseln"), Palette, "design farben aussehen look colours appearance"),
  entry("timer", undefined, "deck", ["pcControl"], "quiet", "timerMinutes", msg("Timer starten"), Timer, "eieruhr kurzzeitwecker countdown minuten küche wecker kitchen minutes alarm"),
  entry("speedtest", "start", "deck", ["system"], "asks", "none", msg("Speedtest starten"), Gauge, "internet geschwindigkeit messen download bandwidth speed measure"),
  entry("emberdeck", "toggle", "deck", ["pcOnly"], "quiet", "none", msg("EmberDeck ein-/ausblenden"), AppWindow, "dashboard fenster verstecken zeigen hide show window"),
  entry("discord", "mute", "discord", ["discord"], "asks", "none", msg("Discord: Mikro stumm"), MicOff, "mikrofon sprachchat voice chat mute"),
  entry("discord", "deafen", "discord", ["discord"], "asks", "none", msg("Discord: Ton aus"), HeadphoneOff, "taub hören kopfhörer voice chat sound"),
  entry("discord", "leave", "discord", ["discord"], "asks", "none", msg("Discord: Auflegen"), PhoneOff, "anruf verlassen beenden trennen hang up disconnect call"),
  entry("discord", "join", "discord", ["discord"], "asks", "channel", msg("Discord: Kanal beitreten"), PhoneCall, "sprachkanal server anruf voice channel call"),
  entry("ha", undefined, "home", ["homeAssistant"], "asks", "home", msg("Home Assistant schalten"), Lightbulb, "licht lampe steckdose schalter rollladen smarthome zuhause light lamp plug switch blind"),
  entry("claude", undefined, "ai", ["pcOnly"], "asks", "terminal", msg("Claude Code eine Aufgabe geben"), Bot, "ki assistent programmieren projekt ai agent coding project"),
  entry("codex", undefined, "ai", ["pcOnly"], "asks", "none", msg("Codex eine Aufgabe geben"), Bot, "ki assistent programmieren projekt ai agent coding project"),
  entry("wait", "time", "wait", [], "quiet", "seconds", msg("Kurz warten"), Hourglass, "warten pause sekunden verzögern delay seconds"),
];

/** Shown before anything is typed. */
export const suggested = ["app", "url", "hotkey", "capture:screenshot", "volume:mute", "mic:default"];

/** Key combinations of Windows and most programs, ready to take: a step "hotkey" with these keys. */
export const readyKeys: readonly { name: string; keys: string }[] = [
  { name: msg("Kopieren"), keys: "CTRL+C" },
  { name: msg("Einfügen"), keys: "CTRL+V" },
  { name: msg("Ausschneiden"), keys: "CTRL+X" },
  { name: msg("Rückgängig"), keys: "CTRL+Z" },
  { name: msg("Wiederholen"), keys: "CTRL+Y" },
  { name: msg("Alles auswählen"), keys: "CTRL+A" },
  { name: msg("Datei speichern"), keys: "CTRL+S" },
  { name: msg("Suchen"), keys: "CTRL+F" },
  { name: msg("Neuer Tab"), keys: "CTRL+T" },
  { name: msg("Tab schließen"), keys: "CTRL+W" },
  { name: msg("Tab wieder öffnen"), keys: "CTRL+SHIFT+T" },
  { name: msg("Nächster Tab"), keys: "CTRL+TAB" },
  { name: msg("Neu laden"), keys: "F5" },
  { name: msg("Fenster wechseln"), keys: "ALT+TAB" },
  { name: msg("Fenster schließen"), keys: "ALT+F4" },
  { name: msg("Desktop zeigen"), keys: "WIN+D" },
  { name: msg("Alle Fenster zeigen"), keys: "WIN+TAB" },
  { name: msg("Fenster nach links"), keys: "WIN+LEFT" },
  { name: msg("Fenster nach rechts"), keys: "WIN+RIGHT" },
  { name: msg("Vollbild umschalten"), keys: "F11" },
];

const byId = new Map(catalogue.map((e) => [e.id, e]));
/** The row of a step: its fixed target's, else the kind's own; undefined for one this version does not know. */
export const entryOf = (step: { type: string; target: string }): Entry | undefined => byId.get(`${step.type}:${step.target}`) ?? byId.get(step.type);

/** Entries for the picker: Discord, Home Assistant and the AI agents only where they are set up. */
export const usable = (set: { discord: boolean; home: boolean; ai: boolean }): Entry[] =>
  catalogue.filter((e) => (e.group !== "discord" || set.discord) && (e.group !== "home" || set.home) && (e.group !== "ai" || set.ai));

/** The entries matching what was typed, best first; everything with nothing typed. The name counts on top of the everyday
 * words, so what is called like it comes before what only has to do with it. */
export function searchActions(query: string, entries: readonly Entry[] = catalogue): Entry[] {
  if (!query.trim()) return [...entries];
  return entries.map((entry, index) => {
    const name = `${entry.name} ${t(entry.name)}`, found = searchScore(query, `${name} ${entry.words}`);
    return { entry, index, score: found && found + searchScore(query, name) };
  }).filter((x) => x.score > 0).sort((x, y) => y.score - x.score || x.index - y.index).map((x) => x.entry);
}

/** Whether this entry came from a file and holds something that asks for that, once, before its first start: for the calm line in
 * the editors. The host decides (StepRunner.Question). */
export const asksOnce = (shortcut: Asking) => foreignParts(shortcut).some((step) => step.type !== "system" && entryOf(step)?.fromFile !== "quiet");
