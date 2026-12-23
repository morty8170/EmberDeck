// How the usage limits share a card on a phone or tablet (limitsGrid.ts), at every size a card can have there: everything
// it says fits, a larger card never says less than a smaller one, and the values stay the largest.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../../evenRow";
import { linesOf } from "./cardRoom";
import { LINE, limitsGrid, NAME_LINE, SIGN, SPACE, type LimitsGrid, type LimitsOptions, type LimitsText } from "./limitsGrid";

const em = (text: string) => nameWidth(text, 1);
const window = (label: string, when: string | null) => ({ label, when });
const german = [window("5 Std.", "16:20"), window("Woche", "Mo 09:30")], english = [window("5 hrs", "4:20 PM"), window("Week", "Mon 9:30 AM")];
const both = (gauges: LimitsText["gauges"]): LimitsText[] => [{ name: "Codex", gauges }, { name: "Claude", gauges }];
/** What a card may have to show: both agents, old values that run out, one agent, one of two without limits, a single window,
 * windows that differ, no times. */
const cards: Record<string, LimitsOptions & { texts: LimitsText[] }> = {
  german: { texts: both(german), heads: ["5 Std.", "Woche"] },
  english: { texts: both(english), heads: ["5 hrs", "Week"] },
  "running out in German": { texts: both(german), heads: ["5 Std.", "Woche"], aged: em("11:45") + SIGN, warnings: ["Limit erreicht", "Voll in ~2\u00a0T. 9\u00a0Std."] },
  "running out in English": { texts: both(english), heads: ["5 hrs", "Week"], aged: em("11:45 AM") + SIGN, warnings: ["Limit reached", "Full in ~2\u00a0d 9\u00a0h"] },
  one: { texts: [{ name: "Codex", gauges: english }], heads: ["5 hrs", "Week"], warnings: ["Full in ~2\u00a0h"] },
  "one without limits": { texts: [{ name: "Codex", gauges: german }, { name: "Claude", gauges: null, why: ["Nicht angemeldet", "Keine Daten"] }], heads: ["5 Std.", "Woche"] },
  "one window": { texts: [{ name: "Codex", gauges: [english[1]] }, { name: "Claude", gauges: null, why: ["Not signed in", "No data"] }], heads: ["Week"] },
  "other windows": { texts: [{ name: "Codex", gauges: [window("24 h", "Fr 14:00"), german[1]] }, { name: "Claude", gauges: german }], heads: null },
  "no times": { texts: [{ name: "Codex", gauges: [window("5 Std.", null), window("Woche", null)] }], heads: ["5 Std.", "Woche"] },
};
/** A cell and the board: phones and tablets, upright and turned. A card is a whole number of cells without the gap. */
const boards = [[58, 47, 6, 12], [70, 67, 6, 12], [52, 38, 12, 6], [73, 60, 12, 6], [97, 118, 6, 12], [120, 90, 12, 6]] as const;
const sizes = (board: (typeof boards)[number]) => Array.from({ length: board[2] - 2 }, (_, x) => Array.from({ length: board[3] - 1 }, (_, y) => ({ cols: x + 3, rows: y + 2, width: (x + 3) * board[0] - 12, height: (y + 2) * board[1] - 12 }))).flat();
/** What a card says besides the values (LimitsGrid `steps`): how many of names, windows and times, and the rest one by one. */
const says = ({ steps }: LimitsGrid) => ({ words: steps >> 3, old: !!(steps & 4), ring: !!(steps & 2), warning: !!(steps & 1) });

/** The room a card's words and pictures take against what they have; what does not fit is named. */
function problems(g: LimitsGrid, { texts, aged = 0, warnings = [] }: (typeof cards)[string], cardWidth: number, cardHeight: number): string[] {
  const found: string[] = [], fits = (what: string, used: number, room: number) => { if (used > room + .02) found.push(`${what} ${used.toFixed(1)} > ${room.toFixed(1)}`); };
  const { rest } = g, width = cardWidth - (rest?.at === "side" ? rest.size : 0), height = cardHeight - (rest?.at === "foot" ? rest.size : 0);
  const none = texts.find(({ gauges }) => !gauges), known = texts.filter(({ gauges }) => gauges), all = known.flatMap(({ gauges }) => gauges!);
  if (g.aged !== says(g).old) found.push("an old reading's time");
  if (!!rest !== !!none) found.push("the strip of an agent without limits");
  if (rest && none) {
    const name = em(none.name) * rest.name, room = (rest.at === "side" ? rest.size : width) - 2 * g.edge * (rest.at === "side" ? .5 : 1);
    if (rest.lines === 1) fits("strip", name + (SPACE + em(rest.text)) * rest.note, room);
    else fits("strip", Math.max(name, Math.max(...rest.text.split(" ").map(em)) * rest.note), room);
    if (rest.name > g.name + .01 || rest.note > g.note + .01) found.push("the strip's letters are larger than the others");
    fits("strip's lines", rest.name * NAME_LINE + (rest.lines - 1) * rest.note * LINE, rest.at === "side" ? height : rest.size);
  }
  const widest = (wide: (one: (typeof all)[number]) => number) => Math.max(0, ...all.map(wide)) * g.note;
  const label = widest((one) => em(one.label)), when = widest((one) => one.when ? em(one.when) + (g.sign ? SIGN : 0) : 0), value = (em("100") + em("%") * Math.max(.56, 12 / g.value)) * g.value;
  const name = Math.max(...known.map(({ name }) => em(name))) * g.name;
  fits("card", 2 * g.margin + g.row + (g.agents === "rows" ? known.length : 1) * g.part.height, height);
  fits("agents", (g.agents === "cols" ? known.length : 1) * (g.part.width + 2 * g.edge), width);
  fits("name", g.head ? name : 0, g.head === "beside" ? g.lead : g.part.width);
  fits("old reading", says(g).old ? g.head === "above" ? name + (SPACE + aged) * g.note : aged * g.note : 0, g.head === "above" ? g.part.width : g.lead);
  fits("old reading's line", says(g).old && g.head === "beside" ? g.name * NAME_LINE + g.note * LINE : 0, g.part.height - 2 * g.air);
  fits("windows", g.lead + g.apart + (g.windows === "cols" ? g.places * (g.cell.width + g.between) - g.between : g.cell.width), g.part.width);
  fits("agent", 2 * g.air + (g.head === "above" ? g.name * NAME_LINE + g.under : 0) + (g.windows === "rows" ? g.places * (g.cell.height + g.between) - g.between : g.cell.height), g.part.height);
  // A column's head may take a little of the space beside it.
  if (g.label === "heads") fits("head", label, g.look === "side" ? g.ring : g.cell.width + (g.look === "bar" ? 4 : 0));
  if (g.look === "bar") {
    const line = [g.label === "line" ? label : 0, g.when === "line" && g.label !== "top" ? when : 0, value].filter(Boolean);
    fits("line", line.reduce((sum, one) => sum + one) + (line.length - 1) * SPACE * g.note, g.cell.width);
    fits("line above", g.label === "top" ? label + (g.when === "line" ? when + SPACE * g.note : 0) : 0, g.cell.width);
    fits("time", g.when === "below" ? when : 0, g.cell.width);
    const lines = (g.label === "top" ? 1 : 0) + (g.when === "below" ? 1 : 0);
    fits("gauge", g.value + g.gap + g.bar + lines * (g.note * LINE + g.gap / 2), g.cell.height);
    if (g.warn) found.push("a warning with a bar");
  } else {
    const under = g.look === "under", words = Math.max(g.label === "text" ? label : 0, g.when ? when : 0), high = ((g.label === "text" ? 1 : 0) + (g.when ? 1 : 0) + g.warn) * g.note * LINE;
    fits("ring", under ? Math.max(g.ring, words) : g.ring + g.gap + g.words, g.cell.width);
    fits("ring and words", under ? g.ring + (high ? g.gap + high : 0) : Math.max(g.ring, high), g.cell.height);
    fits("words", under ? 0 : words, g.words);
    fits("value", value, g.ring * .8);
    if (g.warn) for (const warning of warnings) fits(`lines of ${warning}`, linesOf(warning, (under ? g.cell.width : g.words) / g.note + .01, em), g.warn);
  }
  if (Math.min(g.note, rest?.note ?? 12) < 12 || Math.min(g.name, rest?.name ?? 13) < 13 || g.value < 13) found.push(`letters ${g.note} ${g.name} ${g.value}`);
  if (g.value < g.note) found.push(`value ${g.value} below ${g.note}`);
  return found;
}

describe("the usage limits' layout on phones and tablets", () => {
  for (const text of [1, 1.06, 1.27, 1.48]) it(`shows only what fits and never less on a larger card, text size ${text}`, () => {
    const wrong: string[] = [];
    for (const [what, card] of Object.entries(cards)) for (const board of boards) {
      const told = new Map<string, LimitsGrid>();
      for (const { cols, rows, width, height } of sizes(board)) {
        // What a small card grants of large text (design/cardText.css).
        const scale = Math.min(text, width < 190 || height < 130 ? 1.08 : width < 260 || height < 180 ? 1.2 : text), { texts, ...options } = card;
        const grid = limitsGrid({ width, height }, texts, { ...options, scale, text }), at = `${what} ${board.slice(0, 2).join("x")}: ${cols}x${rows}`, now = says(grid);
        wrong.push(...problems(grid, card, width, height).map((problem) => `${at} ${problem}`));
        told.set(`${cols}x${rows}`, grid);
        for (const size of [`${cols - 1}x${rows}`, `${cols}x${rows - 1}`]) {
          const smaller = told.get(size), before = smaller && says(smaller);
          if (before && (before.words > now.words || (before.ring && !now.ring) || (before.warning && !now.warning) || smaller.rest?.text.length! > grid.rest?.text.length!)) wrong.push(`${at} says less than ${size}`);
          // Letters stay steady from one size to the next; only large ones make way for words.
          if (smaller && text < 1.1 && grid.note < smaller.note / 1.2) wrong.push(`${at} has much smaller letters than ${size}`);
          // An old reading's time only gives way to the times when the windows start again.
          if (before?.old && !now.old && before.words === now.words) wrong.push(`${at} drops the old reading's time of ${size}`);
        }
        // A ring is a picture for cards that have already said everything.
        if (grid.ring && !(grid.head && grid.label)) wrong.push(`${at} ring without words`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("says which value is whose even on the smallest card, and when it starts again as soon as there is room", () => {
    const { texts, ...options } = cards.english, at = (width: number, height: number) => limitsGrid({ width, height }, texts, options);
    expect(at(144, 64)).toMatchObject({ look: "bar", agents: "rows", head: "beside", label: "heads", when: "", each: false });
    expect(at(340, 200)).toMatchObject({ when: "text", each: true });
    expect(says(at(340, 200))).toEqual({ words: 3, old: false, ring: true, warning: false });
    // Two by two an agent's windows always follow its name.
    for (const board of boards) for (const { width, height } of sizes(board)) if (at(width, height).agents === "cols") expect(at(width, height).windows).toBe("cols");
  });

  it("gives an agent without limits a strip only, and says why in full as soon as it fits", () => {
    const { texts, ...options } = cards["one without limits"], at = (width: number, height: number) => limitsGrid({ width, height }, texts, options);
    expect(at(144, 64).rest).toMatchObject({ at: "foot", text: "Keine Daten" });
    expect(at(340, 300).rest).toMatchObject({ at: "foot", lines: 1, text: "Nicht angemeldet" });
    expect(at(600, 64).rest).toMatchObject({ at: "side", text: "Nicht angemeldet" });
    // The other one is as large as if it had the rest of the card for itself, and the card is one button for both.
    const { rest, each, ...grid } = at(340, 300);
    expect(limitsGrid({ width: 340, height: 300 - rest!.size }, texts.slice(0, 1), options)).toEqual({ ...grid, each: true, rest: null });
    expect(each).toBe(false);
  });

  it("draws the smallest table before the card is laid out, with every agent on it", () => {
    expect(limitsGrid({ width: 0, height: 0 }, cards.german.texts, { heads: cards.german.heads })).toMatchObject({ look: "bar", label: "heads", value: 13, note: 12, rest: null });
    expect(limitsGrid({ width: 0, height: 0 }, cards["one without limits"].texts).rest).toMatchObject({ text: "Nicht angemeldet" });
  });

  it("never leaves out a name or a time for an old reading or a warning, and gives a warning at most two lines", () => {
    for (const [plain, running] of [["german", "running out in German"], ["english", "running out in English"]]) {
      const { texts, ...options } = cards[plain], { texts: _, ...more } = cards[running], lines = new Set<number>();
      for (const board of boards) for (const box of sizes(board)) {
        const before = limitsGrid(box, texts, options), now = limitsGrid(box, texts, more);
        expect(says(now).words).toBe(says(before).words);
        lines.add(now.warn);
      }
      expect([...lines].sort()).toEqual([0, 1, 2]);
    }
  });
});
