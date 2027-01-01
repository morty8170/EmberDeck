// Agents' answers read as parts: what they really write, what must never become more than text, and that no text – however
// long or odd – holds up the interface. Texts are invented.
import { describe, expect, it } from "vitest";
import { apart, cleanLine, readable } from "./plainText";
import { languageName, maxText, parseAnswer, parseInline, plainOf, shownAddress, webAddress, type Block, type Inline } from "./markdown";

const bare = (blocks: Block[]): unknown[] => blocks.map(({ raw: _raw, ...block }) => block.kind === "list" ? { ...block, items: block.items.map((item) => ({ ...item, of: bare(item.of) })) } : block.kind === "quote" ? { ...block, of: bare(block.of) } : block);
const parse = (text: string) => bare(parseAnswer(text));
const kinds = (text: string) => parseAnswer(text).map((block) => block.kind);
const text = (value: string) => ({ kind: "text", text: value });
/** Everything a person could read of it, to see that nothing got lost. */
function words(blocks: Block[]): string {
  return blocks.map((block) => block.kind === "list" ? block.items.map((item) => words(item.of)).join("\n") : block.kind === "quote" ? words(block.of) : block.kind === "table" ? [block.head, ...block.rows].flat().join(" ") : block.kind === "rule" ? "" : block.text).join("\n");
}

describe("parts of an answer", () => {
  it("are paragraphs, headings and rules", () => {
    expect(parse("Erster Satz.\nZweite Zeile.\n\n## Neu ##\n\n---\nEnde #1")).toEqual([
      text("Erster Satz.\nZweite Zeile."), { kind: "heading", level: 2, text: "Neu" }, { kind: "rule" }, text("Ende #1"),
    ]);
    expect(parse("# C#\n#kein Titel\n####### auch nicht")).toEqual([{ kind: "heading", level: 1, text: "C#" }, text("#kein Titel\n####### auch nicht")]);
    expect(parse("")).toEqual([]);
    expect(parse("\n \n")).toEqual([]);
  });

  it("are code blocks with their language, also one that is still being written", () => {
    expect(parse("Davor\n```ts title=x\nconst a = 1;\n\n  b();\n```\nDanach")).toEqual([text("Davor"), { kind: "code", language: "ts title=x", text: "const a = 1;\n\n  b();" }, text("Danach")]);
    expect(parse("~~~\n```\n~~~")).toEqual([{ kind: "code", language: "", text: "```" }]);
    expect(parse("```\nnoch offen\n# kein Titel")).toEqual([{ kind: "code", language: "", text: "noch offen\n# kein Titel" }]);
    expect(parse("```")).toEqual([{ kind: "code", language: "", text: "" }]);
    expect(parse("Text:\n\n    eingerückt\n      mehr\n\n    Ende\n\nWeiter")).toEqual([text("Text:"), { kind: "code", language: "", text: "eingerückt\n  mehr\n\nEnde" }, text("Weiter")]);
    // Three signs with more of them behind are code in a sentence.
    expect(kinds("```a``` steht da")).toEqual(["text"]);
  });

  it("are lists, with lists and code inside them", () => {
    expect(parse("- eins\n- zwei\n  weiter\n\n  neuer Absatz\n  - tiefer\n- drei")).toEqual([{ kind: "list", ordered: false, start: 1, items: [
      { done: null, of: [text("eins")] },
      { done: null, of: [text("zwei\nweiter"), text("neuer Absatz"), { kind: "list", ordered: false, start: 1, items: [{ done: null, of: [text("tiefer")] }] }] },
      { done: null, of: [text("drei")] },
    ] }]);
    expect(parse("1. Bauen:\n   ```bash\n   npm run build\n   ```\n2. Testen")).toEqual([{ kind: "list", ordered: true, start: 1, items: [
      { done: null, of: [text("Bauen:"), { kind: "code", language: "bash", text: "npm run build" }] }, { done: null, of: [text("Testen")] },
    ] }]);
    // Agents often indent less than Markdown asks for.
    expect(parse("1. Eins\n  - innen\n2. Zwei")).toMatchObject([{ items: [{ of: [text("Eins"), { kind: "list" }] }, { of: [text("Zwei")] }] }]);
    expect(parse("- [x] fertig\n- [ ] offen\n- [y] Text")).toMatchObject([{ items: [{ done: true, of: [text("fertig")] }, { done: false, of: [text("offen")] }, { done: null, of: [text("[y] Text")] }] }]);
  });

  it("go on counting after something stood between two steps", () => {
    const [first, , second] = parseAnswer("1. Eins\n```\ncode\n```\n2. Zwei") as [Extract<Block, { kind: "list" }>, Block, Extract<Block, { kind: "list" }>];
    expect([first.start, second.start]).toEqual([1, 2]);
  });

  it("do not mistake a sentence for a list", () => {
    expect(parse("Das war im Jahr\n2026. Danach\n-5 Grad")).toEqual([text("Das war im Jahr\n2026. Danach\n-5 Grad")]);
    expect(kinds("Danach:\n1. ja")).toEqual(["text", "list"]);
  });

  it("are tables, whatever a row leaves out or has too much", () => {
    expect(parse("| Datei | Zeilen |\n|:--|--:|\n| a.ts | 12 |\n| b\\|c | `x|y` | mehr |\n| d |\n\nEnde")).toEqual([
      { kind: "table", head: ["Datei", "Zeilen"], align: ["start", "end"], rows: [["a.ts", "12"], ["b|c", "`x|y` | mehr"], ["d", ""]] }, text("Ende"),
    ]);
    expect(kinds("a | b\nkeine Linie | hier")).toEqual(["text"]);
    // Too large for a table on a small screen: shown as it is.
    expect(kinds(`|${"a|".repeat(20)}\n|${"-|".repeat(20)}\n|${"b|".repeat(20)}`)).toEqual(["code"]);
  });

  it("are quotes", () => {
    expect(parse("> Hinweis\n> - Punkt\nDanach")).toEqual([{ kind: "quote", of: [text("Hinweis"), { kind: "list", ordered: false, start: 1, items: [{ done: null, of: [text("Punkt")] }] }] }, text("Danach")]);
  });

  it("know the lines they came from, so only what changed is drawn again", () => {
    const before = parseAnswer("Absatz\n\n- eins\n\n```\na\n```"), after = parseAnswer("Absatz\n\n- eins\n\n```\na\nb\n```");
    expect(before.map((block) => block.raw)).toEqual(["Absatz", "- eins\n", "```\na\n```"]);
    expect(after.map((block, i) => block.raw === before[i].raw)).toEqual([true, true, false]);
  });
});

describe("inside a line", () => {
  const tags = (parts: Inline[]): string => parts.map((part) => "of" in part ? `<${part.t}>${tags(part.of)}</>` : part.t === "text" ? part.text : "href" in part ? `<${part.t} ${part.href}>${part.text}</>` : `<code>${part.text}</>`).join("");
  const show = (value: string) => tags(parseInline(value));

  it("reads bold, italic, struck and code", () => {
    expect(show("Das ist **wichtig** und *leise*, __auch__ _das_, ~~nicht~~ `x * y`.")).toBe("Das ist <strong>wichtig</> und <em>leise</>, <strong>auch</> <em>das</>, <del>nicht</> <code>x * y</>.");
    expect(show("***beides*** **a *b* c**")).toBe("<strong><em>beides</></> <strong>a <em>b</> c</>");
    expect(show("Die **Wetterstation**s-Datei")).toBe("Die <strong>Wetterstation</>s-Datei");
    expect(show("``a`b`` und ` `` `")).toBe("<code>a`b</> und <code>``</>");
  });

  it("leaves names and sums alone", () => {
    for (const plain of ["snake_case_name und __init__py", "2 * 3 * 4", "a*b", "5 ~ 6", "* ", "**", "****", "`", "C:\\Projekte\\Neu", "[ ] (x)", "[a] (b)", "a < b > c", "&amp; <b>fett</b>"]) expect(show(plain)).toBe(plain);
    expect(show("\\*kein Stern\\*")).toBe("*kein Stern*");
    // An opening sign without an end is a sign.
    expect(show("**halb und *ganz*")).toBe("**halb und <em>ganz</>");
    expect(show("*a **b*")).toBe("<em>a **b</>");
  });

  it("makes links of web addresses only", () => {
    expect(show("Siehe [die *Seite*](https://example.com/a_(b)?q=1 \"Titel\").")).toBe("Siehe <link https://example.com/a_(b)?q=1>die Seite</>.");
    expect(show("https://example.com/a. (http://example.com/x) <https://example.org>")).toBe("<link https://example.com/a></>. (<link http://example.com/x></>) <link https://example.org/></>");
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "ms-settings:about", "steam://run/1", "mailto:a@example.com"]) {
      const parts = parseInline(`[Klick](${bad})`);
      expect(parts.every((part) => part.t === "text"), bad).toBe(true);
      expect(plainOf(parts)).toContain("Klick");
    }
    expect(webAddress("https://")).toBeNull();
    expect(webAddress("https:///x y")).not.toBe("https:///x y");
  });

  it("names files without opening them", () => {
    expect(show("In [app.ts](C:/Projekte/x/app.ts:12) und [b](src/b.ts), [c](file:///C:/c.txt)")).toBe("In <path C:/Projekte/x/app.ts:12>app.ts</> und <path src/b.ts>b</>, <path file:///C:/c.txt>c</>");
  });

  it("never makes a picture: it is a link like any other", () => {
    expect(show("![Diagramm](https://example.com/track.png)")).toBe("<link https://example.com/track.png>Diagramm</>");
    expect(show("![](https://example.com/track.png)")).toBe("<link https://example.com/track.png>https://example.com/track.png</>");
  });

  it("shows where an address leads, the host first", () => {
    expect(shownAddress(webAddress("https://EXAMPLE.com:8080/login?next=a#b")!)).toEqual({ text: "example.com:8080/login?next=a#b", whole: true });
    expect(shownAddress(webAddress("http://example.com/")!)).toEqual({ text: "http://example.com", whole: true });
    const long = shownAddress(webAddress(`https://example.com/${"a".repeat(200)}`)!);
    expect(long.text).toHaveLength(70);
    expect(long).toEqual({ text: expect.stringMatching(/^example\.com\/a+…$/), whole: false });
  });
  it("always shows the end of the host, where it really leads, however long the beginning is", () => {
    const shown = (address: string) => shownAddress(webAddress(address)!);
    expect(shown("https://auth.openai.com.account-verification-session-check-0000000000000000.evil.example/login")).toEqual({ text: expect.stringMatching(/^…[^/]*\.evil\.example\/login$/), whole: false });
    expect(shown(`https://chatgpt.com.${"account-verification-and-security-check.".repeat(5)}evil.example:8443/a?b=${"c".repeat(90)}`).text).toMatch(/^…[^/]*\.evil\.example:8443\/a\?b=c*…$/);
    // One that fits stands there from its first letter.
    expect(shown("https://auth.openai.com.login-check.evil.example/start")).toEqual({ text: "auth.openai.com.login-check.evil.example/start", whole: true });
  });
});

describe("text that pretends", () => {
  // Every character that turns the direction of what follows, one nobody sees, and the "end" of each.
  const turning = ["\u202A", "\u202B", "\u202C", "\u202D", "\u202E", "\u2066", "\u2067", "\u2068", "\u2069", "\u200E", "\u200F", "\u061C", "\u200B", "\uFEFF", "\u{E0041}"];
  /** Everything of an answer that is drawn as running text (code shows such characters as markers, Answer.tsx). */
  const drawn = (blocks: Block[]): string => {
    const line = (value: string): string => { const all = (parts: Inline[]): string => parts.map((part) => "of" in part ? all(part.of) : part.t === "code" ? "" : part.text).join("|"); return all(parseInline(value)); };
    return blocks.map((block) => block.kind === "text" || block.kind === "heading" ? line(block.text) : block.kind === "plain" ? block.text : block.kind === "list" ? block.items.map((item) => drawn(item.of)).join("\n")
      : block.kind === "quote" ? drawn(block.of) : block.kind === "table" ? [block.head, ...block.rows].flat().map(line).join("\n") : "").join("\n");
  };
  it.each(turning.map((sign) => [sign.codePointAt(0)!.toString(16), sign]))("never turns a sentence, a headline, a list, a table, a quote or a link's label (U+%s)", (_name, sign) => {
    const hostile = `paypal${sign}moc.elpmaxe`;
    const answer = [`Text ${hostile}`, `# ${hostile}`, `- ${hostile}\n  1. ${hostile}`, `> ${hostile}`, `| ${hostile} | b |\n|---|---|\n| **${hostile}** | [${hostile}](https://example.org/x) |`, `[a *${hostile}*](https://example.org) [\`${hostile}\`](https://example.org) [${hostile}](C:/x.ts)`, `${hostile} `.repeat(900)].join("\n\n");
    const seen = drawn(parseAnswer(answer));
    expect(seen).not.toContain(sign);
    expect(seen.match(/paypalmoc\.elpmaxe/g)!.length).toBeGreaterThan(900);
    // Past the parts a page can carry as well.
    expect(drawn(parseAnswer(`- a\n`.repeat(6000) + hostile))).not.toContain(sign);
  });

  it("never makes a link of an address with a name before its host, or of another scheme", () => {
    for (const address of ["https://known.site@example.org/login", "https://known.site:secret@example.org", "https://@example.org@example.com", "HTTPS://a@example.org"]) {
      expect(webAddress(address), address).toBeNull();
      expect(parseInline(`[known.site](${address}) ${address}`).every((part) => part.t === "text"), address).toBe(true);
    }
    for (const address of ["javascript:alert(1)", "\u202Ehttps://example.org", "java\tscript:alert(1)", "file://server/share", "//example.org/x", "https:example.org", "ftp://example.org", "\u0000https://example.org"]) expect(parseInline(`[x](${address})`).some((part) => part.t === "link"), address).toBe(false);
  });

  it("shows the host in ASCII and the rest percent-encoded, so nothing in an address can turn or look like another", () => {
    // Cyrillic "а" and "о", a full-width dot, an override in the path.
    const looks = ["https://ex\u0430mple.com/a", "https://g\u043e\u043egle.com", "https://example\uFF0Ecom/x", "https://example.org/\u202Emoc.elpmaxe", "https://example.org/?q=\u05D0\u202E"];
    const shown = looks.map((address) => shownAddress(webAddress(address)!).text);
    expect(shown.every((address) => /^[\x20-\x7E…]+$/.test(address))).toBe(true);
    expect(shown[0]).toMatch(/^xn--/);
    expect(shown[1]).toMatch(/^xn--/);
    expect(shown[2]).toBe("example.com/x");
    expect(shown[3]).toMatch(/^example\.org\/%E2%80%AE/);
  });

  it("leaves Arabic, Hebrew, Persian and emoji as they are written", () => {
    for (const text of ["\u0645\u0631\u062D\u0628\u0627 world 123", "\u05E9\u05DC\u05D5\u05DD (\u05E2\u05D5\u05DC\u05DD)", "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645", "👩‍👩‍👧 ✔️"]) {
      expect(readable(text)).toBe(text);
      expect(plainOf(parseInline(text))).toBe(text);
      expect(cleanLine(text)).toBe(text);
    }
    // In a sentence of ours such a name stands in a run of its own; a Latin one needs none.
    expect(apart("\u05E9\u05DC\u05D5\u05DD")).toBe("\u2068\u05E9\u05DC\u05D5\u05DD\u2069");
    expect(apart("Wetterstation")).toBe("Wetterstation");
    // A title cannot bring the end of that run along.
    expect(apart(cleanLine("\u05D0\u2069\u202Etxt"))).toBe("\u2068\u05D0txt\u2069");
  });
});

describe("the name of a code block's language", () => {
  it("is the one people know, or as it was written", () => {
    expect(["ts", "PowerShell", "bash", "C#", "nginx", "", "js {1,3}", "x<img src=y>"].map(languageName)).toEqual(["TypeScript", "PowerShell", "Shell", "C#", "nginx", "", "JavaScript", "ximg"]);
  });
});

describe("any text", () => {
  const size = maxText;
  const fill = (piece: string) => piece.repeat(Math.ceil(size / piece.length)).slice(0, size);
  const nested = (sign: string) => Array.from({ length: 2000 }, (_, i) => " ".repeat(i % 90) + sign + " x").join("\n");
  const odd: Record<string, string> = {
    "a normal answer": fill("Die Übersicht zeigt jetzt **jeden Monat** mit `summe` und [Quelle](https://example.com/a).\n\n- Punkt eins\n- Punkt *zwei*\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n"),
    "one word": fill("a"), "one line of words": fill("ab "), "empty lines": fill("\n"), "spaces": fill(" "), "spaces and a letter": `#${" ".repeat(size - 2)}x`, "tabs": fill("\t"),
    "stars": fill("*"), "stars and letters": fill("*a "), "double stars": fill("**a"), "both stars": fill("*a **b "), "underscores": fill("_a_ "), "tildes": fill("~~a "),
    "ticks": fill("`"), "growing ticks": Array.from({ length: 620 }, (_, i) => "`".repeat(i + 1)).join("a").slice(0, size), "ticks and letters": fill("`a``b"),
    "brackets": fill("["), "closing brackets": fill("[]"), "open links": fill("[a]("), "links in links": fill("[a](b"), "nested links": `${"[".repeat(5000)}a${"](b)".repeat(5000)}`, "pictures": fill("!["),
    "quotes": fill(">"), "quotes with spaces": fill("> "), "quoted lines": fill("> a\n"), "nested quotes": Array.from({ length: 600 }, (_, i) => ">".repeat(i + 1) + " x").join("\n").slice(0, size),
    "list signs": fill("- "), "list lines": fill("- a\n"), "numbers": fill("1. "), "nested lists": nested("-"), "nested numbers": nested("1."), "list with empty lines": `- a\n${fill("\n")}b`, "lists apart": fill("- a\n\n"),
    "table bars": fill("|"), "table of many columns": `|${"a|".repeat(1000)}\n|${"-|".repeat(1000)}\n${fill("|\n")}`, "table of many rows": `a|b\n-|-\n${fill("1|2\n")}`, "table lines": fill("|-"),
    "open code": `\`\`\`\n${fill("x\n")}`, "code signs": fill("```\n"), "rules": fill("---\n"), "a rule that is none": `-${" ".repeat(size - 2)}x`, "headings": fill("# a\n"), "heading signs": fill("#"), "signs behind a heading": `# a${" #".repeat(size / 2)}`,
    "addresses": fill("https://a.b/( "), "one address": `https://example.com/${fill("(")}`, "closing round brackets": `https://example.com/${fill(")")}`, "backslashes": fill("\\"), "angle brackets": fill("<"), "return signs": fill("\r"),
    "emoji": fill("👩‍👩‍👧 "), "halves of emoji": fill("\uD83D"), "turning signs": fill("\u202Ea"), "zeros": fill("\u0000"),
  };
  // Generous for a busy machine; one of them alone takes a few milliseconds (a parser that goes back and forth: minutes).
  it.each(Object.entries(odd))("of 200 KB is read at once: %s", (_name, source) => {
    const start = performance.now();
    const blocks = parseAnswer(source);
    const lines = (parts: Block[]) => { for (const block of parts) { if (block.kind === "text" || block.kind === "heading") parseInline(block.text); else if (block.kind === "list") for (const item of block.items) lines(item.of); else if (block.kind === "quote") lines(block.of); else if (block.kind === "table") for (const cell of [block.head, ...block.rows].flat()) parseInline(cell); } };
    lines(blocks);
    expect(performance.now() - start).toBeLessThan(2_000);
    // Never more parts than a page can carry.
    const count = (parts: Block[]): number => parts.reduce((sum, block) => sum + 1 + (block.kind === "list" ? block.items.reduce((all, item) => all + 1 + count(item.of), 0) : block.kind === "quote" ? count(block.of) : 0), 0);
    expect(count(blocks)).toBeLessThan(8_000);
  });

  // The same signs in paragraphs that are just short enough to be taken apart sign by sign.
  it.each(["stars and letters", "double stars", "both stars", "underscores", "tildes", "ticks", "growing ticks", "ticks and letters", "brackets", "closing brackets", "open links", "links in links", "nested links", "pictures", "addresses", "one address", "closing round brackets", "backslashes", "angle brackets", "emoji"])("in paragraphs of 10 KB is read at once: %s", (name) => {
    const paragraph = odd[name].slice(0, 9_990), start = performance.now();
    let read = 0;
    for (let i = 0; i < 20; i++) read += plainOf(parseInline(paragraph)).length;
    expect(performance.now() - start).toBeLessThan(2_000);
    expect(read).toBeGreaterThan(0);
  });

  it("keeps its end when there are more parts than that", () => {
    const blocks = parseAnswer(Array.from({ length: 9000 }, (_, i) => `- Punkt ${i}`).join("\n"));
    expect(words(blocks)).toContain("Punkt 8999");
    expect(blocks.at(-1)!.kind).toBe("plain");
  });

  it("longer than that shows its end", () => {
    expect(words(parseAnswer(`Anfang\n${"x\n".repeat(maxText)}Ende`))).toMatch(/Ende$/);
    expect(words(parseAnswer(`Anfang\n${"x\n".repeat(maxText)}Ende`))).not.toContain("Anfang");
  });
});
