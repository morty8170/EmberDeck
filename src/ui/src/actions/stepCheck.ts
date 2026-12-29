// Whether a step of a shortcut is complete, by the same rules as the host (Services/Steps/Step.cs); both sides are tested with
// tests/step-cases.json. Small and without texts or symbols, so the profile validation can use it from the start.
import { isCaptureKey, isClipLength } from "../capture/captureGrammar";

/** What a step holds: `value` belongs to the kind (a number, "on", "off", "toggle" or a word). */
export interface StepFields { type: string; target: string; value?: string | number; arguments?: string; workingDirectory?: string;
  /** When it asks (asking.ts). */
  confirm?: boolean; imported?: true | "always" }

type Check = (value: unknown, target: string) => boolean;
/** The host reads a field that is null like one that is missing. */
const missing = (v: unknown) => v === undefined || v === null;
const none: Check = missing;
const onOff: Check = (v) => v === "on" || v === "off" || v === "toggle";
const whole = (min: number, max: number): Check => (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
const id = (target: string) => target.length <= 300 && !/\p{Cc}/u.test(target);
const anyOf = (list: string) => (target: string) => list.split(" ").includes(target);

/** What a Home Assistant entity accepts: 1 only being started, 2 on and off, 3 a level as well, 4 only "toggle" (a thermostat on a button
 * from before 0.36: the host says why it has no plain on and off). */
const homeLevels: Record<string, 1 | 2 | 3 | 4> = { script: 1, scene: 1, switch: 2, input_boolean: 2, light: 3, fan: 3, cover: 3, media_player: 3, climate: 4 };
const homeLevel = (entity: string) => {
  const domain = /^([a-z_]{1,40})\.[a-z0-9_]{1,200}$/.exec(entity)?.[1] ?? "";
  return Object.hasOwn(homeLevels, domain) ? homeLevels[domain] : 0;
};
const home: Check = (v, target) => { const level = homeLevel(target); return level === 1 ? v === "on" : level === 4 ? v === "toggle" : onOff(v, target) || (level === 3 && whole(0, 100)(v, target)); };

/** The file types "Datei öffnen" opens: no program, link, web page or Office file made for macros (Step.cs FileTypes). */
export const fileTypes = "txt md log csv json pdf docx xlsx pptx odt ods odp rtf png jpg jpeg webp gif bmp heic mp3 wav flac m4a ogg mp4 mkv mov webm avi".split(" ");

const key = /^(CTRL|STRG|LCTRL|RCTRL|ALT|LALT|RALT|ALTGR|SHIFT|LSHIFT|RSHIFT|WIN|ENTER|ESC|TAB|SPACE|BACKSPACE|UP|DOWN|LEFT|RIGHT|HOME|END|PGUP|PAGEUP|PGDN|PAGEDOWN|INS|INSERT|DEL|DELETE|PRINTSCREEN|PAUSE|SCROLLLOCK|NUM(MULTIPLY|PLUS|MINUS|DECIMAL|DIVIDE|\d)|PLAYPAUSE|NEXTTRACK|PREVTRACK|STOP|VOLUMEUP|VOLUMEDOWN|MUTE|[A-Z0-9]|F0*([1-9]|1\d|2[0-4]))$/i;
/** A key combination the host can press (LauncherService.KeySequence): up to five keys, "CTRL+SHIFT+M". */
export const validKeys = (keys: string) => { const all = keys.split("+").map((k) => k.trim()); return all.length <= 5 && all.every((k) => key.test(k)); };
/** With "//" and a host: a browser would also read "http:example.com", the host does not. */
const webPage = (address: string) => { try { return /^\s*https?:[\\/]{2}[^\\/]/i.test(address) && !!new URL(address); } catch { return false; } };
const typed = (s: string) => s.length <= 500 && !/[\p{Cc}\u2028\u2029\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u.test(s.replace(/[\n\t]/g, ""));

/** Per kind: which targets it takes, and the value for them (by target where that differs). */
const kinds: Record<string, [target: (target: string) => boolean, value: Check | Record<string, Check>]> = {
  app: [() => true, none], script: [() => true, none], folder: [() => true, none], url: [webPage, none],
  package: [(t) => /^[A-Za-z0-9.-]{3,50}_[a-z0-9]{13}![A-Za-z0-9._-]{1,64}$/.test(t), none],
  game: [id, none], audio: [id, none], theme: [(t) => /^[\w:-]{1,64}$/.test(t), none],
  file: [(t) => t.lastIndexOf(":") <= 1 && /\.[^.\\/]+$/.test(t) && fileTypes.includes(t.slice(t.lastIndexOf(".") + 1).toLowerCase()), none],
  focus: [(t) => /^[^\\/:*?"<>|\p{C}]{1,100}$/u.test(t), none],
  tool: [anyOf("taskmgr explorer downloads recyclebin calculator keyboard control"), none],
  settings: [anyOf("sound mixer display nightlight bluetooth wifi network vpn notifications power storage update apps defaultapps startup background colors mouse printers gamemode microphone camera"), none],
  hotkey: [validKeys, none], text: [typed, none],
  // Missing: the screen the person works on; everything that is kept.
  capture: [anyOf("screenshot replay"), (v, target) => v === undefined || (target === "screenshot" ? typeof v === "string" && v.startsWith("screen:") && isCaptureKey(v) : isClipLength(v))],
  media: [anyOf("toggle next previous"), none],
  spotify: [(t) => /^spotify:(playlist|album|artist|track|episode):[A-Za-z0-9]{1,64}$/.test(t), none],
  volume: [anyOf("output up down mute"), { output: whole(0, 100), up: whole(1, 50), down: whole(1, 50), mute: onOff }],
  mic: [anyOf("default"), onOff],
  audiodevice: [id, (v) => missing(v) || text(v, 200)],
  sleeptimer: [anyOf("start toggle stop"), { start: whole(1, 720), toggle: whole(1, 720), stop: none }],
  hdr: [id, onOff], brightness: [id, whole(0, 100)], oled: [id, onOff],
  dnd: [anyOf("deck"), onOff],
  powerplan: [(t) => t === "next" || /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t), none],
  power: [anyOf("lock sleep displayoff hibernate logoff restart shutdown"), none],
  view: [anyOf("standard gaming media discord development standby next"), none],
  timer: [id, whole(1, 1440)], speedtest: [anyOf("start"), none], emberdeck: [anyOf("toggle"), none],
  discord: [anyOf("mute deafen leave join"), { mute: none, deafen: none, leave: none, join: (v) => typeof v === "string" && /^\d{15,21}$/.test(v) }],
  ha: [(t) => homeLevel(t) > 0, home],
  claude: [() => true, (v) => missing(v) || v === "terminal"], codex: [() => true, none],
  wait: [anyOf("time"), (v) => typeof v === "number" && v >= 0.5 && v <= 30],
};
export const stepKinds = Object.keys(kinds);

/** "unknown": a kind this version does not have (kept, never run); "incomplete": something is missing or out of range. */
export function stepProblem(step: unknown): "unknown" | "incomplete" | null {
  if (!step || typeof step !== "object") return "incomplete";
  const s = step as Partial<StepFields> & { steps?: unknown };
  if (typeof s.type !== "string" || !Object.hasOwn(kinds, s.type)) return "unknown";
  if (s.steps !== undefined || !text(s.target, 2000)) return "incomplete";
  const target = s.target!, [takes, value] = kinds[s.type];
  const optional = (v: unknown, max: number) => missing(v) || (typeof v === "string" && v.length <= max);
  const programs = s.type === "app" || s.type === "script", agents = s.type === "claude" || s.type === "codex";
  if ((!missing(s.confirm) && typeof s.confirm !== "boolean") || ((programs || agents) && !optional(s.arguments, 2000))
    || (programs && !optional(s.workingDirectory, 260)) || (agents && !s.arguments?.trim())) return "incomplete";
  return takes(target) && (typeof value === "function" ? value : value[target])(s.value, target) ? null : "incomplete";
}

/** Whether the steps fit together: 1 to 12, all known and complete, at most a minute of pauses, a PC action only at the end. */
export function chainProblem(steps: unknown): "unknown" | "incomplete" | "tooLong" | "powerLast" | null {
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 12) return "incomplete";
  const problems = steps.map(stepProblem);
  if (problems.includes("unknown")) return "unknown";
  if (problems.includes("incomplete")) return "incomplete";
  const list = steps as StepFields[];
  if (list.reduce((sum, s) => sum + (s.type === "wait" ? Number(s.value) : 0), 0) > 60) return "tooLong";
  return list.slice(0, -1).some((s) => s.type === "power") ? "powerLast" : null;
}
