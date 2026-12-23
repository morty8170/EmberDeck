// How a clock fills its card on a phone or tablet (clock/facePlan.ts), without a browser: every plan stays inside its card
// with texts of 12 px and more, from the flattest card of a turned phone to a whole page, in German and English; a larger
// card never shows less than a smaller one, and AM/PM comes before the date, the week and the seconds; tall cards stack
// hours above minutes, flat ones put the date beside the time. All designs: clockFace.test.tsx.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { dateSteps, type DateStep } from "./clockTime";
import { behind, digitForms, even, facePad, faceSteps, halfSize, placeText, planFace, planWorld, ringText, sentenceShapes, smallestText, splitLines, textLine, type DigitForms, type Em, type FaceBox, type FaceCandidate, type FacePlan } from "./facePlan";

/** Text widths about as in the interface font. */
const em: Em = (text, kind) => [...text].reduce((sum, ch) => sum + (/[:.,·|/ ]/.test(ch) ? .26 : /[MW]/.test(ch) ? .92 : /[A-ZÄÖÜ]/.test(ch) ? .66 : /\d/.test(ch) ? .55 : .53), 0) * (kind === "strong" || kind === "digits" ? 1.04 : 1);
const box = (width: number, height: number, scale = 1): FaceBox => ({ width, height, scale });
/** The digital clock's digits. */
const digits: DigitForms = { row: { w: 2.5, h: .9 }, tower: { w: 1.14, h: 1.72 }, tall: .72, bleed: .24, seconds: behind(em, "00", .4), ampm: behind(em, "AM", .4), extra: .5 };
/** The Flip's: small digits on wide cards. */
const flaps: DigitForms = { row: { w: 2.26, h: 1.04 }, tower: { w: 1.08, h: 2.14 }, tall: .54, seconds: (u) => .72 * u, ampm: (u) => .1 * u + Math.max(12, .27 * u) * 2.3, extra: .66 };
/** The cards of a phone held upright and turned (also the flattest one) and of a tablet: every width with every height. */
const grid = (widths: number[], heights: number[]) => widths.flatMap((w) => heights.map((h) => [w, h] as const));
const cards = [...grid([102, 162, 220, 336], [98, 158, 213, 325, 437, 662]), ...grid([93, 145, 197, 302, 616], [65, 103, 141, 217]), ...grid([119, 182, 251, 382, 768], [58, 92, 124, 192]), ...grid([249, 380, 774], [182, 377, 1150])];
const day = new Date(2026, 8, 23, 22, 38, 12);
const whole = { date: "long", weekday: true, week: true } as const, plain = { ...whole, week: false } as const;
/** The candidates on a card; `away`: the clock of another place. */
const faces = (card: FaceBox, o: { hour12?: boolean; seconds?: boolean; away?: boolean }, dates: readonly DateStep[], of = digits) =>
  faceSteps({ hour12: !!o.hour12, seconds: !!o.seconds }, o.away ? placeText(card, "New York", "−6 h", em) : [], dates, (step) => digitForms(of, step, card));
const kinds = [false, true].flatMap((away) => [false, true].flatMap((seconds) => [false, true].map((hour12) => ({ away, seconds, hour12 }))));

/** What a plan takes up, from the candidate it came from. */
function used(plan: FacePlan, from: readonly FaceCandidate[]) {
  const form = from.find((c) => c.name === plan.name && !!c.beside === plan.beside)!, main = form.block(plan.unit)!;
  const lines = plan.texts.reduce((sum, x) => sum + x.lines.length * (x.size ?? 1), 0) * textLine * plan.text;
  const across = Math.max(0, ...plan.texts.flatMap((x) => x.lines.map((line) => (x.wide ?? em(line) * (x.size ?? 1)) * plan.text)));
  const gaps = plan.gap * (plan.beside ? 1 : new Set(plan.texts.map((x) => x.key === "zone")).size);
  return plan.beside ? { w: main.w + gaps + across, h: Math.max(main.h, lines) } : { w: Math.max(main.w, across), h: main.h + gaps + lines };
}
/** What a plan shows, each as a rank that may only grow with the card: the date from "23. Sept." to the whole line. */
function content(plan: FacePlan, dates: readonly DateStep[]) {
  const lines = plan.texts.find((x) => x.key === "date")?.lines;
  return { place: Number(plan.texts.some((x) => x.key === "zone")), ampm: Number(plan.name.includes("ampm")), seconds: Number(plan.name.includes("seconds")), date: dates.findIndex((x) => x.lines.some((way) => way === lines)) + 1 };
}

afterEach(() => { setLanguage("de"); });

describe("a planned clock face", () => {
  it("stays inside every card with readable texts, in both languages, with and without place, seconds and AM/PM", () => {
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      for (const [width, height] of cards) for (const scale of [1, 1.4]) for (const kind of kinds) {
        const card = box(width, height, scale), from = faces(card, kind, dateSteps(day, kind.seconds ? whole : plain));
        const plan = planFace(card, from, em), what = `${language} ${width}x${height} ${scale} ${JSON.stringify(kind)}`;
        expect(plan, what).not.toBeNull();
        const size = used(plan!, from);
        // One pixel for the rounded gap.
        expect(size.w, `${what} ${plan!.name}`).toBeLessThanOrEqual(width - 2 * plan!.pad.x + 1);
        expect(size.h, `${what} ${plan!.name}`).toBeLessThanOrEqual(height - 2 * plan!.pad.y + 1);
        if (plan!.texts.length) expect(plan!.text, what).toBeGreaterThanOrEqual(smallestText);
        // Seconds never stand without the AM/PM of a 12-hour clock, and the time is the largest thing on the card.
        if (kind.hour12 && plan!.name.includes("seconds")) expect(plan!.name, what).toContain("ampm");
        expect(plan!.unit, what).toBeGreaterThan(1.6 * plan!.text);
      }
    }
  });

  it("shows on a larger card at least what a smaller one shows", () => {
    const twelve = kinds.filter(({ hour12 }) => hour12), short = { ...plain, date: "short" } as const, off = { ...plain, date: "off" } as const;
    const cases = [[whole, kinds, digits, 1], [plain, kinds, digits, 1], [short, twelve, digits, 1], [off, twelve, digits, 1], [whole, twelve, digits, 1.4], [whole, twelve, flaps, 1]] as const;
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      for (const [o, some, of, scale] of cases) for (const kind of some) {
        const dates = dateSteps(day, o);
        const shown = cards.map(([width, height]) => { const card = box(width, height, scale); return { width, height, ...content(planFace(card, faces(card, kind, dates, of), em)!, dates) }; });
        for (const small of shown) for (const large of shown) if (large.width >= small.width && large.height >= small.height) for (const part of ["place", "ampm", "date", "seconds"] as const)
          if (large[part] < small[part]) expect.fail(`${language} ${scale} ${JSON.stringify({ ...o, ...kind })}: ${part} is on ${small.width}x${small.height}, but not on ${large.width}x${large.height}`);
      }
    }
  });

  it("shows AM/PM on every card, with the Flip's small digits on all but the very smallest", () => {
    for (const kind of kinds.filter(({ hour12 }) => hour12)) for (const [width, height] of cards) {
      const card = box(width, height), ampm = (of: DigitForms) => planFace(card, faces(card, kind, dateSteps(day, whole), of), em)!.name.includes("ampm");
      expect(ampm(digits), `${width}x${height}`).toBe(true);
      if (height > 65 || width > 119) expect(ampm(flaps), `flip ${width}x${height}`).toBe(true);
    }
  });

  it("puts hours above minutes in a tall card, and the date beside the time on a flat one", () => {
    const plan = (width: number, height: number) => planFace(box(width, height), faces(box(width, height), {}, dateSteps(day, plain)), em);
    expect(plan(102, 325)).toMatchObject({ name: "tower", beside: false });
    expect(plan(162, 662)).toMatchObject({ name: "tower" });
    expect(plan(162, 213)).toMatchObject({ name: "tower" });
    // The date there is written against one line of the digits: it takes no room from them.
    expect(plan(162, 213)!.text).toBeLessThan(plan(162, 213)!.unit * .2);
    expect(plan(162, 158)).toMatchObject({ name: "row", beside: false });
    expect(plan(382, 58)).toMatchObject({ name: "row", beside: true, texts: [{ key: "date" }] });
    expect(plan(336, 158)).toMatchObject({ name: "row", beside: false, texts: [{ key: "date" }] });
  });

  it("keeps a design of hours above minutes that way on every card that is not flat, and has all digits in a row there", () => {
    const stack: DigitForms = { ...digits, stands: true };
    for (const kind of kinds) for (const [width, height] of cards) {
      const card = box(width, height);
      expect(planFace(card, faces(card, kind, dateSteps(day, whole), stack), em)!.name, `${width}x${height}`).toMatch(height < 80 ? /^row/ : /^tower/);
      if (height < 80) for (const of of [digits, flaps]) expect(planFace(card, faces(card, kind, dateSteps(day, whole), of), em)!.name, `${width}x${height}`).toMatch(/^row/);
    }
  });

  it("names another place on every card, and shortens the date only for want of room", () => {
    const texts = (width: number, height: number) => planFace(box(width, height), faces(box(width, height), { away: true }, dateSteps(day, plain)), em)!.texts;
    for (const [width, height] of cards) expect(texts(width, height)[0].lines, `${width}x${height}`).toEqual(["New York"]);
    expect(texts(336, 325).at(-1)!.lines).toEqual(["Mittwoch, 23. September"]);
    // Four lines on the smallest upright card would be more print than clock.
    expect(texts(102, 98).at(-1)!.lines).toEqual(["Mi., 23. Sept."]);
  });

  it("writes the place's offset where the card is wide enough, and ends only a name longer than the card", () => {
    expect(placeText(box(336, 158), "New York", "−6 h", em)).toMatchObject([{ lines: ["New York"], offset: "−6 h" }]);
    expect(placeText(box(72, 98), "New York", "−6 h", em)[0].offset).toBeUndefined();
    const long = "Workshop on the other side of the river";
    expect(placeText(box(102, 98), long, "", em)[0].wide! * smallestText).toBeLessThan(102 - 2 * facePad(box(102, 98)).x + .1);
    expect(placeText(box(102, 98), "", "", em)).toEqual([]);
    // A long name never keeps AM/PM or the date off the card.
    const card = box(102, 98), plan = planFace(card, faceSteps({ hour12: true, seconds: false }, placeText(card, long, "", em), dateSteps(day, plain), (step) => digitForms(digits, step, card)), em)!;
    expect(plan.name).toContain("ampm");
    expect(plan.texts.map(({ key }) => key)).toEqual(["zone", "date"]);
  });

  it("takes the largest unit that fits, nothing under a form's own minimum, and never more print than clock", () => {
    const dial: FaceCandidate = { name: "dial", block: even(1, 1), min: 40, value: 1 };
    const plan = planFace(box(200, 120), [dial], em)!;
    expect(plan.unit).toBeCloseTo(120 - 2 * facePad(box(200, 120)).y, 0);
    expect(planFace(box(60, 45), [dial], em)).toBeNull();
    expect(planFace(box(12, 12), [dial], em)).toBeNull();
    const texts = [{ key: "date" as const, lines: ["a", "b", "c"] }], steps = [{ ...dial, min: 0 }, { ...dial, min: 0, step: 1, texts }];
    // Where the usual edge leaves too little, the time alone stands close to the card's sides.
    expect(planFace(box(60, 48), [dial, { ...dial, step: 1, texts }], em)).toMatchObject({ unit: 42, pad: { x: 4, y: 3 }, texts: [] });
    expect(planFace(box(72, 72), steps, em)!.texts).toEqual([]);
    expect(planFace(box(72, 120), steps, em)!.texts).toEqual(texts);
    // On a flat card the narrow edge is for the time alone: three lines beside it would stand too close to the card's sides.
    expect(planFace(box(200, 56), [dial, { ...dial, step: 1, beside: true, texts }], em)).toMatchObject({ unit: 46, texts: [] });
  });
});

describe("the word clock's sentence and other texts", () => {
  it("breaks lines between words only, each shape as narrow as its lines allow", () => {
    expect(sentenceShapes([1, 2, 3], .5)).toEqual([{ lines: 3, w: 3 }, { lines: 2, w: 3.5 }, { lines: 1, w: 7 }]);
    expect(sentenceShapes([2, 2, 2], .5)).toEqual([{ lines: 3, w: 2 }, { lines: 2, w: 4.5 }, { lines: 1, w: 7 }]);
    expect(sentenceShapes([4], .5)).toEqual([{ lines: 1, w: 4 }]);
    expect(splitLines("Noch 1 h 25 min Tageslicht", 2)).toEqual(["Noch 1 h 25", "min Tageslicht"]);
    expect(splitLines("Tageslicht", 3)).toEqual(["Tageslicht"]);
  });

  it("keeps the time inside its rings, smaller above more lines", () => {
    const time = (size: number) => size * 2.5, alone = ringText(31, time), dated = ringText(31, time, [30], 13);
    expect(alone).toBeGreaterThan(20);
    expect(time(alone) / 2).toBeLessThan(31);
    expect(dated).toBeLessThan(alone);
    // Lines wider than the ring leave no time that fits.
    expect(ringText(31, time, [70], 13)).toBe(0);
  });
});

describe("the world clock's places on a card", () => {
  const places = [["Tokyo", "17:38"], ["London", "09:38"], ["New York", "04:38"], ["Sydney", "18:38"]].map(([name, time]) => ({ name, time, half: "", meta: "Heute · +10 h" }));
  const american = places.map((x) => ({ ...x, time: "12:38", half: "AM" }));
  it("shows every place with its whole name, or close rows on the smallest cards", () => {
    for (const shown of [places, places.slice(0, 2), places.slice(0, 1).map((x) => ({ ...x, meta: "" })), american]) for (const [width, height] of cards) {
      const plan = planWorld(box(width, height), shown, em), what = `${width}x${height} ${shown.length} ${plan.form}`;
      expect(plan.time, what).toBeGreaterThanOrEqual(smallestText);
      expect(plan.text, what).toBeGreaterThanOrEqual(smallestText);
      // All rows stand inside the card, also the closest ones.
      const across = plan.form === "columns" ? shown.length : plan.form === "grid" || plan.form === "pairs" ? 2 : 1, rows = Math.ceil(shown.length / across);
      const line = plan.form === "rows" || plan.form === "pairs" ? Math.max(plan.time, plan.text * (plan.meta ? 2 * textLine : 1)) : plan.time + plan.text * textLine * (plan.meta ? 2 : 1);
      expect(rows * line, what).toBeLessThanOrEqual(height - 2 * plan.pad.y);
      // So does the digits' font, which is higher than their line.
      expect(plan.time * 1.33, what).toBeLessThanOrEqual(height / rows + 2 * plan.pad.y + .5);
    }
  });

  it("leaves every name its whole width, in closer letters on the narrowest cards, and near its time on wide ones", () => {
    let middle = 0;
    for (const shown of [places, places.slice(0, 3), american, american.slice(0, 3)]) for (const [width, height] of cards) {
      const plan = planWorld(box(width, height), shown, em), inner = width - 2 * plan.pad.x, by = plan.tight ? .02 : 0;
      const name = Math.max(...shown.map((x) => em(x.name, "place") - by * x.name.length)) * plan.text;
      const time = (em("00:00", "strong") - by * 5) * plan.time + (plan.half ? em("AM", "strong") * halfSize(plan.time) + .1 * plan.time : 0);
      const room = { columns: inner / shown.length - 14, grid: inner / 2 - 14, pairs: inner / 2 - 12 - time - 6, rows: inner - time - (plan.tight ? 3 : 6), stack: inner }[plan.form];
      expect(name, `${width}x${height} ${shown.length} ${plan.form}`).toBeLessThanOrEqual(room + .5);
      if (plan.form !== "rows" || plan.meta) continue;
      // Rows stand in the middle of a wide card instead of along its sides.
      expect(room - name, `${width}x${height} ${shown.length}`).toBeLessThanOrEqual((name + time) * .25 + 26);
      if (plan.pad.x > 1.5 * facePad(box(width, height)).x) middle++;
    }
    expect(middle).toBeGreaterThan(0);
    expect(planWorld(box(93, 65), places.slice(0, 3), em)).toMatchObject({ form: "rows", tight: true });
    // Three places have their AM/PM from the smallest upright card on.
    for (const [width, height] of [[93, 103], [102, 98], [119, 58]]) expect(planWorld(box(width, height), american.slice(0, 3), em).half, `${width}x${height}`).toBe(true);
  });

  it("shows AM/PM, days and offsets on every card larger than one that shows them", () => {
    for (const shown of [american, american.slice(0, 2), places]) {
      const plans = cards.map(([width, height]) => ({ width, height, ...planWorld(box(width, height), shown, em) }));
      for (const small of plans) for (const large of plans) if (large.width >= small.width && large.height >= small.height) for (const part of ["half", "meta"] as const)
        if (small[part]) expect(large[part], `${shown.length} ${part} on ${large.width}x${large.height}, there on ${small.width}x${small.height}`).toBe(true);
    }
  });

  it("puts places side by side on a flat card, in rows in a tall one, two by two on a large one", () => {
    expect(planWorld(box(768, 56), places, em).form).toBe("columns");
    expect(planWorld(box(616, 217), places.slice(0, 2), em)).toMatchObject({ form: "columns", meta: true });
    expect(["rows", "stack"]).toContain(planWorld(box(162, 325), places, em).form);
    expect(planWorld(box(336, 213), places, em).form).toBe("grid");
    expect(planWorld(box(336, 325), american, em).half).toBe(true);
  });
});
