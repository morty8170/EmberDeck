// Heuristic companion to the catalog test in i18n.test.ts: German words in string literals or JSX text outside t()/msg()
// would stay German in the English interface. Umlauts or a short list of common German words count as German; the few
// places where German is meant (host texts the interface compares, German search words, tour selectors on German
// aria-labels) are listed below.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname);
const skip = /(\.test\.tsx?$|^locales$|^whatsNew\.ts$|^newsTour\.ts$|^i18n\.ts$)/; // own English texts or the catalog
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (skip.test(e.name)) return [];
    if (e.isDirectory()) return sources(join(dir, e.name));
    return /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [];
  });
}
const german = /[äöüÄÖÜß]|\b(und|oder|nicht|kein|keine|wird|werden|jetzt|bitte|einrichten|Einstellungen|Seite|Fehler|minimiert)\b/;
// Intended German: [file, start of the literal].
const allowed: [string, RegExp][] = [
  ["settingsSearch.ts", /./], // search words in both languages
  ["security.ts", /^(Windows hat den Programmstart|Update nicht installiert)/], // host texts compared as they are
  ["tourChapters.ts", /aria-label=/], // tour targets select German aria-labels (the tour translates them)
];

function literals(file: string): string[] {
  const src = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1")
    .replace(/\b(?:t|msg)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, "t(X");
  return [...src.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|>([^<>{}\n]*[A-Za-zäöüÄÖÜß][^<>{}\n]*)</g)]
    .map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").trim())
    .filter((s) => german.test(s));
}

describe("German outside the catalog", () => {
  it("appears only where it is meant", () => {
    const found = sources(root).flatMap((file) => {
      const name = file.slice(root.length + 1).replace(/\\/g, "/");
      return literals(file).filter((s) => !allowed.some(([f, re]) => name.endsWith(f) && re.test(s))).map((s) => `${name}: ${s.slice(0, 80)}`);
    });
    expect(found).toEqual([]);
  });
});
