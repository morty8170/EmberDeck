import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectLanguage, labels, language, localize, setLanguage, t, tIn } from "./i18n";
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";
// Catalogs that load with their part, not with the start (they add themselves to `en` when imported).
import "./locales/en-troubleshoot";
import "./locales/en-remote-pc";
import "./locales/en-usb";
import "./locales/en-app-pc";
import "./locales/en-app-browser";
import "./locales/en-device-update";
import "./locales/en-setup-device";
import "./locales/en-setup-rights";
import "./locales/en-spotify";
import "./locales/en-studio";
import "./locales/en-direct-l9d";
import "./locales/en-discord37";
import "./locales/en-discord37-pc";
import "./locales/en-direct-l9h";
import "./locales/en-direct-l9i1-sheet";
import "./locales/en-vpn34";
import "./locales/en-tours34";
import "./locales/en-whatsnew34";
import "./locales/en-whatsnew35";
import "./locales/en-whatsnew36";
import "./locales/en-whatsnew37";
import "./locales/en-tour35";
import "./locales/en-settings35";
import "./locales/en-gaming";
import "./locales/en-shortcut-editor";
import "./locales/en-shortcut-places";
import "./locales/en-studio-shelf";
import "./locales/en-studio-rail";
import "./locales/en-studio-bars";
import "./locales/en-devices35";
import "./locales/en-start35";
import "./locales/en-cards-play";
import "./locales/en-pair35";
import "./locales/en-webapp";
import "./locales/en-power-plan";
import "./locales/en-limits-device";
import "./locales/en-cards-info";
import "./locales/en-device-frame";
import "./locales/en-grid-drop";
import "./locales/en-mixer-apps";
import "./locales/en-editors";
import "./locales/en-steps";
import "./locales/en-hdr";
import "./locales/en-screens";
import "./locales/en-capture";
import "./locales/en-capture-pc";
import "./locales/en-device-clips";
import "./locales/en-phone";
import "./locales/en-send";
import "./locales/en-glass";
import "./locales/en-agent-connection";
import "./locales/en-center";
import "./locales/en-claude-options";
import "./locales/en-media";
import "./locales/en-development";
import "./locales/en-development-pc";
import "./locales/en-standby37";
import "./locales/en-pc-windows";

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
// tIn("<context>", "<text>"): the text's own English in that place, catalogued as "<text>@<context>".
const inContext = /\btIn\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*("(?:[^"\\]|\\.)*")/g;
const used = new Set<string>();
// Each source with the t()/msg() texts it shows, read once (the lazy-catalog test below looks at every file per catalog).
const shownBy: { file: string; source: string; shown: Set<string> }[] = [];
for (const file of sources(root)) {
  const source = readFileSync(file, "utf8");
  const shown = new Set<string>();
  for (const m of source.matchAll(literal))
    shown.add(m[1][0] === '"' ? JSON.parse(m[1]) : m[1].slice(1, -1).replace(/\\(.)/g, "$1"));
  shown.forEach((text) => used.add(text));
  shownBy.push({ file, source, shown });
  for (const m of source.matchAll(inContext)) used.add(`${JSON.parse(m[2])}@${JSON.parse(`"${m[1]}"`)}`);
}
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

afterEach(() => setLanguage("de"));

describe("a text of somebody else", () => {
  it("is never taken for a part of the catalog, whatever it says", () => {
    setLanguage("en");
    for (const text of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(t(text)).toBe(text);
      expect(tIn("agents", text)).toBe(text);
    }
    expect(t("Letzter Fehler: constructor")).not.toContain("function");
    setLanguage("de");
  });
});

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

describe("Catalogs that load with their part", () => {
  // Such a catalog adds itself to `en` when imported. A module that shows one of its texts imports it itself, so the
  // text is English from its first render (no German text before the catalog arrives with some other module).
  // Reviewed exceptions: the module only stores msg() texts that a module importing the catalog shows.
  const storesOnly = new Set([
    "dialogs/troubleshootRules.ts: en-troubleshoot.ts", // the rules' steps; RemoteTroubleshoot.tsx shows them
    // The tours' steps and names: a tour starts only from NewsSpotlight.tsx and HelpPanel.tsx, which import all four.
    "onboarding/newsTour.ts: en-tours34.ts", "onboarding/newsTour.ts: en-whatsnew34.ts", "onboarding/newsTour.ts: en-whatsnew35.ts", "onboarding/newsTour.ts: en-whatsnew36.ts", "onboarding/newsTour.ts: en-whatsnew37.ts",
    // The chapters and the steps of older tours that lead to "Handy & Tablet"; Tour.tsx and HelpPanel.tsx show them.
    "onboarding/tourChapters.ts: en-tour35.ts", "onboarding/newsTour.ts: en-tour35.ts",
  ]);
  it("are imported by every module that shows one of their texts", () => {
    const lazyCatalogs = readdirSync(join(root, "locales")).filter((name) =>
      /\.ts$/.test(name) && readFileSync(join(root, "locales", name), "utf8").includes("if (!(german in en)) en[german] = english;"));
    expect(lazyCatalogs).toEqual(expect.arrayContaining(["en-remote-pc.ts", "en-setup-device.ts", "en-troubleshoot.ts", "en-usb.ts"]));
    const missing: string[] = [];
    for (const catalog of lazyCatalogs) {
      const keys = new Set(readFileSync(join(root, "locales", catalog), "utf8").split(/\r?\n/)
        .flatMap((line) => { const m = /^\s*("(?:[^"\\]|\\.)*")\s*:/.exec(line); return m ? [JSON.parse(m[1]) as string] : []; }));
      const name = catalog.replace(/\.ts$/, "");
      for (const { file, source: text, shown } of shownBy) {
        const shows = [...shown].some((key) => keys.has(key));
        const entry = `${file.slice(root.length + 1).replace(/\\/g, "/")}: ${catalog}`;
        if (shows && !storesOnly.has(entry) && !new RegExp(`^import "(\\.\\./)*(\\./)?locales/${name}";`, "m").test(text)) missing.push(entry);
      }
    }
    expect(missing).toEqual([]);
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
  it("never lets “Wi-Fi” break at its hyphen (a non-breaking hyphen in the shown English)", () => {
    setLanguage("en");
    expect(t("WLAN")).toBe("Wi‑Fi");
    // A whole sentence of the catalog (a text without an entry would stay German and pass for nothing).
    const sentence = "Die App verbindet sich über dein WLAN mit diesem PC. Hier siehst du, ob das Netzwerk dafür bereit ist.";
    expect(en[sentence]).toContain("Wi-Fi");
    expect(t(sentence)).toContain("Wi‑Fi");
    expect(t(sentence)).not.toContain("Wi-Fi");
  });
  it("leaves unknown texts (names, user content) as they are", () => {
    setLanguage("en");
    expect(t("Mein Lieblingsspiel")).toBe("Mein Lieblingsspiel");
    expect(t("")).toBe("");
  });
  it("gives one German word its own English in one place (tIn): the device's „Bedienung“ is Controls, the panel's stays Interaction", () => {
    expect([t("Bedienung"), tIn("device", "Bedienung")]).toEqual(["Bedienung", "Bedienung"]);
    setLanguage("en");
    expect(t("Bedienung")).toBe("Interaction");
    expect(tIn("device", "Bedienung")).toBe("Controls");
    // Without an own entry for that place it is the plain translation.
    expect(tIn("device", "Speichern")).toBe("Save");
  });
  it("translates host messages, also with a variable part", () => {
    setLanguage("en");
    expect(t("Nicht eingerichtet")).toBe("Not set up");
    expect(t("Spotify ist nicht installiert.")).toBe("Spotify is not installed.");
    // A variable part that is itself a known text is translated, too.
    expect(t("Ordner: Laufwerk Q:\\ ist nicht vorhanden.")).toBe("Folder: drive Q:\\ does not exist.");
    // The reason inside a failed step is a text of its own, also one with a variable part.
    expect(t("Schritt 2 („Louder“): Kein Ausgabegerät gefunden.")).toBe("Step 2 (“Louder”): No output device found.");
    expect(t("Schritt 1 („Open a folder“): Ordner: Laufwerk Q:\\ ist nicht vorhanden.")).toBe("Step 1 (“Open a folder”): Folder: drive Q:\\ does not exist.");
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
