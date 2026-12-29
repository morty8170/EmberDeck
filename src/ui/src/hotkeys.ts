// Global hotkeys: which actions exist, their suggested keys and how a key press in the browser becomes "Ctrl+Alt+M".
import { labels, language, msg } from "./i18n";

export const hotkeyActions = labels({
  micMute: msg("Mikro stumm"),
  dnd: msg("Nicht stören"),
  oled: msg("OLED-Schutz"),
  mediaToggle: msg("Wiedergabe / Pause"),
  mediaNext: msg("Nächster Titel"),
  mediaPrevious: msg("Vorheriger Titel"),
  discordMute: msg("Discord: Mikro stumm"),
  discordDeafen: msg("Discord: Ton aus"),
  nextView: msg("Nächste Ansicht"),
  viewStandard: msg("Ansicht Start"),
  viewGaming: msg("Ansicht Gaming"),
  viewMedia: msg("Ansicht Medien"),
  viewDiscord: msg("Ansicht Discord Stream"),
  viewDevelopment: msg("Ansicht Development"),
  viewStandby: msg("Ansicht Standby"),
  toggleWindow: msg("EmberDeck ein-/ausblenden"),
  lock: msg("PC sperren"),
  displayOff: msg("Bildschirme aus"),
  sleepTimer: msg("Sleep-Timer 30 Minuten an/aus"),
  powerPlanNext: msg("Nächster Energiesparplan"),
  captureShot: msg("Screenshot"),
  captureClip: msg("Letzte Sekunden speichern"),
});
export type HotkeyAction = keyof typeof hotkeyActions;
export type HotkeySettings = { enabled: boolean; bindings: Partial<Record<HotkeyAction, string>> };
/** Suggestions; nothing is registered until hotkeys are switched on. Windows treats Ctrl+Alt like AltGr, so a
 * suggestion must not be a letter that types a character with AltGr (German: E = €, M = µ, Q = @). */
export const defaultHotkeys: HotkeySettings = {
  enabled: false,
  bindings: { micMute: "Ctrl+Alt+Shift+M", dnd: "Ctrl+Alt+D", mediaToggle: "Ctrl+Alt+Space", mediaNext: "Ctrl+Alt+Right", mediaPrevious: "Ctrl+Alt+Left",
    discordMute: "Ctrl+Alt+N", nextView: "Ctrl+Alt+V", toggleWindow: "Ctrl+Alt+Shift+E" },
};
/** The character a Ctrl+Alt key press types on the current keyboard layout, or null. Windows reads Ctrl+Alt as AltGr
 * (on a German layout Ctrl+Alt+E is "€"); a hotkey on such a combination would swallow that character everywhere. */
export function typedCharacter(e: { key: string; code: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): string | null {
  if (!e.ctrlKey || !e.altKey || e.metaKey || [...e.key].length !== 1 || e.key === " ") return null;
  const plain = /^Key([A-Z])$/.exec(e.code)?.[1] ?? /^Digit(\d)$/.exec(e.code)?.[1];
  return plain && e.key.toUpperCase() === plain ? null : e.key;
}
export const isHotkeyAction = (v: string): v is HotkeyAction => Object.hasOwn(hotkeyActions, v);
/** Whether its key stands in the profile. Those for captures belong to this PC (capture/CaptureHotkey.tsx); one that a profile brings
 * along takes no key from Windows. */
export const keyInProfile = (v: string): v is HotkeyAction => isHotkeyAction(v) && v !== "captureShot" && v !== "captureClip";

const named: Record<string, string> = { " ": "Space", ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down", Pause: "Pause",
  Insert: "Insert", Delete: "Delete", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", ScrollLock: "ScrollLock" };
/** "Ctrl+Alt+M" from a keydown; null while only modifiers are held or for keys Windows hotkeys cannot use. */
export function comboFromEvent(e: { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) key = e.key;
  else key = named[e.key] ?? null;
  if (!key) return null;
  const parts = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Win"].filter(Boolean) as string[];
  const standalone = /^F(1[3-9]|2[0-4])$/.test(key) || key === "Pause" || key === "ScrollLock";
  if (!parts.length && !standalone) return null;
  return [...parts, key].join("+");
}
/** Same grammar as the host (HotkeyService.TryParse). */
export const validCombo = (v: unknown) => typeof v === "string" && v.length <= 40
  && /^((Ctrl|Alt|Shift|Win)\+){0,4}([A-Z0-9]|F([1-9]|1\d|2[0-4])|Space|Left|Right|Up|Down|Pause|Insert|Delete|Home|End|PageUp|PageDown|ScrollLock)$/.test(v);
/** Readable labels with the key names of the interface language: "Strg + Alt + M" or "Ctrl + Alt + M". */
const keyNames: Record<"de" | "en", Record<string, string>> = {
  de: { Ctrl: "Strg", Shift: "Umschalt", Space: "Leertaste", Left: "←", Right: "→", Up: "↑", Down: "↓",
    Delete: "Entf", Insert: "Einfg", Home: "Pos1", End: "Ende", PageUp: "Bild ↑", PageDown: "Bild ↓", ScrollLock: "Rollen" },
  en: { Space: "Space", Left: "←", Right: "→", Up: "↑", Down: "↓", PageUp: "Page ↑", PageDown: "Page ↓", ScrollLock: "Scroll Lock" },
};
export const comboLabel = (v: string) => v.split("+").map((p) => keyNames[language()][p] ?? p).join(" + ");
/** What the host registers: nothing while they are off. A binding for an action of a later version stays in the profile, but takes no
 * key from Windows (newer.ts). */
export const activeBindings = (settings: HotkeySettings | undefined): Record<string, string> => Object.fromEntries(Object.entries(settings?.enabled ? settings.bindings : {}).filter(([action]) => keyInProfile(action)));

/** Last answer of the host per action ("ok", "belegt", "ungültig"); the settings page shows it. */
export const hotkeyStatusEvent = "emberdeck:hotkey-status";
let lastStatus: Record<string, string> = {};
export const hotkeyStatus = () => lastStatus;
export function setHotkeyStatus(status: Record<string, string>) {
  lastStatus = status;
  window.dispatchEvent(new CustomEvent(hotkeyStatusEvent, { detail: status }));
}