// Key combinations of a shortcut: from the keys a person presses to the words the host reads (LauncherService.ParseKey,
// actions/stepCheck.ts validKeys), and to names as they stand on the keyboard. Pure.
import { language } from "../../i18n";

export const modifiers = ["CTRL", "SHIFT", "ALT", "ALTGR", "WIN"] as const;
const rank = (key: string) => { const at = (modifiers as readonly string[]).indexOf(key); return at < 0 ? modifiers.length : at; };
/** Modifiers first, always in the same order, each key once. */
export const inOrder = (keys: readonly string[]) => [...new Set(keys)].sort((a, b) => rank(a) - rank(b));
export const isModifier = (key: string) => rank(key) < modifiers.length;
export const maxKeys = 5;

const held: Record<string, string> = { Control: "CTRL", Shift: "SHIFT", Alt: "ALT", AltGraph: "ALTGR", Meta: "WIN", OS: "WIN" };
const named: Record<string, string> = { Enter: "ENTER", Escape: "ESC", Tab: "TAB", " ": "SPACE", Backspace: "BACKSPACE", ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT", Home: "HOME", End: "END", PageUp: "PGUP", PageDown: "PGDN", Insert: "INS", Delete: "DEL",
  PrintScreen: "PRINTSCREEN", Pause: "PAUSE", ScrollLock: "SCROLLLOCK", MediaPlayPause: "PLAYPAUSE", MediaTrackNext: "NEXTTRACK", MediaTrackPrevious: "PREVTRACK", MediaStop: "STOP", AudioVolumeUp: "VOLUMEUP", AudioVolumeDown: "VOLUMEDOWN", AudioVolumeMute: "MUTE" };
const pad: Record<string, string> = { NumpadMultiply: "NUMMULTIPLY", NumpadAdd: "NUMPLUS", NumpadSubtract: "NUMMINUS", NumpadDecimal: "NUMDECIMAL", NumpadDivide: "NUMDIVIDE", NumpadEnter: "ENTER" };
/** The word of a key that was pressed, or null for one EmberDeck cannot send (keys whose place depends on the keyboard). */
export function keyOf({ key, code }: { key: string; code: string }): string | null {
  if (Object.hasOwn(held, key)) return held[key]!;
  if (/^Numpad\d$/.test(code)) return `NUM${code.slice(6)}`;
  if (Object.hasOwn(pad, code)) return pad[code]!;
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1\d|2[0-4])$/.test(key)) return key;
  if (Object.hasOwn(named, key)) return named[key]!;
  // With AltGr or Alt the letter may be another sign; its place on the keyboard still says which it is.
  if (/^[a-z]$/i.test(key)) return key.toUpperCase();
  return /^Key[A-Z]$/.test(code) ? code.slice(3) : null;
}

const names: Record<"de" | "en", Record<string, string>> = {
  de: { CTRL: "Strg", STRG: "Strg", LCTRL: "Strg", RCTRL: "Strg rechts", SHIFT: "Umschalt", LSHIFT: "Umschalt", RSHIFT: "Umschalt rechts", ALT: "Alt", LALT: "Alt", RALT: "Alt Gr", ALTGR: "Alt Gr", WIN: "Win", ENTER: "Enter", ESC: "Esc", TAB: "Tab", SPACE: "Leertaste", BACKSPACE: "Rück",
    UP: "↑", DOWN: "↓", LEFT: "←", RIGHT: "→", HOME: "Pos1", END: "Ende", PGUP: "Bild ↑", PAGEUP: "Bild ↑", PGDN: "Bild ↓", PAGEDOWN: "Bild ↓", INS: "Einfg", INSERT: "Einfg", DEL: "Entf", DELETE: "Entf", PRINTSCREEN: "Druck", PAUSE: "Pause", SCROLLLOCK: "Rollen",
    PLAYPAUSE: "Play / Pause", NEXTTRACK: "Nächstes Lied", PREVTRACK: "Voriges Lied", STOP: "Stopp", VOLUMEUP: "Lauter", VOLUMEDOWN: "Leiser", MUTE: "Ton aus" },
  en: { CTRL: "Ctrl", STRG: "Ctrl", LCTRL: "Ctrl", RCTRL: "Right Ctrl", SHIFT: "Shift", LSHIFT: "Shift", RSHIFT: "Right Shift", ALT: "Alt", LALT: "Alt", RALT: "Right Alt", ALTGR: "Alt Gr", WIN: "Win", ENTER: "Enter", ESC: "Esc", TAB: "Tab", SPACE: "Space", BACKSPACE: "Backspace",
    UP: "↑", DOWN: "↓", LEFT: "←", RIGHT: "→", HOME: "Home", END: "End", PGUP: "Page ↑", PAGEUP: "Page ↑", PGDN: "Page ↓", PAGEDOWN: "Page ↓", INS: "Insert", INSERT: "Insert", DEL: "Delete", DELETE: "Delete", PRINTSCREEN: "Print Screen", PAUSE: "Pause", SCROLLLOCK: "Scroll Lock",
    PLAYPAUSE: "Play / Pause", NEXTTRACK: "Next track", PREVTRACK: "Previous track", STOP: "Stop", VOLUMEUP: "Louder", VOLUMEDOWN: "Quieter", MUTE: "Mute" },
};
const pads: Record<string, string> = { MULTIPLY: "×", PLUS: "+", MINUS: "−", DECIMAL: ",", DIVIDE: "÷" };
export const sayKey = (key: string): string => { const word = key.trim().toUpperCase(), own = names[language()]; return own[word] ?? (word.startsWith("NUM") ? `Num ${pads[word.slice(3)] ?? word.slice(3)}` : word); };
/** "Strg + Umschalt + M" */
export const sayKeys = (keys: string) => keys.split("+").map(sayKey).join(" + ");
/** Windows keeps these for itself: no program ever hears them, and none can send them. */
export const keptByWindows = (keys: string) => ["CTRL+ALT+DEL", "WIN+L"].includes(inOrder(keys.toUpperCase().split("+").map((key) => (key === "DELETE" ? "DEL" : key))).join("+"));

/** Keys to tap on the screen, as they lie on a keyboard of this language; on a narrow one from A to Z. */
export type KeyGroup = "letters" | "digits" | "function" | "more";
const lines = { de: ["QWERTZUIOP", "ASDFGHJKL", "YXCVBNM"], en: ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"] };
export const keyRows = (group: KeyGroup): string[][] => (group === "letters" ? lines[language()].map((line) => [...line]) : group === "digits" ? [[..."1234567890"]]
  : group === "function" ? [["F1", "F2", "F3", "F4", "F5", "F6"], ["F7", "F8", "F9", "F10", "F11", "F12"]] : [["ENTER", "SPACE", "TAB", "ESC", "BACKSPACE"], ["DEL", "INS", "HOME", "END", "PRINTSCREEN"], ["LEFT", "UP", "DOWN", "RIGHT", "PGUP", "PGDN"]]);
