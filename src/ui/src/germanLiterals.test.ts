// Heuristic companion to the catalog test in i18n.test.ts: German words in string literals or JSX text outside t()/msg()
// would stay German in the English interface. Umlauts or a short list of common German words count as German; the few
// places where German is meant (host texts the interface compares, German search words, tour selectors on German
// aria-labels) are listed below.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname);
const skip = /(\.test\.tsx?$|^test$|^locales$|^whatsNew\.ts$|^newsTour\.ts$|^i18n\.ts$)/; // tests and their helpers, own English texts or the catalog
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (skip.test(e.name)) return [];
    if (e.isDirectory()) return sources(join(dir, e.name));
    return /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [];
  });
}
const german = /[äöüÄÖÜß]|\b(und|oder|nicht|kein|keine|wird|werden|jetzt|bitte|einrichten|Einstellungen|Seite|Fehler|minimiert|stumm|pausiert|niemand|Uhr|Aus|Akzent|automatisch|tiefer|verringern|umbenennen|exportieren|offene|Anfragen|bzw|usw|ggf|inkl|z\. ?B|d\. ?h|u\. ?a)\b/;
// Intended German: [file, start of the literal].
const allowed: [string, RegExp][] = [
  ["settingsSearch.ts", /./], // search words in both languages
  ["search.ts", /./], // synonyms of the forgiving search in both languages
  // The same for the widgets of the "Phone & Tablet" shelf (alsoCalled): the search reads them, nobody ever sees them. Only
  // plain lower-case words, so a name or a sentence shown there still counts.
  ["devices/studio/shelfItems.ts", /^[a-zäöüß ]+$/],
  // The same for the values, buttons and ready-made widgets of the editor's shelf (editor/custom).
  ["editor/custom/things.ts", /^[a-zäöüß0-9 ]+$/],
  ["editor/custom/widgetDraft.ts", /^[a-zäöüß0-9 ]+$/],
  // And for what a shortcut can do (words): the names people see are msg() texts beside them.
  ["actions/catalogue.ts", /^[a-zäöüß0-9 ]+$/],
  ["editor/shortcuts/deeds.ts", /^[a-zäöüß0-9 ]+$/],
  ["editor/shortcuts/keys.ts", /^(Rück|Nächstes Lied)$/], // names of keys, the German and the English table side by side
  ["startCancelled.ts", /^Dieser Shortcut läuft gerade noch\.$/], // StartCancelledException, compared as it is
  ["security.ts", /^(Windows hat den Programmstart|Update nicht installiert)/], // host texts compared as they are
  ["hardware/SpeedTest.tsx", /^((Cloudflare|LibreSpeed) hat die Messung abgelehnt \(HTTP 403\)\. Wähle |Zu viele Anfragen\. Warte etwas oder)/], // SpeedTestService's errors, compared as they are
  ["gaming/keyRow.ts", /^Discord(?:-Anwendung in den Einstellungen unter Integrationen hinterlegen| wird geprüft)\.$/], // the host's words while Discord was never set up, compared as they are
  ["gaming/values.ts", /^FPS-Messung nicht verfügbar\.$/], // the frame rate's state as the host sends it (compared)
  ["agents/useSend.ts", /^Projektordner existiert nicht\.$/], // the host's refusal of a folder that is gone, compared as it is
  ["agentStatus.ts", /^Bereit \(pausiert\)$/], // Codex status as the host sends it (compared, shown through t())
  ["sensorServiceHint.tsx", /^Der CPU-Sensordienst ist gestoppt\. /], // CpuSensorAccess.ServiceStopped, compared as it is
  ["widgets/powerPlanNames.ts", /^Höchstleistung$/], // Windows' own name of a power plan, compared as it is
  ["tourChapters.ts", /aria-label=/], // tour targets select German aria-labels (the tour translates them)
  ["clock/wordClock.ts", /^[A-ZÄÖÜ]{12}$/], // the German word clock's letter grid: German words on purpose (hidden from screen readers)
  // The phone page's start notices when its interface file did not load or hangs (E-LOAD-FAILED, E-LOAD-TIMEOUT): no
  // catalog is loaded then, so they bring both languages (also the next step on the PC, the same words as boot.js; the
  // English one names the German button too, since the PC's language may differ from the phone's).
  ["remote/loadFailure.ts", /^(EmberDeck ließ sich nicht laden\. Bitte die Seite neu laden\.|Hilft das nicht: (Handy und PC im selben WLAN|Steckt das USB-Kabel noch)\?|EmberDeck lädt ungewöhnlich lange\.|Die Seite wartet weiter\.|Klappt es weiter nicht\? Am PC: Einstellungen|Still not working\? On the PC: .* \(on a German PC: Einstellungen)/],
];

function literals(file: string): string[] {
  const src = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1")
    .replace(/\b(?:t|msg|tIn(?=\("[a-z]+", ))\((?:"[a-z]+", )?\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, "t(X");
  return [...src.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|>([^<>{}\n]*[A-Za-zäöüÄÖÜß][^<>{}\n]*)</g)]
    .map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").trim())
    .filter((s) => german.test(s));
}

// Visible or spoken props (labels, units, the "off" text of a stepper) must not hold words outside t(): any word there
// is checked, not only German-looking ones, because short words like "Uhr", "Aus" or "Akzent" slip past the heuristic
// above. Words that are the same in both languages (units, product names) are listed.
const textProps = /\b(aria-label|aria-description|aria-valuetext|title|placeholder|alt|label|unit|offLabel)=(?:"([^"\n]*)"|\{\s*(?:"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`)\s*\})/g;
// The same props put together with + (`{name + " weiter nach links"}`): the joined literal stays untranslated as well.
const textPropExpressions = /\b(aria-label|aria-description|aria-valuetext|title|placeholder|alt|label|unit|offLabel)=\{([^{}\n]*)\}/g;
const joinedLiteral = /\+\s*(?:"([^"\n]*)"|'([^'\n]*)')|(?:"([^"\n]*)"|'([^'\n]*)')\s*\+/g;
const neutral = new Set(["s", "ms", "min", "GB", "MB", "KB", "CPU", "GPU", "RAM", "VRAM", "Frametime", "GitHub", "Spotify",
  "Wallpaper", "Engine", "Theme", "Tour", "Download", "Upload"]);
const neutralProps: RegExp[] = [/^Sprache · Language$/, /^\[\{"type"/, /^example\.com$/, /^https:\/\/\S+$/]; // the language picker is bilingual; a JSON example; web addresses
/** The fixed text of a template literal: every ${…} (also with braces inside) becomes a space. */
function fixedText(template: string): string {
  let out = "", depth = 0;
  for (let i = 0; i < template.length; i++) {
    if (depth === 0 && template.startsWith("${", i)) { depth = 1; i++; out += " "; continue; }
    if (depth > 0) { if (template[i] === "{") depth++; else if (template[i] === "}") depth--; continue; }
    out += template[i];
  }
  return out;
}
function propLiterals(code: string): string[] {
  const src = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  const plain = [...src.matchAll(textProps)].flatMap((m) => {
    const value = m[2] ?? m[3] ?? m[4] ?? m[5] ?? "";
    const words = fixedText(value).match(/[A-Za-zÄÖÜäöüß]{2,}/g) ?? [];
    if (neutralProps.some((re) => re.test(value)) || words.every((w) => neutral.has(w))) return [];
    return [`${m[1]}=${value}`];
  });
  const joined = [...src.matchAll(textPropExpressions)].flatMap((m) => [...m[2].matchAll(joinedLiteral)].flatMap((j) => {
    const value = (j[1] ?? j[2] ?? j[3] ?? j[4] ?? "").trim();
    const words = value.match(/[A-Za-zÄÖÜäöüß]{2,}/g) ?? [];
    return words.every((w) => neutral.has(w)) ? [] : [`${m[1]}=${value}`];
  }));
  return [...plain, ...joined];
}

describe("German outside the catalog", () => {
  it("appears only where it is meant", () => {
    const found = sources(root).flatMap((file) => {
      const name = file.slice(root.length + 1).replace(/\\/g, "/");
      return literals(file).filter((s) => !allowed.some(([f, re]) => name.endsWith(f) && re.test(s))).map((s) => `${name}: ${s.slice(0, 80)}`);
    });
    expect(found).toEqual([]);
  });

  it("may stand in the helpers of the tests (test/), which no part of the app loads", () => {
    expect(sources(root).filter((file) => /["'](?:\.\.?\/)+test\//.test(readFileSync(file, "utf8"))).map((file) => file.slice(root.length + 1))).toEqual([]);
  });

  it("never stands as plain text in labels, units or the off text of a control", () => {
    const found = sources(root).filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => propLiterals(readFileSync(file, "utf8")).map((s) => `${file.slice(root.length + 1).replace(/\\/g, "/")}: ${s.slice(0, 80)}`));
    expect(found).toEqual([]);
  });

  it("catches the cases that were found in the English interface and lets translated or neutral ones pass", () => {
    expect(["z. B. (a + b) / 2", "Aus", "CPU · 45 %", "zoom.b"].filter((text) => german.test(text))).toEqual(["z. B. (a + b) / 2", "Aus"]);
    expect(propLiterals('<Stepper unit="Uhr" offLabel="Aus" />')).toEqual(["unit=Uhr", "offLabel=Aus"]);
    expect(propLiterals("<button aria-label={`Akzent ${color}`} />")).toEqual(["aria-label=Akzent ${color}"]);
    expect(propLiterals("<button aria-label={`${label} verringern`} />")).toEqual(["aria-label=${label} verringern"]);
    expect(propLiterals('<button aria-label={dockLabels[item] + " weiter nach links"} />')).toEqual(["aria-label=weiter nach links"]);
    expect(propLiterals('<Stepper unit="ms" label="CPU" offLabel={t("Aus")} aria-label={t("{v} tiefer", { v })} />')).toEqual([]);
    expect(propLiterals('<b title={name + " · " + size + " MB"} aria-label={t("{name} weiter nach oben", { name: dockLabels[item] })} />')).toEqual([]);
  });
});
