// What stands on the shelf of the "Phone & Tablet" studio and where: every widget kind on one board, the widgets of the
// PC's Start pages, the templates of the widget builder, the search over them, and the places of the tiles. Pure
// functions without React or the host (shelfItems.test.ts).
import "../../locales/en-studio";
import "../../locales/en-studio-shelf";
import { sampleCustom } from "../../custom";
import type { Template } from "../../dialogs/libraryCatalog";
import { setupState, type Presence } from "../../dialogs/librarySetup";
import { isBare } from "../../editor/emptyStart";
import { nameWidth } from "../../evenRow";
import { labels, msg, t } from "../../i18n";
import { widgetCatalog } from "../../profile";
import { neverOnDevices } from "../../remote/remoteSupport";
import { fold, searchScore } from "../../search";
import type { Page, Widget, WidgetConfig, WidgetKind } from "../../types";
import { widgetName } from "../HiddenWidgets";
import { presetOf, type PresetId } from "../layout/sizes";
import type { Form, Side, Size } from "../layout/types";

/* ---------- boards ---------- */
export type BoardId = "pc" | "time" | "media" | "system" | "control" | "more";
type KindBoard = Exclude<BoardId, "pc">;
export const boardNames: Readonly<Record<BoardId, string>> = labels({
  pc: msg("Mein PC"), time: msg("Zeit & Info"), media: msg("Medien"), system: msg("System"), control: msg("Steuern"), more: msg("Mehr"),
});
/** Every widget kind stands on exactly one board, what most people look for first at the front. A new kind needs its place here,
 * unless no device ever shows it (neverOnDevices). */
export const kindsOn: Readonly<Record<KindBoard, readonly WidgetKind[]>> = {
  time: ["clock", "weather", "calendar", "timer", "notes", "checklist", "news", "markets", "notifications"],
  media: ["media", "volume", "mixer", "audiodevices", "discord", "photos", "capture"],
  system: ["sensors", "network", "storage", "batteries", "powerplan"],
  control: ["shortcuts", "controls", "micmute", "dnd", "power", "oled", "hdr", "windows"],
  more: ["homecontrols", "game", "friends", "limits", "agents", "github", "custom"],
};
/** Words people look for that no name or description has, German and English, with the name in the other language (search.ts
 * knows more for the same thing). Where one kind has a word, those that only mean much the same are no longer found (findItems):
 * a word of a new kind that people also use for an older one belongs to both. */
const alsoCalled: Readonly<Partial<Record<WidgetKind, string>>> = {
  clock: "uhrzeit alarm weltzeit world", weather: "regen rain vorhersage forecast temperatur temperature",
  calendar: "termine events appointments geburtstag birthday", timer: "wecker countdown stoppuhr stopwatch alarm zeit time",
  notes: "text", checklist: "todo einkaufsliste shopping list", news: "schlagzeilen headlines", markets: "bitcoin aktien stocks",
  notifications: "meldungen messages", media: "lied song cover spotify",
  volume: "lautstärke volume ton sound laut leise lauter louder stumm mute", mixer: "audiomixer lautstärke volume ton sound stumm mute",
  audiodevices: "audiogerät device kopfhörer headphones lautsprecher speakers output", photos: "foto fotos photo photos bilder pictures slideshow",
  sensors: "system cpu gpu ram prozessor processor grafikkarte graphics card arbeitsspeicher memory temperatur temperature lüfter fan",
  network: "system wlan wifi internet speed",
  storage: "system festplatte disk speicher space", batteries: "system akku battery laden charge", powerplan: "system strom energie performance",
  shortcuts: "apps programme programs starten open", controls: "pc steuerung controls schalter switches helligkeit brightness bildschirme screens display dunkel dark stumm mute",
  micmute: "mikrofon microphone stumm mute", dnd: "nicht stören do not disturb ruhe fokus quiet focus silence",
  power: "aktionen actions ausschalten shutdown neustart restart sleep sperren lock", oled: "schutz protection bildschirm screen bildschirme screens display dunkel dark schwarz black einbrennen",
  windows: "fenster windows programme programs apps", homecontrols: "licht lights lampe lamps steckdose plugs szene scenes heizung heating",
  game: "spiele games steam fps", friends: "online spiele games", limits: "nutzungslimits ki ai claude codex usage tokens",
  agents: "ki ai claude codex chat", custom: "eigenes custom baukasten builder selbst own home assistant",
  hdr: "bildschirme screens display kontrast contrast", capture: "aufnahme capture bildschirmfoto aufnehmen aufzeichnen record video replay",
};

/* ---------- items ---------- */
export interface ShelfItem {
  id: string;
  kind: WidgetKind;
  name: string;
  /** What it does, in one sentence. */
  about: string;
  /** Its settings: of a widget of the PC, a template, or the way the person has set up one of this kind already. Without
   * them those a new widget starts with. The picture shows them, and a widget added here has them. */
  config?: WidgetConfig;
  /** One certain widget: it is on the device when one like it is there, not any other of its kind. */
  certain?: boolean;
  /** The template of the widget builder it stands for. */
  template?: Template;
  /** What the search reads. */
  words: string;
}
/** What has to be set up before it can show something, as a sentence (German, for t()). Nothing where that is there, or where
 * only the widget itself can tell. */
export function missingFor({ kind, config = {} }: ShelfItem, presence: Presence): string | undefined {
  const found = setupState(kind, config, presence);
  return found?.state === "missing" ? found.setup.missing?.(config) : undefined;
}

/** The widget from the builder with a ring and a value: the third part of its sample, a button, has no room for its name
 * at the size it stands here. */
let sample: WidgetConfig | undefined;
const customConfig = (): WidgetConfig => {
  if (!sample) { const made = sampleCustom(); sample = { custom: { ...made, blocks: made.blocks.slice(0, 2) } }; }
  return sample;
};
export type Configs = Readonly<Partial<Record<WidgetKind, WidgetConfig>>>;
/** How the person has set up each kind already: the first widget of it on `pages` counts. One that was only put there and
 * never changed says nothing, one that is still to be filled neither. */
export function ownConfigs(pages: readonly Page[]): Configs {
  const own: Partial<Record<WidgetKind, WidgetConfig>> = {};
  for (const { kind, config } of pages.flatMap((page) => page.widgets)) if (!own[kind] && Object.keys(config).length && !isBare(kind, config)) own[kind] = config;
  return own;
}
function kindItem(kind: WidgetKind, own: Configs): ShelfItem {
  const { name, description } = widgetCatalog[kind], config = kind === "custom" ? customConfig() : own[kind];
  return { id: kind, kind, name, about: description, ...(config ? { config } : {}), words: [name, description, kind, alsoCalled[kind] ?? ""].join(" ") };
}
const certainItem = (id: string, kind: WidgetKind, name: string, config: WidgetConfig): ShelfItem =>
  ({ id, kind, name, about: widgetCatalog[kind].description, config, certain: true, words: `${name} ${widgetCatalog[kind].name}` });
/** The boards with every kind, the builder's templates behind them. In the interface language as it is now. */
export function kindBoards(templates: readonly Template[] = [], own: Configs = {}): Record<KindBoard, ShelfItem[]> {
  const boards = Object.fromEntries(Object.entries(kindsOn).map(([board, kinds]) => [board, kinds.map((kind) => kindItem(kind, own))])) as Record<KindBoard, ShelfItem[]>;
  boards.more.push(...templates.map((template) => ({ ...certainItem(`template:${template.id}`, "custom", template.name, { title: template.name, custom: template.custom }), template })));
  return boards;
}
/** The widgets of the PC's Start pages as they are set there, each once and without those no device ever shows; `fresh`: the
 * ids of those that came since this device got its own pages. */
export function pcItems(pages: readonly Page[], fresh: ReadonlySet<string>): { fresh: ShelfItem[]; others: ShelfItem[] } {
  const seen = new Set<string>(), all = pages.flatMap((page) => page.widgets).filter(({ kind }) => !neverOnDevices.has(kind)).sort((a, b) => Number(fresh.has(b.id)) - Number(fresh.has(a.id)));
  const once = all.filter(({ kind, config }) => { const key = `${kind} ${JSON.stringify(config)}`; return !seen.has(key) && !!seen.add(key); });
  const made = (isNew: boolean) => once.filter((widget) => fresh.has(widget.id) === isNew).map((widget) => certainItem(`pc:${widget.id}`, widget.kind, widgetName(widget), widget.config));
  return { fresh: made(true), others: made(false) };
}
/** What is called so stands first, behind it what does so. The search forgives a typo and knows words that mean much the same
 * (search.ts: 8 to 10 points for a word or its beginning, 6 for a part of one, less for those). Where something is really
 * called or described so, they are left out: "Licht" is not meant to find "Nicht stören". */
export function findItems(items: ShelfItem[], query: string): ShelfItem[] {
  const asked = fold(query);
  if (!asked) return items;
  const words = asked.split(" ").length;
  const found = items.map((item) => ({ item, name: searchScore(query, item.name), all: searchScore(query, item.words) })).filter(({ all }) => all > 0);
  const sure = found.filter(({ name, all }) => name >= 6 * words || all >= 8 * words);
  const called = ({ name }: { name: number }) => Number(name >= 8 * words);
  return (sure.length ? sure : found).sort((a, b) => called(b) - called(a) || b.all - a.all || b.name - a.name).map(({ item }) => item);
}

/** Whether it is on the device already: any widget of its kind, for a certain one the same kind with the same name (and
 * for a built one the same parts). Its other settings may have been changed there. */
export const isThere = (item: ShelfItem, widgets: readonly Widget[]): boolean => widgets.some((widget) => widget.kind === item.kind && (!item.certain
  || ((widget.config.title ?? "") === (item.config?.title ?? "") && (item.kind !== "custom" || JSON.stringify(widget.config.custom) === JSON.stringify(item.config?.custom)))));

/* ---------- places ---------- */
/** The list is as wide as a phone's page, six columns, or as two or three of them beside each other. So every size stands
 * there as large as it is to the others, and one wide card, two or three small ones always fill a row. */
const across = 6, stripWidth = 220;
export const stripsFor = (width: number): number => Math.max(1, Math.floor(width / stripWidth));

/** How wide a text is in em (textWidth.ts); without it an estimate. */
type Ruler = (text: string) => number;
/** What stays whole: words, and what stands before and after a hyphen of theirs. */
const partsOf = (name: string) => [...name.matchAll(/[^\s-]+-?|-+/g)].map(({ 0: part, index }) => ({ part, from: index, to: index + part.length }));

/** A name on one or two lines of `room` px in letters of `text` px. Words stay whole in every language; only a name longer
 * than two lines (a title someone gave) ends early. */
export function fitName(name: string, text: number, room: number, wide: Ruler = nameWidth): { name: string; lines: number } {
  const parts = partsOf(name), space = .29 * text, sizes = parts.map(({ part }) => wide(part) * text), before = (i: number) => (i && parts[i].from > parts[i - 1].to ? space : 0);
  let lines = 1, used = 0;
  for (let i = 0; i < parts.length; i++) {
    if (!used || used + before(i) + sizes[i] <= room) { used += (used && before(i)) + sizes[i]; continue; }
    if (++lines > 2) {
      let end = i;
      while (end > 1 && used + space + text > room) used -= sizes[--end] + before(end);
      return { name: `${name.slice(0, parts[end - 1].to)} …`, lines: 2 };
    }
    used = sizes[i];
  }
  return { name, lines };
}
/** The longer one of its lines (em): two are about as long as each other (text-wrap: balance). */
const lineWidth = (name: string, lines: number, wide: Ruler) => (lines < 2 ? wide(name)
  : Math.min(...partsOf(name).slice(1).map(({ from }) => Math.max(wide(name.slice(0, from).trimEnd()), wide(name.slice(from))))));

/** A tile's own room: 2, 3 or 6 of the six columns, and how high its picture is (px). */
interface Room { slot: number; picture: number }
/** Rows of six columns, each of them full: what stands beside a card comes forward from behind it, one as high first. What is
 * left over at the end begins the last rows. */
export function rowsOf<T extends Room>(tiles: readonly T[]): T[][] {
  const rest = [...tiles], order = new Map(tiles.map((tile, i) => [tile, i])), rows: T[][] = [], left: T[] = [];
  while (rest.length) {
    const row = [rest.shift()!], { slot, picture } = row[0];
    for (const asHigh of [true, false]) for (let i = 0; i < rest.length && row.length * slot < across;) {
      if (rest[i].slot === slot && (!asHigh || Math.abs(rest[i].picture - picture) < 2)) row.push(...rest.splice(i, 1)); else i++;
    }
    if (row.length * slot === across) rows.push(row.sort((a, b) => order.get(a)! - order.get(b)!)); else left.push(...row);
  }
  // At most two narrow ones and one of half the width.
  while (left.length) {
    const row = [left.shift()!];
    let used = row[0].slot;
    for (let i = 0; i < left.length;) if (used + left[i].slot <= across) { used += left[i].slot; row.push(...left.splice(i, 1)); } else i++;
    rows.push(row);
  }
  return rows;
}

/** px at the normal text size: a line of a name, and the room under the last one: the note "nächste Seite" goes there, so
 * a page that gets full moves nothing on the shelf. */
const nameLine = 16, nameEnd = 18;
/** px beside the name of a template: the dots of its menu. */
const menuRoom = 28;
export interface TileRoom {
  form: Form; side: Side; preset: PresetId;
  /** px of the list, and of one cell on the device. */
  width: number; cell: Size;
  /** How large the person has the texts (1: normal). */
  letters: number;
  /** missingFor. */
  missing?: (item: ShelfItem) => string | undefined;
  wide?: Ruler;
}
export interface Placed { item: ShelfItem; /** As it fits. */ name: string; /** missingFor. */ missing?: string; size: Size; /** px here for one px on the device. */ scale: number;
  x: number; y: number; width: number; height: number; /** px of the letters of the line below the name ("nächste Seite"): it is always one line. */ note: number; /** px of a sign on its picture: never more than a corner of it. */ sign: number;
  /** Where a template's menu answers to a finger, 44 px each way in the tile, and how far its dots stand right of the middle of that. */ menu?: { x: number; y: number; shift: number } }
/** The tiles of one group in their places, in the order they read: row by row, a next row always where there is room first.
 * A tile is as wide as its picture asks for, or as its name on two lines. */
export function layTiles(items: readonly ShelfItem[], { form, side, preset, width, cell, letters, missing, wide = nameWidth }: TileRoom): { tiles: Placed[]; height: number; /** px of a name's letters. */ text: number } {
  const strips = stripsFor(width), unit = width / (strips * across), scale = unit / cell.w;
  // In a narrow list "Klein" would be too small to see: there every small card is half as wide as the list.
  const halves = preset === "small" && width < stripWidth, usual = preset === "small" && !halves ? 2 : 3;
  const all = items.map((item) => {
    const size = presetOf(item.kind, form, preset)[side], beside = item.template ? menuRoom : 0;
    return { item, size, beside, slot: size.w > 3 ? across : size.w > usual ? 3 : usual, word: Math.max(1, ...partsOf(item.name).map(({ part }) => wide(part))) };
  });
  // The names of a board are of one size, a little smaller than asked for where that saves a word a row of its own.
  const asked = (unit * usual < 100 ? 12 : 13) * letters, least = Math.max(12, asked * .88);
  const text = Math.min(asked, ...all.map(({ slot, word, beside }) => (slot * unit - 4 - beside) / word).filter((px) => px >= least));
  const rows = rowsOf(all.map(({ item, size, beside, slot: own, word }) => {
    const zoom = scale * (halves ? own / size.w : Math.min(1, across / size.w));
    let slot = own;
    const fit = () => fitName(item.name, text, slot * unit - 4 - beside, wide);
    while (slot < across && (word * text + 4 + beside > slot * unit || fit().name !== item.name)) slot = slot === 2 ? 3 : across;
    const note = Math.max(12, Math.min(text - 1, (slot * unit - 4) / wide(t("nächste Seite"))));
    return { item, size, beside, slot, note, scale: zoom, picture: size.h * cell.h * zoom, missing: missing?.(item), ...fit() };
  }));
  const ends = Array.from({ length: strips }, () => 0), tiles: Placed[] = [];
  for (const row of rows) {
    const y = Math.min(...ends), strip = ends.findIndex((end) => end - y < 1);
    let x = strip * across, high = 0;
    for (const { item, name, lines, note, missing, size, beside, slot, scale, picture } of row) {
      const left = Math.round(x * unit), height = Math.round(picture + (lines * nameLine + nameEnd) * letters), width = Math.round((x += slot) * unit) - left;
      high = Math.max(high, height);
      const sign = Math.round(Math.min(23, 1.5 * text, Math.max(16, .21 * size.w * cell.w * scale)));
      // Right after the name: both together stand in the middle, the dots at the height of its lines.
      const dots = Math.round(Math.min(width - 14, (width - beside + lineWidth(name, lines, wide) * text) / 2 + 15)) - 22, corner = Math.min(dots, width - 44);
      const menu = beside ? { x: corner, y: Math.round(picture + lines * .61 * text) - 22, shift: dots - corner } : undefined;
      tiles.push({ item, name, missing, size, scale, x: left, y: Math.round(ends[strip]), width, height, note, sign, menu });
    }
    ends[strip] += high;
  }
  return { height: Math.max(0, ...ends), text, tiles: tiles.sort((a, b) => a.y - b.y || a.x - b.x) };
}
