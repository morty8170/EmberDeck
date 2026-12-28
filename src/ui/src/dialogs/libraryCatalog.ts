// What the widget library lists (0.34): every widget kind in exactly one category, the templates from the widget builder
// first, and the forgiving search over names, descriptions and category names. Pure functions without React or the
// host, tested in libraryCatalog.test.ts.
import { widgetCatalog } from "../profile";
import { fold, searchItems, searchScore } from "../search";
import { labels, locale, msg, t } from "../i18n";
import type { Profile, WidgetConfig, WidgetKind } from "../types";

export type CategoryId = "own" | "info" | "system" | "media" | "controls" | "home" | "games" | "ai";

/** In the order of the chips and of the list ("Eigene" first: the builder's templates lead the list). */
export const categoryOrder: readonly CategoryId[] = ["own", "info", "system", "media", "controls", "home", "games", "ai"];
export const categoryLabels: Record<CategoryId, string> = labels({
  own: msg("Eigene"), info: msg("Zeit & Info"), system: msg("System"), media: msg("Medien & Audio"), controls: msg("Steuerung"),
  home: msg("Smart Home"), games: msg("Spiele"), ai: msg("KI & Entwicklung"),
});

/** The category of every widget kind (a Record: one category per kind, never none; libraryCatalog.test.ts checks it
 * against the catalogue too). A new widget kind needs its line here. */
export const categoryOf: Record<WidgetKind, CategoryId> = {
  custom: "own",
  clock: "info", weather: "info", calendar: "info", timer: "info", notes: "info", checklist: "info", news: "info",
  markets: "info", notifications: "info", phone: "info",
  sensors: "system", network: "system", storage: "system", batteries: "system", powerplan: "system",
  media: "media", mixer: "media", audiodevices: "media", volume: "media", discord: "media", photos: "media", capture: "media",
  controls: "controls", power: "controls", oled: "controls", micmute: "controls", dnd: "controls", shortcuts: "controls",
  windows: "controls", hdr: "controls",
  homecontrols: "home",
  game: "games", friends: "games",
  agents: "ai", limits: "ai", github: "ai",
};

export type Template = NonNullable<Profile["settings"]["widgetTemplates"]>[number];

/** One line of the library: a widget kind or a template from the builder (a built widget with its blocks). */
export interface LibraryEntry {
  /** The kind, or "template:<id>". */
  id: string;
  kind: WidgetKind;
  name: string;
  description: string;
  needs?: string;
  category: CategoryId;
  /** A template from the builder: its configuration goes into the new widget. */
  template?: Template;
  config?: WidgetConfig;
}

/** Every entry in the order of the list: templates first (in their own order), then the kinds by category and by name in
 * the interface language. Names and descriptions are read in the current language. */
export function libraryEntries(templates: readonly Template[] = []): LibraryEntry[] {
  const own: LibraryEntry[] = templates.map((template) => ({
    id: `template:${template.id}`, kind: "custom", name: template.name, category: "own", template,
    description: t("{n} Bausteine", { n: template.custom.blocks.length }), config: { title: template.name, custom: template.custom },
  }));
  const kinds = (Object.keys(widgetCatalog) as WidgetKind[]).map((kind): LibraryEntry => {
    const spec = widgetCatalog[kind];
    return { id: kind, kind, name: spec.name, description: spec.description, ...(spec.needs ? { needs: spec.needs } : {}), category: categoryOf[kind] };
  }).sort((a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) || a.name.localeCompare(b.name, locale()));
  return [...own, ...kinds];
}

/** What people call these, where the sentence of a newer kind has the word and their own has not ("Fotos von deinem Handy"),
 * German and English. Whoever is called so stands before what matches as well. */
const alsoCalled: Readonly<Partial<Record<WidgetKind, string>>> = {
  notifications: "mitteilungen notifications", photos: "fotos photos bilderrahmen diashow slideshow galerie",
  oled: "bildschirme screens display helligkeit brightness dunkel dark", controls: "helligkeit brightness",
};
/** The entries of a category ("all": every one) that match the search, best match first; without a query in list order. */
export function filterEntries(entries: readonly LibraryEntry[], query: string, category: CategoryId | "all"): LibraryEntry[] {
  const inCategory = category === "all" ? [...entries] : entries.filter((entry) => entry.category === category);
  if (!fold(query)) return inCategory;
  const words = (entry: LibraryEntry) => (entry.template ? "" : alsoCalled[entry.kind] ?? "");
  // On equal terms searchItems keeps this order.
  const ordered = inCategory.map((entry) => ({ entry, called: words(entry) ? searchScore(query, words(entry)) : 0 })).sort((a, b) => b.called - a.called).map(({ entry }) => entry);
  return searchItems(ordered, query, (entry) => `${entry.name} ${entry.description} ${entry.kind} ${categoryLabels[entry.category]} ${entry.needs ?? ""} ${words(entry)}`);
}

/** The entries in groups of their category, in the order of the chips (for the list without a search). */
export function groupEntries(entries: readonly LibraryEntry[]): { category: CategoryId; entries: LibraryEntry[] }[] {
  return categoryOrder.map((category) => ({ category, entries: entries.filter((entry) => entry.category === category) }))
    .filter((group) => group.entries.length > 0);
}
