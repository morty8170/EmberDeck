// Signs nobody sees in a text of an agent or of another program: one list for the approval dialog, for code in an answer and
// for running text, checked over every character Unicode has. Texts are invented.
import { describe, expect, it } from "vitest";
import { apart, readable } from "./agents/plainText";
import { revealHidden } from "./externalApproval";

const hex = (code: number) => code.toString(16).toUpperCase().padStart(4, "0");
/** Signs of Arabic, Syriac and Kaithi that stand around a number: format characters by name, but everybody sees them. */
const seen = new Set([0x600, 0x601, 0x602, 0x603, 0x604, 0x605, 0x6dd, 0x70f, 0x890, 0x891, 0x8e2, 0x110bd, 0x110cd]);
const unseen = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cc}\p{Cf}\u2028\u2029]/u;

describe("signs nobody sees", () => {
  it("are all marked in code and all left out of running text, whatever Unicode calls them", () => {
    const missed: string[] = [], tooMuch: string[] = [];
    let found = 0;
    for (let code = 0; code <= 0x10ffff; code++) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const sign = String.fromCodePoint(code), text = `a${sign}b`, hides = unseen.test(sign) && !seen.has(code) && code !== 9 && code !== 10;
      const shown = revealHidden(text), words = readable(text);
      if (hides) { found++; if (shown.text !== `a⟦U+${hex(code)}⟧b` || !shown.hidden || words !== "ab") missed.push(hex(code)); }
      else if (shown.text !== text || shown.hidden || words !== text) tooMuch.push(hex(code));
    }
    expect(missed).toEqual([]);
    expect(tooMuch).toEqual([]);
    // Every plane was looked at: the tag characters and variation selectors of plane 14 alone are 4,096.
    expect(found).toBeGreaterThan(4_200);
  });

  it("include those a command was hidden with in tests", () => {
    for (const code of [0x34f, 0x115f, 0x1160, 0x180b, 0x180f, 0x200b, 0x200c, 0x200d, 0x2028, 0x2029, 0x202e, 0x2065, 0x3164, 0xfe00, 0xfe0e, 0xfe0f, 0xffa0, 0xfff0, 0xfff9, 0xfffb, 0x1bca0, 0x13430, 0x1d173, 0xe0000, 0xe0041, 0xe007f, 0xe0100, 0xe01ef])
      expect([hex(code), revealHidden(`npm install chart.js${String.fromCodePoint(code)}`).hidden]).toEqual([hex(code), true]);
  });

  it("are no part of an ordinary emoji: it stays as it is, in code too", () => {
    for (const text of ["console.log(\"⚠️ Achtung\");", "❤️ 👨‍👩‍👧 🏳️‍🌈 👁️‍🗨️ 🧑🏽‍🤝‍🧑🏻 ❤️‍🔥 1️⃣ #️⃣ ☝🏽 😀 🇩🇪 ©️"]) {
      expect(revealHidden(text)).toEqual({ text, hidden: false });
      expect(readable(text)).toBe(text);
    }
  });

  it("count as soon as they are more than an emoji needs", () => {
    expect(revealHidden("⚠️\uFE0F").text).toBe("⚠️⟦U+FE0F⟧");
    expect(revealHidden("a\uFE0F 1\uFE0F").text).toBe("a⟦U+FE0F⟧ 1⟦U+FE0F⟧");
    expect(revealHidden("😀\u200D rm").text).toBe("😀⟦U+200D⟧ rm");
    expect(revealHidden("👨\u200D\u200D👩").text).toBe("👨⟦U+200D⟧⟦U+200D⟧👩");
    expect(readable("a\u200Db ⚠️\u{E0100}")).toBe("ab ⚠️");
  });

  it("leave Arabic, Hebrew, Persian and Hindi as they are written", () => {
    for (const text of ["\u0645\u0631\u062D\u0628\u0627 123", "\u05E9\u05DC\u05D5\u05DD (\u05E2\u05D5\u05DC\u05DD)", "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645", "\u0915\u094D\u200D\u0937", "\u06DD\u0661\u0662"]) expect(readable(text)).toBe(text);
    // Between other letters the same sign says nothing and only hides something. In code it is always shown.
    expect(readable("pay\u200Cpal \u0645\u06CC\u200C")).toBe("paypal \u0645\u06CC");
    expect(revealHidden("\u0645\u06CC\u200C\u062E").text).toBe("\u0645\u06CC⟦U+200C⟧\u062E");
    expect(apart("\u05D0\u05D1")).toBe("\u2068\u05D0\u05D1\u2069");
  });

  it("are looked for in time with the length, whatever the text", () => {
    for (const text of ["👨\u200D".repeat(60_000), "\u200B".repeat(200_000), "⚠️".repeat(100_000), "1\uFE0F".repeat(100_000), "\u0645\u200C".repeat(100_000)]) {
      const start = performance.now();
      revealHidden(text); readable(text);
      expect(performance.now() - start).toBeLessThan(1_500);
    }
  });
});
