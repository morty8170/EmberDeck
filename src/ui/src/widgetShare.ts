// Sharing built widgets as files (pure logic, no React). Export: web links keep only scheme, host and path; query,
// fragment and a user name or password before the host are left out, and the builder says so. Import: before anything
// is loaded, a preview lists the name, the blocks, the data sources and every action (Home Assistant entity, web page,
// PC action, EmberDeck action, shortcut, audio profile). A file with invalid or dangerous content is refused with the
// reason, never taken over in part.
import { newerAction, newerSource, ruleOps, validCustom, type Action, type Block, type CustomWidget, type DataSource } from "./custom";
import { msg } from "./i18n";
import { defaultProfile, validateProfile } from "./profile";
import type { Shortcut } from "./types";

/* ---------- export ---------- */

/** A web link for sharing: scheme, host (with port) and path. Unchanged when it has nothing else; null when it cannot
 * be read as an http(s) address. */
export function shareableUrl(url: string): { url: string; shortened: boolean } | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const shortened = !!(parsed.username || parsed.password || parsed.search || parsed.hash);
  return { url: shortened ? `${parsed.protocol}//${parsed.host}${parsed.pathname}` : url, shortened };
}

type Held = { holder: Record<string, string>; key: string; text: string };
/** Every text in an object with the one it stands in, at any depth. `but`: fields of the object itself to leave out; a
 * nested one of the same name counts. */
function textsIn(holder: object, but: readonly string[] = []): Held[] {
  return Object.entries(holder).flatMap(([key, value]) => but.includes(key) ? [] : typeof value === "string" ? [{ holder: holder as Record<string, string>, key, text: value }]
    : value && typeof value === "object" ? textsIn(value as object) : []);
}
/** Every text of a built widget that may be an address: all but the words a block shows and what a known rule compares with.
 * Which further fields of a later version hold one is not known here, also not in a part this version knows (newer.ts). */
const textsOf = (custom: CustomWidget): Held[] => [...textsIn(custom, ["blocks"]), ...custom.blocks.flatMap((block) => [...textsIn(block, ["label", "text", "rules"]),
  ...(block.rules ?? []).flatMap((rule) => textsIn(rule, ruleOps.includes(rule.op) ? ["value"] : []))])];
const isLink = (text: string) => /^\s*https?:/i.test(text);
const linksOf = (custom: CustomWidget) => textsOf(custom).filter(({ text }) => isLink(text));

/** How many web links an export would shorten (for the hint in the builder). */
export const linksToShorten = (custom: CustomWidget) => linksOf(custom).filter(({ text }) => shareableUrl(text)?.shortened).length;

/** What the file holds: the template with shortened web links, and how many were shortened; or why it cannot be
 * exported (a text key, translated where shown). */
export function shareableTemplate(name: string, custom: CustomWidget): { data: { name: string; custom: CustomWidget }; shortened: number } | { error: string } {
  const copy = structuredClone(custom);
  let shortened = 0;
  for (const { holder, key, text } of linksOf(copy)) {
    const link = shareableUrl(text);
    if (!link) return { error: msg("Eine Webadresse im Widget ist ungültig. Bitte dort korrigieren.") };
    if (link.shortened) { holder[key] = link.url; shortened++; }
  }
  return { data: { name, custom: copy }, shortened };
}

/* ---------- import ---------- */

/** `newer`: a source or action of a later version; this one shows and runs nothing for it. */
export type PreviewSource = { kind: DataSource["kind"]; detail: string; newer?: boolean };
export type PreviewAction = {
  /** Label of the block (or its kind, when it has none) and whether the action runs on a long press. */
  block: Block; long: boolean;
  kind: Action["kind"]; detail: string;
  /** What the button does, when the file brings it along. */
  shortcut?: Shortcut;
  /** A shortcut or audio profile this PC does not have: the button does nothing. */
  missing?: boolean;
  newer?: boolean;
};
export interface WidgetImport { name: string; custom: CustomWidget; /** What its buttons do. */ shortcuts: Shortcut[]; sources: PreviewSource[]; actions: PreviewAction[] }
/** The shortcuts of a file, checked as those of a profile are; null: not all of them are any. One no button names stays behind. */
function shortcutsIn(file: unknown, custom: CustomWidget): Shortcut[] | null {
  if (file === undefined) return [];
  if (!Array.isArray(file) || file.length > 2 * custom.blocks.length) return null;
  try {
    const all = validateProfile({ ...defaultProfile(), shortcuts: file }).shortcuts, named = new Set(custom.blocks.flatMap(({ action, longAction }) => [action, longAction].flatMap((one) => (one?.kind === "shortcut" ? [one.id] : []))));
    return new Set(all.map(({ id }) => id)).size === all.length ? all.filter(({ id }) => named.has(id)) : null;
  } catch { return null; }
}

/** Control, direction and invisible characters (bidi overrides, zero-width characters, soft hyphen, fillers, line
 * breaks), as code points: they can make a label or an address look like another one. The builder's fields are single
 * lines, so a file of its own never contains them. */
const hiddenRanges: [number, number][] = [[0x0, 0x1f], [0x7f, 0x9f], [0xad, 0xad], [0x61c, 0x61c], [0x115f, 0x1160], [0x180e, 0x180e],
  [0x200b, 0x200f], [0x202a, 0x202e], [0x2060, 0x2064], [0x2066, 0x206f], [0x2800, 0x2800], [0x3164, 0x3164], [0xfeff, 0xfeff],
  [0xffa0, 0xffa0], [0xfff9, 0xfffb]];
function hiddenIn(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (hiddenRanges.some(([from, to]) => c >= from && c <= to)) return true;
  }
  return false;
}
function hasHidden(value: unknown, depth = 0): boolean {
  if (typeof value === "string") return hiddenIn(value);
  if (!value || typeof value !== "object") return false;
  // Deeper than anything the builder makes: not looked at, so not let in either.
  if (depth > 12) return true;
  return Object.entries(value).some(([key, v]) => hiddenIn(key) || hasHidden(v, depth + 1));
}
/** A Home Assistant entity id ("light.desk"); empty while none was chosen in the builder. */
const entity = (id: string) => id === "" || /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);

function sourcesOf(source: DataSource | undefined, into: PreviewSource[]) {
  if (!source) return;
  const detail = source.kind === "sensor" ? source.id : source.kind === "ha" ? source.entity : source.kind === "formula" ? source.expr : typeof source.field === "string" ? source.field : "";
  if (!into.some((s) => s.kind === source.kind && s.detail === detail)) into.push({ kind: source.kind, detail, ...(source.kind !== "formula" && newerSource(source) ? { newer: true } : {}) });
  if (source.kind === "formula") Object.values(source.vars).forEach((v) => sourcesOf(v, into));
}

/**
 * Checks a widget file before anything is loaded: the template must be valid, and it is refused when a text hides
 * characters, a web address is unreadable or carries a user name or password, or a Home Assistant entity is no entity
 * id. Returns the preview of everything the widget reads and does, or the reason (a text key).
 */
export function checkWidgetImport(data: unknown, here: { shortcuts: readonly { id: string }[]; audioProfiles: readonly { id: string }[] }):
  { ok: true; widget: WidgetImport } | { ok: false; reason: string } {
  const file = data as { name?: unknown; custom?: unknown; shortcuts?: unknown } | null;
  if (!file || typeof file !== "object" || typeof file.name !== "string" || file.name.length < 1 || file.name.length > 60 || !validCustom(file.custom))
    return { ok: false, reason: msg("Diese Datei ist keine gültige EmberDeck-Widget-Vorlage.") };
  const shortcuts = shortcutsIn(file.shortcuts, file.custom);
  if (!shortcuts) return { ok: false, reason: msg("Diese Datei ist keine gültige EmberDeck-Widget-Vorlage.") };
  if (hasHidden(file.name) || hasHidden(file.custom) || hasHidden(shortcuts))
    return { ok: false, reason: msg("Die Vorlage enthält unsichtbare Steuerzeichen, die Texte oder Ziele verschleiern können. Sie wird nicht geladen.") };
  const custom = structuredClone(file.custom);
  const sources: PreviewSource[] = [];
  const actions: PreviewAction[] = [];
  /** Why a web address is not taken over, or null. */
  const badLink = (url: string) => {
    const link = (() => { try { return new URL(url); } catch { return null; } })();
    return !link?.hostname ? msg("Eine Webadresse der Vorlage ist ungültig. Sie wird nicht geladen.")
      : link.username || link.password ? msg("Eine Webadresse der Vorlage enthält einen Namen oder ein Passwort vor dem Host. Sie wird nicht geladen.") : null;
  };
  const badEntity = msg("Eine Home-Assistant-Entität der Vorlage ist ungültig. Sie wird nicht geladen.");
  // Every address and entity passes the check, also one in a field of a later version.
  for (const { key, text } of [...textsOf(custom), ...textsIn(shortcuts, ["label", "icon"])]) {
    const reason = isLink(text) ? badLink(text) : key === "entity" && !entity(text) ? badEntity : null;
    if (reason) return { ok: false, reason };
  }
  for (const block of custom.blocks) {
    sourcesOf(block.source, sources);
    for (const [action, long] of [[block.action, false], [block.longAction, true]] as const) {
      if (!action) continue;
      if (newerAction(action)) {
        actions.push({ block, long, kind: action.kind, detail: action.kind === "deck" || action.kind === "power" ? action.action : "", newer: true });
        continue;
      }
      const detail = action.kind === "deck" || action.kind === "power" ? action.action : action.kind === "ha" ? action.entity
        : action.kind === "url" ? action.url : action.kind === "shortcut" ? action.id : action.profile;
      const along = action.kind === "shortcut" ? shortcuts.find((s) => s.id === action.id) : undefined;
      const missing = action.kind === "shortcut" ? !along && !here.shortcuts.some((s) => s.id === action.id)
        : action.kind === "audio" ? !here.audioProfiles.some((p) => p.id === action.profile) : undefined;
      actions.push({ block, long, kind: action.kind, detail, ...(along ? { shortcut: along } : {}), ...(missing ? { missing } : {}) });
    }
  }
  return { ok: true, widget: { name: file.name, custom, shortcuts, sources, actions } };
}
