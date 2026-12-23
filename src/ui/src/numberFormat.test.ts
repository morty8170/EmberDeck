// The percent sign in both languages: "62 %" in German (a narrow space that never breaks), "62%" in English. One place
// decides it (percentSign in i18n.ts); the second half of this file finds a value that writes the sign by itself again.
import { afterEach, describe, expect, it } from "vitest";
import { percentSign, setLanguage, t } from "./i18n";
import { en } from "./locales/en";
import { enHost } from "./locales/en-host";
import { num, percent, percentChange, unitText, withUnit } from "./numberFormat";
import { csharpPairs, filesIn, read } from "./test/shownTexts";

afterEach(() => setLanguage("de"));

describe("the percent sign", () => {
  it("keeps a narrow space in German and none in English", () => {
    expect([percent(62), percent(2.5), percent(2.54), percent(62.4, 0), percent(4, 1)]).toEqual(["62\u202f%", "2,5\u202f%", "2,5\u202f%", "62\u202f%", "4,0\u202f%"]);
    expect([percentChange(3.42), percentChange(-1.1), percentChange(0), percentChange(124.6, 0)]).toEqual(["+3,42\u202f%", "-1,10\u202f%", "0,00\u202f%", "+125\u202f%"]);
    expect([withUnit("62", "%"), withUnit("45", "°C"), withUnit("7"), unitText("%"), unitText("GB"), percentSign()]).toEqual(["62\u202f%", "45 °C", "7", "\u202f%", "GB", "\u202f%"]);
    setLanguage("en");
    expect([percent(62), percent(2.5), percent(62.4, 0), percent(4, 1)]).toEqual(["62%", "2.5%", "62%", "4.0%"]);
    expect([percentChange(3.42), percentChange(-1.1), percentChange(0), percentChange(124.6, 0)]).toEqual(["+3.42%", "-1.10%", "0.00%", "+125%"]);
    expect([withUnit("62", "%"), withUnit("45", "°C"), unitText("%"), unitText("GB"), percentSign()]).toEqual(["62%", "45 °C", "%", "GB", "%"]);
    expect(num(15.25, 1)).toBe("15.3");
  });

  it("is written the same way in sentences, also in those of the host", () => {
    const used = () => t("{percent} % genutzt", { percent: 42 }), life = () => t("Lebensdauer {n}\u00a0%", { n: 98 });
    const battery = () => t("Noch 15 %. Bald aufladen."), drive = () => t("C:\\ belegt: 95 % · Schwelle 90 %");
    expect([used(), life(), battery(), drive()]).toEqual(["42\u202f% genutzt", "Lebensdauer 98\u202f%", "Noch 15\u202f%. Bald aufladen.", "C:\\ belegt: 95\u202f% · Schwelle 90\u202f%"]);
    setLanguage("en");
    expect([used(), battery(), drive()]).toEqual(["42% used", "15% left. Charge soon.", "C:\\ used: 95% · threshold 90%"]);
    expect(life()).toMatch(/ 98%$/);
  });
});

/** The code without comments, and without the texts t() writes the sign in itself. */
const code = (file: string) => read(file)
  .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
  .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1")
  .replace(/\b(?:t|msg|tIn)\((?:"[a-z]+", )?\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g, "t(X");
/** What only a value on the screen looks like; "100%" and `${x}%` alone are lengths of a style. */
const byItself: [string, RegExp][] = [
  ["a space before the sign: percent()", /\}[ \u00a0\u202f]%|\d[ \u00a0\u202f]%(?=["'`<])/],
  ["text right after a value: percent()", /\}%\s*(?:<|\{|\n)/],
  ["a sign added to a value: percent()", /\+ ?["'`]\s?%["'`]/],
  ["a sign in an element of its own: percentSign()", />\s*%\s*</],
  ["a spoken or shown property: percent()", /\b(?:aria-\w+|title|label|alt|placeholder)=\{[^{}\n]*`[^`\n]*\}%/],
  ["Intl's own percent: percent() or percentChange()", /style: ?["']percent["']/],
  ["a unit as it is: unitText() or withUnit()", /(?:[>}]|\} ?\$)\{(?:[\w.?]+\.)?unit\}/],
];
/** Units that are never a percent sign: the frame time of a game (ms); a large value's "ms", "Mbit/s" or "von 1 TB" in the sheets. */
const other = new Set(["src/ui/src/widgets/GamesDirect.tsx", "src/ui/src/widgets/ReadOnlyDirect.tsx"]);

describe("a value never writes the percent sign by itself", () => {
  it("in the interface's code", () => {
    const files = filesIn("src/ui/src", /\.tsx?$/).filter((file) => !/\.test\.|\/(?:locales|test)\/|\/(?:i18n|numberFormat|whatsNew)\.ts$/.test(file));
    expect(files.length).toBeGreaterThan(300);
    const found = files.flatMap((file) => {
      const source = code(file);
      return byItself.flatMap(([why, pattern]) => [...source.matchAll(new RegExp(pattern, "g"))]
        .filter(() => !(other.has(file) && why.startsWith("a unit")))
        .map((m) => `${file}:${source.slice(0, m.index).split("\n").length} ${m[0].trim()} – ${why}`));
    });
    expect(found).toEqual([]);
  });

  it("and English leaves out the space, in the catalogs, the host and the setup", () => {
    const spaced = /[\d}][ \u00a0\u202f]%/;
    expect(Object.entries({ ...en, ...enHost }).filter(([, english]) => spaced.test(english))).toEqual([]);
    expect(csharpPairs().filter(({ english }) => spaced.test(english)).map(({ where, english }) => `${where} ${english}`)).toEqual([]);
  });

  it("finds each of these ways", () => {
    const ways = ["<b>{used} %</b>", "`${used} %`", "<output>{level}%</output>", "level + \" %\"", "{value}<small>%</small>", "aria-valuetext={`${level}%`}",
      "toLocaleString(locale(), { style: \"percent\" })", "<small>{unit}</small>", "`${value} ${item.unit}`"];
    expect(ways.filter((way) => !byItself.some(([, pattern]) => pattern.test(way)))).toEqual([]);
    expect(["width: `${level}%`", "style={{ width: `${level}%` }}", "height: \"100%\"", "translate(${x}%, 0)"].filter((style) => byItself.some(([, pattern]) => pattern.test(style)))).toEqual([]);
  });
});
