// Where keys and picture stand, for every card a panel can have (capture-design 5.4): every half cell on seven panels, one to
// six keys, both languages, three text sizes. Nothing is hidden or cut beside a picture, every state word has its place, and a
// larger card never shows less than a smaller one.
import { afterEach, describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { setLanguage } from "../i18n";
import { capturePlan, type CapturePlan } from "./capturePlan";
import { captureWords } from "./captureWords";

const em = (text: string) => nameWidth(text, 1) * .955;
/** Window, and how many whole cells it has across and down. */
const panels: [number, number, number, number][] = [[800, 480, 12, 6], [1024, 600, 12, 6], [1280, 720, 12, 6], [1540, 720, 12, 6], [1920, 480, 12, 6], [720, 1280, 6, 12], [600, 1024, 6, 12]];
const GAP = 12;
const cellsOf = ([width, height, cols, rows]: (typeof panels)[number]) => ({ x: (width - 32 + GAP) / cols, y: (height - 108 + GAP) / rows });

/** Keys as a card may have them, today's and those the design plans (area, last seconds). */
const de = { one: [["Screenshot", "Bild"]], places: [1, 2, 3].map((n) => [`Monitor ${n}`, `Nr. ${n}`]), numbers: [1, 2, 3, 4, 5].map((n) => [`Monitor ${n}`, `Nr. ${n}`]), more: [["Monitor 12", "Nr. 12"]], area: [["Bereich"]],
  clips: [["Letzte 15 s", "15 s"], ["Letzte 30 s", "30 s"], ["Letzte Minute", "1 Min"], ["Letzte 2 Min", "2 Min"], ["Letzte 5 Min", "5 Min"], ["Letzte 1:30 Min", "1:30 Min", "1:30"], ["Letzte 4:59 Min", "4:59 Min", "4:59"]] };
const en: typeof de = { one: [["Screenshot", "Shot"]], places: [1, 2, 3].map((n) => [`Monitor ${n}`, `No. ${n}`]), numbers: [1, 2, 3, 4, 5].map((n) => [`Monitor ${n}`, `No. ${n}`]), more: [["Monitor 12", "No. 12"]], area: [["Area"]],
  clips: [["Last 15 s", "15 s"], ["Last 30 s", "30 s"], ["Last minute", "1 min"], ["Last 2 min", "2 min"], ["Last 5 min", "5 min"], ["Last 1:30 min", "1:30 min", "1:30"], ["Last 4:59 min", "4:59 min", "4:59"]] };
const sets = (w: typeof de) => [w.one, [...w.one, w.clips[1]], [w.places[0], w.places[2]], w.places, [...w.places, ...w.more], w.numbers.slice(0, 4), w.numbers, [...w.numbers, ...w.more],
  [w.places[0], w.places[2], ...w.area, w.clips[1], w.clips[3]], [...w.places, ...w.area, w.clips[0], w.clips[4]], [...w.one, w.clips[5]], [...w.one, ...w.area, w.clips[1], w.clips[5], w.clips[6]]].map((names) => names.map((all) => ({ names: all })));

function* cards() {
  for (const panel of panels) {
    const step = cellsOf(panel);
    for (let w = 2; w <= panel[2]; w += .5) for (let h = 1.5; h <= panel[3]; h += .5) yield { panel: `${panel[0]}x${panel[1]}`, w, h, width: w * step.x - GAP, height: h * step.y - GAP };
  }
}
/** What a card shows, so that two sizes can be compared: whole keys, then a picture, then its actions. */
const worth = (plan: CapturePlan) => [plan.grid.shown, plan.view ? 1 : 0, plan.shape === "page" ? 1 : 0];

afterEach(() => setLanguage("de"));

describe("the places in a capture card", () => {
  it("are the ones the design was drawn with", () => {
    const two = sets(de)[1], shape = (width: number, height: number) => capturePlan(two, { width, height, gap: 12, scale: 1 }).shape;
    // Two keys, cells of 800 x 480, 1024 x 600, 1280 x 720, 1540 x 720 and 1920 x 480 (capture-design 5.4, the table).
    const table: [string, [number, number, string][]][] = [
      ["2 x 1.5", [[118, 84, "keys"], [155, 114, "keys"], [198, 144, "stack"], [241, 144, "stack"], [304, 84, "keys"]]],
      ["2 x 2", [[118, 116, "keys"], [155, 156, "keys"], [198, 196, "stack"], [241, 196, "stack"], [304, 116, "keys"]]],
      ["3 x 2", [[183, 116, "keys"], [239, 156, "stack"], [303, 196, "stack"], [368, 196, "stack"], [462, 116, "row"]]],
      ["4 x 1.5", [[248, 84, "keys"], [322, 114, "keys"], [408, 144, "stack"], [494, 144, "row"], [620, 84, "row"]]],
      ["4 x 2", [[248, 116, "keys"], [322, 156, "stack"], [408, 196, "stack"], [494, 196, "stack"], [620, 116, "row"]]],
      ["4 x 3", [[248, 180, "stack"], [322, 240, "stack"], [408, 300, "stack"], [494, 300, "stack"], [620, 180, "stack"]]],
      ["6 x 2", [[378, 116, "row"], [490, 156, "stack"], [618, 196, "stack"], [748, 196, "row"], [936, 116, "row"]]],
      ["6 x 3", [[378, 180, "stack"], [490, 240, "stack"], [618, 300, "stack"], [748, 300, "page"], [936, 180, "row"]]],
      ["8 x 3", [[508, 180, "stack"], [657, 240, "stack"], [828, 300, "page"], [1001, 300, "page"], [1252, 180, "row"]]],
      ["12 x 1.5", [[768, 84, "row"], [991, 114, "row"], [1248, 144, "row"], [1507, 144, "row"], [1884, 84, "row"]]],
      ["6 x 6", [[378, 372, "stack"], [490, 492, "stack"], [618, 612, "stack"], [748, 612, "page"], [936, 372, "page"]]],
      ["12 x 6", [[768, 372, "page"], [991, 492, "page"], [1248, 612, "page"], [1507, 612, "page"], [1884, 372, "page"]]],
    ];
    expect(table.map(([cells, sizes]) => [cells, sizes.map(([w, h]) => shape(w, h))])).toEqual(table.map(([cells, sizes]) => [cells, sizes.map(([, , s]) => s)]));
  });

  it("hide, break and cut nothing beside a picture, and stay inside the card", () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const words of [de, en]) for (const keys of sets(words)) for (const scale of [.8, 1, 1.4]) for (const { panel, w, h, width, height } of cards()) {
      const plan = capturePlan(keys, { width, height, gap: GAP, scale, em }), { grid, view } = plan, where = `${panel} ${w}x${h} ${keys.length} keys ${keys[0].names[0]} ${scale} ${plan.shape}`;
      seen++;
      if (view && (grid.hidden || grid.broken || grid.cut)) wrong.push(`${where}: ${grid.hidden} hidden, ${grid.broken} broken`);
      if (grid.broken) wrong.push(`${where}: a name is broken`);
      for (const box of [plan.keys, view]) if (box && (box.x < -.01 || box.y < -.01 || box.width < 44 || box.height < 44 || box.x + box.width > width + .01 || box.y + box.height > height + .01)) wrong.push(`${where}: outside ${JSON.stringify(box)}`);
      if (view && plan.keys.x + plan.keys.width > view.x && plan.keys.y + plan.keys.height > view.y) wrong.push(`${where}: on each other`);
    }
    expect(seen).toBeGreaterThan(30_000);
    expect(wrong.slice(0, 12)).toEqual([]);
  });

  it("leave room for a word of every state", () => {
    const wrong: string[] = [];
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      const states = Object.entries(captureWords).filter(([name]) => !["older", "nothing", "shot", "whole", "clip", "area", "orWindow"].includes(name)).map(([name, words]) => [name, (words as (known: unknown) => string[])(name === "filling" ? 299 : name === "onPc" ? ["Monitor 2", "Nr. 2"] : "Monitor 2").at(-1)!] as const);
      for (const keys of sets(language === "de" ? de : en)) for (const scale of [.8, 1, 1.4]) for (const { panel, w, h, width, height } of cards()) {
        const { grid } = capturePlan(keys, { width, height, gap: GAP, scale, em });
        // Beside the symbol a state may be a little wider than the name (evenGrid.ts); else it has the tile inside its margins.
        const cell = grid.shown ? (width - (grid.cols - 1) * GAP) / grid.cols : width, room = grid.look === "row" ? grid.text + grid.spare : Math.max(grid.text, Math.min(cell, width) - 2 * grid.side - 2);
        if (grid.state) for (const [name, word] of states) if (em(word) * grid.small > room + 1) wrong.push(`${language} ${panel} ${w}x${h} ${keys.length} keys ${scale}: "${word}" (${name}) needs ${(em(word) * grid.small).toFixed(0)} of ${room.toFixed(0)}`);
      }
    }
    expect(wrong.slice(0, 12)).toEqual([]);
  });

  it("show at least as much on a larger card", () => {
    const wrong: string[] = [];
    for (const words of [de, en]) for (const keys of sets(words)) for (const scale of [1, 1.4]) for (const panel of panels) {
      const step = cellsOf(panel), plan = (w: number, h: number) => capturePlan(keys, { width: w * step.x - GAP, height: h * step.y - GAP, gap: GAP, scale, em });
      for (let w = 2; w <= panel[2]; w += .5) for (let h = 1.5; h <= panel[3]; h += .5) {
        const now = worth(plan(w, h));
        for (const [w2, h2] of [[w + .5, h], [w, h + .5]]) {
          if (w2 > panel[2] || h2 > panel[3]) continue;
          const larger = worth(plan(w2, h2));
          if (larger[0] < now[0] || larger[1] < now[1]) wrong.push(`${panel[0]}x${panel[1]} ${keys.length} keys ${scale}: ${w}x${h} ${now} -> ${w2}x${h2} ${larger}`);
        }
      }
    }
    expect(wrong.slice(0, 12)).toEqual([]);
  });
});
