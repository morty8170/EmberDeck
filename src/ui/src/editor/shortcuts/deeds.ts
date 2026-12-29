// What the shelf of the shortcuts offers: every kind of the catalogue (actions/catalogue.ts) with a target that makes sense on this PC,
// each complete from the first moment, so one tap makes a button that works. Pure data over what the PC knows now.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import "../../locales/en-steps";
import type { LucideIcon } from "lucide-react";
import { catalogue, entryOf, readyKeys, type Entry, type GroupId } from "../../actions/catalogue";
import { stepProblem, type StepFields } from "../../actions/stepCheck";
import type { InstalledProgram } from "../../commands";
import { msg, t } from "../../i18n";
import { available } from "../../themePacks";
import { presetThemes } from "../../themes";
import { findThings } from "../custom/things";
import { sayKeys } from "./keys";
import { say, type Known } from "./steps";

export type DeedArea = "apps" | "open" | "keys" | "capture" | "pc" | "several";
/** What the person has to say first: an address, a text, keys; or a file, a folder that Windows asks for. */
export type Ask = "url" | "text" | "keys" | "playlist" | "claude" | "codex" | "program" | "folder" | "file" | "script";
export interface Deed {
  id: string;
  area: DeedArea;
  /** German; t() where it is shown. */
  board: string;
  name: string;
  words: string;
  /** The search (custom/things.ts, findThings). */
  also?: string;
  meant?: string;
  later?: number;
  icon: LucideIcon;
  line?: string;
  /** Its own picture comes from the PC by this id (a program), or from the game library. */
  program?: string;
  game?: string;
  asks?: Ask;
  /** Several steps, ready to take. */
  steps?: () => StepFields[];
  /** Starts choosing several steps. */
  several?: true;
  /** One that stands on another card already. */
  shortcut?: string;
  /** `input`: what was asked for. */
  make(input?: string): StepFields;
}
/** What is set up here: only that is offered. */
export interface Can { discord: boolean; home: boolean; spotify: boolean; claude: boolean; codex: boolean }

/** What is in the table already but does nothing yet: the shelf offers it once it does. */
export const notYet: ReadonlySet<string> = new Set(["capture:replay"]);
const works = ({ type, target }: Pick<StepFields, "type" | "target">) => !notYet.has(`${type}:${target}`);

const boards = {
  open: msg("Gerade offen"), games: msg("Spiele"), apps: msg("Alle Apps"), others: msg("Von deinen anderen Karten"), places: msg("Webseiten, Ordner und Dateien"), tools: msg("Windows-Werkzeuge"), windows: msg("Windows-Einstellungen"), front: msg("Fenster nach vorn holen"),
  own: msg("Selbst festlegen"), ready: msg("Fertige Tasten"), capture: msg("Aufnahme"), sound: msg("Musik und Ton"), screen: msg("Bildschirm"), pc: msg("PC"), deck: msg("EmberDeck"), discord: msg("Discord"), home: msg("Zuhause"), ai: msg("KI"), wait: msg("Zwischen Schritten"), several: msg("Fertige Abläufe"),
} as const;
const boardOf: Partial<Record<GroupId, keyof typeof boards>> = { sound: "sound", screen: "screen", pc: "pc", deck: "deck", discord: "discord", home: "home", ai: "ai", capture: "capture", wait: "wait" };
/** What people say when they mean exactly this, though something else has the word in its name. */
const meant: Record<string, string> = { "media:toggle": "musik music pause", "power:sleep": "standby" };
/** The value a new button starts with. */
const first: Record<string, StepFields["value"]> = { "volume:output": 30, "volume:up": 5, "volume:down": 5, "volume:mute": "toggle", "mic:default": "toggle", "sleeptimer:start": 30, "sleeptimer:toggle": 30, "dnd:deck": "toggle", "wait:time": 2 };
const words = (kind: string, target?: string) => { const all = catalogue.filter((e) => e.kind === kind && (!target || e.target === target)); return all.map((e) => `${t(e.name)} ${e.words}`).join(" "); };

export function deedsOf(known: Known, can: Can, others: readonly { id: string; label: string }[] = []): Deed[] {
  const made: Deed[] = [], row = (kind: string, target?: string) => catalogue.find((e) => e.kind === kind && e.target === target)!;
  const put = (id: string, area: DeedArea, board: keyof typeof boards, step: StepFields, over: Partial<Deed> = {}) => { const said = say(step, known), entry = entryOf(step); made.push({ id, area, board: boards[board], name: said.name, line: said.line, also: entry && `${entry.name} ${t(entry.name)}`, icon: said.icon, words: words(step.type), make: () => structuredClone(step), ...over }); };
  const asks = (id: string, area: DeedArea, board: keyof typeof boards, entry: Entry, ask: Ask, make: (input: string) => StepFields) => made.push({ id, area, board: boards[board], name: t(entry.name), words: entry.words, icon: entry.icon, asks: ask, make: (input = "") => make(input) });

  /* ---------- apps and games ---------- */
  const programOf = (p: InstalledProgram): StepFields => ({ type: p.type, target: p.target, ...(p.arguments ? { arguments: p.arguments } : {}), ...(p.workingDirectory ? { workingDirectory: p.workingDirectory } : {}) });
  const twice = new Set(known.programs.map(({ name }) => name).filter((name, i, all) => all.indexOf(name) !== i));
  for (const p of known.programs) put(`program:${p.id}`, "apps", p.open ? "open" : "apps", programOf(p), { name: p.name, line: twice.has(p.name) ? (p.arguments || p.target.split(/[\\/]/).slice(-2, -1)[0]) || undefined : undefined, program: p.id, words: `${words(p.type)} ${p.process ?? ""}` });
  for (const { id, title } of known.games) put(`game:${id}`, "apps", "games", { type: "game", target: id }, { name: title, line: undefined, game: id });
  asks("pick:program", "apps", "apps", { ...row("app"), name: msg("Nicht dabei? Datei wählen") }, "program", (target) => ({ type: "app", target }));
  for (const { id, label } of others) made.push({ id: `shortcut:${id}`, area: "apps", board: boards.others, name: label, words: "shortcut knopf button", icon: row("app").icon, shortcut: id, make: () => ({ type: "app", target: "" }) });

  /* ---------- pages, folders, files, Windows ---------- */
  asks("pick:url", "open", "places", row("url"), "url", (target) => ({ type: "url", target }));
  asks("pick:folder", "open", "places", row("folder"), "folder", (target) => ({ type: "folder", target }));
  asks("pick:file", "open", "places", row("file"), "file", (target) => ({ type: "file", target }));
  asks("pick:script", "open", "places", row("script"), "script", (target) => ({ type: "script", target }));
  for (const e of catalogue) if (e.kind === "tool" || e.kind === "settings") made.push({ id: e.id, area: "open", board: e.kind === "tool" ? boards.tools : boards.windows, name: t(e.name).replace(/^Windows: /, ""), also: e.name, words: `windows ${e.words}`, ...(e.kind === "settings" ? { later: .5 } : {}), icon: e.icon, make: () => ({ type: e.kind, target: e.target! }) });
  for (const p of known.programs) if (p.open && p.process) put(`focus:${p.id}`, "open", "front", { type: "focus", target: p.process }, { name: p.name, line: undefined, program: p.id });

  /* ---------- keys ---------- */
  asks("pick:keys", "keys", "own", { ...row("hotkey"), name: msg("Eigene Tasten"), words: `eigene tastenkombination kombination drücken aufnehmen own ${row("hotkey").words}` }, "keys", (target) => ({ type: "hotkey", target }));
  asks("pick:text", "keys", "own", row("text"), "text", (target) => ({ type: "text", target }));
  for (const { name, keys } of readyKeys) made.push({ id: `keys:${keys}`, area: "keys", board: boards.ready, name: t(name), line: sayKeys(keys), words: `${row("hotkey").words} ${keys.toLowerCase().replaceAll("+", " ")}`, icon: say({ type: "hotkey", target: keys }, known).icon, make: () => ({ type: "hotkey", target: keys }) });

  /* ---------- everything the PC and EmberDeck do ---------- */
  for (const e of catalogue) {
    const board = boardOf[e.group];
    if (!board || !e.target || (e.group === "discord" && (!can.discord || e.target === "join"))) continue;
    put(e.id, e.group === "capture" ? "capture" : "pc", board, { type: e.kind, target: e.target, ...(first[e.id] === undefined ? {} : { value: first[e.id] }) }, { words: e.words, meant: meant[e.id], ...(["switch"].includes(e.value) ? { line: undefined } : {}), ...(e.group === "discord" ? { line: t("Discord"), later: 1.1 } : {}) });
  }
  for (const p of known.settings.audioProfiles ?? []) put(`audio:${p.id}`, "pc", "sound", { type: "audio", target: p.id });
  for (const d of known.snapshot.audio?.devices ?? []) if (d.flow === "Render") put(`device:${d.id}`, "pc", "sound", { type: "audiodevice", target: d.id, value: d.name.slice(0, 200) });
  if (can.spotify) asks("pick:playlist", "pc", "sound", row("spotify"), "playlist", (target) => ({ type: "spotify", target }));
  put("hdr", "pc", "screen", { type: "hdr", target: "all", value: "toggle" }, { line: undefined });
  put("brightness", "pc", "screen", { type: "brightness", target: "all", value: 60 });
  put("oled", "pc", "screen", { type: "oled", target: "auto", value: "toggle" }, { line: undefined });
  for (const plan of known.snapshot.powerPlan?.plans ?? []) put(`plan:${plan.id}`, "pc", "pc", { type: "powerplan", target: plan.id });
  put("timer", "pc", "deck", { type: "timer", target: "auto", value: 10 });
  for (const theme of [...presetThemes.filter(({ values }) => available(values)), ...known.settings.themes ?? []]) put(`theme:${theme.id}`, "pc", "deck", { type: "theme", target: theme.id });
  if (can.discord) for (const c of known.settings.discordFavorites ?? []) put(`channel:${c.id}`, "pc", "discord", { type: "discord", target: "join", value: c.id }, { name: c.name, line: t("Kanal beitreten"), words: row("discord", "join").words });
  // Not a thermostat: it takes a temperature, no on and off.
  if (can.home) for (const c of known.ha) if (!c.id.startsWith("climate.")) put(`ha:${c.id}`, "pc", "home", { type: "ha", target: c.id, value: /^(script|scene)\./.test(c.id) ? "on" : "toggle" }, { line: undefined, words: `${words("ha")} ${c.domain}` });
  if (can.claude) asks("pick:claude", "pc", "ai", row("claude"), "claude", (input) => task("claude", input));
  if (can.codex) asks("pick:codex", "pc", "ai", row("codex"), "codex", (input) => task("codex", input));

  /* ---------- several in a row ---------- */
  made.push({ id: "several", area: "several", board: boards.several, name: t("Selbst zusammenstellen"), words: "mehreres mehrere schritte nacheinander ablauf makro chain several steps macro", icon: row("tool", "taskmgr").icon, several: true, make: () => ({ type: "app", target: "" }) });
  const chain = (id: string, name: string, more: string, icon: LucideIcon, steps: StepFields[]) => made.push({ id: `chain:${id}`, area: "several", board: boards.several, name, line: t("{n} Schritte", { n: steps.length }), words: more, icon, steps: () => structuredClone(steps), make: () => structuredClone(steps[0]!) });
  chain("play", t("Loszocken"), "spielen gaming spiel abend play", row("view", "gaming").icon, [{ type: "dnd", target: "deck", value: "on" }, { type: "volume", target: "output", value: 40 }, { type: "view", target: "gaming" }]);
  chain("talk", t("Besprechung"), "anruf meeting ruhe call", row("dnd", "deck").icon, [{ type: "dnd", target: "deck", value: "on" }, { type: "mic", target: "default", value: "off" }, { type: "volume", target: "output", value: 20 }]);
  chain("night", t("Gute Nacht"), "schlafen abend einschlafen sleep night", row("sleeptimer", "toggle").icon, [{ type: "dnd", target: "deck", value: "on" }, { type: "sleeptimer", target: "start", value: 30 }, { type: "view", target: "standby" }]);

  return made.filter((deed) => deed.asks || deed.several || deed.shortcut || deed.steps ? true : works(deed.make()) && stepProblem(deed.make()) === null);
}
/** "folder\ntask": what an AI agent gets to do, and where. */
const task = (type: "claude" | "codex", input: string): StepFields => { const [target = "", ...rest] = input.split("\n"); return { type, target, arguments: rest.join("\n"), ...(type === "claude" ? { value: "terminal" } : {}) }; };

export const deedBoards = (deeds: readonly Deed[], area: DeedArea) => Object.values(boards).flatMap((title) => { const own = deeds.filter((deed) => deed.area === area && deed.board === title); return own.length ? [{ id: title, title: t(title), things: own }] : []; });
export const appsBoard = boards.apps;
/** The search over everything; each thing once, the open window of a program after the program itself. */
export const findDeeds = (deeds: readonly Deed[], query: string) => findThings(deeds, query);
/** A link to a song, album or playlist, as the app or a browser copies it, as the address a step takes. Null: none. */
export function playlistOf(typed: string): string | null {
  const found = /(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(playlist|album|artist|track|episode)[/:]([A-Za-z0-9]{1,64})/.exec(typed.trim());
  return found && `spotify:${found[1]}:${found[2]}`;
}
