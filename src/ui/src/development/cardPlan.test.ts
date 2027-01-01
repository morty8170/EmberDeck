// How an agent's card on the PC shares its room (cardPlan.ts), over every size from the narrowest card of an 800 x 480 window to the
// Development page on a large screen: nothing is higher than the card, letters stay readable, a larger card never shows less, and
// a request that waits has its button at every size.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { between, beside, cardPlan, codePad, LINE, linesOf, segment, sign, tile, type CardPlan, type CardTexts } from "./cardPlan";

const known = new Map<string, number>();
const em = (text: string) => { if (!known.has(text)) known.set(text, nameWidth(text.replace(/ /g, "\u00a0"))); return known.get(text)!; };
const works: CardTexts = { title: "Einkaufsliste nach Regal sortieren", sub: "Rezeptbuch, seit 19 Min.", doing: "Bearbeitet Dateien", step: "", said: "Die Reihenfolge steht. Jetzt kommen die Tests dran.", ask: null, buttons: [], first: false, windows: 2, missing: "", reset: "Reset Fr 14:40", warn: "", age: "" };
const texts: Record<string, CardTexts> = {
  works,
  page: { ...works, buttons: ["Neue Aufgabe", "25 Min. Fokus"], first: true },
  plan: { ...works, doing: "Test für den Jahreswechsel schreiben", step: "Schritt 3 von 4", said: "" },
  rests: { ...works, title: "Gerade läuft nichts", sub: "Zuletzt fertig: Einkaufsliste nach Regal sortieren, um 14:53", doing: "", said: "", buttons: ["Neue Aufgabe", "Projekt erklären", "Fehler suchen", "Tests reparieren"], first: true },
  unseen: { ...works, title: "In\u00a0EmberDeck läuft nichts", sub: "Zuletzt fertig: Einkaufsliste nach Regal sortieren, um 14:53", doing: "", said: "Was in der Claude-App oder im Terminal läuft, siehst du hier nicht.", buttons: ["Neue Aufgabe", "Gespräche hier zeigen", "Projekt erklären", "Fehler suchen", "Tests reparieren"], first: true },
  unseenSmall: { ...works, title: "In\u00a0EmberDeck läuft nichts", sub: "", doing: "", said: "Was in der Claude-App oder im Terminal läuft, siehst du hier nicht.", buttons: ["Neue Aufgabe", ""] },
  asks: { ...works, sub: "", doing: "", said: "", ask: { question: "Darf Claude das ausführen?", code: "npm test -- regale" }, buttons: ["Ansehen und entscheiden"], first: true },
  asksLong: { ...works, title: "Sort the settings of the new version into groups and check every link of the documentation", sub: "", doing: "", said: "", ask: { question: "Darf Claude das ausführen?", code: "npx playwright test --config playwright.showcase.config.ts --project webkit --grep \"every size of the card\"" }, buttons: ["Ansehen und entscheiden"], first: true },
  long: { ...works, title: "Donaudampfschifffahrtsgesellschaftskapitän".repeat(3), warn: "Voll in ~1 Std. 20 Min. (Prognose unsicher)" },
  none: { ...works, title: "Codex ist nicht eingerichtet", sub: "", doing: "", said: "", buttons: ["Einrichten"], windows: 0, missing: "", reset: "" },
  oneWindow: { ...works, windows: 1 },
  old: { ...works, age: "Stand 14:05" },
};
const sizes = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const widths = sizes(176, 1860, 53), heights = sizes(52, 720, 13);

/** The heights of the parts as the stylesheet draws them. */
function used(plan: CardPlan, of: CardTexts, width: number) {
  const { gap, near, small, text } = plan, print = LINE.text * small, side = plan.look === "side", room = side ? plan.side : width;
  const head = plan.tall ? Math.max(tile, plan.name * LINE.head + .78 * plan.name * LINE.text) : Math.max(sign, plan.name * LINE.head);
  const block = side ? room : (room - between * Math.max(0, of.windows - 1)) / Math.max(1, of.windows), line = (words: string) => (words ? near + print * linesOf(words, block / small, em) : 0);
  const one = !plan.limits ? 0 : of.windows ? Math.max(plan.value * 1.15, print) + near + plan.bar + (plan.limits > 1 ? line(of.reset) : 0) + (plan.limits > 2 ? line(of.warn) : 0) : print * linesOf(of.missing, room / small, em);
  const main = head + (plan.lines ? gap + LINE.title * plan.title * plan.lines : 0) + (plan.sub ? near + LINE.text * text : 0) + (plan.does ? gap + LINE.text * plan.doing : 0) + (plan.step ? 2 * near + LINE.text * small + segment : 0)
    + (plan.said ? near + LINE.text * text * plan.said : 0) + (plan.question ? gap + LINE.text * plan.doing : 0) + (plan.code ? near + codePad + LINE.code * text * plan.code : 0) + (plan.buttons ? gap + plan.button : 0);
  const age = plan.age ? near + print : 0;
  return side ? Math.max(main, Math.max(1, of.windows) * one + (Math.max(1, of.windows) - 1) * 1.4 * gap + age) : main + (one ? 2 * gap + one : 0) + age;
}

describe("an agent's card on the PC", () => {
  it("never needs more height than it has, in letters one can read, with buttons for a finger", () => {
    const wrong: string[] = [];
    for (const [name, of] of Object.entries(texts)) for (const width of widths) for (const height of heights) for (const finger of [44, 55, 32]) {
      const plan = cardPlan({ width, height, finger }, of, em), at = `${name} ${width}x${height} ${finger}`;
      if (plan.look !== "line" && used(plan, of, width) > height + .5) wrong.push(`${at}: ${Math.round(used(plan, of, width))} px high`);
      if (Math.min(plan.small, plan.text, plan.doing) < 12 || plan.title < 14 || plan.name < 14 || plan.button < finger) wrong.push(`${at}: letters`);
    }
    expect(wrong.slice(0, 20)).toEqual([]);
  });

  it("shows never less on a larger card", () => {
    const worse: string[] = [];
    /** (The title: whole, else its lines.) */
    const rank = (plan: CardPlan, of: CardTexts, width: number): number[] => (["does", "question", "sub", "step", "said"] as const).map((part): number => (plan[part] ? 1 : 0)).concat([plan.lines >= linesOf(of.title, (plan.look === "side" ? width - plan.side - beside : width) / plan.title, em) ? 4 : plan.lines, plan.buttons ? 1 : 0, plan.code ? 1 : 0, plan.limits]);
    for (const [name, of] of Object.entries(texts)) for (const width of widths) for (const height of heights) {
      const plan = cardPlan({ width, height, finger: 44 }, of, em);
      for (const [w, h] of [[width + 53, height], [width, height + 13]]) {
        const next = cardPlan({ width: w, height: h, finger: 44 }, of, em);
        // The limits beside the task instead of below it is another card.
        if (plan.look !== "line" && plan.look !== next.look) continue;
        const [a, b] = [rank(plan, of, width), rank(next, of, w)], lost = a.findIndex((part, i) => part > b[i]);
        // (One thing may give way to a more important one, as the reset time to the title's second line.)
        if (lost >= 0 && a.reduce((x, y) => x + y) > b.reduce((x, y) => x + y)) worse.push(`${name} ${width}x${height} -> ${w}x${h}: ${a.join()} -> ${b.join()}`);
      }
    }
    expect(worse.slice(0, 20)).toEqual([]);
  });

  it("gives a request its button and the task its title before anything else", () => {
    for (const of of [texts.asks, texts.asksLong]) for (const width of widths) for (const height of heights.filter((h) => h >= 91)) {
      const plan = cardPlan({ width, height, finger: 44 }, of, em);
      expect(plan.buttons, `${width}x${height}`).toBe(1);
      if (height >= 260) expect([plan.code > 0, plan.lines > 0], `${width}x${height}`).toEqual([true, true]);
    }
  });

  it("looks on the page as it was chosen", () => {
    const at = (width: number, height: number, of: CardTexts) => cardPlan({ width, height, finger: 44 }, of, em);
    // One agent at 1280 x 800, at 800 x 480 and on a bar of 1920 x 480: the task large, the limits beside it.
    const one = at(1208, 361, texts.page);
    expect(one).toMatchObject({ look: "side", tall: true, lines: 1, sub: 1, does: 1, buttons: 2, limits: 2 });
    expect(one.said).toBeGreaterThan(0);
    expect(Math.round(one.title)).toBeGreaterThanOrEqual(42);
    expect(at(748, 205, texts.page)).toMatchObject({ look: "side", lines: 1, does: 1, buttons: 2, limits: 2 });
    expect(at(880, 372, texts.page)).toMatchObject({ look: "side", does: 1, sub: 1, buttons: 2 });
    // Two agents beside each other: the limits below.
    expect(at(566, 365, texts.plan)).toMatchObject({ look: "stack", tall: true, lines: 1, sub: 1, does: 1, step: 1, limits: 2 });
    expect(at(566, 365, texts.asks)).toMatchObject({ look: "stack", question: 1, code: 1, buttons: 1, limits: 2 });
    expect(at(356, 203, texts.asks)).toMatchObject({ look: "stack", lines: 1, code: 1, buttons: 1 });
    // At rest all four ways to begin.
    expect(at(1208, 361, texts.rests).buttons).toBe(4);
    expect(at(566, 365, texts.rests).buttons).toBe(3);
    // Claude elsewhere is not shown: the way to the switch has its room beside the first button, as its sign alone where it is narrow.
    expect(at(566, 365, texts.unseen)).toMatchObject({ lines: 1, buttons: 2, limits: 2 });
    expect(at(1208, 361, texts.unseen).said).toBeGreaterThan(0);
    expect([at(330, 300, texts.unseen).buttons, at(330, 300, { ...texts.unseen, buttons: ["Neue Aufgabe", ""] }).buttons]).toEqual([1, 2]);
  });

  it("breaks a text only between words, and inside one that is wider than its line", () => {
    const wide = (text: string) => text.length;
    expect([linesOf("", 10, wide), linesOf("one two", 10, wide), linesOf("one two three", 8, wide), linesOf("abcdefghijklmnopqrstuvwxyz", 10, wide), linesOf("a abcdefghijklmnopqrst b", 10, wide)]).toEqual([0, 1, 2, 3, 4]);
    expect(beside).toBeGreaterThan(between);
  });
});
