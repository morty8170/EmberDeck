import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "./locales/en";
import { settingIndex } from "./settingsSearch";

// The search scrolls to a control by finding its label on the page: a label that is renamed in the interface but not
// here would break that silently. Every label must still start a text the interface shows (a string literal outside
// this index, e.g. t("Monitorhelligkeit:") or label="Sprache · Language") and have its English text.
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "locales" ? [] : sources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) && e.name !== "settingsSearch.ts" ? [path] : [];
  });
}
const shown = sources(__dirname).map((file) => readFileSync(file, "utf8")).join("\n");

describe("settings search index", () => {
  it("names only labels the interface shows, with an English text", () => {
    const missing = settingIndex.filter((e) => !shown.includes(`"${e.label}`) || !(e.label in en)).map((e) => e.label);
    expect(missing).toEqual([]);
  });
  it("finds the settings that were missing before (formats, profiles, backups, quick switches, pop-ups)", () => {
    for (const label of ["Formate", "Uhrzeit", "Ping-Ziel", "Profile", "Automatische Sicherungen", "Schnellschalter", "Anzeigedauer der Pop-ups", "Kartenstil"])
      expect(settingIndex.some((e) => e.label === label), label).toBe(true);
  });
  it("has each label once per section", () => {
    const keys = settingIndex.map((e) => `${e.tab}:${e.label}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
