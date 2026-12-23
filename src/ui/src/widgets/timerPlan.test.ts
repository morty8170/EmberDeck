// How a timer fills its card on a phone or tablet (timerPlan.ts): at every size of a card, in German and in English and at
// every text size the time is whole and the largest thing, ring, time and buttons never overlap, a finger hits every
// button and every text fits its place. The letters' widths are made up (the page measures the real ones), once for a
// narrow and once for a wide font.
import { describe, expect, it } from "vitest";
import { cornerOf, FINGER, picks, pointOn, ringOf, SMALLEST, timerFace, timerLayout, type FaceLine, type KeyBox, type KeyWords, type TimerEm, type TimerLayout, type TimerWords } from "./timerPlan";

const font = (stretch: number): TimerEm => (text) => stretch * [...text].reduce((sum, ch) => sum + (/[:.,· ]/.test(ch) ? .27 : /[A-ZÄÖÜ]/.test(ch) ? .66 : /[ijltfr]/.test(ch) ? .33 : /[mw]/.test(ch) ? .87 : .55), 0);
const fonts = { narrow: font(1), wide: font(1.14) };
const minutes = (list: string[]): KeyWords[] => list.map((n) => ({ number: [n, "min"] }));
const words: Record<string, TimerWords> = {
  "kitchen timer, German": { idle: [{ label: ["Starten"] }, { label: ["Eigene Zeit"] }, ...minutes(["5", "15", "25", "45"])],
    busy: [{ label: ["Fortsetzen"] }, ...minutes(["+1"]), { label: ["Zurücksetzen"] }, ...minutes(["+1", "+5", "+10", "+15"])], end: { label: ["Alarm beenden", "Alarm aus"] } },
  "kitchen timer, English": { idle: [{ label: ["Start"] }, { label: ["Own time"] }, ...minutes(["5", "15", "25", "45"])],
    busy: [{ label: ["Resume"] }, ...minutes(["+1"]), { label: ["Reset"] }, ...minutes(["+1", "+5", "+10", "+15"])], end: { label: ["End alarm", "Stop"] } },
  "sleep timer, German": { idle: [{ label: ["Starten"] }, { label: ["Eigene Zeit"] }, ...minutes(["15", "30", "45", "60"]), { label: ["Nach diesem Titel", "Titelende"] }],
    busy: [{ label: ["Fortsetzen"] }, ...minutes(["+10"]), { label: ["Beenden"] }, ...minutes(["+5", "+10", "+15", "+30"]), { label: ["Nach diesem Titel", "Titelende"] }] },
  "sleep timer, English": { idle: [{ label: ["Start"] }, { label: ["Own time"] }, ...minutes(["15", "30", "45", "60"]), { label: ["After this track", "Track end"] }],
    busy: [{ label: ["Resume"] }, ...minutes(["+10"]), { label: ["Stop"] }, ...minutes(["+5", "+10", "+15", "+30"]), { label: ["After this track", "Track end"] }] },
};
/** Every card there is: from the smallest one of a turned phone (two columns, two rows) to a whole page of a large tablet. */
const sides = [66, 74, 82, 90, 104, 118, 133, 162, 204, 257, 336, 438, 604, 840, 1250];
const cards = sides.filter((width) => width >= 90).flatMap((width) => sides.map((height) => ({ width, height })));
const kitchen = words["kitchen timer, German"];
const plan = (width: number, height: number, scale = 1.06, all = false) => timerLayout({ width, height, scale }, kitchen, fonts.narrow, all);

/** A line of a button's text, its letters reaching `y` px from the button's middle, stays clear of its round ends. */
const clear = (box: KeyBox, width: number, y: number) => {
  const r = cornerOf(box.h);
  return Math.hypot(Math.max(0, width / 2 - box.w / 2 + r), Math.max(0, Math.abs(y) - box.h / 2 + r)) <= r - 1.5;
};
/** What is wrong with a layout; nothing for a good one. */
function faults({ width, height, scale }: { width: number; height: number; scale: number }, said: TimerWords, em: TimerEm, layout: TimerLayout): string[] {
  const { form, level, pad, apart, ring, keys, end } = layout, found: string[] = [], bad = (what: string) => found.push(`${width}×${height} at ${scale}: ${what}`);
  const w = width - 2 * pad + .5, h = height - 2 * pad + .5;
  if (ring.w < ring.h) bad("the ring is higher than wide");
  if (!keys) return ring.w > w || ring.h > h ? [...found, "the ring leaves the card"] : found;
  // Ring and buttons beside or above each other, with the room between them.
  const leaves = (ring: { w: number; h: number }, keys: { w: number; h: number }) => form === "row" ? ring.w + apart + keys.w > w || Math.max(ring.h, keys.h) > h : ring.h + apart + keys.h > h || Math.max(ring.w, keys.w) > w;
  if (leaves(ring, keys)) bad(`ring and buttons leave the card (${form})`);
  if (!end !== !said.end) bad("a button for an alarm there is not, or none for one there is");
  // While it rings the one button always says what it does, and nothing empty is between it and the ring.
  if (end) {
    if (leaves(end.ring, end)) bad(`ring and the alarm's button leave the card (${form})`);
    if (end.ring.w > ring.w + .5 || end.ring.h > ring.h + .5 || end.ring.w < end.ring.h) bad("the ring of the alarm is another one");
    if (end.key.wording < 0) bad("the alarm's button does not say what it does");
    if (end.key.w < end.w - .5 || end.key.h < end.h - .5) bad("the alarm's button does not fill its place");
    if (form === "row" && end.w < Math.min(64, (width - 2 * pad) * .27) - 1) bad(`the alarm's button is a strip of ${end.w} px`);
  }
  for (const state of ["idle", "busy", "end"] as const) {
    const area = state === "end" ? { w: end?.w ?? 0, h: end?.h ?? 0, gap: keys.gap } : keys, boxes = state === "end" ? end ? [end.key] : [] : keys[state], texts = state === "end" ? said.end ? [said.end] : [] : picks(level, state, said[state]);
    if (boxes.length !== texts.length) bad(`${state}: ${boxes.length} places for ${texts.length} buttons`);
    boxes.forEach((box, i) => {
      const name = `${state} ${i}`, { label, number } = texts[i];
      if (box.x < -.01 || box.y < -.01 || box.x + box.w > area.w + .5 || box.y + box.h > area.h + .5) bad(`${name} leaves the buttons' area`);
      // The gap belongs to the buttons on both sides of it: that far a finger may miss.
      if (Math.min(box.w, box.h) + keys.gap < FINGER - .01) bad(`${name} is ${Math.round(box.w)}×${Math.round(box.h)}: too small for a finger`);
      for (const other of boxes.slice(i + 1)) {
        if (box.x < other.x + other.w + keys.gap - .5 && other.x < box.x + box.w + keys.gap - .5 && box.y < other.y + other.h + keys.gap - .5 && other.y < box.y + box.h + keys.gap - .5) bad(`${name} touches another button`);
      }
      const wide = (text: string, size: number) => em(text, "label") * size;
      if (number) {
        if (box.font < SMALLEST || box.small < SMALLEST - .01) bad(`${name}: „${number[0]}“ is written smaller than ${SMALLEST} px`);
        const room = box.look === "row" ? wide(number.join(" "), box.font) : Math.max(wide(number[0], box.font), wide(number[1], box.small));
        if (room > box.w || (box.look === "stack" && box.font + box.small * 1.1 > box.h)) bad(`${name}: „${number.join(" ")}“ does not fit`);
        const half = (box.font * 1.05 + 1 + box.small * 1.1) / 2;
        if (box.look === "row" ? !clear(box, room, box.font * .36) : !clear(box, wide(number[0], box.font), half - box.font * .17) || !clear(box, wide(number[1], box.small), half - box.small * .17)) bad(`${name}: „${number.join(" ")}“ touches the round end`);
        // The words on the buttons beside it are not lost next to it.
        const words = Math.min(...boxes.filter((other, n) => texts[n].label && other.wording >= 0).map((other) => other.font));
        if (box.font > words * 1.51) bad(`${name}: a number of ${box.font} px beside words of ${words} px`);
      } else if (box.wording >= 0) {
        if (box.font < SMALLEST) bad(`${name}: a label smaller than ${SMALLEST} px`);
        const text = wide(label![box.wording], box.font);
        if ((box.look === "row" ? text + box.icon + 6 : text) > box.w || (box.look === "stack" && box.icon + box.font * 1.2 + 1 > box.h)) bad(`${name}: „${label![box.wording]}“ does not fit`);
        if (!clear(box, box.look === "row" ? text + box.icon + 6 : text, box.look === "row" ? box.font * .36 : (box.icon + 1 + box.font * 1.2) / 2 - box.font * .19)) bad(`${name}: „${label![box.wording]}“ touches the round end`);
      } else if (box.icon < 16 || box.icon > Math.min(box.w, box.h)) bad(`${name}: a symbol of ${box.icon} px`);
    });
  }
  return found;
}

describe("a timer's ring and buttons", () => {
  for (const [name, said] of Object.entries(words)) for (const [width, em] of Object.entries(fonts)) {
    it(`never overlap, never leave the card and can be hit and read: ${name}, a ${width} font`, () => {
      expect([1, 1.06, 1.48, 1.7].flatMap((scale) => cards.flatMap((card) => faults({ ...card, scale }, said, em, timerLayout({ ...card, scale }, said, em)))).slice(0, 8)).toEqual([]);
    });
  }

  it("small: the card is the button; wide: the ring on the left, the buttons beside it; high: the ring above them", () => {
    expect([plan(94, 70), plan(104, 100), plan(162, 70)].map(({ form, keys }) => [form, keys])).toEqual([["card", null], ["card", null], ["card", null]]);
    for (const [width, height] of [[220, 100], [336, 100], [336, 156], [619, 111], [570, 258]]) expect([width, height, plan(width, height).form]).toEqual([width, height, "row"]);
    for (const [width, height] of [[104, 324], [162, 324], [220, 436], [336, 660], [182, 528]]) expect([width, height, plan(width, height).form]).toEqual([width, height, "column"]);
  });

  it("show every function on a card with room, and the seventh of the sleep timer", () => {
    for (const [width, height] of [[336, 212], [336, 660], [570, 258], [619, 232], [1248, 612]]) {
      expect([width, height, plan(width, height).level]).toEqual([width, height, 3]);
      expect([width, height, timerLayout({ width, height, scale: 1.06 }, words["sleep timer, English"], fonts.narrow).level]).toEqual([width, height, 4]);
    }
  });

  it("fill a high card without a hole between ring and buttons", () => {
    for (const [width, height] of [[162, 436], [220, 436], [220, 660], [336, 660], [182, 708], [279, 708]]) {
      const { ring, keys, apart, pad } = plan(width, height);
      expect((ring.h + apart + keys!.h + 2 * pad) / height, `${width}×${height}`).toBeGreaterThan(.86);
    }
  });

  it("are one group while the alarm rings, also on a high card: nothing empty between the ring and its one button", () => {
    for (const [width, height] of [[104, 436], [162, 436], [220, 436], [336, 324], [336, 660], [279, 708]]) {
      const { end, apart } = plan(width, height);
      expect(end!.h, `${width}×${height}`).toBe(end!.key.h);
      expect(apart, `${width}×${height}`).toBeLessThanOrEqual(Math.max(30, end!.ring.h * .3));
    }
  });

  it("say in words what they do where a slightly smaller ring makes the room for it, and in large letters that they end the alarm", () => {
    // A turned phone, five columns and four rows: with the ring as wide as it could be the words would not fit.
    for (const name of ["kitchen timer, German", "kitchen timer, English"]) {
      const { keys, ring, end } = timerLayout({ width: 317, height: 128, scale: 1.11 }, words[name], fonts.narrow);
      expect(keys!.idle.map((key) => key.wording), name).toEqual([0, 0]);
      expect(ring.w, name).toBeGreaterThan(170);
      expect(end!.key.font, name).toBeGreaterThanOrEqual(16);
    }
  });

  it("keep their words with a large text size, a little smaller than it asks for rather than gone", () => {
    const said = (width: number, height: number, scale: number, language: string) => {
      const { keys } = timerLayout({ width, height, scale }, words[`kitchen timer, ${language}`], fonts.narrow);
      return [...keys!.idle, ...keys!.busy].filter(({ icon }) => icon).map(({ font }) => font);
    };
    for (const language of ["German", "English"]) for (const [width, height] of [[336, 268], [336, 436], [162, 436], [619, 232]]) {
      const labels = said(width, height, 1.556, language);
      expect(labels.length, `${language}, ${width}×${height}`).toBe(4);
      expect(Math.min(...labels), `${language}, ${width}×${height}`).toBeGreaterThanOrEqual(14.9);
    }
  });

  it("stay where they are when the timer starts, pauses and goes on", () => {
    for (const card of cards) {
      const keys = timerLayout({ ...card, scale: 1.06 }, kitchen, fonts.narrow).keys;
      if (!keys || keys.idle.length !== keys.busy.length) continue;
      expect(keys.idle.map(({ x, y, w, h }) => [x, y, w, h])).toEqual(keys.busy.map(({ x, y, w, h }) => [x, y, w, h]));
    }
  });

  it("all show in the sheet, whatever its size", () => {
    for (const width of [300, 328, 360, 640]) for (const height of [150, 190, 260, 400]) for (const said of Object.values(words)) {
      const layout = timerLayout({ width, height, scale: 1.48 }, said, fonts.wide, true);
      expect([width, height, layout.level]).toEqual([width, height, said.idle.length > 6 ? 4 : 3]);
      expect(faults({ width, height, scale: 1.48 }, said, fonts.wide, layout)).toEqual([]);
    }
  });

  it("offers what the timer can do: first start and an own length, then the lengths; first pause and reset, then the steps", () => {
    const { idle, busy } = kitchen, named = (list: KeyWords[]) => list.map(({ label, number }) => label?.[0] ?? number![0]);
    expect(named(picks(1, "idle", idle))).toEqual(["Starten", "Eigene Zeit"]);
    expect(named(picks(1, "busy", busy))).toEqual(["Fortsetzen", "Zurücksetzen"]);
    expect(named(picks(2, "busy", busy))).toEqual(["Fortsetzen", "+1", "Zurücksetzen"]);
    expect(named(picks(3, "idle", idle))).toEqual(["Starten", "Eigene Zeit", "5", "15", "25", "45"]);
    expect(named(picks(3, "busy", busy))).toEqual(["Fortsetzen", "Zurücksetzen", "+1", "+5", "+10", "+15"]);
    expect(named(picks(4, "busy", words["sleep timer, German"].busy))).toEqual(["Fortsetzen", "Beenden", "+5", "+10", "+15", "+30", "Nach diesem Titel"]);
  });
});

describe("the time in its ring", () => {
  const lines: Record<string, FaceLine[]> = {
    "nothing under it": [], "a sign": [{ texts: [""], icon: 0 }], "two signs": [{ texts: [""], icon: 0, icons: 2 }],
    "the time it rings": [{ texts: ["Klingelt um 21:35", "21:35"], icon: 1 }], "the same in English": [{ texts: ["Rings at 12:35 PM", "12:35 PM"], icon: 1 }],
    "a long name and the end of the track": [{ texts: ["Nudeln mit Tomatensoße"], cut: true }, { texts: ["Nach diesem Titel", "Titelende"], icon: 0 }],
  };
  const inside = (ring: { w: number; h: number; room: number }, x: number, y: number) => Math.hypot(Math.max(0, Math.abs(x) - (ring.w - ring.h) / 2), y) <= ring.room + .5;

  for (const [width, em] of Object.entries(fonts)) {
    const rings = [1, 1.06, 1.48, 1.7].flatMap((scale) => cards.map((card) => ({ card, scale, ring: timerLayout({ ...card, scale }, kitchen, em).ring })));
    for (const [name, under] of Object.entries(lines)) it(`is whole at every size and text size, with ${name} (a ${width} font)`, () => {
      const wrong: string[] = [];
      for (const { card, scale, ring } of rings) {
        for (const time of ["00:00", "000:00", "0:00:00", "0000:00"]) {
          const face = timerFace(ring, time, under, scale, em), what = `${card.width}×${card.height} at ${scale}, „${time}“: `;
          // The digits, then the lines, stand as one block in the middle of the ring.
          const digits = face.time * .72, block = digits + (face.lines.length ? face.gap : 0) + face.lines.length * face.text * 1.25;
          if (!inside(ring, em(time, "time") * face.time / 2, block / 2)) wrong.push(what + "the time touches the ring");
          // (A timer of more than a thousand minutes, on the smallest phone there is.)
          if (face.time < (time === "0000:00" ? SMALLEST : 14)) wrong.push(what + `the time is ${face.time} px`);
          face.lines.forEach((line, i) => {
            const bottom = -block / 2 + digits + face.gap + (i + 1) * face.text * 1.25 - face.text * .27;
            if (face.text < SMALLEST) wrong.push(what + `a line of ${face.text} px`);
            if (!inside(ring, line.width / 2, bottom)) wrong.push(what + `line ${i} touches the ring`);
            const { texts, icon = Infinity, icons = 1, cut } = under[i], signs = line.wording >= icon ? icons : 0, text = texts[line.wording];
            const need = (text ? em(text, "line") : 0) + signs * 1.2 + Math.max(0, signs + (text ? 1 : 0) - 1) * .35;
            if (!cut && need * face.text > line.width + 1) wrong.push(what + `„${text}“ is cut`);
          });
        }
      }
      expect(wrong.slice(0, 8)).toEqual([]);
    });
  }

  it("does not grow or shrink with the text size, and a longer time is smaller", () => {
    for (const card of cards) {
      const { ring } = plan(card.width, card.height), size = (time: string, scale: number) => timerFace(ring, time, [], scale, fonts.narrow).time;
      expect(size("00:00", 1.48)).toBe(size("00:00", 1));
      expect(size("0:00:00", 1)).toBeLessThanOrEqual(size("00:00", 1));
    }
    expect(timerFace(ringOf(150, 150), "0:00:00", [], 1, fonts.narrow).time).toBeLessThan(timerFace(ringOf(150, 150), "00:00", [], 1, fonts.narrow).time);
  });

  it("is always the largest thing on the card", () => {
    for (const scale of [1.06, 1.48]) for (const card of cards) {
      const layout = timerLayout({ ...card, scale }, kitchen, fonts.narrow), face = timerFace(layout.ring, "00:00", lines["the time it rings"], scale, fonts.narrow);
      const others = [face.text, ...(["idle", "busy"] as const).flatMap((state) => (layout.keys?.[state] ?? []).map((box) => box.font)), layout.end?.key.font ?? 0];
      expect(face.time, `${card.width}×${card.height} at ${scale}`).toBeGreaterThan(Math.max(...others));
    }
  });

  it("gives a name a person wrote the room there is, and never lets it push the time aside", () => {
    const ring = ringOf(150, 150), alone = timerFace(ring, "00:00", [], 1.06, fonts.narrow), named = timerFace(ring, "00:00", [{ texts: ["Nudeln mit Tomatensoße und Parmesan"], cut: true }], 1.06, fonts.narrow);
    expect(named.lines).toHaveLength(1);
    expect(named.lines[0].width).toBeGreaterThan(5 * named.text);
    expect(named.time).toBeGreaterThanOrEqual(Math.floor(alone.time * .76));
  });

  it("writes the lines under it larger in a larger ring, two of them as well", () => {
    for (const em of Object.values(fonts)) for (const name of ["the time it rings", "the same in English", "a long name and the end of the track"]) for (const across of [200, 260, 360, 480, 620]) {
      const face = timerFace(ringOf(across, across), "00:00", lines[name], 1.06, em), what = `${name}, ${across} px`;
      expect(face.lines, what).toHaveLength(lines[name].length);
      expect(face.text, what).toBeGreaterThanOrEqual(Math.min(24, across * .055));
    }
  });
});

describe("the point where the set minutes end", () => {
  it("goes round clockwise from the top, on a circle and on a long ring", () => {
    const edge = ringOf(100, 100).line / 2, at = (w: number, h: number, share: number, x: number, y: number) => {
      const point = pointOn(ringOf(w, h), share);
      expect(point.x, `${w}×${h} at ${share}`).toBeCloseTo(x, 6);
      expect(point.y, `${w}×${h} at ${share}`).toBeCloseTo(y, 6);
    };
    for (const turn of [0, 1]) {
      at(100, 100, turn, 50, edge); at(100, 100, turn + .25, 100 - edge, 50); at(100, 100, turn + .5, 50, 100 - edge); at(100, 100, turn + .75, edge, 50);
      at(200, 100, turn, 100, edge); at(200, 100, turn + .25, 200 - edge, 50); at(200, 100, turn + .5, 100, 100 - edge); at(200, 100, turn + .75, edge, 50);
    }
  });
});
