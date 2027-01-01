// Data shapes, limits and validation of the newer widgets (notes, checklists, picture frame, drives, batteries,
// power plans, news, markets, GitHub, Steam friends) and the pure helpers they share. No React here, so the profile
// validation and the tests can use it.
import { localWritesAllowed } from "./localWrites";
import type { WidgetConfig, WidgetKind } from "./types";
import { validCaptureKeys } from "./capture/captureGrammar";
import { classicClockFaces, clockHandStyles, validClockFields, validTimeZone } from "./clock/clockConfig";

/* ---------------- shapes ---------------- */
// The clock's faces and its time zone check live with the clock designs (clock/clockConfig.ts).
export { clockFaces, validTimeZone, type ClockFace } from "./clock/clockConfig";
/** What a GitHub card shows unless chosen otherwise. */
export const defaultGithubParts: NonNullable<WidgetConfig["githubShow"]> = ["stars", "downloads", "release", "issues", "pulls", "actions"];
export interface Note { id: string; title: string; text: string; updated?: number }
export interface ChecklistItem { id: string; text: string; done: boolean }
export interface Checklist { id: string; title: string; items: ChecklistItem[] }
export interface PhotoSource { id: string; name: string; kind: "folder" | "files" }
export const storageDetails = ["type", "speed", "temp", "health"] as const;
export type StorageDetail = (typeof storageDetails)[number];
/** confirm: a home network address from an imported profile; nothing is fetched until the person allows it. */
export interface NewsFeed { id: string; url: string; title?: string; category?: string; confirm?: true }
export interface MarketSymbol { id: string; kind: "crypto" | "stock"; symbol: string; name?: string; above?: number; below?: number }
export const githubParts = ["stars", "downloads", "release", "issues", "pulls", "actions", "commits"] as const;
export type GithubPart = (typeof githubParts)[number];

export const limits = {
  notes: 12, noteTitle: 60, noteText: 20_000,
  lists: 8, listTitle: 60, items: 150, itemText: 200,
  feeds: 20, markets: 24, repos: 8, favorites: 50,
} as const;

/* ---------------- host state in the snapshot ---------------- */
export interface SleepTimerState { active: boolean; mode: "time" | "track"; paused: boolean; endsAt?: number | null; left: number; total: number; fade: number; fading: boolean; estimated?: boolean }
export interface Drive {
  letter: string; label: string; format: string; total: number; free: number;
  /** "nvme" | "ssd" | "hdd" | "usb" | "network" | "unknown" */
  media: string; model?: string | null; bus?: string | null; health?: string | null;
  temperature?: number | null; life?: number | null; read?: number | null; write?: number | null; ready: boolean;
  /** Why there is no temperature, once the host knows it (DriveHealth.cs). */
  temperatureIssue?: "asleep" | "windows10" | "silent" | null;
}
export interface StorageState { drives: Drive[]; at: number; error?: string | null; loading?: boolean }
export interface BatteryDevice {
  id: string; name: string;
  /** "mouse" | "keyboard" | "headset" | "controller" | "speaker" | "phone" | "pc" | "other" */
  type: string;
  /** "bluetooth" | "receiver" | "usb" | "system" */
  connection: string;
  /** Percent, null when the device reports none. */
  level: number | null;
  charging: boolean | null; connected: boolean;
  /** Where the value comes from ("Bluetooth", "Windows.Gaming.Input", "Logitech HID++" …). */
  source: string;
  /** Levels only in steps (e.g. 3 bars) or estimated from the voltage. */
  approximate?: boolean;
}
export interface BatteryState { devices: BatteryDevice[]; unsupported: { name: string; reason: string }[]; at: number; error?: string | null; failedProviders?: string[] }
export interface PowerPlan { id: string; name: string; builtIn?: boolean }
export interface PowerPlanState { active: string | null; plans: PowerPlan[]; error?: string | null }

/* ---------------- validation ---------------- */
const str = (v: unknown, max: number, min = 0) => typeof v === "string" && v.length >= min && v.length <= max;
const id = (v: unknown) => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
const bool = (v: unknown) => v === undefined || typeof v === "boolean";
const oneOf = (v: unknown, allowed: readonly string[]) => v === undefined || (typeof v === "string" && allowed.includes(v));
const num = (v: unknown, min: number, max: number) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max);
const list = <T,>(v: unknown, max: number, item: (x: T) => boolean) => v === undefined || (Array.isArray(v) && v.length <= max && v.every((x) => item(x as T)));
const unique = (v: unknown) => !Array.isArray(v) || new Set(v.map((x) => (x && typeof x === "object" ? (x as { id?: unknown }).id : x))).size === v.length;

/** https or http address without credentials (feeds). */
export function validFeedUrl(url: unknown): boolean {
  if (typeof url !== "string" || url.length > 2000) return false;
  try { const u = new URL(url); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && !!u.hostname; } catch { return false; }
}
/** A feed address as typed: "https://" is added unless it starts with a scheme ("httpbin.org/rss" is a host name). */
export const feedAddress = (value: string) => { const v = value.trim(); return /^https?:\/\//i.test(v) ? v : "https://" + v; };
/** "owner/name" from what people paste: a GitHub link with or without https:// and www., with sub-pages
 * (…/owner/name/releases), a trailing slash or ".git". */
export function repoFromInput(value: string): string {
  const v = value.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/^github\.com\//i, "");
  return v.split(/[?#]/)[0].split("/").filter(Boolean).slice(0, 2).join("/").replace(/\.git$/i, "");
}
/** Home network name suffixes: the same list as SafeHttp.LocalSuffixes in the host (localAddresses.test.ts compares
 * both lists and checks both rules against one shared table, tests/EmberDeck.Tests/local-addresses.json). */
export const localSuffixes = [".local", ".lan", ".home.arpa", ".internal", ".localdomain", ".fritz.box"];
/** SafeHttp.IsPublic for IPv4: not loopback, private, link-local, carrier-grade NAT, multicast, unspecified or
 * documentation ranges. */
const publicV4 = ([a, b, c]: number[]) => !(a === 10 || a === 0 || a === 127 || a >= 224 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19))
  || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
/** The 16 bytes of an IPv6 address as the URL parser writes it (hex groups, at most one "::"), or null. */
function ipv6Bytes(text: string): number[] | null {
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const groups = (s: string) => (s ? s.split(":").map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)) : []);
  const head = groups(halves[0]), tail = halves.length === 2 ? groups(halves[1]) : [];
  const words = halves.length === 2 ? [...head, ...Array<number>(Math.max(0, 8 - head.length - tail.length)).fill(0), ...tail] : head;
  return words.length === 8 && words.every((w) => !Number.isNaN(w)) ? words.flatMap((w) => [w >> 8, w & 255]) : null;
}
/** SafeHttp.IsPublic for IPv6, rule by rule: forms with an IPv4 address inside (mapped, NAT64, 6to4, the old compatible
 * form) are judged by that address; unique local, link-local, site-local, multicast, documentation, Teredo and the
 * discard range never are public. */
function publicV6(b: number[]): boolean {
  const zero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  if (zero(0, 10) && b[10] === 0xff && b[11] === 0xff) return publicV4(b.slice(12));
  if (zero(0, 15) && b[15] <= 1) return false;
  if ((b[0] === 0xfe && (b[1] & 0x80) === 0x80) || b[0] === 0xff) return false;
  if ((b[0] & 0xfe) === 0xfc || (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8)) return false;
  if (b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return zero(4, 12) && publicV4(b.slice(12));
  if (b[0] === 0x20 && b[1] === 0x02) return publicV4(b.slice(2, 6));
  if (zero(0, 12)) return publicV4(b.slice(12));
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0 && b[3] === 0) return false;
  return !(b[0] === 0x01 && zero(1, 8));
}
/** The same rule as SafeHttp.LooksLocal in the host: a name without a dot, a home network suffix, or an IP address
 * outside the public internet. The host fetches such addresses with its home network client; every other address
 * may only reach public IPs. Unreadable: local. */
export function looksLocalFeed(url: string): boolean {
  let host: string;
  try { host = new URL(url).hostname.toLowerCase().replace(/\.$/, ""); } catch { return true; }
  if (host.startsWith("[")) { const v6 = ipv6Bytes(host.slice(1, -1)); return !v6 || !publicV6(v6); }
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)?.slice(1).map(Number);
  if (v4) return !publicV4(v4);
  return !host.includes(".") || localSuffixes.some((s) => host.endsWith(s));
}
/** Feeds of an imported profile that point into the home network wait for a confirmation in the widget. */
export function markImportedFeeds(feeds: NewsFeed[]): void {
  for (const feed of feeds) if (looksLocalFeed(feed.url)) feed.confirm = true;
}
/** "owner/name" as GitHub allows it. */
export const validRepo = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(v) && !v.endsWith(".git");
const validNote = (n: Note) => !!n && typeof n === "object" && id(n.id) && str(n.title, limits.noteTitle) && str(n.text, limits.noteText) && num(n.updated, 0, 1e14);
const validItem = (i: ChecklistItem) => !!i && typeof i === "object" && id(i.id) && str(i.text, limits.itemText) && typeof i.done === "boolean";
const validList = (l: Checklist) => !!l && typeof l === "object" && id(l.id) && str(l.title, limits.listTitle) && Array.isArray(l.items) && list(l.items, limits.items, validItem) && unique(l.items);
export const validPhotoSource = (p: unknown) => {
  const x = p as PhotoSource;
  return p === undefined || (!!x && typeof x === "object" && /^[a-f0-9]{16}$/.test(x.id) && str(x.name, 120) && (x.kind === "folder" || x.kind === "files"));
};
const validFeed = (f: NewsFeed) => !!f && typeof f === "object" && id(f.id) && validFeedUrl(f.url) && (f.title === undefined || str(f.title, 80)) && (f.category === undefined || str(f.category, 40)) && (f.confirm === undefined || f.confirm === true);
const validSymbol = (s: MarketSymbol) => !!s && typeof s === "object" && id(s.id) && (s.kind === "crypto" || s.kind === "stock")
  && typeof s.symbol === "string" && /^[A-Za-z0-9.\-^=:/_]{1,40}$/.test(s.symbol) && (s.name === undefined || str(s.name, 80)) && num(s.above, 0, 1e12) && num(s.below, 0, 1e12);
const driveLetter = (v: unknown) => typeof v === "string" && /^[A-Z]:$/.test(v);
const steamId = (v: unknown) => typeof v === "string" && /^\d{17}$/.test(v);
const planId = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Checks the fields of the newer widgets (and the clock/timer additions). Fields that belong to another kind of widget
 * are refused, so a copied configuration cannot smuggle data into a widget that does not show it. */
export function validFeatureConfig(kind: WidgetKind, c: WidgetConfig): boolean {
  const only = (kinds: WidgetKind[], fields: (keyof WidgetConfig)[]) => kinds.includes(kind) || fields.every((f) => c[f] === undefined);
  return only(["clock"], ["clockStyle", "clockFace", "clockNumbers", "clockHands", "timeZone", "zoneLabel"])
    && oneOf(c.clockStyle, ["digital", "analog"]) && oneOf(c.clockFace, classicClockFaces) && oneOf(c.clockNumbers, ["all", "quarters", "none"]) && oneOf(c.clockHands, clockHandStyles)
    && validClockFields(kind, c)
    && (c.timeZone === undefined || validTimeZone(c.timeZone)) && (c.zoneLabel === undefined || str(c.zoneLabel, 40))
    && only(["timer"], ["timerMode"]) && oneOf(c.timerMode, ["timer", "sleep"])
    && only(["notes"], ["notes", "noteSize", "notePaper"]) && list(c.notes, limits.notes, validNote) && unique(c.notes) && oneOf(c.noteSize, ["s", "m", "l"]) && bool(c.notePaper)
    && only(["checklist"], ["lists", "showDone", "showProgress"]) && list(c.lists, limits.lists, validList) && unique(c.lists) && bool(c.showDone) && bool(c.showProgress)
    && only(["photos"], ["photoSource", "photoSeconds", "photoOrder", "photoTransition", "photoFit", "photoRound", "photoInfo"])
    && validPhotoSource(c.photoSource) && num(c.photoSeconds, 3, 3600) && oneOf(c.photoOrder, ["shuffle", "name", "date"]) && oneOf(c.photoTransition, ["fade", "slide", "zoom", "none"])
    && oneOf(c.photoFit, ["cover", "contain"]) && bool(c.photoRound) && bool(c.photoInfo)
    && only(["storage"], ["storageDrives", "storageWarn", "storageDetails"]) && list(c.storageDrives, 26, driveLetter) && unique(c.storageDrives) && num(c.storageWarn, 50, 99)
    && list(c.storageDetails, storageDetails.length, (d: string) => (storageDetails as readonly string[]).includes(d)) && unique(c.storageDetails)
    && only(["batteries"], ["batteryDevices", "batteryWarn", "batteryNotify"]) && list(c.batteryDevices, 40, (d: string) => str(d, 200, 1)) && unique(c.batteryDevices) && num(c.batteryWarn, 5, 60) && bool(c.batteryNotify)
    && only(["powerplan"], ["powerPlans"]) && list(c.powerPlans, 12, planId) && unique(c.powerPlans)
    && only(["news"], ["newsFeeds", "newsLayout", "newsImages", "newsRefresh", "newsUnreadOnly"]) && list(c.newsFeeds, limits.feeds, validFeed) && unique(c.newsFeeds)
    && oneOf(c.newsLayout, ["list", "cards", "ticker"]) && bool(c.newsImages) && num(c.newsRefresh, 5, 1440) && bool(c.newsUnreadOnly)
    && only(["markets"], ["marketSymbols", "marketCurrency", "marketRange"]) && list(c.marketSymbols, limits.markets, validSymbol) && unique(c.marketSymbols)
    && oneOf(c.marketCurrency, ["EUR", "USD", "GBP", "CHF"]) && oneOf(c.marketRange, ["1d", "7d", "30d", "1y"])
    && only(["github"], ["githubRepos", "githubShow", "githubRefresh"]) && list(c.githubRepos, limits.repos, validRepo) && unique(c.githubRepos?.map((r) => r.toLowerCase()))
    && list(c.githubShow, githubParts.length, (p: string) => (githubParts as readonly string[]).includes(p)) && unique(c.githubShow) && num(c.githubRefresh, 5, 1440)
    && only(["friends"], ["friendsFilter", "friendFavorites"]) && oneOf(c.friendsFilter, ["all", "online", "playing"]) && list(c.friendFavorites, limits.favorites, steamId) && unique(c.friendFavorites)
    && only(["capture"], ["captureKeys"]) && validCaptureKeys(c.captureKeys)
    && only(["phone"], ["phoneShows"]) && oneOf(c.phoneShows, ["notices", "files"]);
}

/* ---------------- clock ---------------- */
/** Hours, minutes and seconds of `date` in `zone` (this PC when missing). */
export function zonedParts(date: Date, zone?: string): { h: number; m: number; s: number; ms: number } {
  if (!zone) return { h: date.getHours(), m: date.getMinutes(), s: date.getSeconds(), ms: date.getMilliseconds() };
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { h: get("hour") % 24, m: get("minute"), s: get("second"), ms: date.getMilliseconds() };
}
/** Hand angles in degrees (0 = 12 o'clock). Seconds tick (whole seconds); minutes and hours move smoothly. */
export function handAngles(h: number, m: number, s: number) {
  return { hour: ((h % 12) + m / 60 + s / 3600) * 30, minute: (m + s / 60) * 6, second: s * 6 };
}
/** Offset of a time zone to this PC as text ("+1 h", "−5:30 h"), empty when the same. */
export function zoneOffset(zone: string | undefined, date = new Date()): string {
  if (!zone) return "";
  const p = zonedParts(date, zone);
  let diff = (p.h * 60 + p.m) - (date.getHours() * 60 + date.getMinutes());
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  if (diff === 0) return "";
  const sign = diff > 0 ? "+" : "−", abs = Math.abs(diff);
  return `${sign}${Math.floor(abs / 60)}${abs % 60 ? ":" + String(abs % 60).padStart(2, "0") : ""} h`;
}

/* ---------------- notes: a small, safe formatting subset ---------------- */
export type NoteSpan = { text: string; bold?: boolean; italic?: boolean; code?: boolean };
export type NoteLine =
  | { kind: "heading"; spans: NoteSpan[] }
  | { kind: "bullet"; spans: NoteSpan[] }
  | { kind: "number"; n: number; spans: NoteSpan[] }
  | { kind: "check"; done: boolean; spans: NoteSpan[] }
  | { kind: "text"; spans: NoteSpan[] }
  | { kind: "blank" };
/** **bold**, *italic* / _italic_ and `code` inside a line; everything else stays plain text (rendered as text nodes,
 * never as HTML). */
export function noteSpans(line: string): NoteSpan[] {
  const spans: NoteSpan[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  for (const match of line.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) spans.push({ text: line.slice(last, at) });
    const token = match[0];
    if (token.startsWith("**")) spans.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith("`")) spans.push({ text: token.slice(1, -1), code: true });
    else spans.push({ text: token.slice(1, -1), italic: true });
    last = at + token.length;
  }
  if (last < line.length) spans.push({ text: line.slice(last) });
  return spans;
}
export function parseNote(text: string): NoteLine[] {
  return text.split(/\r?\n/).map((raw): NoteLine => {
    const line = raw.trimEnd();
    if (!line.trim()) return { kind: "blank" };
    let m: RegExpMatchArray | null;
    if ((m = /^#{1,3}\s+(.*)$/.exec(line))) return { kind: "heading", spans: noteSpans(m[1]) };
    if ((m = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(line))) return { kind: "check", done: m[1] !== " ", spans: noteSpans(m[2]) };
    if ((m = /^\s*[-*•]\s+(.*)$/.exec(line))) return { kind: "bullet", spans: noteSpans(m[1]) };
    if ((m = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line))) return { kind: "number", n: Number(m[1]), spans: noteSpans(m[2]) };
    return { kind: "text", spans: noteSpans(line) };
  });
}
/** Ticks or unticks the n-th "- [ ]" line of a note (a tap on the checkbox in the read view). */
export function toggleNoteCheck(text: string, index: number): string {
  let seen = -1;
  return text.split(/\r?\n/).map((line) => {
    const m = /^(\s*[-*]\s+\[)( |x|X)(\]\s+.*)$/.exec(line);
    if (!m) return line;
    seen++;
    return seen === index ? m[1] + (m[2] === " " ? "x" : " ") + m[3] : line;
  }).join("\n");
}
/** Formatting toolbar: wraps the selection (or inserts markers) / prefixes the selected lines. */
export function formatSelection(text: string, start: number, end: number, format: "bold" | "italic" | "bullet" | "check" | "heading", placeholder = "…"): { text: string; start: number; end: number } {
  if (format === "bold" || format === "italic") {
    const mark = format === "bold" ? "**" : "*";
    const inner = text.slice(start, end) || placeholder;
    const next = text.slice(0, start) + mark + inner + mark + text.slice(end);
    return { text: next, start: start + mark.length, end: start + mark.length + inner.length };
  }
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = end > start && text[end - 1] === "\n" ? end - 1 : Math.max(end, start);
  const blockEnd = text.indexOf("\n", lineEnd) < 0 ? text.length : text.indexOf("\n", lineEnd);
  const prefix = format === "bullet" ? "- " : format === "check" ? "- [ ] " : "# ";
  const block = text.slice(lineStart, blockEnd).split("\n").map((line) => line.startsWith(prefix) ? line.slice(prefix.length) : prefix + line.replace(/^(#{1,3}|[-*]\s+\[[ xX]\]|[-*•])\s+/, "")).join("\n");
  const next = text.slice(0, lineStart) + block + text.slice(blockEnd);
  return { text: next, start: lineStart, end: lineStart + block.length };
}
export const newId = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^\w-]/g, "").slice(0, 36);

/* ---------------- checklists ---------------- */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
export const progressOf = (items: ChecklistItem[]) => ({ done: items.filter((i) => i.done).length, total: items.length });

/* ---------------- picture frame ---------------- */
export interface Picture { url: string; name: string; date: number }
/** Pictures that fail to load one after another before the frame stops changing and says so (each picture once, at
 * most five): a folder on a disconnected drive must not make the frame request pictures endlessly. */
export function photoFailureLimit(count: number): number {
  return Math.max(1, Math.min(count, 5));
}
/** Order of the slideshow; "shuffle" uses a seeded shuffle so a restart does not repeat the same start every time. */
export function orderPictures(items: Picture[], order: "shuffle" | "name" | "date", seed = Date.now()): Picture[] {
  if (order === "name") return [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (order === "date") return [...items].sort((a, b) => b.date - a.date);
  const next = [...items];
  let s = seed % 2147483647 || 1;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = next.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [next[i], next[j]] = [next[j], next[i]]; }
  return next;
}
/** News pictures that arrived after the headlines (feeds.images) go into their items; an item the answer does not
 * mention keeps waiting, one with null stays without a picture. */
export function withImages<T extends { id: string; image?: string | null; imagePending?: boolean }>(items: T[], images: Record<string, string | null | undefined>): T[] {
  return items.map((i) => i.imagePending && i.id in images ? { ...i, image: images[i.id] ?? null, imagePending: false } : i);
}
/** Price alert markers ("market-<kind>-<symbol>-<above|below>-<yyyy-mm-dd>") older than seven days, to remove. */
export function expiredMarketMarkers(keys: string[], today: Date): string[] {
  const limit = today.getTime() - 7 * 86_400_000;
  return keys.filter((k) => { const m = /^market-.+-(\d{4}-\d{2}-\d{2})$/.exec(k); return !!m && Date.parse(m[1]) < limit; });
}
/** Marks a price alert as sent (its marker in local storage); false when it was sent already. Without storage it is sent
 * every time it is checked. Never in the device center's preview: the panel sends the alerts, and the preview shares its
 * storage. */
export function claimMarketAlert(id: string, store?: Pick<Storage, "getItem" | "setItem">): boolean {
  if (!localWritesAllowed()) return false;
  try {
    const storage = store ?? localStorage;
    if (storage.getItem(id)) return false;
    storage.setItem(id, "1");
  } catch { /* storage unavailable */ }
  return true;
}
/** How long the frame waits before it tries unreadable pictures again. */
export const pictureRetryMs = 300_000;

/* ---------------- drives and batteries ---------------- */
/** Bytes as "512 GB" / "1,8 TB" in the interface language. */
export function bytes(value: number | null | undefined, lang = "de"): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let v = Math.max(0, value), u = 0;
  while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  return `${v.toLocaleString(lang === "en" ? "en-US" : "de-DE", { maximumFractionDigits: v < 10 && u >= 3 ? 1 : 0 })} ${units[u]}`;
}
export const usedPercent = (d: Pick<Drive, "total" | "free">) => d.total > 0 ? Math.round(((d.total - d.free) / d.total) * 1000) / 10 : 0;
/** Battery level as a band for the colour: "low" at or below the warning, "mid" below 50 %. */
export function batteryBand(level: number | null, warn = 20): "unknown" | "low" | "mid" | "ok" {
  if (level == null) return "unknown";
  return level <= warn ? "low" : level < 50 ? "mid" : "ok";
}

/* ---------------- markets ---------------- */
/** Change between the first and last point of a series (absolute and percent). */
export function seriesChange(points: number[]): { abs: number; pct: number } | null {
  const values = points.filter((p) => Number.isFinite(p));
  if (values.length < 2 || values[0] === 0) return null;
  const abs = values[values.length - 1] - values[0];
  return { abs, pct: (abs / values[0]) * 100 };
}
/** SVG polyline points for a sparkline in a 100 × 32 box (empty for fewer than two points). */
export function sparkline(points: number[], width = 100, height = 32): string {
  const values = points.filter((p) => Number.isFinite(p));
  if (values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  return values.map((v, i) => `${((i / (values.length - 1)) * width).toFixed(2)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(2)}`).join(" ");
}
