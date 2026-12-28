// Widget builder: blocks (text, value, ring, bar, graph, image, button, switch) bound to live data and actions.
// Pure logic only (no React), so the profile validation and the tests can use it.
import { markForeignAction, ownWork, type Own } from "./actions/asking";
import { hotkeyActions, isHotkeyAction, type HotkeyAction } from "./hotkeys";
import { isPowerAction, powerTitles, type PowerAction } from "./power";
import { microphones } from "./mixer";
import type { Notification, Snapshot } from "./types";
import { labels, locale, msg, t } from "./i18n";
import { en } from "./locales/en";
import { newId } from "./ids";
import { nameLike, needsNewer } from "./newer";

export const blockTypes = ["text", "value", "ring", "bar", "graph", "image", "button", "toggle"] as const;
export type BlockType = (typeof blockTypes)[number];
export const blockLabels: Record<BlockType, string> = labels({ text: msg("Text"), value: msg("Wert"), ring: msg("Ring"), bar: msg("Balken"), graph: msg("Verlauf"), image: msg("Bild"), button: msg("Knopf"), toggle: msg("Schalter") });

export type DataSource =
  | { kind: "sensor"; id: string }
  | { kind: "media"; field: "title" | "artist" | "album" | "progress" | "playing" }
  | { kind: "ha"; entity: string }
  | { kind: "network"; field: "down" | "up" | "ping" }
  | { kind: "time"; field: "time" | "date" | "weekday" | "seconds" }
  | { kind: "discord"; field: "channel" | "members" | "speaking" | "muted" }
  | { kind: "audio"; field: "volume" | "micMuted" }
  | { kind: "game"; field: "title" | "fps" | "low1" }
  | { kind: "deck"; field: "unread" | "pending" | "dnd" }
  | { kind: "system"; field: SystemField }
  | { kind: "formula"; expr: string; vars: Record<string, DataSource> };
/** What each source reads: its fields, or null for one that names what it reads itself. */
export const sourceNames: Record<DataSource["kind"], readonly string[] | null> = {
  sensor: null, ha: null, formula: null,
  media: ["title", "artist", "album", "progress", "playing"],
  network: ["down", "up", "ping"],
  time: ["time", "date", "weekday", "seconds"],
  discord: ["channel", "members", "speaking", "muted"],
  audio: ["volume", "micMuted"],
  game: ["title", "fps", "low1"],
  deck: ["unread", "pending", "dnd"],
  system: ["storageUsed", "storageFree", "battery", "powerPlan", "sleepLeft"],
};
/** The marks say when it asks, as on a shortcut: with "Jedes Mal fragen" every time, from a file once (actions/asking.ts). */
export type Action = { confirm?: boolean; imported?: true | "always" } & (
  | { kind: "deck"; action: HotkeyAction }
  | { kind: "shortcut"; id: string }
  | { kind: "ha"; entity: string }
  | { kind: "url"; url: string }
  | { kind: "power"; action: PowerAction }
  // A saved audio profile (settings.audioProfiles) by its id.
  | { kind: "audio"; profile: string });
/** System values of the newer readers: system drive used % / free GB, the lowest wireless battery %, the active power
 * plan and the minutes left on the sleep timer. */
export type SystemField = "storageUsed" | "storageFree" | "battery" | "powerPlan" | "sleepLeft";
/** Host readers a built widget needs while it is shown (drives, batteries, power plans and network values are only
 * read on demand; sensors follow every update and Discord's voice state is checked only while something shows them). */
export function demandsOf(custom: CustomWidget): ("storage" | "batteries" | "power" | "network" | "sensors" | "discord")[] {
  const fields = new Set<string>();
  const visit = (source: DataSource | undefined): void => {
    if (!source) return;
    if (source.kind === "system") fields.add(source.field);
    if (source.kind === "network") fields.add("network");
    if (source.kind === "sensor") fields.add("sensors");
    if (source.kind === "discord") fields.add("discord");
    if (source.kind === "formula") Object.values(source.vars ?? {}).forEach(visit);
  };
  custom.blocks.forEach((b) => visit(b.source));
  return [...(fields.has("storageUsed") || fields.has("storageFree") ? ["storage" as const] : []), ...(fields.has("battery") ? ["batteries" as const] : []), ...(fields.has("powerPlan") ? ["power" as const] : []), ...(fields.has("network") ? ["network" as const] : []),
    ...(fields.has("sensors") ? ["sensors" as const] : []), ...(fields.has("discord") ? ["discord" as const] : [])];
}
export const ruleOps: readonly string[] = [">", "<", "=", "!="];
export interface Rule { op: ">" | "<" | "=" | "!="; value: string; color?: string; hide?: boolean }
export interface Block {
  id: string;
  type: BlockType;
  label?: string;
  /** Text block: template; {wert} is replaced by the source value. */
  text?: string;
  source?: DataSource;
  unit?: string;
  decimals?: number;
  min?: number;
  max?: number;
  size?: "s" | "m" | "l";
  color?: string;
  image?: string;
  /** A button's line symbol by its name (editor/signs.ts); without one it looks as before. */
  sign?: string;
  /** A state is said in its word ("On", "Muted", who speaks) instead of 1 and 0. The shelf of the editor sets it (editor/custom/things.ts). */
  word?: boolean;
  action?: Action;
  longAction?: Action;
  rules?: Rule[];
}
export interface CustomWidget { layout: "row" | "column" | "grid"; columns?: number; blocks: Block[] }
/** True when a block shows the ping, also inside a formula: only then does the host send latency checks. */
export function usesPing(custom: CustomWidget) {
  const ping = (source: DataSource | undefined): boolean => !!source && (source.kind === "network" ? source.field === "ping"
    : source.kind === "formula" ? Object.values(source.vars ?? {}).some(ping) : false);
  return custom.blocks.some((b) => ping(b.source));
}
export interface WidgetTemplate { id: string; name: string; custom: CustomWidget }
/** Starting point of a new built widget: CPU ring with a warning colour, ping and a mute button. */
export const sampleCustom = (): CustomWidget => ({ layout: "row", blocks: [
  { id: newId(), type: "ring", label: "CPU", source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100, rules: [{ op: ">", value: "80", color: "#ff9b8f" }] },
  { id: newId(), type: "value", label: "Ping", source: { kind: "network", field: "ping" }, unit: "ms" },
  { id: newId(), type: "button", label: t("Mikro stumm"), action: { kind: "deck", action: "micMute" } },
] });

/* ---------- reading data ---------- */
/** `textual`: a name or title ("1999", "007"), shown as it is; its number only serves the rules. `words`: every spelling
 * of a state ("läuft" and "playing"), so a text rule keeps working after a language change. */
/** `wide`: the longer word of a state that knows two, so nothing jumps when it changes. */
export type Reading = { value: number | null; text: string | null; textual?: boolean; words?: string[]; wide?: string };
export type Context = { snapshot: Snapshot; notifications: Notification[]; pending: number; dnd: boolean; now: Date };
const num = (value: number | null | undefined): Reading => ({ value: value ?? null, text: value == null ? null : String(value) });
/** Plain decimal numbers only: "0x10" or "1e3" stay text. */
const txt = (text: string | null | undefined, textual = false): Reading => {
  const n = text != null && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text.trim()) ? Number(text.trim()) : null;
  return { value: n, text: text ?? null, ...(textual ? { textual } : {}) };
};
/** A state word in the interface language, with both spellings for the rules. */
const word = (de: string) => ({ text: t(de), words: [de, en[de] ?? de] });
/** What Home Assistant reports for a device it cannot reach or whose state it does not know. */
const missing: Record<string, string> = { unavailable: msg("Nicht erreichbar"), unknown: msg("Unbekannt") };
/** A 1/0 state with its word. */
const state = (on: boolean, yes: string, no: string): Reading => ({ value: on ? 1 : 0, ...word(on ? yes : no), wide: t(yes).length > t(no).length ? t(yes) : t(no) });
export function readSource(source: DataSource | undefined, ctx: Context, depth = 0): Reading {
  if (!source) return { value: null, text: null };
  const s = ctx.snapshot;
  switch (source.kind) {
    case "sensor": return num(s.sensors.find((x) => x.id === source.id)?.value);
    case "media": {
      const m = s.media;
      if (!m?.available) return { value: null, text: null };
      if (source.field === "progress") return num(m.duration ? Math.round((m.position ?? 0) / m.duration * 100) : null);
      if (source.field === "playing") return state(!!m.playing, msg("läuft"), msg("pausiert"));
      return txt(m[source.field] ?? null, true);
    }
    case "ha": {
      // Only while Home Assistant is connected: after disconnecting or a lasting failure the old states are not current.
      if (s.haStatus !== "Verbunden") return { value: null, text: null };
      const e = s.haControls?.find((x) => x.id === source.entity);
      if (!e) return { value: null, text: null };
      // Both spellings and Home Assistant's own word keep rules on them working.
      if (Object.hasOwn(missing, e.state)) { const says = word(missing[e.state]); return { value: null, ...says, words: [e.state, ...says.words] }; }
      return { ...txt(e.state), value: e.state === "on" ? 1 : e.state === "off" ? 0 : txt(e.state).value };
    }
    case "network": {
      const n = s.network;
      if (!n?.connected) return { value: null, text: null };
      const mbit = (b: number | null | undefined) => b == null ? null : Math.round(b * 8 / 10_000) / 100;
      return num(source.field === "ping" ? n.pingInternet : mbit(source.field === "down" ? n.downBytes : n.upBytes));
    }
    case "time": {
      const d = ctx.now;
      if (source.field === "seconds") return num(d.getSeconds());
      const text = source.field === "time" ? d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })
        : source.field === "date" ? d.toLocaleDateString(locale(), { day: "numeric", month: "long" }) : d.toLocaleDateString(locale(), { weekday: "long" });
      return { value: null, text };
    }
    case "discord": {
      const v = s.discord?.voice;
      if (source.field === "channel") return txt(v?.name ?? null, true);
      if (source.field === "members") return num(v ? v.voice_states?.length ?? 0 : null);
      if (source.field === "muted") return state(!!s.discord?.audio?.mute, msg("stumm"), msg("an"));
      const names = (s.discordSpeaking ?? []).map((id) => v?.voice_states?.find((m) => m.user.id === id)).filter(Boolean).map((m) => m!.nick || m!.user.global_name || m!.user.username);
      return names.length ? { value: names.length, text: names.join(", ") } : { value: 0, ...word(msg("niemand")) };
    }
    case "audio": {
      const out = s.audio?.devices.find((d) => d.active && d.flow === "Render"), mics = microphones(s.audio?.devices), mic = mics.devices.length > 0;
      return source.field === "volume" ? num(out ? Math.round(out.volume * 100) : null) : mic ? state(mics.muted, msg("stumm"), msg("an")) : { value: null, text: null };
    }
    case "game": return source.field === "title" ? txt(s.game?.title ?? null, true) : num(source.field === "fps" ? s.fps?.value : s.fps?.low1 ?? null);
    case "deck": return source.field === "unread" ? num(ctx.notifications.filter((n) => !n.read).length) : source.field === "pending" ? num(ctx.pending) : state(ctx.dnd, msg("an"), msg("aus"));
    case "system": {
      if (source.field === "storageUsed" || source.field === "storageFree") {
        const drive = s.storage?.drives.find((d) => d.ready && d.letter === "C:") ?? s.storage?.drives.find((d) => d.ready);
        if (!drive || drive.total <= 0) return { value: null, text: null };
        return num(source.field === "storageUsed" ? Math.round((drive.total - drive.free) / drive.total * 100) : Math.round(drive.free / 1e8) / 10);
      }
      if (source.field === "battery") {
        const levels = (s.batteries?.devices ?? []).filter((d) => d.connected && d.level != null && d.type !== "pc").map((d) => d.level as number);
        return num(levels.length ? Math.min(...levels) : null);
      }
      if (source.field === "powerPlan") return txt(s.powerPlan?.plans.find((p) => p.id === s.powerPlan?.active)?.name ?? null, true);
      const sleep = s.sleepTimer;
      return num(sleep?.active ? Math.ceil((sleep.paused || !sleep.endsAt ? sleep.left : Math.max(0, (sleep.endsAt - ctx.now.getTime()) / 1000)) / 60) : null);
    }
    case "formula": {
      if (depth > 2) return { value: null, text: null };
      const vars: Record<string, number | null> = {};
      for (const [name, src] of Object.entries(source.vars)) vars[name] = readSource(src, ctx, depth + 1).value;
      return num(evaluate(source.expr, vars));
    }
    // A source of a later version (its block is not drawn, drawnCustom).
    default: return { value: null, text: null };
  }
}

/* ---------- values of a later version (newer.ts) ---------- */
/** A source this version cannot read, also inside a formula. */
export const newerSource = (s: DataSource | undefined): boolean => !!s && (s.kind === "formula" ? Object.values(s.vars ?? {}).some(newerSource)
  : !Object.hasOwn(sourceNames, s.kind) || ("field" in s && sourceNames[s.kind]?.includes(s.field) === false));
/** An action this version does not know: it never runs, wherever it stands. */
export const newerAction = (a: Action | undefined): boolean => !!a && (a.kind === "deck" ? !isHotkeyAction(a.action)
  : a.kind === "power" ? !isPowerAction(a.action) : !["shortcut", "ha", "url", "audio"].includes(a.kind));
/** A block with anything in it this version does not know. */
export const newerBlock = (b: Block): boolean => !blockTypes.includes(b.type) || newerSource(b.source) || newerAction(b.action) || newerAction(b.longAction)
  || !!b.rules?.some((r) => !ruleOps.includes(r.op));
/** What a block is called by its type. */
export const blockTypeName = (type: BlockType) => blockTypes.includes(type) ? blockLabels[type] : t(needsNewer);
/** `newer`: stands for one this version does not know. */
export type DrawnBlock = Block & { newer?: true };
/** The widget as this version draws it: a block it does not know is a quiet text that says so, without data or action; an unknown
 * arrangement or size is the usual one. The widget itself stays as it is. */
export function drawnCustom(custom: CustomWidget): CustomWidget & { blocks: DrawnBlock[] } {
  return { ...custom, layout: ["row", "column", "grid"].includes(custom.layout) ? custom.layout : "row", blocks: custom.blocks.map((b) => {
    const size = b.size && ["s", "m", "l"].includes(b.size) ? b.size : undefined;
    return newerBlock(b) ? { id: b.id, type: "text", label: b.label, size, color: "var(--muted)", text: t(needsNewer), newer: true } : size === b.size ? b : { ...b, size };
  }) };
}

/* ---------- formulas: + - * / ( ), numbers and variable names; no code is executed ---------- */
export function evaluate(expr: string, vars: Record<string, number | null>): number | null {
  const tokens = expr.match(/\d+(?:[.,]\d+)?|[A-Za-z_]\w*|[-+*/()]/g);
  if (!tokens || tokens.join("").length !== expr.replace(/\s+/g, "").length) return null;
  let i = 0;
  const peek = () => tokens[i];
  const factor = (): number | null => {
    const t = tokens[i++];
    if (t === undefined) return null;
    if (t === "-") { const v = factor(); return v == null ? null : -v; }
    if (t === "(") { const v = sum(); if (tokens[i++] !== ")") return null; return v; }
    if (/^\d/.test(t)) return Number(t.replace(",", "."));
    if (/^[A-Za-z_]/.test(t)) return Object.hasOwn(vars, t) ? vars[t] : null;
    return null;
  };
  const product = (): number | null => {
    let v = factor();
    while (peek() === "*" || peek() === "/") {
      const op = tokens[i++], r = factor();
      if (v == null || r == null) return null;
      v = op === "*" ? v * r : r === 0 ? null : v / r;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = product();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[i++], r = product();
      if (v == null || r == null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const result = sum();
  return i === tokens.length && result != null && Number.isFinite(result) ? result : null;
}

/* ---------- rules: colour or hide a block depending on its value ---------- */
export function applyRules(rules: Rule[] | undefined, reading: Reading): { color?: string; hide: boolean } {
  let color: string | undefined, hide = false;
  for (const rule of rules ?? []) {
    const target = Number(rule.value.replace(",", "."));
    const numeric = reading.value != null && Number.isFinite(target);
    // A state word matches in either language ("= läuft" after switching to English).
    const same = reading.text === rule.value || !!reading.words?.some((w) => w.toLowerCase() === rule.value.trim().toLowerCase());
    const hit = rule.op === "=" ? (numeric ? reading.value === target : same)
      : rule.op === "!=" ? (numeric ? reading.value !== target : !same)
      : numeric && (rule.op === ">" ? reading.value! > target : reading.value! < target);
    if (hit) { if (rule.color) color = rule.color; if (rule.hide) hide = true; }
  }
  return { color, hide };
}
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
/** `wide`: at its widest, for the arrangement. */
export function formatReading(block: Pick<Block, "decimals" | "unit" | "word">, r: Reading, wide = false) {
  if (block.word && r.text != null) return r.words ? capital((wide && r.wide) || r.text) : r.text;
  if (r.textual && r.text != null) return r.text;
  if (r.value != null) return r.value.toLocaleString(locale(), { minimumFractionDigits: block.decimals ?? 0, maximumFractionDigits: block.decimals ?? 0 });
  return r.text ?? "—";
}

/* ---------- validation ---------- */
const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const color = (v: unknown) => v === undefined || (typeof v === "string" && /^#[\da-f]{6}$/i.test(v));
function validSource(s: unknown, depth = 0): boolean {
  const x = s as Record<string, unknown>;
  if (!x || typeof x !== "object") return false;
  switch (x.kind) {
    case "sensor": return str(x.id, 300);
    case "ha": return str(x.entity, 200);
    case "formula": return depth < 2 && str(x.expr, 200) && !!x.vars && typeof x.vars === "object" && Object.keys(x.vars as object).length <= 6
      && Object.entries(x.vars as object).every(([k, v]) => /^[A-Za-z_]\w{0,19}$/.test(k) && validSource(v, depth + 1));
    // Kinds and fields of a later version pass by their shape (newerSource).
    default: return nameLike(x.kind) && (!Object.hasOwn(sourceNames, x.kind) || nameLike(x.field));
  }
}
export function validAction(a: unknown): boolean {
  const x = a as Record<string, unknown>;
  // `imported` may hold anything: a damaged mark still counts as one (actions/asking.ts) and costs nothing.
  if (!x || typeof x !== "object" || (x.confirm !== undefined && typeof x.confirm !== "boolean")) return false;
  switch (x.kind) {
    case "deck":
    case "power": return nameLike(x.action);
    case "shortcut": return str(x.id, 100);
    case "ha": return str(x.entity, 200);
    case "url": return typeof x.url === "string" && x.url.length <= 2000 && /^https?:\/\//i.test(x.url);
    case "audio": return typeof x.profile === "string" && x.profile.length > 0 && x.profile.length <= 64;
    // A kind of a later version (newerAction): kept, never run.
    default: return nameLike(x.kind);
  }
}
function validBlock(b: unknown): boolean {
  const x = b as Block;
  return !!x && typeof x === "object" && str(x.id, 64) && nameLike(x.type)
    && (x.label === undefined || str(x.label, 60)) && (x.text === undefined || str(x.text, 200)) && (x.unit === undefined || str(x.unit, 12))
    && (x.decimals === undefined || (Number.isInteger(x.decimals) && x.decimals >= 0 && x.decimals <= 3))
    && (x.min === undefined || Number.isFinite(x.min)) && (x.max === undefined || Number.isFinite(x.max))
    && (x.size === undefined || nameLike(x.size)) && color(x.color)
    && (x.sign === undefined || nameLike(x.sign)) && (x.word === undefined || typeof x.word === "boolean")
    && (x.image === undefined || (str(x.image, 400_000) && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x.image)))
    && (x.source === undefined || validSource(x.source)) && (x.action === undefined || validAction(x.action)) && (x.longAction === undefined || validAction(x.longAction))
    && (x.rules === undefined || (Array.isArray(x.rules) && x.rules.length <= 6 && x.rules.every((r) => r && str(r.op, 12) && !!r.op && str(r.value, 60) && color(r.color) && (r.hide === undefined || typeof r.hide === "boolean"))));
}
export function validCustom(c: unknown): c is CustomWidget {
  const x = c as CustomWidget;
  return !!x && typeof x === "object" && nameLike(x.layout) && (x.columns === undefined || (Number.isInteger(x.columns) && x.columns >= 1 && x.columns <= 6))
    && Array.isArray(x.blocks) && x.blocks.length >= 1 && x.blocks.length <= 12 && x.blocks.every(validBlock);
}
/** Everything with a kind in a further field of a later version, at any depth: which of them are actions is not known here. */
function markInside(value: unknown): void {
  if (!value || typeof value !== "object") return;
  if (nameLike((value as { kind?: unknown }).kind)) Object.assign(value, { confirm: true, imported: true });
  Object.values(value).forEach(markInside);
}
/** Taking over an action of a file, which may come from someone else, labels included: every kind gets the marks and asks before its
 * first run, unless the person has the same already (`own`, actions/asking.ts). Choosing the action again in the builder drops them.
 * One of a later version, or inside a field only that version knows, is marked as well, so that version asks. */
export function markImportedAction(a: Action | undefined, own: Own): void {
  if (!a) return;
  Object.values(a).forEach(markInside);
  markForeignAction(a, own);
}
/** A source has a kind, too, but runs nothing: only what else stands in it is marked. */
function markInSource(s: DataSource | undefined): void {
  for (const [key, value] of Object.entries(s ?? {})) if (s!.kind === "formula" && key === "vars") Object.values(value as object).forEach(markInSource); else markInside(value);
}
/** The same for a whole widget. Without `own` nothing in it counts as the person's. */
export function markImportedCustom({ blocks, ...more }: CustomWidget, own: Own = ownWork([])): void {
  markInside(more);
  for (const { source, action, longAction, ...rest } of blocks) {
    markInSource(source); markImportedAction(action, own); markImportedAction(longAction, own);
    markInside(Object.values(rest));
  }
}
export const validTemplate = (t: unknown): t is WidgetTemplate => {
  const x = t as WidgetTemplate;
  return !!x && typeof x === "object" && str(x.id, 64) && typeof x.name === "string" && x.name.length > 0 && x.name.length <= 60 && validCustom(x.custom);
};
export const actionLabel = (a: Action | undefined, shortcuts: { id: string; label: string }[], audioProfiles: { id: string; name: string }[] = []) => !a ? t("Keine") : newerAction(a) ? t(needsNewer)
  : a.kind === "deck" ? hotkeyActions[a.action] : a.kind === "shortcut" ? t("Shortcut: {label}", { label: shortcuts.find((s) => s.id === a.id)?.label ?? t("fehlt") })
  : a.kind === "audio" ? t("Audioprofil: {name}", { name: audioProfiles.find((p) => p.id === a.profile)?.name ?? t("fehlt") })
  : a.kind === "ha" ? t("Home Assistant: {entity}", { entity: a.entity }) : a.kind === "url" ? t("Webseite: {url}", { url: a.url })
  : t("PC-Aktion: {name}", { name: powerTitles[a.action] ?? a.action });
/** Sources that only report 1 or 0 (playing, muted, do not disturb): rules offer on/off instead of a free value. */
export const isOnOffSource = (s: DataSource | undefined) => !!s && ((s.kind === "media" && s.field === "playing") || (s.kind === "audio" && s.field === "micMuted")
  || (s.kind === "discord" && s.field === "muted") || (s.kind === "deck" && s.field === "dnd"));
