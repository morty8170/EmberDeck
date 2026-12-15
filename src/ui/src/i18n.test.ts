import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectLanguage, labels, language, localize, setLanguage, t } from "./i18n";
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";
// Catalogs that load with their part, not with the start (they add themselves to `en` when imported).
import "./locales/en-troubleshoot";

// Every t()/msg() text in the sources, with the same rules the catalog follows: a plain string literal (a
// template without ${} counts), nothing computed. Computed texts (t(someVariable)) are host texts or data.
const root = join(__dirname);
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "locales" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && e.name !== "i18n.ts" ? [path] : [];
  });
}
const literal = /\b(?:t|msg)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\$]|\\.)*`)/g;
const used = new Set<string>();
for (const file of sources(root))
  for (const m of readFileSync(file, "utf8").matchAll(literal))
    used.add(m[1][0] === '"' ? JSON.parse(m[1]) : m[1].slice(1, -1).replace(/\\(.)/g, "$1"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

afterEach(() => setLanguage("de"));

describe("English catalog", () => {
  it("has an English text for every interface text", () => {
    expect([...used].filter((key) => !(key in en) && !(key in enHost))).toEqual([]);
  });
  it("contains no texts the interface does not use any more", () => {
    expect(Object.keys(en).filter((key) => !used.has(key))).toEqual([]);
  });
  it("keeps the {placeholders} of every text", () => {
    const wrong = [...Object.entries(en), ...Object.entries(enHost)].filter(([de, english]) => placeholders(de) !== placeholders(english));
    expect(wrong).toEqual([]);
  });
  it("has no empty or untranslated-looking entries", () => {
    const umlaut = Object.entries({ ...en, ...enHost }).filter(([, english]) => !english.trim() || /[äöüÄÖÜß]/.test(english));
    expect(umlaut).toEqual([]);
  });
  it("has no German text with two different English texts across the locale files", () => {
    // en.ts spreads en-features.ts and en-agents.ts at its end, and t() falls back to en-host.ts: the same German text
    // in two files silently gets one of the two English texts everywhere (the theme "Schlicht" became "Plain").
    const seen = new Map<string, { file: string; english: string }>();
    const conflicts: string[] = [];
    for (const file of readdirSync(join(root, "locales")).filter((name) => /\.ts$/.test(name)).sort()) {
      for (const line of readFileSync(join(root, "locales", file), "utf8").split(/\r?\n/)) {
        const m = /^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")\s*,?\s*$/.exec(line);
        if (!m) continue;
        const [german, english] = [JSON.parse(m[1]) as string, JSON.parse(m[2]) as string];
        const before = seen.get(german);
        if (before && before.english !== english) conflicts.push(`${german}: ${before.file} "${before.english}" / ${file} "${english}"`);
        if (!before) seen.set(german, { file, english });
      }
    }
    expect(seen.size).toBeGreaterThan(2000);
    expect(conflicts).toEqual([]);
    // The theme keeps the name the guide and the changelog use.
    setLanguage("en");
    expect(t("Schlicht")).toBe("Flat dark");
  });
});

describe("t()", () => {
  it("keeps German and fills placeholders in both languages", () => {
    expect(t("Seite {v}", { v: 2 })).toBe("Seite 2");
    setLanguage("en");
    expect(language()).toBe("en");
    expect(t("Seite {v}", { v: 2 })).toBe("Page 2");
    expect(t("Speichern")).toBe("Save");
  });
  it("leaves unknown texts (names, user content) as they are", () => {
    setLanguage("en");
    expect(t("Mein Lieblingsspiel")).toBe("Mein Lieblingsspiel");
    expect(t("")).toBe("");
  });
  it("translates host messages, also with a variable part", () => {
    setLanguage("en");
    expect(t("Nicht eingerichtet")).toBe("Not set up");
    expect(t("Spotify ist nicht installiert.")).toBe("Spotify is not installed.");
    // A variable part that is itself a known text is translated, too.
    expect(t("Ordner: Laufwerk Q:\\ ist nicht vorhanden.")).toBe("Folder: drive Q:\\ does not exist.");
  });
  it("makes labels and data fields follow the language", () => {
    const names = labels({ a: "Abbrechen" });
    const item = localize({ name: "Speichern", id: "x" }, ["name"]);
    expect(names.a).toBe("Abbrechen");
    setLanguage("en");
    expect(names.a).toBe("Cancel");
    expect(item.name).toBe("Save");
    expect({ ...item }).toEqual({ name: "Save", id: "x" });
  });
});

describe("detectLanguage", () => {
  it("chooses German only for German", () => {
    expect(detectLanguage("de-AT")).toBe("de");
    expect(detectLanguage("de")).toBe("de");
    expect(detectLanguage("en-US")).toBe("en");
    expect(detectLanguage("fr-FR")).toBe("en");
  });
});
