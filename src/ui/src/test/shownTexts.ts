// Every text EmberDeck shows, for the tests about wording (areaNames, englishWords, hostTexts): read from the sources,
// each with its file and line, so a failing test names the place. For tests only, never part of the app.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { releases } from "../onboarding/whatsNew";

const repository = join(__dirname, "../../../..");
/** Files below a folder (both as paths from the repository) whose name fits. */
export function filesIn(folder: string, name: RegExp): string[] {
  const dir = join(repository, folder);
  return !existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return /^(bin|obj|dist|build|node_modules)$/.test(entry.name) ? [] : filesIn(path, name);
    return name.test(entry.name) ? [path] : [];
  });
}
export const read = (file: string) => readFileSync(join(repository, file), "utf8");
const at = (file: string, source: string, index: number) => `${file}:${source.slice(0, index).split("\n").length}`;

/** A text in one language or, with `other`, side by side in both. */
export interface ShownText { where: string; text: string }
export interface TextPair { where: string; german: string; english: string }

// ---- The interface: German in the sources, English in the catalogs ----
const locales = "src/ui/src/locales";
const entry = /("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")/g;
/** Every entry of the English catalogs; the key of a text with its own place ("Bedienung@device") without that place. */
export function catalogPairs(): TextPair[] {
  return filesIn(locales, /\.ts$/).filter((file) => !file.endsWith(".test.ts")).flatMap((file) => {
    const source = read(file);
    return [...source.matchAll(entry)].map((m) => ({
      where: at(file, source, m.index), german: (JSON.parse(m[1]) as string).replace(/@\w+$/, ""), english: JSON.parse(m[2]) as string,
    }));
  });
}
const marked = /\b(?:(?:t|msg)\(|tIn\(\s*"(?:[^"\\]|\\.)*"\s*,)\s*("(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.)*`)/g;
/** Every text the interface translates, where the code shows or stores it. */
export function interfaceTexts(): ShownText[] {
  return filesIn("src/ui/src", /\.tsx?$/).filter((file) => !file.startsWith(locales) && !/\.test\.tsx?$/.test(file)).flatMap((file) => {
    const source = read(file);
    return [...source.matchAll(marked)].map((m) => ({
      where: at(file, source, m.index), text: m[1][0] === "\"" ? JSON.parse(m[1]) as string : m[1].slice(1, -1).replace(/\\(.)/g, "$1"),
    }));
  });
}
/** The notes of the version in the works; older ones keep the names their version had. */
export function newestNotes(): TextPair[] {
  const { version, de, en, details } = releases[0];
  const lists = [[de, en], ...(["added", "changed", "fixed"] as const).map((group) => [details?.de[group] ?? [], details?.en[group] ?? []])];
  return lists.flatMap(([german, english]) => german.map((text, i) => ({ where: `src/ui/src/onboarding/whatsNew.ts (${version})`, german: text, english: english[i] ?? "" })));
}

// ---- The host and the setup: C# ----
const csharp = (folder: string) => filesIn(folder, /\.cs$/);
const literal = String.raw`(\$@|@\$|\$|@)?"((?:[^"\\\n]|\\.)*)"`;
const unescape = (raw: string) => raw.replace(/\\(?:u([0-9a-fA-F]{4})|([\s\S]))/g, (_, hex: string | undefined, sign: string) =>
  hex ? String.fromCharCode(parseInt(hex, 16)) : sign === "n" ? "\n" : sign === "t" ? "\t" : sign);
/** A row of the host's table of steps (StepTable.cs): its last two texts are the name in both languages. */
const stepRow = String.raw`\bnew\((?="[a-z]+", (?:null|"[a-z]+"), "[a-z]+", StepNeeds\.)`;
/** Texts that stand side by side in both languages: Loc.T(de, en), w.T(de, en), L.T(de, en), new(de, en) and the steps' names. */
export function csharpPairs(): TextPair[] {
  const call = new RegExp(String.raw`(?:(?:\b(?:Loc|L|w)\.T|\bnew)\(\s*|${stepRow}[^\n]*StepValue\.\w+,\s*)${literal}\s*,\s*${literal}\s*\)`, "g");
  return [...csharp("src/EmberDeck"), ...csharp("src/EmberDeck.Setup")].flatMap((file) => {
    const source = read(file);
    return [...source.matchAll(call)].map((m) => ({ where: at(file, source, m.index), german: unescape(m[2]), english: unescape(m[4]) }));
  });
}
/** Where a call's brackets begin and end, for every call the pattern finds (it ends with the opening bracket). */
function calls(source: string, start: RegExp): [number, number][] {
  return [...source.matchAll(start)].map((m) => {
    let depth = 0, i = m.index + m[0].length - 1;
    for (; i < source.length; i++) {
      if (source[i] === "\"") {
        const verbatim = source[i - 1] === "@";
        for (i++; i < source.length && source[i] !== "\""; i++) if (!verbatim && source[i] === "\\") i++;
      } else if (source[i] === "(") depth++;
      else if (source[i] === ")" && --depth === 0) break;
    }
    return [m.index, i];
  });
}
/** `paired`: in a call with the other language beside it (Loc.T, w.T, L.T, a row of the steps); `logged`: only written to the log (Log.*);
 * `part`: joined with + to a longer text, or cut where a value of an interpolated string holds a string of its own. */
export interface CsharpText extends ShownText { paired: boolean; logged: boolean; part: boolean }
/** Every string of a C# folder outside comments, each value of an interpolated one as "{}". */
export function csharpTexts(folder: string): CsharpText[] {
  return csharp(folder).flatMap((file) => {
    const source = read(file), pairs = [...calls(source, /\b(?:Loc|L|w)\.T\(/g), ...calls(source, new RegExp(stepRow, "g"))], logs = calls(source, /\bLog\.\w+\(/g);
    const inside = (spans: [number, number][], index: number) => spans.some(([from, to]) => index > from && index < to);
    return [...source.matchAll(new RegExp(literal, "g"))].flatMap((m) => {
      const line = source.slice(source.lastIndexOf("\n", m.index) + 1, m.index);
      if (/^\s*(?:\/\/|\/?\*)/.test(line) || /(?:^|\s)\/\/\s/.test(line.replace(/"(?:[^"\\]|\\.)*"/g, ""))) return [];
      const whole = unescape(m[2]).replace(/\{[^{}]*\}/g, "{}"), text = m[1]?.includes("$") ? whole.replace(/\{(?!\})[^{}]*$/, "") : unescape(m[2]);
      const part = text.length < whole.length || /\+\s*$/.test(line) || /^\s*\+/.test(source.slice(m.index + m[0].length, m.index + m[0].length + 40));
      return [{ where: at(file, source, m.index), text, part, paired: inside(pairs, m.index), logged: inside(logs, m.index) }];
    });
  });
}

// ---- Before the catalogs ----
/** Files that load before the catalogs and so hold their few texts in both languages themselves. */
export const earlyFiles = ["src/ui/public/assets/boot.js", "src/ui/src/remote/loadFailure.ts"];
/** Their texts side by side: `german ? "…" : "…"`, and boot.js's two lists with the same entries in the same order. */
export function earlyPairs(): TextPair[] {
  return earlyFiles.flatMap((file) => {
    const source = read(file), strings = (list = "") => [...list.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)];
    const lists = /\bde \? (\{[\s\S]*?\n\s*\}) : (\{[\s\S]*?\n\s*\});/.exec(source);
    const german = strings(lists?.[1]), english = strings(lists?.[2]);
    if (german.length !== english.length) throw new Error(`${file}: its two languages do not have the same texts`);
    return [
      ...[...source.matchAll(/\bgerman \?\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")/g)]
        .map((m) => ({ where: at(file, source, m.index), german: JSON.parse(m[1]) as string, english: JSON.parse(m[2]) as string })),
      ...english.map((m, i) => ({ where: at(file, source, source.indexOf(m[0], lists!.index + lists![0].lastIndexOf(lists![2]))), german: german[i][1], english: m[1] })),
    ];
  });
}

// ---- The EmberDeck app for Android and Windows' own setup texts ----
/** The app's texts (res/values and values-de) as the phone shows them: Android writes an apostrophe as \' and "&" as &amp;. */
export function androidPairs(): TextPair[] {
  const signs: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "\\n": "\n" };
  const shown = (text: string) => text.replace(/&(?:amp|lt|gt);|\\[\s\S]/g, (sign) => signs[sign] ?? sign.slice(1));
  const strings = (file: string) => new Map([...read(file).matchAll(/<string name="(\w+)"[^>]*>([\s\S]*?)<\/string>/g)].map((m) => [m[1], shown(m[2])]));
  const english = strings("android/res/values/strings.xml"), german = strings("android/res/values-de/strings.xml");
  return [...english].map(([name, text]) => ({ where: `android/res/values/strings.xml (${name})`, german: german.get(name) ?? text, english: text }));
}
/** The lines "german.Name=…" and "english.Name=…" of the installer. */
export function installerPairs(): TextPair[] {
  return filesIn("installer", /\.iss$/).flatMap((file) => {
    const source = read(file);
    const lines = (language: string) => new Map([...source.matchAll(new RegExp(`^${language}\\.(\\w+)=(.*?)\\r?$`, "gm"))].map((m) => [m[1], m] as const));
    const german = lines("german"), english = lines("english");
    return [...new Set([...german.keys(), ...english.keys()])].map((name) => {
      const de = german.get(name) ?? english.get(name)!, en = english.get(name) ?? de;
      return { where: at(file, source, en.index), german: de[2], english: en[2] };
    });
  });
}

// ---- German or English? ----
// Words both languages use, with the reason where it is not plain: they never count as German.
const shared = new Set([
  "adapters", "art", "fast", "links", "pro", "raster", "stand", "symbol", "tag",
  "am", // 7 am
  "dir", // --data-dir
  "ins", // the key Ins
  "pcs",
]);
export const wordsOf = (text: string) => text.replace(/\{[^{}]*\}/g, " ").match(/\p{L}[\p{L}\p{M}]+/gu) ?? [];
/** Tells German words by the texts themselves: a word that several German texts use and (nearly) no English one.
 * `own`: how many of the English texts with the word are the one asked about. */
export function germanWords(pairs: readonly TextPair[]) {
  const german = new Map<string, number>(), english = new Map<string, number>();
  const count = (into: Map<string, number>, text: string) =>
    new Set(wordsOf(text).map((word) => word.toLowerCase())).forEach((word) => into.set(word, (into.get(word) ?? 0) + 1));
  for (const pair of pairs) { count(german, pair.german); count(english, pair.english); }
  return (text: string, own = 0) => [...new Set(wordsOf(text))].filter((word) => {
    const key = word.toLowerCase(), uses = german.get(key) ?? 0;
    return uses >= 3 && !shared.has(key) && (english.get(key) ?? 0) - own <= Math.floor(uses / 10);
  });
}
