// Sharing built widgets as files (pure logic, no React). Export: web links keep only scheme, host and path; query,
// fragment and a user name or password before the host are left out, and the builder says so. Import: before anything
// is loaded, a preview lists the name, the blocks, the data sources and every action (Home Assistant entity, web page,
// PC action, EmberDeck action, shortcut, audio profile). A file with invalid or dangerous content is refused with the
// reason, never taken over in part.
import { newerAction, newerBlock, newerSource, validCustom, type Action, type Block, type CustomWidget, type DataSource } from "./custom";
import { msg } from "./i18n";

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

const actionsOf = (block: Block) => [block.action, block.longAction].filter((a): a is Action => !!a);

/** Every text of a block of a later version with the object it stands in, at any depth, but the words it shows: which of its
 * other fields hold an address is not known here (newer.ts). */
function textsIn(holder: object): { holder: Record<string, string>; key: string; text: string }[] {
  return Object.entries(holder).flatMap(([key, value]) => typeof value === "string" ? (key === "label" || key === "text" ? [] : [{ holder: holder as Record<string, string>, key, text: value }])
    : value && typeof value === "object" ? textsIn(value as object) : []);
}
const isLink = (text: string) => /^\s*https?:/i.test(text);
/** The web links of a block and where they stand. */
const linksOf = (block: Block) => (newerBlock(block) ? textsIn(block).filter(({ text }) => isLink(text))
  : textsIn(actionsOf(block).filter((a) => a.kind === "url")).filter(({ key }) => key === "url"));

/** How many web links an export would shorten (for the hint in the builder). */
export const linksToShorten = (custom: CustomWidget) => custom.blocks.flatMap(linksOf).filter(({ text }) => shareableUrl(text)?.shortened).length;

/** What the file holds: the template with shortened web links, and how many were shortened; or why it cannot be
 * exported (a text key, translated where shown). */
export function shareableTemplate(name: string, custom: CustomWidget): { data: { name: string; custom: CustomWidget }; shortened: number } | { error: string } {
  const copy = structuredClone(custom);
  let shortened = 0;
  for (const { holder, key, text } of copy.blocks.flatMap(linksOf)) {
    const link = shareableUrl(text);
    if (!link) return { error: msg("Eine Webadresse im Widget ist ungültig. Bitte im Baukasten korrigieren.") };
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
  /** A shortcut or audio profile this PC does not have: the button does nothing. */
  missing?: boolean;
  newer?: boolean;
};
export interface WidgetImport { name: string; custom: CustomWidget; sources: PreviewSource[]; actions: PreviewAction[] }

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
  const file = data as { name?: unknown; custom?: unknown } | null;
  if (!file || typeof file !== "object" || typeof file.name !== "string" || file.name.length < 1 || file.name.length > 60 || !validCustom(file.custom))
    return { ok: false, reason: msg("Diese Datei ist keine gültige EmberDeck-Widget-Vorlage.") };
  if (hasHidden(file.name) || hasHidden(file.custom))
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
  for (const block of custom.blocks) {
    sourcesOf(block.source, sources);
    // What a later version would do with its own fields is not known here: every address and entity in them passes the same check.
    for (const { key, text } of newerBlock(block) ? textsIn(block) : []) {
      const reason = isLink(text) ? badLink(text) : key === "entity" && !entity(text) ? badEntity : null;
      if (reason) return { ok: false, reason };
    }
    for (const [action, long] of [[block.action, false], [block.longAction, true]] as const) {
      if (!action) continue;
      if (newerAction(action)) {
        actions.push({ block, long, kind: action.kind, detail: action.kind === "deck" || action.kind === "power" ? action.action : "", newer: true });
        continue;
      }
      const reason = action.kind === "url" ? badLink(action.url) : action.kind === "ha" && !entity(action.entity) ? badEntity : null;
      if (reason) return { ok: false, reason };
      const detail = action.kind === "deck" || action.kind === "power" ? action.action : action.kind === "ha" ? action.entity
        : action.kind === "url" ? action.url : action.kind === "shortcut" ? action.id : action.profile;
      const missing = action.kind === "shortcut" ? !here.shortcuts.some((s) => s.id === action.id)
        : action.kind === "audio" ? !here.audioProfiles.some((p) => p.id === action.profile) : undefined;
      actions.push({ block, long, kind: action.kind, detail, ...(missing ? { missing } : {}) });
    }
  }
  if (sources.some((source) => source.kind === "ha" && !entity(source.detail))) return { ok: false, reason: badEntity };
  return { ok: true, widget: { name: file.name, custom, sources, actions } };
}
