// The arrangement of a built widget on the PC, over the cards of a small panel up to a full page and in both languages:
// what was built stays where it reads, nothing is cut that has room, and a larger card never shows less.
import { describe, expect, it } from "vitest";
import type { CustomWidget } from "../custom";
import { panelPlan, type PanelPlan, type PanelRoom, type Part } from "./customPanel";

type Wish = Pick<CustomWidget, "layout" | "columns">;
const value = (label: string, text: string, unit: string, type: Part["type"] = "value", size?: Part["size"]): Part => ({ type, label, text, unit, size });
const built = (de: boolean): Record<string, [Part[], Wish]> => ({
  sample: [[value("CPU", "888", "%", "ring"), value("Ping", "888", "ms"), { type: "button", text: de ? "Mikro stumm" : "Mic mute" }], { layout: "row" }],
  one: [[value("GPU", "888", "°C", "value", "l")], { layout: "row" }],
  column: [[{ type: "text", text: de ? "Mein PC" : "My PC", size: "l", words: true }, value("CPU", "888", "%"), value("RAM", "888", "%", "bar"), value("GPU", "888", "%", "graph")], { layout: "column" }],
  grid: [[value("CPU", "888", "%", "ring"), value("GPU", "888", "%", "ring"), value("RAM", "888", "%", "ring"), value(de ? "Herunter" : "Down", de ? "88,8" : "88.8", "Mbit/s"), value(de ? "Hoch" : "Up", de ? "88,8" : "88.8", "Mbit/s"), value("Ping", "888", "ms")], { layout: "grid", columns: 3 }],
  buttons: [[{ type: "button", text: de ? "Mikrofon stumm" : "Mute microphone" }, { type: "toggle", text: de ? "Stehlampe" : "Floor lamp" }, { type: "toggle", text: de ? "Ventilator" : "Fan" }, { type: "button", text: de ? "PC sperren" : "Lock the PC" }], { layout: "grid", columns: 2 }],
});
const languages = [true, false];
/** The blocks' room on cards of 3 to 6 columns and 2 to 4 rows on a page of 1540 × 720 px. */
const usual = [334, 460, 586, 712].flatMap((width) => [137, 236, 339].map((height) => ({ width, height })));
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Rows of an arrangement in columns, their height and the width of each block. */
function places(plan: PanelPlan, { width, height }: PanelRoom) {
  const tracks = plan.tracks!;
  let lines = 1, used = 0;
  for (const span of plan.spans) { if (used + span > tracks) { lines++; used = 0; } used += span; }
  const heights = plan.rows ?? Array.from({ length: lines }, () => (height - plan.gap[1] * (lines - 1)) / lines);
  return { lines, height: Math.min(...heights), heights, widths: plan.spans.map((span) => (width - plan.gap[0] * (tracks - 1)) / tracks * span + plan.gap[0] * (span - 1)) };
}
const missing = (plan: PanelPlan) => plan.faces.filter((face) => !face.whole || face.bare).length;

describe("panelPlan", () => {
  it("keeps what was built on cards of the usual sizes, with every word and unit", () => {
    for (const de of languages) for (const name of ["sample", "one", "grid", "buttons"]) for (const room of usual) {
      const [parts, wish] = built(de)[name], plan = panelPlan(parts, wish, room);
      expect([name, room, plan.tracks, missing(plan)]).toEqual([name, room, wish.layout === "grid" ? wish.columns : null, 0]);
    }
  });

  it("sets a column of four side by side on a flat card instead of cutting it", () => {
    for (const de of languages) for (const [width, height] of [[460, 137], [712, 137], [1468, 137], [460, 83]]) {
      const [parts, wish] = built(de).column, plan = panelPlan(parts, wish, { width, height });
      expect(plan.tracks).toBeGreaterThan(1);
      expect(missing(plan)).toBe(0);
    }
    const [parts, wish] = built(true).column;
    expect(panelPlan(parts, wish, { width: 460, height: 339 }).tracks).toBeNull();
  });

  it("gives buttons the room a pointer needs", () => {
    for (const target of [32, 44]) for (const [width, height] of [[208, 137], [334, 137], [208, 236], [460, 93], [1468, 137]]) {
      const [parts, wish] = built(true).buttons, room = { width, height, target }, plan = panelPlan(parts, wish, room), at = places(plan, room);
      expect(Math.min(at.height, ...at.widths)).toBeGreaterThanOrEqual(target);
      expect(missing(plan)).toBe(0);
    }
  });

  it("shows a button's symbol above its name where both have room, on all buttons or on none", () => {
    const buttons = (names: string[], sign?: boolean): Part[] => names.map((text) => ({ type: "button", text, ...(sign ? { sign } : {}) }));
    for (const names of [["Pause"], ["Mikro stumm", "Pause", "Weiter"], ["Mikrofon stumm", "PC sperren", "Bildschirme aus", "Nächster Titel"]]) for (const room of [...usual, { width: 208, height: 40 }, { width: 460, height: 60 }]) {
      const plan = panelPlan(buttons(names, true), { layout: "row" }, room), marks = new Set(plan.faces.map((face) => face.mark)), plain = panelPlan(buttons(names), { layout: "row" }, room);
      expect(marks.size).toBe(1);
      expect(missing(plan)).toBe(missing(plain));
      expect(plain.faces.every((face) => face.mark === 0)).toBe(true);
      if (room.height >= 137) expect(plan.faces[0].mark).toBeGreaterThanOrEqual(18);
      if (room.height <= 40) expect(plan.faces[0].mark).toBe(0);
    }
  });

  it("gives a block that is alone the whole card, and leaves out a button's note before its name", () => {
    const [[gpu], wish] = built(true).one, beside = [gpu!, value("CPU", "888", "%")];
    for (const room of usual) {
      const [face] = panelPlan([gpu!], wish, room).faces, [shared] = panelPlan(beside, wish, room).faces;
      expect(face!.font).toBeGreaterThan(shared!.font);
      expect(face!.font).toBeGreaterThanOrEqual(room.height / 4);
    }
    const button: Part = { type: "button", text: "Kaffeemaschine", note: "88:88" };
    expect(panelPlan([button], wish, { width: 206, height: 35 }).faces[0]).toMatchObject({ whole: true, bare: true });
    expect(panelPlan([button], wish, { width: 206, height: 80 }).faces[0]).toMatchObject({ whole: true, bare: false });
  });

  it("gives a block of a later version a sign where its sentence would be cut, and its name where that stands whole", () => {
    const seen = new Set<string>();
    for (const de of languages) for (const count of [1, 2, 4]) for (const width of range(40, 460, 30)) for (const height of range(24, 236, 20)) {
      const later: Part = { type: "text", label: de ? "Bildschirm" : "Screen", text: de ? "Braucht ein neueres EmberDeck." : "Needs a newer EmberDeck.", words: true, sign: true };
      const plan = panelPlan(Array.from({ length: count }, () => later), { layout: "grid", columns: 2 }, { width, height }), at = places(plan, { width, height });
      for (const [i, face] of plan.faces.entries()) {
        const room = [at.widths[i]! - plan.pad[0], at.height - plan.pad[1]], head = face.bare ? 0 : 12 * 1.28 + 2;
        seen.add(face.whole ? "whole" : face.bare ? "sign" : "sign and name");
        // Whole, or a sign that stands inside the block below the name.
        expect([de, count, width, height, face.whole ? face.mark === 0 : face.mark >= 14 || face.mark >= Math.min(...room) - .1, face.whole || (face.mark <= room[0]! + .1 && head + face.mark <= room[1]! + .1)]).toEqual([de, count, width, height, true, true]);
      }
    }
    expect([...seen].sort()).toEqual(["sign", "sign and name", "whole"]);
    // A name with a word that never fits leaves the block to the sentence.
    const long: Part = { type: "text", label: "Arbeitszimmerbeleuchtung", text: "Braucht ein neueres EmberDeck.", words: true, sign: true };
    expect(panelPlan([long], { layout: "row" }, { width: 102, height: 210 }).faces[0]).toMatchObject({ whole: true, bare: true, mark: 0 });
    // A long name goes small before the sentence goes, and one that a flatter card shows does not go on a higher one.
    const named = (label: string, text: string): Part => ({ type: "text", label, text, words: true, sign: true });
    for (const later of [named("Bildschirm im Arbeitszimmer", "Braucht ein neueres EmberDeck."), named("Screen in the study", "Needs a newer EmberDeck.")]) for (const width of range(105, 460, 5)) {
      expect([later.label, width, panelPlan([later], { layout: "row" }, { width, height: 106 }).faces[0]!.whole]).toEqual([later.label, width, true]);
      const whole = range(40, 236, 6).map((height) => panelPlan([later], { layout: "row" }, { width, height }).faces[0]!.whole);
      expect([later.label, width, whole.includes(true) && whole.slice(whole.indexOf(true)).every(Boolean)]).toEqual([later.label, width, true]);
    }
  });

  it("keeps even rows where uneven ones would only save one caption", () => {
    const parts = Array.from({ length: 12 }, (_, i) => (i % 4 < 3 ? value("CPU", "888", "%") : value("Speicher", "888", "%", "bar")));
    for (const [width, height] of [[283, 149], [346, 149], [226, 153]]) expect(new Set(panelPlan(parts, { layout: "grid", columns: 4 }, { width: width!, height: height! }).spans).size).toBe(1);
  });

  it("never makes a number narrower or lower than itself to save captions, nor a button too small to hit", () => {
    const parts = Array.from({ length: 12 }, (_, i) => (i % 4 < 3 ? value("CPU", "888", "%") : value("Speicher", "888", "%", "bar")));
    // Twelve blocks on the cards of 2 to 4 columns of a small panel: "888" is 24 px wide and 15 px high.
    for (const [width, height] of [[169, 140], [232, 130], [232, 75], [137, 105], [104, 140], [104, 200], [140, 112], [182, 112], [221, 112]]) {
      const room = { width: width!, height: height! }, plan = panelPlan(parts, { layout: "grid", columns: 4 }, room), at = places(plan, room);
      expect(Math.min(...at.widths) - 2 * plan.pad[0], `${width}x${height}`).toBeGreaterThanOrEqual(24);
      expect(at.height, `${width}x${height}`).toBeGreaterThanOrEqual(14.5);
    }
    for (const de of languages) for (const [width, height] of [[137, 105], [140, 112]]) {
      const [blocks, wish] = built(de).buttons, room = { width: width!, height: height! }, at = places(panelPlan(blocks, wish, room), room);
      expect(Math.min(at.height, ...at.widths)).toBeGreaterThanOrEqual(32);
    }
  });

  it("never cuts the digits of a number where another arrangement only sets the lines a little closer: half of 21 is a wrong number", () => {
    const wrong: string[] = [];
    for (const count of [6, 8, 9, 10, 12]) for (let width = 96; width <= 240; width += 6) for (let height = 60; height <= 160; height += 4) {
      const parts = Array.from({ length: count }, () => value("CPU", "888", "%")), clipped = (cols: number) => (width - Math.max(4, .0215 * width) * (cols - 1)) / cols - 3 < 24;
      const plan = panelPlan(parts, { layout: "grid", columns: 4 }, { width, height, target: 44 }), at = places(plan, { width, height });
      // Rows of three or fewer that keep the digits apart: at least 12 px for each line, the figures are 10 px high.
      const other = [3, 2, 1].some((cols) => !clipped(cols) && (height - Math.max(4, 2 + .04 * height) * (Math.ceil(count / cols) - 1)) / Math.ceil(count / cols) >= 16);
      if (other && Math.min(...at.widths) - plan.pad[0] < 20.5) wrong.push(`${count} in ${width}x${height}: ${Math.min(...at.widths).toFixed(0)} px`);
    }
    expect(wrong).toEqual([]);
  });

  it("a row with a button takes the height that rows of values can spare, so a finger hits it", () => {
    const shelf = [value("Prozessor", "888", "%", "ring"), value("Grafik", "888", "%", "ring"), value("Arbeitsspeicher", "888", "%", "ring"), value("Download", "88,8", "Mbit/s", "graph"), { type: "button", text: "Mikro stumm", sign: true } as Part];
    // The room of cards of 2 × 2 and 3 × 2 at 1540 × 720.
    for (const [width, height] of [[206, 135], [336, 135]] as const) {
      const room = { width, height, target: 44 }, plan = panelPlan(shelf, { layout: "row" }, room), at = places(plan, room), equal = (height - plan.gap[1] * (at.lines - 1)) / at.lines;
      expect(plan.lost.slice(0, 1), `${width}x${height}`).toEqual([0]);
      expect(at.heights.at(-1), `${width}x${height}, equal rows would be ${equal.toFixed(0)}`).toBeGreaterThanOrEqual(43.9);
      expect(at.heights.reduce((a, b) => a + b, 0) + plan.gap[1] * (at.lines - 1), "all of the card").toBeCloseTo(height, 1);
    }
    // On the 2 × 3 card at 800 × 480 more height for the button would cut a name.
    expect(places(panelPlan(shelf, { layout: "row" }, { width: 102, height: 128, target: 44 }), { width: 102, height: 128 }).heights.at(-1)).toBeGreaterThan(36);
    // With room for everybody the rows stay equal.
    const large = panelPlan(shelf, { layout: "row" }, { width: 240, height: 420, target: 44 });
    expect(large.rows).toBeUndefined();
  });
  it("writes nothing below 12 px, one size for one rank, and fills its rows", () => {
    for (const de of languages) for (const [name, [parts, wish]] of Object.entries(built(de))) for (const width of range(104, 1468, 62)) for (const height of range(62, 544, 34)) {
      const plan = panelPlan(parts, wish, { width, height }), at = `${name} ${width}x${height}`, numbers = plan.faces.filter((_, i) => parts[i].type === "value");
      expect(plan.faces.length, at).toBe(parts.length);
      for (const face of plan.faces) expect(Math.min(face.font, face.label), at).toBeGreaterThanOrEqual(12);
      expect(new Set(numbers.map((face) => face.font)).size, at).toBeLessThanOrEqual(1);
      expect(new Set(plan.faces.filter((_, i) => parts[i].type === "toggle").map((face) => `${face.look} ${face.font} ${face.mark}`)).size, at).toBeLessThanOrEqual(1);
      if (!plan.tracks) continue;
      const { lines } = places(plan, { width, height });
      expect(plan.spans.reduce((a, b) => a + b), at).toBe(lines * plan.tracks);
    }
  });

  it("never shows less on a larger card", () => {
    for (const de of languages) for (const [name, [parts, wish]] of Object.entries(built(de))) {
      const widths = range(104, 1468, 62), heights = range(62, 544, 34);
      const lost = widths.map((width) => heights.map((height) => missing(panelPlan(parts, wish, { width, height }))));
      const less = widths.flatMap((width, i) => heights.flatMap((height, j) => (i && lost[i][j] > lost[i - 1][j]) || (j && lost[i][j] > lost[i][j - 1]) ? [`${name} ${width}x${height}: ${lost[i][j]}`] : []));
      expect(less).toEqual([]);
    }
  });

  it("stands as built before the card is measured and copes with no blocks", () => {
    const [parts, wish] = built(true).column;
    expect(panelPlan(parts, wish, { width: 0, height: 0 }).tracks).toBeNull();
    expect(panelPlan([], wish, { width: 300, height: 200 }).faces).toEqual([]);
  });
});

/** What the editor's shelf and its ready-made widgets give a widget with one tap each, with the names they bring. */
const shelf = (de: boolean): Record<string, [Part[], Wish]> => {
  const cpu = value(de ? "Prozessor" : "Processor", "888", "%", "ring"), gpu = value(de ? "Grafik" : "Graphics", "888", "%", "ring"), ram = value("RAM", "888", "%", "ring"), long = value(de ? "Arbeitsspeicher" : "Graphics memory", "888", "%", "ring"), down = value("Download", de ? "88,8" : "88.8", "Mbit/s", "graph");
  const heat = value(de ? "Wärme" : "Heat", "888", "°C"), mute: Part = { type: "button", text: de ? "Mikro stumm" : "Mute mic", sign: true };
  return {
    rings: [[cpu, gpu, ram], { layout: "row" }],
    example: [[cpu, gpu, ram, down, mute], { layout: "row" }],
    pc: [[cpu, gpu, ram, heat, down], { layout: "row" }],
    named: [[cpu, gpu, long, down, mute], { layout: "row" }],
    game: [[{ type: "value", label: "FPS", text: "888" }, gpu, { ...heat, type: "ring" }, { type: "toggle", text: de ? "Mikro stumm" : "Mute mic" }, { type: "toggle", text: de ? "Nicht stören" : "Do not disturb" }], { layout: "row" }],
  };
};
/** Names stand whole, whatever else had to go. */
const cut = (plan: PanelPlan) => plan.faces.filter((face) => !face.whole).length;
const cards = range(96, 1468, 28).flatMap((width) => range(48, 600, 24).map((height) => ({ width, height })));

describe("the names the shelf gives", () => {
  it("equal rings stay equal: all of them a ring, or none", () => {
    for (const de of languages) for (const [name, [parts, wish]] of Object.entries(shelf(de))) for (const room of cards) {
      const { faces } = panelPlan(parts, wish, room), rings = faces.filter((_, i) => parts[i]!.type === "ring");
      expect(new Set(rings.map((face) => `${face.look} ${face.mark > 0} ${!!face.bare}`)).size, `${name} ${room.width}x${room.height}: ${rings.map((face) => `${face.look} ${face.mark} ${face.bare}`).join(" | ")}`).toBe(1);
    }
  });
  it("a larger card never cuts a name that a smaller one shows, from the smallest card five parts can be read on", () => {
    const less: string[] = [];
    for (const de of languages) for (const [name, [parts, wish]] of Object.entries(shelf(de))) {
      // A name of the person's own may be as long as it likes.
      if (name === "named") continue;
      const widths = range(222, 1468, 14), heights = range(84, 600, 12), lost = widths.map((width) => heights.map((height) => cut(panelPlan(parts, wish, { width, height }))));
      widths.forEach((width, i) => heights.forEach((height, j) => { if ((i && lost[i]![j]! > lost[i - 1]![j]!) || (j && lost[i]![j]! > lost[i]![j - 1]!)) less.push(`${de ? "de" : "en"} ${name} ${width}x${height}: ${lost[i]![j]}`); }));
    }
    expect(less).toEqual([]);
  });
});

it("large rings side by side keep their rings when only one of the names is too long", () => {
  const [parts, wish] = shelf(true).named!;
  for (const room of [{ width: 460, height: 120 }, { width: 470, height: 135 }, { width: 530, height: 185 }]) {
    const { faces } = panelPlan(parts, wish, room);
    // Where the name can stand whole beside smaller rings, in more rows, it does.
    for (const face of faces.slice(0, 3)) expect([`${room.width}`, face.mark > (faces[2]!.whole ? 28 : 70), !!face.bare]).toEqual([`${room.width}`, true, false]);
    // And the button beside them has its symbol.
    expect([`${room.width}`, faces[4]!.mark > 0]).toEqual([`${room.width}`, true]);
  }
});
it("a switch is never wider than its part", () => {
  const seen = new Set<string>();
  for (const de of languages) for (const [parts, wish] of [shelf(de).game!, [shelf(de).game![0].slice(3), { layout: "row" }], [shelf(de).game![0].slice(3), { layout: "column" }]] as [Part[], Wish][]) for (const room of cards) {
    const plan = panelPlan(parts, wish, room), weight = parts.length, widths = plan.tracks ? places(plan, room).widths : parts.map(() => (wish.layout === "row" ? (room.width - plan.gap[0] * (weight - 1)) / weight : room.width));
    plan.faces.forEach((face, i) => {
      if (parts[i]!.type !== "toggle" || !face.mark) return;
      seen.add(face.look);
      expect(face.mark * 1.77, `${room.width}x${room.height} ${face.look}`).toBeLessThanOrEqual(widths[i]! - 2 * plan.pad[0] + .1);
    });
  }
  expect([...seen].sort()).toEqual(["side", "stack"]);
});

it("a small part never has larger letters than a usual one, nor a large one smaller", () => {
  const ring = (size?: Part["size"]) => value("Prozessor", "888", "%", "ring", size), number = (size?: Part["size"]) => value("Ping", "888", "ms", "value", size);
  for (const make of [ring, number]) for (const layout of ["row", "column", "grid"] as const) for (let count = 2; count <= 12; count++) for (const room of [{ width: 780, height: 150 }, { width: 460, height: 236 }, { width: 334, height: 137 }]) {
    const font = (size?: Part["size"]) => { const { faces } = panelPlan(Array.from({ length: count }, (_, i) => make(i ? undefined : size)), { layout, columns: 3 }, room); return faces[0]!.look === faces[1]!.look ? faces[0]!.font / faces[1]!.font : 1; };
    expect(font("s"), `${layout} ${count} ${room.width} small`).toBeLessThanOrEqual(1.001);
    expect(font("l"), `${layout} ${count} ${room.width} large`).toBeGreaterThanOrEqual(.97);
  }
});
