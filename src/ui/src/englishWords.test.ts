// English has to fit as well as German. The catalog test (i18n.test.ts) makes sure that every text has an English one;
// this one looks into them, whoever shows them (interface, host, setup, installer, Android app, the notices before the
// interface is loaded, the newest release notes): no German word left inside, names of buttons and places quoted in
// English, the same quotation marks everywhere, and words written out ("cannot", not "can't").
import { describe, expect, it } from "vitest";
import { androidPairs, catalogPairs, csharpPairs, earlyPairs, germanWords, installerPairs, newestNotes, wordsOf, type TextPair } from "./test/shownTexts";

const catalogs = catalogPairs(), windows = csharpPairs();
const pairs = [...catalogs, ...earlyPairs(), ...windows, ...installerPairs(), ...androidPairs(), ...newestNotes()];
// What buttons, switches and places are called: the interface's words and the setup's own.
const names = [...catalogs, ...windows.filter(({ where }) => where.startsWith("src/EmberDeck.Setup/"))];
// The phone and the PC can speak different languages, so one hint names the German buttons too, and says so.
const onGermanPc = /\(on a German PC: [^)]*\)/g;
// How a clock is read in parts of Germany and Austria: the English text shows the German words on purpose.
const saidInGerman = /“(?:drei)?viertel drei”/g;

/** German sentences with more than one English: the setup and the interface name the same choices. Single words and short
 * labels may differ by place ("Start" is a page and a phase). */
function withTwoEnglishTexts(texts: readonly TextPair[]) {
  const same = (text: string) => text.replace(/\{[^{}]*\}/g, "{}").replace(/\u2011/g, "-").replace(/[.…]+$/, "").trim();
  const seen = new Map<string, Map<string, string>>();
  for (const { where, german, english } of texts) {
    if (wordsOf(german).length < 4) continue;
    const known = seen.get(same(german)) ?? new Map<string, string>();
    seen.set(same(german), known.set(same(english), known.get(same(english)) ?? where));
  }
  return [...seen].flatMap(([german, known]) => known.size < 2 ? [] : [`${german.slice(0, 120)}: ${[...known].map(([english, where]) => `“${english.slice(0, 120)}” (${where})`).join(" / ")}`]);
}

/** English texts with a German word. */
function withGermanWord(texts: readonly TextPair[], vocabulary: readonly TextPair[]) {
  const german = germanWords(vocabulary);
  return texts.flatMap((pair) => {
    // The same wording in both languages is a name or a unit ("Discord", "{w} × {h}").
    const words = pair.german === pair.english ? [] : german(pair.english.replace(onGermanPc, "").replace(saidInGerman, ""), 1);
    return words.length ? [`${pair.where}: ${words.join(", ")} in “${pair.english.slice(0, 160)}”`] : [];
  });
}

const plain = (name: string) => name.replace(/[.…]+$/, "").trim().toLowerCase();
/** English texts that do not quote the English name of a button or place the German text quotes („Zulassen“ → “Allow”). */
function withoutEnglishName(texts: readonly TextPair[], names: readonly TextPair[]) {
  const english = new Map<string, string[]>();
  for (const name of names) english.set(plain(name.german), [...english.get(plain(name.german)) ?? [], name.english]);
  return texts.flatMap((pair) => {
    const quoted = [...pair.english.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => plain(m[1]));
    return [...pair.german.matchAll(/„([^“”]+)[“”]/g)].flatMap(([, name]) => {
      const known = english.get(plain(name));
      return !known || known.some((e) => quoted.some((q) => q.startsWith(plain(e)))) ? [] : [`${pair.where}: „${name}“ is ${known.map((e) => `“${e}”`).join(" or ")}, not in “${pair.english.slice(0, 160)}”`];
    });
  });
}

/** English texts that name a button or place in German, in quotation marks or as a step of a way („Per USB (Android)“,
 * whose words alone pass as English). A German name that is an English one too ("Start") does not count. */
function withGermanName(texts: readonly TextPair[], names: readonly TextPair[]) {
  const english = new Map(names.map((name) => [plain(name.german), name.english])), ours = new Set(names.map((name) => plain(name.english)));
  return texts.flatMap((pair) => {
    const text = pair.english.replace(onGermanPc, "");
    const named = [...[...text.matchAll(/[“„]([^“”„]+)[“”]/g)].map((m) => m[1]), ...(/[→›]/.test(text) ? text.split(/[→›:]/) : [])];
    return named.flatMap((name) => !english.has(plain(name)) || ours.has(plain(name)) ? [] : [`${pair.where}: “${name.trim()}” is “${english.get(plain(name))}” in “${pair.english.slice(0, 160)}”`]);
  });
}

/** What stays short: the set phrases for news and for the box that ends a question, an answer in the user's own voice and the texts of the usage question, which
 * docs/usage-consent-text.md keeps word for word. */
const keptShort = /\bwhat's[ -]new\b|\bdon't ask again\b|\bI'm already in\b|\bGlad you're on board\b|\bThe community numbers can't be reached\b/gi;
const shortForm = /\b[a-z]+n't\b|\bI'm\b|\b(?:I|you|we|they)'(?:re|ve|ll|d)\b|\b(?:it|that|what|who|where|there|here|he|she|let)'(?:s|ll|d)\b/i;
const withShortForm = (texts: readonly TextPair[]) => texts.filter(({ english }) => shortForm.test(english.replace(keptShort, ""))).map(({ where, english }) => `${where}: ${english}`);

describe("English texts", () => {
  it("hold no German word", () => {
    // A word both languages use belongs to `shared` in test/shownTexts.ts.
    expect(pairs.length).toBeGreaterThan(5000);
    // The names of the steps stand in a table of their own form.
    expect(windows.filter(({ where }) => where.includes("/StepTable.cs:")).length).toBeGreaterThan(80);
    expect(withGermanWord(pairs, pairs)).toEqual([]);
  });

  it("quote buttons and places by their English name", () => {
    expect(withoutEnglishName(pairs, names)).toEqual([]);
    expect(withGermanName(pairs, names)).toEqual([]);
  });

  it("say one sentence one way, in the interface, the host's windows and the setup", () => {
    expect(withTwoEnglishTexts(pairs)).toEqual([]);
  });

  it("use curly quotation marks, as the German ones do, and a straight apostrophe", () => {
    // The installer's few texts stand in Windows' own setup dialogs: straight marks there, in both languages.
    expect(pairs.filter(({ where, english }) => (where.startsWith("installer/") ? /[‘’“”]/ : /["‘’]/).test(english)).map(({ where, english }) => `${where}: ${english}`)).toEqual([]);
    // Android's own spelling (\' and &amp;) is read as the phone shows it.
    const android = androidPairs();
    expect(android.filter(({ german, english }) => /\\|&\w+;/.test(german + english)).map(({ where }) => where)).toEqual([]);
    expect(android.filter(({ english }) => /[a-z]'s\b/.test(english)).length).toBeGreaterThan(3);
  });

  it("write their words out instead of using short forms", () => {
    expect(withShortForm(pairs)).toEqual([]);
  });

  it("are caught when a word or a name stays German", () => {
    const pair = (german: string, english: string): TextPair => ({ where: "x", german, english });
    const allow = pair("Freigeben", "Allow");
    const texts = [allow, pair("Firewall freigeben", "Allow firewall rule"), pair("Erneut freigeben", "Allow again"), pair("Discord", "Discord")];
    const left = pair("Erneut „Freigeben“ wählen.", "Choose “Freigeben” again.");
    expect(withGermanWord([left], [...texts, left])).toHaveLength(1);
    expect(withoutEnglishName([left], texts)).toHaveLength(1);
    const right = pair("Erneut „Freigeben“ wählen.", "Choose “Allow” again.");
    expect(withGermanWord([right, ...texts], [...texts, right])).toEqual([]);
    expect(withoutEnglishName([right], texts)).toEqual([]);
    const cable = [pair("Per USB (Android)", "Over USB (Android)"), pair("Start", "Start")];
    const named = (english: string) => withGermanName([pair("Ist das Kabel erlaubt?", english)], cable).length;
    expect([named("Is “Per USB (Android)” on?"), named("On the PC: Settings → Per USB (Android)."), named("Is “Over USB (Android)” on? “Start” again.")]).toEqual([1, 1, 0]);
    expect(named("Settings → Over USB (Android) (on a German PC: Einstellungen → „Per USB (Android)“)")).toBe(0);
    const twice = [pair("Du bestimmst jeden Punkt einzeln.", "You decide on each item."), pair("Du bestimmst jeden Punkt einzeln", "You decide on every point")];
    expect(withTwoEnglishTexts(twice)).toHaveLength(1);
    expect(withTwoEnglishTexts([twice[0], { ...twice[0], where: "y" }])).toEqual([]);
  });

  it("are caught when they use a short form, and may own something or tell what's new", () => {
    const found = (english: string) => withShortForm([{ where: "x", german: "", english }]).length > 0;
    for (const text of ["Can't see it?", "It isn't there yet.", "That's where you allow it.", "You'll see it.", "I'm not in", "Let's go"]) expect(found(text), text).toBe(true);
    for (const text of ["You cannot see it.", "The phone's own brightness", "Your friends' games", "Show what's new", "Earlier what's-new tours", "I'm already in"]) expect(found(text), text).toBe(false);
  });
});
