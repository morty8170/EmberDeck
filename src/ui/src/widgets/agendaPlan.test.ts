// How the calendar's card on a phone or tablet is divided: the next appointment first and whole, then as many further ones as
// the card holds, then larger – at every size, upright and turned, in German and in English. Letters here have about
// the widths of a usual font (the card measures its own). What is written there is agendaWords.test.ts, what is drawn calendarDirect.test.tsx.
import { describe, expect, it } from "vitest";
import type { CardSize } from "./direct/controlStyle";
import { listFit } from "./direct/FitList";
import { agendaPlan, BADGE, BOLD, COLUMN, linesOf, nextFace, ROW, rowNeed, TIME_IN_FRONT, titleRoom, TITLED, wordsCut, type LetterEm, type NextWords } from "./agendaPlan";

const em: LetterEm = (text, weight = 400) => [...text].reduce((sum, letter) => sum + (/[mwMW]/.test(letter) ? .85 : /[ijltfrI.,:·–\- ]/.test(letter) ? .31 : .57), 0) * (weight > 500 ? 1 : .94);
const german: NextWords = { when: ["Heute, 10:40 – 11:40 · in 40 Min.", "Heute, 10:40 · in 40 Min.", "10:40 · in 40 Min.", "Heute, 10:40"], title: "Zahnarzt", where: ["Praxis am Markt, Musterstraße 12", "Praxis am Markt"] };
const english: NextWords = { when: ["Wednesday 23 December · 10:40 – 11:40 AM", "Wednesday, 10:40 – 11:40 AM", "Wednesday, 10:40 AM", "Wed, 10:40 AM"], title: "First meeting with the landlady about handing over the apartment", where: ["Meeting room on the second floor, Example Street 12", "Meeting room on the second floor"] };
const further = ["Teambesprechung", "Elternabend in der Schule", "Mittagessen mit Alex", "Training"];
/** Titles with words that are wider than a narrow card. */
const long: Record<string, NextWords> = {
  German: { ...german, title: "Kennenlerngespräch mit der Vermieterin wegen der Wohnungsübergabe" },
  "German, one word": { ...german, title: "Weihnachtsferienbeginn" },
  English: { ...english, title: "Interdisciplinary counterproductivity conversation with the landlady" },
  "English, one word": { ...english, title: "Misunderstandings" },
};

/** Cards of n × m cells: a card is n · width − 12 by m · height − 12 px, with a title line of 44 px above 124 px. */
const devices: Record<string, { cell: CardSize; cols: number; rows: number }> = {
  "phone upright": { cell: { width: 58, height: 56 }, cols: 6, rows: 12 },
  "phone turned": { cell: { width: 53, height: 41 }, cols: 12, rows: 6 },
  "tablet upright": { cell: { width: 97, height: 98 }, cols: 6, rows: 12 },
  "tablet turned": { cell: { width: 105, height: 104 }, cols: 12, rows: 6 },
};
interface Card extends CardSize { name: string; w: number; h: number; titled: boolean }
function cards(of: string): Card[] {
  const { cell, cols, rows } = devices[of], all: Card[] = [];
  for (let w = 3; w <= cols; w++) for (let h = 2; h <= rows; h++) {
    const width = w * cell.width - 12, height = h * cell.height - 12, titled = height > 124;
    all.push({ name: `${of} ${w}x${h}`, w, h, titled, width: width - (width < 260 && titled ? 20 : 28), height: titled ? height - 58 : height - (height < 91 ? 12 : 16) });
  }
  return all;
}
const every = Object.keys(devices).flatMap(cards);
/** How many entries the list of a plan really shows (FitList.tsx decides, the plan only expects it). */
function listed(card: Card, plan: ReturnType<typeof agendaPlan>, rest: readonly string[]) {
  const box = plan.form === "below" ? { width: card.width, height: Math.min(plan.most, card.height - plan.next.height - 12) } : { width: card.width - plan.next.width - 12, height: Math.min(plan.most, card.height) };
  return listFit(box, rest.length, { width: COLUMN, cols: plan.cols, max: ROW, height: (w, i) => rowNeed(w, rest[i], em, 4, 1, plan.lines) }, 1, card.titled);
}

describe("the next appointment", () => {
  it("is whole at every size in both languages: its title, a time and, where there is room, its place", () => {
    for (const words of [german, english]) for (const card of every) {
      const plan = agendaPlan(card, words, further, em, { titled: card.titled, time: 4 }), face = nextFace(plan.next, words, em, plan.form === "one" && !card.titled ? BADGE : 0);
      expect(face.height, card.name).toBeLessThanOrEqual(plan.next.height + .01);
      expect(face.title.size, card.name).toBeGreaterThanOrEqual(13);
      expect(face.when.size, card.name).toBeGreaterThanOrEqual(12);
      expect(em(face.when.text, BOLD) * face.when.size, card.name).toBeLessThanOrEqual(plan.next.width + .01);
      // The long English title needs 134 × 84 px and more; it is whole from there on, with five lines at most.
      if (words === german || card.height >= 84) expect(face.title.cut, card.name).toBeUndefined();
      if (words === german) expect(face.where, card.name).not.toBeNull();
    }
  });

  it("takes the longest wording that fits, and gets larger with its room", () => {
    const small = nextFace({ width: 134, height: 84 }, german, em), wide = nextFace({ width: 380, height: 84 }, german, em), large = nextFace({ width: 590, height: 242 }, german, em);
    expect(small.when.text).toBe("10:40 · in 40 Min.");
    expect(wide.when.text).toBe("Heute, 10:40 – 11:40 · in 40 Min.");
    expect([small.title.size < wide.title.size, wide.title.size < large.title.size]).toEqual([true, true]);
    expect(small.where?.text).toMatch(/^Praxis am Markt/);
    // All of the place, in two lines, where the height allows it.
    expect(nextFace({ width: 200, height: 154 }, german, em).where).toMatchObject({ text: "Praxis am Markt, Musterstraße 12", lines: 2 });
    // One long place without shorter wordings: in two lines rather than cut, cut only where there is no room for them.
    const room = { ...german, where: ["Besprechungsraum im zweiten Obergeschoss"] };
    expect(nextFace({ width: 200, height: 154 }, room, em).where).toMatchObject({ text: room.where[0], lines: 2, cut: false });
    expect(nextFace({ width: 134, height: 56 }, room, em).where).toMatchObject({ lines: 1, cut: true, size: 12 });
  });

  it("has the day's leaf only in room its words leave: above them, before them on a low wide card", () => {
    expect(nextFace({ width: 134, height: 84 }, german, em).leaf).toBe(0);
    expect(nextFace({ width: 275, height: 242 }, german, em)).toMatchObject({ side: "top" });
    expect(nextFace({ width: 275, height: 242 }, german, em).leaf).toBeGreaterThanOrEqual(56);
    const low = nextFace({ width: 380, height: 100 }, german, em);
    expect(low.side).toBe("start");
    expect(low.leaf).toBeGreaterThanOrEqual(56);
    // The words keep their size beside it.
    expect(low.title.size).toBeGreaterThanOrEqual(nextFace({ width: 380, height: 60 }, german, em).title.size);
  });

  it("leaves \"+N\" its corner in the first line", () => {
    const with_ = nextFace({ width: 192, height: 84 }, german, em, BADGE);
    expect(em(with_.when.text, BOLD) * with_.when.size).toBeLessThanOrEqual(192 - BADGE);
  });

  it("breaks a title between its words only", () => {
    expect(linesOf("Elternabend in der Schule", 14, 200, em)).toBe(1);
    expect(linesOf("Elternabend in der Schule", 14, 120, em)).toBe(2);
    expect(linesOf("Elternabend", 14, 60, em)).toBe(Infinity);
  });

  it("is never a time without its title, however long that is: at every size and text size, in both languages", () => {
    const wrong: string[] = [];
    for (const [name, words] of Object.entries(long)) for (const text of [1, 1.08, 1.2, 1.4]) for (const card of every) for (const rest of [[], further]) {
      const plan = agendaPlan(card, words, rest, em, { titled: card.titled, time: 4, text }), at = `${card.name}, ${name}, text ${text}, ${rest.length} more: `;
      const face = nextFace(plan.next, words, em, plan.form === "one" && !card.titled && rest.length ? BADGE : 0), { size, lines, cut } = face.title;
      if (!(lines >= 1) || !face.title.text) wrong.push(at + "no title");
      // What stands out of its room would be hidden.
      if (face.height > plan.next.height + .01) wrong.push(at + `${face.height - plan.next.height} px too high`);
      if (face.title.text.split(" ").some((word) => em(word, BOLD) * size > plan.next.width + .01)) wrong.push(at + "a word leaves its line");
      // Letters give way first: a word is cut only where the smallest ones would not hold it, lines are missing only in small ones.
      if (cut === "word" && !words.title.split(" ").some((word) => em(word, BOLD) * 13 > plan.next.width - 1.01)) wrong.push(at + "a word is cut that has room");
      if (cut === "lines" && size > 15) wrong.push(at + `lines are missing in letters of ${size} px`);
    }
    expect(wrong.slice(0, 8)).toEqual([]);
  });

  it("shortens only a word that is too long for its line, at its end", () => {
    expect(wordsCut("Elternabend in der Schule", 14, 200, em)).toBe("Elternabend in der Schule");
    expect(wordsCut("Elternabend in der Schule", 14, 60, em)).toMatch(/^Elter\S*… in der Schule$/);
    // Letters larger than normal get a little smaller where that keeps the word whole.
    const word = em("Weihnachtsferienbeginn", BOLD) * 13 + 2, narrow = { width: word * 1.02, height: 150 };
    const plan = agendaPlan(narrow, long["German, one word"], [], em, { text: 1.08 });
    expect(plan.zoom).toBeLessThan(1.08);
    expect(nextFace(plan.next, long["German, one word"], em).title).toMatchObject({ text: "Weihnachtsferienbeginn", cut: undefined });
  });

  it("shows as many lines of a title that is too long as the smallest letters allow", () => {
    const low = nextFace({ width: 144, height: 69 }, long.German, em);
    expect(low.title).toMatchObject({ lines: 3, cut: "lines" });
    expect(low.where).toBeNull();
  });

  it("ends a title that is too long after a whole word, in the lines it has", () => {
    let seen = 0;
    for (const words of Object.values(long)) for (const card of every) for (const rest of [[], further]) {
      const plan = agendaPlan(card, words, rest, em, { titled: card.titled, time: 4 }), { text, size, lines, cut } = nextFace(plan.next, words, em).title;
      if (cut !== "lines") continue;
      seen++;
      expect(linesOf(text, size, plan.next.width, em), `${card.name}: „${text}“`).toBeLessThanOrEqual(lines);
      expect(text, card.name).toMatch(/[^…]…$/);
      // All before the last word is as it was written; that one is whole too, unless it is the only one.
      const said = text.split(" "), all = words.title.split(" ");
      said.forEach((word, i) => { if (word !== all[i]) expect(all[i].startsWith(word.replace("…", "")), `${card.name}: „${text}“`).toBe(true); });
      const last = said.at(-1)!.replace("…", "");
      if (said.length > 1 && em(all[said.length - 1], BOLD) * 13 < plan.next.width - 1) expect(last, `${card.name}: „${text}“`).toBe(all[said.length - 1]);
    }
    expect(seen).toBeGreaterThan(5);
  });

  it("uses a high card for a long title: one more line, larger letters", () => {
    const page = nextFace({ width: 272, height: 540 }, long.German, em).title, wide = nextFace({ width: 272, height: 300 }, long.German, em).title;
    expect([page.cut, page.lines, wide.lines]).toEqual([undefined, 4, 3]);
    expect(page.size).toBeGreaterThan(wide.size * 1.1);
  });
});

describe("the card with further appointments", () => {
  it("shows as many whole ones as it plans, at every size", () => {
    for (const words of [german, english]) for (const card of every) {
      const plan = agendaPlan(card, words, further, em, { titled: card.titled, time: 4 });
      if (plan.form === "one") { expect(plan.shown, card.name).toBe(0); continue; }
      expect(plan.next.width, card.name).toBeLessThanOrEqual(card.width);
      expect(listed(card, plan, further).shown, card.name).toBeGreaterThanOrEqual(plan.shown);
    }
  });

  it("is filled before anything hides behind \"+N\"", () => {
    for (const of of ["phone upright", "phone turned"]) for (const card of cards(of)) {
      const plan = agendaPlan(card, german, further, em, { titled: card.titled, time: 4 });
      if (plan.form === "one" || plan.shown === further.length) continue;
      // What is left would not hold one more row.
      const list = listed(card, plan, further), used = list.rows * list.height + (list.rows - 1) * 6;
      const room = plan.form === "below" ? card.height - plan.next.height - 12 : card.height;
      expect(room - used, card.name).toBeLessThan(44 + 6);
    }
  });

  it("shows more the higher or wider the card is, never fewer", () => {
    for (const of of Object.keys(devices)) {
      const shown = new Map(cards(of).map((card) => [`${card.w}x${card.h}`, agendaPlan(card, german, further, em, { titled: card.titled, time: 4 }).shown]));
      for (const card of cards(of)) for (const [dw, dh] of [[1, 0], [0, 1]]) {
        const more = shown.get(`${card.w + dw}x${card.h + dh}`);
        if (more !== undefined) expect(more, `${card.name} → +${dw}/+${dh}`).toBeGreaterThanOrEqual(shown.get(`${card.w}x${card.h}`)!);
      }
    }
  });

  it("has a second one from half a phone's width and four rows on, and all five on the whole page", () => {
    const of = cards("phone upright"), at = (w: number, h: number) => agendaPlan(of.find((c) => c.w === w && c.h === h)!, german, further, em, { titled: h > 2, time: 4 });
    expect(at(3, 4).shown).toBeGreaterThanOrEqual(1);
    expect(at(6, 4).shown).toBeGreaterThanOrEqual(2);
    expect(at(6, 12)).toMatchObject({ form: "below", shown: 4 });
    const wide = cards("phone turned").find((c) => c.w === 12 && c.h === 6)!;
    expect(agendaPlan(wide, german, further, em, { titled: true, time: 4 }).shown).toBe(4);
  });

  it("has further ones on flat wide cards too, also in the larger letters of a phone", () => {
    // Two rows of a turned phone: 44 px inside; three rows of an upright one.
    for (const [width, height, text, least] of [[746, 44, 1.08, 2], [483, 44, 1.08, 1], [352, 44, 1.08, 1], [286, 44, 1.08, 1], [306, 82, 1.08, 1], [302, 114, 1.111, 2]] as const) {
      const titled = height > 100, plan = agendaPlan({ width, height }, german, further, em, { titled, time: 3, text });
      expect(plan, `${width}×${height}`).toMatchObject({ form: "beside" });
      expect(plan.shown, `${width}×${height}`).toBeGreaterThanOrEqual(least);
    }
  });

  it("keeps its list where the next one's title has a long word", () => {
    for (const words of Object.values(long)) for (const [height, least] of [[155, 1], [267, 2], [379, 4], [604, 7]] as const) {
      const rest = [...further, ...further], plan = agendaPlan({ width: 140, height }, { ...words, title: words.title.split(" ")[0] }, rest, em, { time: 3, text: 1.08 });
      expect(plan, `${words.title}, ${height} px`).toMatchObject({ form: "below" });
      expect(plan.shown, `${words.title}, ${height} px`).toBeGreaterThanOrEqual(least);
    }
  });

  it("gets larger as a whole on a tablet's large card, without hiding an appointment and with the next one clearly the largest", () => {
    for (const [width, height] of [[602, 1100], [740, 700], [1200, 540]]) for (const count of [1, 4]) {
      const rest = further.slice(0, count), plan = agendaPlan({ width, height }, german, rest, em, { time: 4 });
      expect(plan.zoom, `${width}×${height}, ${count}`).toBeGreaterThan(1.2);
      expect(plan.shown, `${width}×${height}, ${count}`).toBe(count);
      expect(nextFace(plan.next, german, em).title.size, `${width}×${height}, ${count}`).toBeGreaterThanOrEqual(22);
    }
    expect(agendaPlan({ width: 302, height: 600 }, german, further, em).zoom).toBe(1);
  });

  it("keeps the line about an outage free", () => {
    for (const card of every) {
      const plan = agendaPlan(card, german, further, em, { titled: card.titled, status: true, time: 4 });
      expect(plan.next.height, card.name).toBeLessThanOrEqual(card.height - 18);
    }
  });

  it("is the next one alone without further ones, and before the card is measured", () => {
    expect(agendaPlan({ width: 308, height: 154 }, german, [], em)).toMatchObject({ form: "one", shown: 0, next: { width: 308, height: 154 } });
    expect(agendaPlan({ width: 0, height: 0 }, german, further, em).form).toBe("one");
  });

  it("gives a row its second line only where the title needs it, and the time a place in front from a wide row on", () => {
    expect(rowNeed(TIME_IN_FRONT + 28, "Training", em, 4)).toBe(44);
    expect(rowNeed(142, "Elternabend in der Schule", em, 4)).toBe(62);
    // A single word a little longer than its line: the letters give way, not the height.
    const width = em("Teambesprechung", TITLED) * 13.6 + 16;
    expect(rowNeed(width, "Teambesprechung", em, 4)).toBe(44);
    expect(rowNeed(60, "Teambesprechung", em, 4)).toBe(44);
  });

  it("gives a title a third line from room the rows have to spare, never instead of an entry", () => {
    const title = "Parents' evening at the primary school in town", rest = [title, "Training", "Dinner with Alex"];
    expect(rowNeed(140, title, em, 4)).toBe(62);
    expect(rowNeed(140, title, em, 4, 1, 3)).toBe(80);
    const tight = agendaPlan({ width: 140, height: 155 }, german, rest, em, { time: 4 }), roomy = agendaPlan({ width: 140, height: 380 }, german, rest, em, { time: 4 });
    expect(tight).toMatchObject({ shown: 1, lines: 2, whole: false });
    expect(roomy).toMatchObject({ shown: 3, lines: 3, whole: true });
    for (const words of [german, english]) for (const card of every) {
      const plan = agendaPlan(card, words, rest, em, { titled: card.titled, time: 4 });
      if (plan.form !== "one") expect(listed(card, plan, rest).shown, card.name).toBeGreaterThanOrEqual(plan.shown);
    }
  });

  it("makes letters larger than normal a little smaller where that keeps the titles of the list whole", () => {
    const rest = ["Parents' evening at the primary school in town"], room = { width: 306, height: 82 };
    const plan = agendaPlan(room, german, rest, em, { titled: false, time: 4, text: 1.08 });
    expect(plan).toMatchObject({ form: "beside", shown: 1, whole: true });
    expect(plan.zoom).toBeLessThan(1.08);
  });

  it("knows a row's margins: they do not grow with the letters", () => {
    expect(titleRoom(270, 4, 1)).toBeCloseTo(270 - 28);
    expect(titleRoom(270, 4, 1.4)).toBeCloseTo(270 - 20);
    // The time in front of all rows or of none: a wider last one has it as the others have.
    expect(titleRoom(420, 4, 1, false) - titleRoom(420, 4, 1)).toBeCloseTo((4 + .7) * 14);
  });
});
