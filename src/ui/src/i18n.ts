// Interface language (German or English).
//
// German is the source language: texts are written in German in the code and translated through the English
// catalogs in ./locales. t() translates at render time; msg() only marks a text that is stored in data (presets,
// labels, tour chapters) so the catalog check finds it, and t() translates it where it is shown.
// Status texts from the host stay German on purpose (the interface compares them, e.g. "Verbunden"); they are
// translated where they are shown, through the host catalog and its patterns ("{0}" stands for a variable part).
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";

export type Language = "de" | "en";
export const languages: readonly { id: Language; name: string }[] = [
  { id: "de", name: "Deutsch" },
  { id: "en", name: "English" },
];

let current: Language = "de";
export const language = (): Language => current;
export function setLanguage(next: Language) {
  current = next;
  if (typeof document !== "undefined") document.documentElement.lang = next;
}

// A language change remounts the interface (DeckContext); the settings section it was made in opens again.
let reopen: string | null = null;
export const reopenAfterLanguageChange = (settingsTab: string) => { reopen = settingsTab; };
export const takeReopen = () => { const tab = reopen; reopen = null; return tab; };

/** German for a German Windows (or setup choice), English for every other language. */
export function detectLanguage(hint?: string | null): Language {
  const tag = (hint || (typeof navigator !== "undefined" ? navigator.language : "") || "").toLowerCase();
  return tag.startsWith("de") ? "de" : "en";
}
export const isLanguage = (value: unknown): value is Language => value === "de" || value === "en";

/** Locale for dates and numbers: German, or the Windows English variant (British English when Windows is not English). */
export function locale(): string {
  if (current === "de") return "de-DE";
  const tag = typeof navigator !== "undefined" ? navigator.language : "";
  return /^en(-|$)/i.test(tag) ? tag : "en-GB";
}

type Vars = Record<string, unknown>;
const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? String(vars[key]) : all)) : text;

/** The English of a text; undefined where the catalog has none. Some texts are somebody else's (an error, a name): none of them
 * may find what every object has ("constructor"). */
const inEnglish = (text: string): string | undefined => Object.hasOwn(en, text) ? en[text] : Object.hasOwn(enHost, text) ? enHost[text] : undefined;

/** Host texts with a variable part, compiled once: "Fehler: {0}" matches "Fehler: HTTP 401". */
let patterns: { match: RegExp; to: string; keys: string[] }[] | null = null;
function compiled() {
  if (patterns) return patterns;
  patterns = Object.entries(enHost).filter(([from]) => /\{\w+\}/.test(from)).map(([from, to]) => {
    const keys: string[] = [];
    const source = from.split(/(\{\w+\})/).map((part) => {
      const key = /^\{(\w+)\}$/.exec(part)?.[1];
      if (key) { keys.push(key); return "(.+?)"; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }).join("");
    return { match: new RegExp(`^${source}$`, "s"), to, keys };
  });
  return patterns;
}
function fromPattern(text: string): string | undefined {
  for (const p of compiled()) {
    const m = p.match.exec(text);
    if (!m) continue;
    const vars: Vars = {};
    // "{reason}" is a host text of its own, which can have a variable part, too.
    p.keys.forEach((key, i) => { const part = m[i + 1]; vars[key] = inEnglish(part) ?? (key === "reason" ? fromPattern(part) : undefined) ?? part; });
    return fill(p.to, vars);
  }
  return undefined;
}

/** "Wi-Fi" and "USB-Debugging" never break at their hyphen ("Wi-" at a line end, "Fi" on the next): a non-breaking hyphen
 * (U+2011). The search folds it like any punctuation (search.ts). */
const keepWords = (text: string) => text.replace(/\b(Wi|USB)-(Fi|Debugging)\b/g, "$1\u2011$2");

/** The percent sign behind a number, as the interface language writes it: German "62 %" with a narrow space that never
 * breaks, English "62%". Decided here alone: t() writes it in sentences, percent() (numberFormat.ts) for a value of its own. */
export const percentSign = (): string => (current === "de" ? "\u202f%" : "%");
const keepPercent = (text: string) => text.includes("%") ? text.replace(/(\d)[ \u00a0\u202f]?%(?![\w%])/g, `$1${percentSign()}`) : text;

/** Translates a German interface text; {name} placeholders are filled from vars in both languages. */
export function t(text: string, vars?: Vars): string {
  if (!text) return text;
  if (current === "de") return keepWords(keepPercent(fill(text, vars)));
  return keepWords(keepPercent(fill(inEnglish(text) ?? fromPattern(text) ?? text, vars)));
}

/** One German word with two meanings needs another English text in one place: `tIn("device", "Bedienung")` looks up
 * "Bedienung@device" in the English catalogs first (the device setting: "Controls"), else translates like t() (the
 * widget settings' section keeps "Interaction"). German shows the text as it is. src/i18n.test.ts checks these keys. */
export function tIn(context: string, text: string, vars?: Vars): string {
  const own = current === "de" || !text ? undefined : en[`${text}@${context}`];
  return own === undefined ? t(text, vars) : keepWords(keepPercent(fill(own, vars)));
}

/** Marks a German text stored in data; it is translated with t() where it is shown. */
export const msg = <T extends string>(text: T): T => text;

/** German labels in module data that translate on every read (modeLabels.gaming is always in the current language). */
export function labels<T extends Record<string, string>>(source: T): T {
  const out = {} as T;
  for (const key of Object.keys(source) as (keyof T)[]) Object.defineProperty(out, key, { enumerable: true, get: () => t(source[key]) });
  return out;
}

/** The same for chosen text fields of an object in module data (catalog entries, presets, tour chapters). */
export function localize<T extends object>(item: T, fields: readonly (keyof T)[]): T {
  for (const field of fields) {
    const value = item[field];
    if (typeof value === "string") Object.defineProperty(item, field, { enumerable: true, configurable: true, get: () => t(value) });
  }
  return item;
}
