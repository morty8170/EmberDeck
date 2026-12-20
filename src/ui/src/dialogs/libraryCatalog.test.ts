// The widget library's list (libraryCatalog.ts): every widget kind in exactly one category, templates first, the
// categories in their order, and the forgiving search across names, descriptions and category names. Fixtures invented.
import { afterEach, describe, expect, it } from "vitest";
import { sampleCustom } from "../custom";
import { setLanguage } from "../i18n";
import { widgetCatalog } from "../profile";
import type { WidgetKind } from "../types";
import { categoryLabels, categoryOf, categoryOrder, filterEntries, groupEntries, libraryEntries } from "./libraryCatalog";

const kinds = Object.keys(widgetCatalog) as WidgetKind[];
afterEach(() => setLanguage("de"));

describe("library categories", () => {
  it("give every widget kind exactly one category, and every category at least one kind", () => {
    expect(Object.keys(categoryOf).sort()).toEqual([...kinds].sort());
    for (const kind of kinds) expect(categoryOrder.filter((c) => c === categoryOf[kind]), kind).toHaveLength(1);
    for (const category of categoryOrder) expect(kinds.some((kind) => categoryOf[kind] === category), category).toBe(true);
    // One label per category, in both languages.
    expect(Object.keys(categoryLabels).sort()).toEqual([...categoryOrder].sort());
    setLanguage("en");
    expect(categoryLabels.media).toBe("Media & audio");
  });

  it("list the builder's templates first, then the kinds by category and by name", () => {
    const templates = [{ id: "t1", name: "Zimmerklima", custom: sampleCustom() }, { id: "t2", name: "Arbeitsplatz", custom: sampleCustom() }];
    const entries = libraryEntries(templates);
    expect(entries.slice(0, 2).map((e) => [e.id, e.kind, e.category])).toEqual([["template:t1", "custom", "own"], ["template:t2", "custom", "own"]]);
    expect(entries[0].config).toEqual({ title: "Zimmerklima", custom: templates[0].custom });
    expect(entries).toHaveLength(kinds.length + 2);
    const order = entries.map((e) => categoryOrder.indexOf(e.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const info = entries.filter((e) => e.category === "info").map((e) => e.name);
    expect(info).toEqual([...info].sort((a, b) => a.localeCompare(b, "de-DE")));
    // Groups follow the chips' order and keep the templates at the head of "Eigene".
    expect(groupEntries(entries)[0].entries.map((e) => e.id).slice(0, 3)).toEqual(["template:t1", "template:t2", "custom"]);
  });

  it("search names, descriptions, synonyms and category names, inside the chosen category", () => {
    const entries = libraryEntries();
    expect(filterEntries(entries, "lautstarke", "all")[0].kind).toBe("volume");
    expect(filterEntries(entries, "Smart Home", "all").map((e) => e.kind)).toContain("homecontrols");
    expect(filterEntries(entries, "", "games").map((e) => e.kind).sort()).toEqual(["friends", "game"]);
    expect(filterEntries(entries, "uhr", "games")).toEqual([]);
    expect(filterEntries(entries, "uhr", "info")[0].kind).toBe("clock");
  });
});
