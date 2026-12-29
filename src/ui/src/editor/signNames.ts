// What each symbol of a button is called (signs.ts), for the picker and a screen reader.
import "../locales/en-editors";
import "../locales/en-steps";
import { msg } from "../i18n";

export const signNames: Record<string, string> = {
  app: msg("Fenster"), grid: msg("Kacheln"), globe: msg("Weltkugel"), folder: msg("Ordner"), files: msg("Offener Ordner"), file: msg("Blatt"), image: msg("Foto"), mail: msg("Brief"), chat: msg("Sprechblase"), chats: msg("Zwei Sprechblasen"), call: msg("Hörer"), hangUp: msg("Hörer aufgelegt"),
  code: msg("Code"), terminal: msg("Eingabefenster"), robot: msg("Roboter"), game: msg("Controller"), rocket: msg("Rakete"), play: msg("Wiedergabe"), next: msg("Weiter"), back: msg("Zurück"), music: msg("Note"), playlist: msg("Liste mit Note"), volume: msg("Lautsprecher"),
  quieter: msg("Lautsprecher leise"), silent: msg("Lautsprecher aus"), headphones: msg("Kopfhörer"), deafen: msg("Kopfhörer aus"), speaker: msg("Box"), waves: msg("Schallwellen"), mic: msg("Mikrofon"), micOff: msg("Mikrofon aus"), bell: msg("Glocke"), bellOff: msg("Glocke aus"),
  camera: msg("Kamera"), history: msg("Uhr rückwärts"), film: msg("Filmklappe"), dashboard: msg("Dashboard"), window: msg("Fenster oben"), arrow: msg("Pfeil"), eye: msg("Auge"), monitor: msg("Monitor"), monitorOff: msg("Monitor aus"), sun: msg("Sonne"), dimmer: msg("Kleine Sonne"),
  palette: msg("Farbpalette"), clock: msg("Uhr"), timer: msg("Stoppuhr"), timerOff: msg("Stoppuhr aus"), hourglass: msg("Sanduhr"), moon: msg("Mond"), night: msg("Mond mit Stern"), zap: msg("Blitz"), gauge: msg("Tacho"), battery: msg("Akku"), lock: msg("Schloss"), shield: msg("Schild"),
  shieldCheck: msg("Schild mit Haken"), power: msg("Ein/Aus"), restart: msg("Kreispfeil"), refresh: msg("Zwei Pfeile"), logout: msg("Tür"), hibernate: msg("Schneeflocke"), home: msg("Haus"), light: msg("Lampe"), fan: msg("Ventilator"), toggle: msg("Schalter"), sliders: msg("Regler"),
  mixer: msg("Mischpult"), keyboard: msg("Tastatur"), mouse: msg("Maus"), text: msg("Buchstabe"), tasks: msg("Checkliste"), calculator: msg("Taschenrechner"), download: msg("Pfeil nach unten"), trash: msg("Papierkorb"), package: msg("Paket"), printer: msg("Drucker"), disk: msg("Laufwerk"),
  wifi: msg("Funkwellen"), network: msg("Verbundene Punkte"), bluetooth: msg("Bluetooth"), copy: msg("Zwei Blätter"), paste: msg("Klemmbrett"), cut: msg("Schere"), undo: msg("Pfeil zurück"), redo: msg("Pfeil wieder vor"), save: msg("Diskette"), search: msg("Lupe"), add: msg("Plus"), cross: msg("Kreuz"),
  swap: msg("Hin und her"), arrowLeft: msg("Pfeil nach links"), full: msg("Ganzer Bildschirm"), star: msg("Stern"), heart: msg("Herz"),
};
