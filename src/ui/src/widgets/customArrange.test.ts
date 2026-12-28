import { describe, expect, it } from "vitest";
import type { CustomWidget } from "../custom";
import { arrange, wordsFit, type Cell, type Piece, type Plan, type Room } from "./customArrange";
import { flow } from "./direct/lines";

const number = (label = "GPU", text = "888", unit = "°C"): Piece => ({ type: "value", label, text, unit });
const button = (label: string): Piece => ({ type: "button", label, text: "", states: [], sign: true });
const toggle = (label: string): Piece => ({ type: "toggle", label, text: "", states: ["Aus"] });
const words = (text: string, label = ""): Piece => ({ type: "text", label, text, words: true });
const story = words("Heute Abend kommt Besuch. Bitte die Spülmaschine ausräumen, das Licht im Flur anlassen und die Heizung im Gästezimmer rechtzeitig einschalten.", "Notiz");
/** What people build, one block of a kind and many of all kinds. */
const built: Record<string, Piece[]> = {
  value: [number()], long: [number("Netzwerk Download", "8.888,8", "MB/s")], ring: [{ ...number(), type: "ring" }], bar: [{ ...number(), type: "bar" }], graph: [{ ...number(), type: "graph" }],
  words: [words("Hallo zusammen")], story: [story], image: [{ type: "image", label: "Bild", text: "" }], button: [button("Mikrofon stummschalten")], toggle: [toggle("Mikrofon")],
  buttons: ["Spiel starten", "Browser", "Mikrofon", "Szene Abend", "Stumm"].map(button), toggles: ["Schreibtisch", "Stehlampe", "Flur", "Küche"].map(toggle),
  values: [number(), number("CPU", "888", "%"), number("RAM", "88,8", "GB"), number("Uhrzeit", "88:88", "")],
  mixed: [{ ...number(), type: "ring" }, { ...number("CPU", "888", "%"), type: "bar" }, { ...number(), type: "graph" }, words("Hallo zusammen", "Notiz"), toggle("Mikrofon"), button("Browser"), number("Uhrzeit", "88:88", "")],
};
const layouts: Pick<CustomWidget, "layout" | "columns">[] = [{ layout: "row" }, { layout: "column" }, { layout: "grid", columns: 3 }];
/** The room inside cards from the smallest of a phone to a whole page of a tablet. */
const widths = [84, 93, 129, 146, 204, 262, 320, 430, 600, 760], heights = [38, 48, 60, 84, 100, 140, 200, 260, 420, 640];
const everywhere = (check: (room: Room, wish: (typeof layouts)[number]) => void) => {
  for (const scale of [1, 1.2]) for (const width of widths) for (const height of heights) for (const wish of layouts) check({ width, height, scale }, wish);
};
const cells = (plan: Plan) => plan.rows.flatMap((row) => row.cells);
/** The blocks on the card, without "+N" where that has a place among them. */
const own = (plan: Plan, pieces: readonly Piece[]) => cells(plan).filter((cell) => !(plan.hidden && !plan.card && !plan.slim) || cell.at < pieces.length - plan.hidden);
const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
/** An arrangement in words, for a failing check. */
const say = (name: string, room: Room, plan: Plan) => `${name} on ${room.width}x${room.height} text ${room.scale}: ${plan.rows.map((row) => row.cells.map((c) => c.at).join(" ")).join(" / ")}${plan.hidden ? ` +${plan.hidden}` : ""}${plan.card ? " card" : ""}`;

describe("texts of a built widget", () => {
  it("break at spaces and after hyphens, never inside a word", () => {
    expect(flow("Mikrofon stummschalten", 100)).toEqual({ lines: ["Mikrofon stummschalten"], long: false });
    expect(flow("Mikrofon stummschalten", 9)).toEqual({ lines: ["Mikrofon", "stummschalten"], long: false });
    expect(flow("Home-Assistant", 6)).toEqual({ lines: ["Home-", "Assistant"], long: false });
    // A word wider than the line stands alone on one.
    expect(flow("Mikrofon stummschalten", 5)).toEqual({ lines: ["Mikrofon", "stummschalten"], long: true });
  });

  it("are measured in the letters of the device", () => {
    const wide = (text: string) => text.length;
    expect(flow("ab cd ef", 5.5).lines).toEqual(["ab cd ef"]);
    expect(arrange(built.words, { layout: "row" }, { width: 120, height: 60, scale: 1, em: wide }).rows[0].cells[0].font).toBeLessThan(arrange(built.words, { layout: "row" }, { width: 120, height: 60, scale: 1 }).rows[0].cells[0].font);
  });

  it("get the largest letters they stand whole in, else end after the lines that have room", () => {
    const large = wordsFit("Hallo zusammen", 300, 60, 30, 13), small = wordsFit("Hallo zusammen", 90, 60, 30, 13);
    expect(large).toEqual({ font: 30, lines: 1, cut: false });
    expect(small.cut).toBe(false);
    expect(small.font).toBeLessThan(30);
    const cut = wordsFit(story.text, 120, 60, 20, 13);
    expect(cut).toEqual({ font: 13, lines: 3, cut: true, head: expect.stringMatching(/\S\u00a0…$/) });
    // … after a whole word, as many as have room. "…" never stands alone on a line.
    const stands = cut.head!.slice(0, -2);
    expect(story.text.startsWith(stands)).toBe(true);
    expect(story.text.slice(stands.length)).toMatch(/^[.,]? /);
    expect(stands.length).toBeGreaterThan(24);
  });

  it("stay on one line while its letters are nearly as large as those of two", () => {
    const two = wordsFit("Mikro stumm", 90, 60, 18, 12), calm = wordsFit("Mikro stumm", 90, 60, 18, 12, undefined, .7);
    expect(two.lines).toBe(2);
    expect(calm.lines).toBe(1);
    expect(calm.font).toBeGreaterThanOrEqual(.7 * two.font);
    // Not where they would get much smaller; and no more lines than asked for.
    expect(wordsFit("Mikro stumm", 60, 60, 18, 12, undefined, .85).lines).toBe(2);
    expect(wordsFit("Licht im Flur oben", 60, 90, 18, 12, undefined, 1, 2)).toMatchObject({ lines: 2 });
  });

  it("a word too long for its line ends for itself, the words before it stay whole", () => {
    expect(wordsFit("Wohnzimmerbeleuchtung", 60, 60, 20, 13)).toEqual({ font: 13, lines: 1, cut: true, parts: ["Wohnzimmerbeleuchtung"] });
    expect(wordsFit("Licht Wohnzimmerbeleuchtung", 60, 60, 20, 13)).toEqual({ font: 13, lines: 2, cut: true, parts: ["Licht", "Wohnzimmerbeleuchtung"] });
    expect(wordsFit("Licht Wohnzimmerbeleuchtung", 60, 20, 20, 13).parts).toEqual(["Licht\u00a0…"]);
  });
});

describe("the arrangement of a built widget", () => {
  it.each(Object.entries(built))("%s: stays inside the card, keeps the order and counts what is hidden", (name, pieces) => everywhere((room, wish) => {
    const plan = arrange(pieces, wish, room), at = cells(plan).map((cell) => cell.at);
    expect(at, say(name, room, plan)).toEqual(at.map((_, i) => i));
    expect(own(plan, pieces).length + plan.hidden, say(name, room, plan)).toBe(pieces.length);
    expect(total(plan.rows.map((row) => row.height)) + plan.apart * (plan.rows.length - 1), say(name, room, plan)).toBeLessThanOrEqual(room.height + 1);
    for (const row of plan.rows) expect(total(row.cells.map((cell) => cell.width)) + row.gap * (row.cells.length - 1), say(name, room, plan)).toBeLessThanOrEqual(room.width - (plan.slim && plan.slim + plan.gap) + 1);
  }));

  it.each(Object.entries(built))("%s: every text is readable, every number whole", (name, pieces) => everywhere((room, wish) => {
    const plan = arrange(pieces, wish, room);
    for (const cell of own(plan, pieces)) {
      const piece = pieces[cell.at];
      if (piece.type === "image" && !plan.card) continue;
      expect(cell.font, say(name, room, plan)).toBeGreaterThanOrEqual(12);
      if (cell.label) expect(cell.label, say(name, room, plan)).toBeGreaterThanOrEqual(12);
      if (piece.unit) expect(cell.unit, say(name, room, plan)).toBeGreaterThanOrEqual(12);
      if (cell.button?.state) expect(cell.button.state, say(name, room, plan)).toBeGreaterThanOrEqual(12);
      if (piece.unit !== undefined && cell.cut) expect(cell.labelParts ?? cell.labelLines, `${say(name, room, plan)}: only the label ends early`).toBeTruthy();
    }
  }));

  it("buttons and switches have one size of at least a finger, or the card is the button", () => everywhere((room, wish) => {
    for (const name of ["button", "toggle", "buttons", "toggles"]) {
      const plan = arrange(built[name], wish, room);
      if (plan.card || cells(plan).length === 1) continue;
      const sizes = plan.rows.flatMap((row) => row.cells.map((cell) => ({ at: cell.at, width: cell.width, height: row.height })));
      for (const { width, height } of sizes) expect(Math.min(width, height), say(name, room, plan)).toBeGreaterThanOrEqual(Math.min(43.5, room.height));
      // "+N" may be narrower than the buttons it stands beside.
      const buttons = plan.hidden && !plan.slim ? sizes.slice(0, -1) : sizes;
      expect(new Set(buttons.map(({ width, height }) => `${Math.round(width)} ${Math.round(height)}`)).size, say(name, room, plan)).toBe(1);
    }
  }));

  it("the names, states and signs of all buttons on a card have one size, signs stand on one line", () => everywhere((room, wish) => {
    for (const name of ["buttons", "toggles"]) {
      const plan = arrange(built[name], wish, room);
      if (plan.card) continue;
      const shown = own(plan, built[name]), all = (of: (cell: Cell) => unknown, list = shown) => new Set(list.map(of)).size;
      expect([all((cell) => cell.mark), all((cell) => cell.look)], say(name, room, plan)).toEqual([1, 1]);
      for (const row of plan.rows) expect(all((cell) => cell.button!.tall, row.cells.filter((cell) => shown.includes(cell))), say(name, room, plan)).toBeLessThanOrEqual(1);
      // A long name may take the line of its state.
      expect(new Set(shown.map((cell) => cell.button!.state).filter(Boolean)).size, say(name, room, plan)).toBeLessThanOrEqual(1);
    }
  }));

  it("a larger card never shows less than a smaller one", () => {
    const steps = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i * 22);
    for (const [name, pieces] of Object.entries(built)) for (const wish of pieces.length > 1 ? layouts : []) {
      const rooms = steps(84, 12).map((width) => steps(48, 10).map((height) => ({ width, height, scale: 1 })));
      const shown = rooms.map((line) => line.map((room) => pieces.length - arrange(pieces, wish, room).hidden));
      rooms.forEach((line, i) => line.forEach((room, j) => {
        if (i) expect(shown[i][j], `${name} ${wish.layout} ${room.width}x${room.height}, narrower`).toBeGreaterThanOrEqual(shown[i - 1][j]);
        if (j) expect(shown[i][j], `${name} ${wish.layout} ${room.width}x${room.height}, lower`).toBeGreaterThanOrEqual(shown[i][j - 1]);
      }));
    }
  });

  it("nor does it with large text, which grows less on small cards (design/cardText.css)", () => {
    const scaled = (width: number, height: number) => ({ width, height, scale: width < 172 || height < 114 ? 1.08 : width < 238 || height < 162 ? 1.2 : 1.5 });
    const widths = [90, 146, 170, 174, 204, 236, 240, 262, 320], heights = [60, 86, 112, 116, 140, 160, 164, 200, 260, 320];
    for (const name of ["buttons", "toggles", "values", "mixed"]) {
      const shown = widths.map((width) => heights.map((height) => built[name].length - arrange(built[name], { layout: "grid", columns: 2 }, scaled(width, height)).hidden));
      widths.forEach((width, i) => heights.forEach((height, j) => {
        if (i) expect(shown[i][j], `${name} ${width}x${height}, narrower`).toBeGreaterThanOrEqual(shown[i - 1][j]);
        if (j) expect(shown[i][j], `${name} ${width}x${height}, lower`).toBeGreaterThanOrEqual(shown[i][j - 1]);
      }));
    }
  });

  it("grows with the card and never jumps back", () => {
    const rises = (list: number[], name: string) => expect(list, name).toEqual([...list].sort((a, b) => a - b));
    for (const name of ["value", "ring", "bar", "graph"]) {
      const sizes = [48, 60, 72, 84, 100, 120, 150, 180, 220, 260, 340, 420].map((side) => cells(arrange(built[name], { layout: "column" }, { width: side * 1.3, height: side, scale: 1 }))[0]);
      // A ring, bar or graph that has room stays on every larger card. Before that its number is alone, larger than inside.
      const drawn = sizes.findIndex((cell) => cell.mark > 0), first = drawn < 0 ? sizes.length : drawn;
      expect(first, name).toBeLessThan(name === "value" ? 99 : 4);
      rises(sizes.slice(0, first).map((cell) => cell.font), name);
      rises(sizes.slice(first).map((cell) => cell.font), name);
      rises(sizes.map((cell) => cell.mark), name);
      expect(sizes.at(-1)!.font / sizes[0].font, name).toBeGreaterThan(1.8);
    }
  });

  it("keeps the arrangement of the PC where it reads as well as another", () => {
    const rows = (wish: (typeof layouts)[number], width: number, height: number) => arrange(built.values, wish, { width, height, scale: 1 }).rows.map((row) => row.cells.length);
    expect(rows({ layout: "row" }, 600, 100)).toEqual([4]);
    expect(rows({ layout: "column" }, 200, 300)).toEqual([1, 1, 1, 1]);
    expect(rows({ layout: "grid", columns: 2 }, 320, 200)).toEqual([2, 2]);
    // On a card where it does not: below each other instead of four pillars.
    expect(rows({ layout: "row" }, 100, 300)).toEqual([1, 1, 1, 1]);
  });

  it("puts \"+N\" beside the rows as a narrow column where a place among them would show fewer", () => {
    const plan = arrange(built.buttons, { layout: "column" }, { width: 108, height: 96, scale: 1 });
    expect(plan).toMatchObject({ hidden: 3, card: false, slim: 44 });
    expect(plan.rows.map((row) => row.cells.map((cell) => cell.at))).toEqual([[0], [1]]);
    // With room for a place of its own it takes one.
    expect(arrange(built.buttons, { layout: "column" }, { width: 132, height: 96, scale: 1 })).toMatchObject({ hidden: 2, card: false, slim: 0 });
  });

  it("a list on a card that is one button puts a label above its value where both have no room beside each other", () => {
    const list = [number("Außentemperatur"), number("Luftfeuchtigkeit", "888", "%"), toggle("Stehlampe"), number("Verbrauch heute", "88,8", "kWh")];
    const narrow = arrange(list, { layout: "column" }, { width: 96, height: 112, scale: 1 }), wide = arrange(list, { layout: "column" }, { width: 170, height: 74, scale: 1 });
    expect([narrow.card, wide.card, narrow.hidden, wide.hidden]).toEqual([true, true, 0, 0]);
    expect(cells(narrow).map((cell) => cell.look)).toEqual(["stack", "stack", "stack", "stack"]);
    // A label may lose its last letters there, a number nothing.
    for (const cell of cells(narrow)) if (cell.cut) expect(cell.labelParts).toBeTruthy();
    expect(cells(wide).every((cell) => cell.look === "line" && !cell.cut)).toBe(true);
  });

  it("\"+N\" of such a card stands below its lines, on a flat one at their right", () => {
    const below = arrange(built.mixed, { layout: "row" }, { width: 100, height: 100, scale: 1 }), beside = arrange(built.mixed, { layout: "row" }, { width: 129, height: 49, scale: 1 });
    for (const plan of [below, beside]) expect(plan).toMatchObject({ card: true, slim: 0 });
    expect([below.foot, below.aside]).toEqual([15, 0]);
    expect([beside.foot, beside.aside]).toEqual([0, 26]);
    // The lines leave it that room.
    expect(total(below.rows.map((row) => row.height)) + below.apart * (below.rows.length - 1)).toBeLessThanOrEqual(100 - 15 + .5);
    for (const row of beside.rows) expect(total(row.cells.map((cell) => cell.width))).toBeLessThanOrEqual(129 - 26 + .5);
    // Of buttons it names the first: the next larger card shows one, too.
    const few = arrange(built.buttons, { layout: "row" }, { width: 84, height: 60, scale: 1 });
    expect(few).toMatchObject({ card: true, hidden: 4 });
    expect(cells(few).map((cell) => cell.at)).toEqual([0]);
  });

  it("labels and numbers beside each other stand at one height", () => {
    const list = [number("GPU"), number("Stromverbrauch heute", "8,8", "kWh"), { ...number("RAM", "88", "%"), type: "bar" as const }], plan = arrange(list, { layout: "row" }, { width: 330, height: 120, scale: 1 });
    expect(plan.rows.map((row) => row.cells.length)).toEqual([3]);
    const tops = plan.rows[0].cells.map((cell) => cell.over + cell.label * cell.labelLines * 1.25), numbers = plan.rows[0].cells.map((cell, i) => tops[i] + cell.amid + cell.font * 1.12 * .85);
    for (const top of tops) expect(top).toBeCloseTo(tops[0], 1);
    for (const line of numbers) expect(line).toBeCloseTo(numbers[0], 1);
    // On every card, unless a row has no room to move them.
    const many = [number("GPU"), number("Stromverbrauch seit Jahresbeginn", "8.888.888,8", "kWh"), number("CPU", "888", "%"), number("Waschmaschine", "888", "")];
    everywhere((room, wish) => {
      const plan = arrange(many, wish, room), shown = own(plan, many);
      for (const row of plan.rows) if (row.cells.length > 1 && row.cells.every((cell) => shown.includes(cell) && cell.look === "stack")) {
        const tall = row.cells.map((cell) => cell.over + cell.label * cell.labelLines * 1.25 + cell.amid + cell.font * 1.12 + (cell.under ? cell.unit * 1.15 : 0) + cell.below);
        const high = Math.max(...row.cells.map((cell) => cell.label * cell.labelLines * 1.25)), rest = row.cells.map((cell) => cell.font * 1.12 + (cell.under ? cell.unit * 1.15 : 0));
        if (high + Math.max(...rest) > row.height) continue;
        const ends = row.cells.map((cell, i) => (row.height - tall[i]) / 2 + cell.over + cell.label * cell.labelLines * 1.25);
        expect(Math.max(...ends) - Math.min(...ends), JSON.stringify([room, wish, row.cells.map((cell) => cell.at)])).toBeLessThan(.6);
      }
    });
  });

  it("numbers of one rank have one size, only a much longer one is smaller", () => everywhere((room, wish) => {
    const plan = arrange(built.values, wish, room), sizes = own(plan, built.values).map((cell) => cell.font);
    for (const size of sizes) expect(size / Math.max(...sizes) === 1 || size / Math.max(...sizes) < .7, say("values", room, plan) + ` ${sizes.map((n) => n.toFixed(1))}`).toBe(true);
  }));

  it("a bar that has room on a card has it on every wider one of the same height", () => {
    const list = [number("Uhrzeit", "88:88", ""), { ...number("Arbeitsspeicher", "888", "%"), type: "bar" as const }, number("Draußen", "-88,8"), toggle("Stehlampe")];
    for (const height of [87, 100, 125]) {
      const drawn = [129, 150, 181, 200, 234, 260, 286, 320, 391].map((width) => cells(arrange(list, { layout: "column" }, { width, height, scale: 1.08 }))[1].mark > 0);
      expect(drawn.slice(drawn.indexOf(true)), `${height}`).not.toContain(false);
      expect(drawn).toContain(true);
    }
  });

  it("a card is never empty: the smallest names at least the first block", () => {
    for (const pieces of [...Object.values(built), [{ ...number(), tap: true }, { ...number("Draußen", "-88,8"), tap: true }, button("Mikrofon")]]) for (const wish of layouts)
      for (const [width, height] of [[77, 49], [84, 38], [88, 84], [129, 49]]) expect(cells(arrange(pieces, wish, { width, height, scale: 1.08 })).length, `${pieces[0].label} ${width}x${height}`).toBeGreaterThan(0);
  });

  it("a ring alone on a flat card stands beside its number, which is much larger there than inside", () => {
    const ring = (width: number, height: number) => cells(arrange([{ ...number("CPU", "888", "%"), type: "ring" }], { layout: "row" }, { width, height, scale: 1 }))[0];
    expect(ring(234, 49)).toMatchObject({ look: "line", inside: false, mark: 49 });
    expect(ring(234, 49).font).toBeGreaterThan(20);
    for (const [width, height] of [[146, 140], [234, 125], [320, 260]]) expect(ring(width, height).inside, `${width}x${height}`).toBe(true);
  });

  it("a name takes three lines at most, and ends early only where no wider button would help", () => everywhere((room, wish) => {
    for (const name of ["buttons", "toggles", "button", "toggle"]) {
      const plan = arrange(built[name], wish, room);
      if (plan.card) continue;
      for (const cell of own(plan, built[name])) {
        expect(cell.lines, say(name, room, plan)).toBeLessThanOrEqual(3);
        if (cell.cut) expect(room.width, say(name, room, plan)).toBeLessThan(140);
      }
    }
  }));

  it("a number stands alone where its ring, bar or graph has no room, and never without need", () => {
    const sign = (type: "ring" | "bar" | "graph", width: number, height: number) => cells(arrange([{ ...number(), type }], { layout: "row" }, { width, height, scale: 1 }))[0];
    for (const type of ["ring", "graph"] as const) expect(sign(type, 79, 51), type).toMatchObject({ mark: 0, cut: false });
    for (const type of ["ring", "bar", "graph"] as const) for (const [width, height] of [[90, 86], [146, 86], [79, 89], [262, 420]]) expect(sign(type, width, height).mark, `${type} ${width}x${height}`).toBeGreaterThan(0);
  });

  it.each(["value", "ring", "bar", "graph"] as const)("a %s with an action has a surface of its own: at least a finger high, its number whole inside", (type) => {
    const plain = [number(), number("CPU", "888", "%")].map((piece) => ({ ...piece, type })), list = plain.map((piece) => ({ ...piece, tap: true }));
    for (const [width, height] of [[90, 100], [146, 60], [146, 140], [260, 200]]) {
      const room = { width, height, scale: 1 }, plan = arrange(list, { layout: "column" }, room);
      if (!plan.card) for (const row of plan.rows) expect(row.height).toBeGreaterThanOrEqual(43.5);
      expect(Math.max(...cells(plan).map((cell) => cell.font))).toBeLessThanOrEqual(Math.max(...cells(arrange(plain, { layout: "column" }, room)).map((cell) => cell.font)) + .01);
    }
  });

  it("shows everything below each other before the card is measured", () => {
    const plan = arrange(built.mixed, { layout: "row" }, { width: 0, height: 0, scale: 1 });
    expect(cells(plan)).toHaveLength(built.mixed.length);
    expect(plan).toMatchObject({ hidden: 0, card: false });
    expect(arrange([], { layout: "row" }, { width: 100, height: 100, scale: 1 }).rows).toEqual([]);
  });

  it("a block with an empty name or text has its place as well, however low the card is", () => {
    const nameless: Piece[][] = [[{ ...button(""), states: [""] }], [{ ...button("Browser"), states: [""] }], ["", " ", "", " "].map(toggle), [words(""), button(" "), toggle(""), number(" ")], [{ type: "image", label: "", text: "" }, number(), number()]];
    for (const pieces of nameless) for (const wish of layouts) for (const width of widths) for (let height = 10; height <= 60; height += 4) {
      const room = { width, height, scale: 1 }, plan = arrange(pieces, wish, room);
      expect(own(plan, pieces).length + plan.hidden, say("nameless", room, plan)).toBe(pieces.length);
    }
  });

  it("a card with no room for anything is a button that opens all", () => {
    expect(arrange(built.mixed, { layout: "row" }, { width: 30, height: 14, scale: 1 })).toMatchObject({ hidden: built.mixed.length, card: true });
  });
});
