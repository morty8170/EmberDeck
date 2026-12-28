// What each symbol of a button is called (signs.ts), for the picker and a screen reader.
import "../locales/en-editors";
import { msg } from "../i18n";

export const signNames: Record<string, string> = {
  app: msg("Fenster"), globe: msg("Weltkugel"), folder: msg("Ordner"), mail: msg("Brief"), chat: msg("Sprechblase"), code: msg("Code"), game: msg("Controller"), play: msg("Wiedergabe"),
  next: msg("Weiter"), back: msg("Zurück"), music: msg("Note"), volume: msg("Lautsprecher"), headphones: msg("Kopfhörer"), deafen: msg("Kopfhörer aus"), speaker: msg("Box"), mic: msg("Mikrofon"),
  micOff: msg("Mikrofon aus"), bell: msg("Glocke"), bellOff: msg("Glocke aus"), camera: msg("Kamera"), film: msg("Filmklappe"), dashboard: msg("Dashboard"), eye: msg("Auge"), monitor: msg("Monitor"),
  monitorOff: msg("Monitor aus"), timer: msg("Stoppuhr"), moon: msg("Mond"), zap: msg("Blitz"), lock: msg("Schloss"), power: msg("Ein/Aus"), restart: msg("Kreispfeil"), logout: msg("Tür"),
  hibernate: msg("Schneeflocke"), home: msg("Haus"), light: msg("Lampe"), fan: msg("Ventilator"), toggle: msg("Schalter"), star: msg("Stern"), heart: msg("Herz"),
};
