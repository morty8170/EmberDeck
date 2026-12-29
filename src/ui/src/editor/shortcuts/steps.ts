// What a step says and does in the shortcut editor: its name in everyday words, the small line below it, its symbol, the values it
// can have, and how one step or several make a shortcut. Pure over what the PC knows now (`Known`).
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import "../../locales/en-steps";
import type { LucideIcon } from "lucide-react";
import { everyTime, setEveryTime } from "../../actions/asking";
import { entryOf, readyKeys } from "../../actions/catalogue";
import { chainProblem, stepProblem, type StepFields } from "../../actions/stepCheck";
import type { InstalledGame, InstalledProgram } from "../../commands";
import { captureState } from "../../capture/captureTypes";
import { captureWords } from "../../capture/captureWords";
import type { HaControl } from "../../haControls";
import { msg, t } from "../../i18n";
import { unitText } from "../../numberFormat";
import { bareName as bare, fileName, longestName } from "../../pathNames";
import { monitorName } from "../../screens/monitorName";
import { screenName as nameOfScreen } from "../../screens/screenNames";
import { findTheme } from "../../themes";
import type { Profile, Shortcut, ShortcutStep, Snapshot } from "../../types";
import { siteName } from "../custom/things";
import { signIcon, signNameOf } from "../signs";
import { sayKeys } from "./keys";

export interface Known {
  snapshot: Partial<Pick<Snapshot, "audio" | "monitors" | "powerPlan" | "capture">>;
  settings: Pick<Profile["settings"], "audioProfiles" | "themes" | "discordFavorites">;
  programs: readonly InstalledProgram[];
  games: readonly InstalledGame[];
  ha: readonly HaControl[];
}
/** Up to 0.35 a tile could open a Windows page as a kind of its own; that is no step. */
const oldPages: Record<string, { name: string; as?: StepFields }> = { audio: { name: msg("Windows: Ton"), as: { type: "settings", target: "sound" } }, display: { name: msg("Windows: Anzeige"), as: { type: "settings", target: "display" } }, discord: { name: msg("Discord öffnen") } };
/** What a button is called at first, where the catalogue's name says more than a button needs. */
const short: Record<string, string> = {
  "capture:screenshot": msg("Screenshot"), "capture:replay": msg("Letzte Sekunden"), "volume:output": msg("Lautstärke"), "sleeptimer:start": msg("Musik stoppen"), "sleeptimer:toggle": msg("Sleep-Timer"), "sleeptimer:stop": msg("Sleep-Timer aus"),
  hdr: msg("HDR"), brightness: msg("Helligkeit"), oled: msg("OLED-Schutz"), "dnd:deck": msg("Nicht stören"), "speedtest:start": msg("Speedtest"), "emberdeck:toggle": msg("EmberDeck"), timer: msg("Timer"), "wait:time": msg("Pause"),
  "view:standard": msg("Start"), "view:gaming": msg("Gaming"), "view:media": msg("Medien"), "view:discord": msg("Discord Stream"), "view:development": msg("Development"), "view:standby": msg("Standby"), "powerplan:next": msg("Energieplan wechseln"), text: msg("Text eintippen"),
};
/** Ready-made keys by the symbol everybody knows for them. */
const keySigns: Record<string, string> = { "CTRL+C": "copy", "CTRL+V": "paste", "CTRL+X": "cut", "CTRL+Z": "undo", "CTRL+Y": "redo", "CTRL+A": "text", "CTRL+S": "save", "CTRL+F": "search", "CTRL+T": "add", "CTRL+W": "cross", "CTRL+SHIFT+T": "history", "CTRL+TAB": "arrow", F5: "refresh", "ALT+TAB": "swap", "ALT+F4": "cross",
  "WIN+D": "monitor", "WIN+TAB": "grid", "WIN+LEFT": "arrowLeft", "WIN+RIGHT": "arrow", F11: "full" };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const screenName = (known: Known, id: string): string | undefined => { const one = known.snapshot.monitors?.find((m) => m.id === id); return one && monitorName(one.number); };

/** Which screen a screenshot takes; nothing for the one the person works on. */
function shotScreen({ snapshot }: Known, value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const key = value.slice("screen:".length), screen = captureState(snapshot.capture)?.screens.find((one) => (key === "main" ? one.main : one.key === key));
  return screen ? nameOfScreen(screen) : key === "main" ? t("Hauptmonitor") : t("Gerade nicht da");
}
export interface Said { name: string; line?: string; icon: LucideIcon; /** What it names is not there now. */ gone?: boolean }
const percent = (value: unknown) => `${Number(value)}${unitText("%")}`;
const minutes = (value: unknown) => t("{n} Minuten", { n: Number(value) });
/** On, off or the other way round, in words that fit what is switched. */
export function switchWords(step: Pick<StepFields, "type" | "target">): Record<"toggle" | "on" | "off", string> {
  if (step.type === "volume") return { toggle: t("An/aus im Wechsel"), on: t("Stumm"), off: t("Laut") };
  return { toggle: t("An/aus im Wechsel"), on: t("An"), off: t("Aus") };
}
const homeWords = (value: unknown) => (typeof value === "number" ? percent(value) : switchWords({ type: "ha", target: "" })[value as "on"] ?? "");

/** A step in words. The name says what it is, the line what tells it apart. */
export function say(step: StepFields | Pick<Shortcut, "type" | "target" | "value">, known: Known): Said {
  const { type, target = "", value } = step as StepFields, entry = entryOf({ type, target }), icon = entry?.icon ?? signIcon("app")!;
  const usual = short[entry?.id ?? ""] ?? entry?.name, plain = (line?: string): Said => ({ name: usual ? t(usual) : t("Braucht ein neueres EmberDeck."), line, icon });
  /** Named by what the PC knows of its id; else by its kind, and that it is not there now. */
  const by = (name: string | undefined, line?: string): Said => (name ? { name, line, icon } : { ...plain(t("Gerade nicht da")), gone: true });
  if (type === "system") { const page = oldPages[target]; return { name: page ? t(page.name) : t("Windows-Seite"), icon: target === "audio" ? signIcon("volume")! : target === "discord" ? signIcon("chat")! : signIcon("monitor")! }; }
  if (!target.trim()) return { ...plain(t("Noch nichts gewählt")), gone: true };
  switch (type) {
    case "app": return { name: known.programs.find((p) => p.type === "app" && same(p.target, target))?.name ?? bare(target), icon };
    case "package": return by(known.programs.find((p) => p.type === "package" && p.target === target)?.name ?? (known.programs.length ? undefined : target.split("_")[0]!.split(".").at(-1)));
    case "script": return { name: bare(target), line: t("Skript"), icon };
    case "folder": return { name: fileName(target), line: t("Ordner"), icon };
    case "file": return { name: fileName(target), icon };
    case "url": return { name: siteName(target), line: target.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""), icon };
    case "focus": return { name: known.programs.find((p) => p.process && same(p.process, target))?.name ?? target, line: t("Fenster nach vorn holen"), icon };
    case "game": return by(known.games.find((game) => game.id === target)?.title ?? (known.games.length ? undefined : t("Spiel")));
    case "hotkey": { const ready = readyKeys.find(({ keys }) => keys === target.toUpperCase()); return { name: ready ? t(ready.name) : sayKeys(target), line: ready ? sayKeys(target) : undefined, icon: signIcon(keySigns[ready?.keys ?? ""]) ?? icon }; }
    case "text": return plain(target.replace(/\s+/g, " ").trim());
    case "spotify": return plain();
    case "capture": return target === "replay" && typeof value === "number" ? { name: captureWords.clip(value)[0]!, icon } : plain(shotScreen(known, value));
    case "volume": return target === "output" ? plain(percent(value)) : target === "mute" ? plain(switchWords(step as StepFields)[value as "on"]) : plain(percent(value));
    case "mic": return { ...plain(switchWords(step as StepFields)[value as "on"]), name: value === "on" ? t("Mikro an") : value === "off" ? t("Mikro aus") : t("Mikro stumm"), icon: value === "on" ? signIcon("mic")! : signIcon("micOff")! };
    case "audiodevice": return { name: known.snapshot.audio?.devices.find((d) => d.id === target)?.name ?? (typeof value === "string" ? value : t("Audiogerät")), line: t("Audiogerät"), icon };
    case "audio": return by(known.settings.audioProfiles?.find((p) => p.id === target)?.name, t("Audioprofil"));
    case "sleeptimer": return plain(target === "stop" ? undefined : minutes(value));
    case "hdr": case "oled": case "brightness": { const where = target === "all" || target === "auto" ? undefined : screenName(known, target) ?? t("Gerade nicht da"); return plain([type === "brightness" ? percent(value) : switchWords(step as StepFields)[value as "on"], where].filter(Boolean).join(" · ")); }
    case "dnd": return plain(switchWords(step as StepFields)[value as "on"]);
    case "powerplan": return target === "next" ? plain() : by(known.snapshot.powerPlan?.plans.find((plan) => same(plan.id, target))?.name ?? (known.snapshot.powerPlan ? undefined : t("Energiesparplan")), t("Energiesparplan"));
    case "theme": return by(findTheme(known.settings as Profile["settings"], target)?.name, t("Theme"));
    case "timer": return plain(minutes(value));
    case "discord": return target === "join" ? { ...plain(known.settings.discordFavorites?.find((c) => c.id === value)?.name ?? t("Kanal")), icon } : { ...plain(), name: t(usual!).replace(/^Discord: /, "") };
    case "ha": return by(known.ha.find((c) => c.id === target)?.name ?? (known.ha.length ? undefined : target), homeWords(value));
    case "claude": case "codex": return plain((step as StepFields).arguments?.replace(/\s+/g, " ").trim());
    case "wait": return plain(t("{n} s", { n: String(value).replace(".", ",") }));
    default: return plain();
  }
}
/** The name of the symbol a button for this step gets by itself. */
export const signOf = (step: StepFields | Pick<Shortcut, "type" | "target" | "value">, known: Known) => signNameOf(say(step, known).icon) ?? "app";

/* ---------- one step or several ---------- */
export const maxSteps = 12;
const fields = ["type", "target", "value", "arguments", "workingDirectory", "confirm", "imported"] as const;
/** What a shortcut does, step by step. */
export const stepsOf = (shortcut: Shortcut): StepFields[] => (shortcut.steps as StepFields[] | undefined) ?? [Object.fromEntries(fields.flatMap((key) => (shortcut[key] === undefined ? [] : [[key, shortcut[key]]]))) as unknown as StepFields];
/** A tile of an old Windows page becomes the step that opens the same page; null: that one works only on its own. */
export const asStep = (step: StepFields): StepFields | null => (step.type !== "system" ? step : oldPages[step.target]?.as ? { ...step, ...oldPages[step.target]!.as } : null);
/** The shortcut with these steps: one stands in it as before 0.36, several as a list. "Jedes Mal fragen" belongs to the shortcut. */
export function withSteps(shortcut: Shortcut, steps: readonly StepFields[]): Shortcut {
  const every = everyTime(shortcut), { steps: _old, ...rest } = structuredClone(shortcut);
  let next: Shortcut;
  if (steps.length === 1) {
    for (const key of fields) delete rest[key as keyof typeof rest];
    next = { ...rest, ...structuredClone(steps[0]!) } as unknown as Shortcut;
  } else {
    for (const key of ["value", "arguments", "workingDirectory"] as const) delete rest[key];
    if (!shortcut.steps) delete rest.imported;
    next = { ...rest, type: "app", target: "", steps: structuredClone(steps) as ShortcutStep[] };
  }
  setEveryTime(next, every);
  return next;
}

/** What a button of several steps is called by and looks like: its first step, so one more never changes it. */
export const main = (steps: readonly StepFields[]) => steps.find(({ type }) => type !== "wait") ?? steps[0]!;
/** What a button is called by itself. One that names something of this PC leaves a copy for sharing (profileShare.ts). */
export const labelOf = (steps: readonly StepFields[], known: Known) => say(main(steps), known).name.slice(0, longestName);
/** The width of a PNG, as it says itself; 0: it is none. */
function pngWidth(picture: string): number {
  const data = /^data:image\/png;base64,(.{32})/.exec(picture)?.[1];
  try { const head = data ? atob(data) : ""; return head.startsWith("\x89PNG") ? [16, 17, 18, 19].reduce((sum, at) => sum * 256 + head.charCodeAt(at), 0) : 0; } catch { return 0; }
}
/** Its picture is one the person chose. A picture that came by itself has the name of a symbol beside it (`sign`). Before 0.36 nothing
 * had one; then only a program got a picture by itself, the small one of its file (at most 32 px). */
export const ownPicture = (shortcut: Shortcut): boolean => !!shortcut.icon && !shortcut.sign && !(!shortcut.steps && shortcut.type === "app" && pngWidth(shortcut.icon) > 0 && pngWidth(shortcut.icon) <= 32);
/** Name, symbol and picture that came by themselves come anew with what it does; what the person set stays, and so does a button from
 * before 0.36 without a symbol of its own, as long as it does the same. The icon of a program comes a moment later (usePaint.ts). */
export function dressed(next: Shortcut, was: readonly StepFields[], known: Known): Shortcut {
  const starts = (steps: readonly StepFields[]) => { const { type, target } = main(steps); return `${type} ${target}`; };
  const now = stepsOf(next), made = { ...next }, other = starts(was) !== starts(now), mine = ownPicture(withSteps(next, was));
  if (!next.label.trim() || next.label === labelOf(was, known)) made.label = labelOf(now, known);
  if (mine) return made;
  if (next.sign ? next.sign === signOf(main(was), known) : other) made.sign = signOf(main(now), known);
  if (other) delete made.icon;
  return made;
}
/** A new button for this step. */
export const buttonOf = (id: string, step: StepFields, known: Known): Shortcut => dressed({ ...withSteps({ id, label: "", type: "app", target: "" }, [step]), sign: signOf(step, known) }, [step], known);

/** It ends the Windows session: trying it out would do that. */
export const endsSession = ({ type, target }: Pick<StepFields, "type" | "target">) => type === "power" && !["lock", "displayoff"].includes(target);
/** Its step cannot be the last one's neighbour: a PC action only stands at the end (actions/stepCheck.ts). */
export const onlyLast = ({ type }: Pick<StepFields, "type">) => type === "power";
/** The steps with one more; a PC action stays the last one. A text says why it cannot be. */
export function withStep(steps: readonly StepFields[], step: StepFields, known: Known): StepFields[] | string {
  const before = steps.map(asStep);
  if (before.includes(null)) return t("„{name}“ geht nur allein.", { name: say(steps[before.indexOf(null)]!, known).name });
  if (steps.length >= maxSteps) return t("Mehr als {n} Schritte gehen nicht.", { n: maxSteps });
  const list = before as StepFields[], last = list.at(-1);
  if (last && onlyLast(last) && onlyLast(step)) return t("Nach „{name}“ kann nichts mehr kommen.", { name: say(last, known).name });
  const next = last && onlyLast(last) ? [...list.slice(0, -1), step, last] : [...list, step];
  return chainProblem(next) === "tooLong" ? t("Alle Pausen zusammen dürfen höchstens 60 Sekunden dauern.") : next;
}
/** What a tap turns on and off alone is switched on as one of several: nobody wants "Nicht stören" off at the start of the evening. */
export const inRow = (step: StepFields): StepFields => (step.type === "dnd" && step.value === "toggle" ? { ...step, value: "on" } : step);
/** One more step can follow; an old page of Windows without a step of its own only works alone. */
export const canGrow = (steps: readonly StepFields[]) => steps.length < maxSteps && !steps.some((step) => asStep(step) === null);
export const pause = (): StepFields => ({ type: "wait", target: "time", value: 2 });
export const incomplete = (step: StepFields) => step.type !== "system" && stepProblem(step) !== null;
