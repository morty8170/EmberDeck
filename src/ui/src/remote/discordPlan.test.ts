// The Discord card of a phone or tablet in every size it can have (discordPlan.ts): its parts stay inside it and apart from
// each other, every button is a finger's size, no name is smaller than it reads well, nobody is left out silently, and every
// card has the head line that opens the Discord menu.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { APART, CUE, discordPlan, EDGE, FINGER, headText, keyWord, LINE, NAME_LEAST, peoplePlan, RING, type DiscordPlan } from "./discordPlan";

/** Card sizes (px): a phone's upright and turned ones, a tablet's, and everything between. (Three buttons of a finger's
 * size need 144 px; on a narrower card, three columns of a very small phone, they share what there is.) */
const cards = [144, 145, 162, 197, 220, 250, 278, 302, 336, 407, 520, 616, 800, 1250].flatMap((width) =>
  [56, 58, 62, 65, 84, 88, 100, 103, 121, 122, 141, 157, 180, 213, 250, 289, 290, 325, 377, 500, 662, 900].map((height) => ({ width, height })));
const scales = [.7, 1, 1.4];
const em = (text: string) => nameWidth(text, 1);
const names = ["Demo", "Alex", "Robin", "Sam", "Kim", "Noa", "Jules", "Mika", "Aurelia von Sternberg", "Toni", "Bea", "Charlie"];
/** The longest word on a button in English and in German ("Sound", "Verlassen"; em, as most devices' fonts draw them). */
const SOUND = 2.95, VERLASSEN = 4.42;
const everywhere = (check: (plan: DiscordPlan, card: { width: number; height: number; scale: number }, buttons: boolean, at: string) => void) => {
  for (const card of cards) for (const scale of scales) for (const [buttons, word] of [[true, 0], [true, SOUND], [true, VERLASSEN], [false, 0]] as const)
    check(discordPlan({ ...card, scale }, buttons, 0, word), { ...card, scale }, buttons, `${card.width}×${card.height} text ${scale}${buttons ? ` word ${word}` : ", only looking"}`);
};
const close = .01, nearly = .31;

describe("where the Discord card's parts go", () => {
  it("keeps all of them inside the card and apart, as discordCard.css places them", () => {
    everywhere((plan, card, buttons, at) => {
      const { form, pad, side, gap, space, lap, button, head, main } = plan;
      const keys = button ? { width: 3 * button.width + 2 * gap, height: button.height } : null;
      const parts = [head, main, keys].filter((part) => part !== null);
      let width = 0, height = 0;
      if (form === "bar") { width = parts.reduce((sum, p) => sum + p.width, 0) + (parts.length - 1) * space; height = Math.max(...parts.map((p) => p.height)); }
      else if (form === "stack") { width = Math.max(...parts.map((p) => p.width)); height = parts.reduce((sum, p) => sum + p.height, 0) + (parts.length - 1) * space - lap; }
      else if (form === "side") {
        width = Math.max(head.width, (main ?? head).width + 2 * space + keys!.width);
        height = main ? head.height + 3 + Math.max(main.height, keys!.height) : Math.max(head.height, keys!.height);
      }
      else { width = Math.max(head.width + space + keys!.width, main?.width ?? 0); height = Math.max(head.height, keys!.height) + (main ? space + main.height : 0); }
      expect(width, `${at}: ${form} is too wide`).toBeLessThanOrEqual(card.width - 2 * side + close);
      expect(height, `${at}: ${form} is too high`).toBeLessThanOrEqual(card.height - 2 * pad + close);
      expect(!!keys, at).toBe(buttons);
    });
  });

  it("gives every button a finger's size, and every card a head line whose name reads well", () => {
    everywhere(({ button, head, main }, _card, _buttons, at) => {
      if (button) expect(Math.min(button.width, button.height), at).toBeGreaterThanOrEqual(FINGER - close);
      expect(head.font, at).toBeGreaterThanOrEqual(NAME_LEAST);
      expect(head.height, at).toBeGreaterThanOrEqual(head.font * LINE - close);
      // A room for people holds at least one.
      if (main) expect(Math.min(main.width, main.height), at).toBeGreaterThanOrEqual(FINGER - close);
    });
  });

  it("keeps a strip above the buttons on the lowest narrow cards: in a call it is the way into the Discord menu", () => {
    // The smallest card of a turned phone is 145 × 65 px. All of the card that is no button opens the menu (InfoCover.tsx).
    for (const word of [0, SOUND, VERLASSEN]) for (const width of [144, 145, 162, 197, 220, 250]) for (const height of [62, 65, 84]) {
      const { form, head, main, button, pad } = discordPlan({ width, height, scale: 1 }, true, 5, word), at = `${width}×${height} word ${word}`;
      expect([form, head.lines, main], at).toEqual(["stack", 1, null]);
      expect(height - pad - button!.height, at).toBeGreaterThanOrEqual(17);
    }
  });

  it("fits the smallest card of a low turned phone: whole letters, buttons of a finger's size that reach up under them", () => {
    // 3 × 2 and 4 × 2 on 800 × 280 px (an Android phone turned in a browser) are 183 × 56 and 249 × 56 px inside their border.
    for (const scale of scales) for (const word of [0, SOUND, VERLASSEN]) for (const [width, height] of [[183, 56], [249, 56], [183, 58], [183, 60]]) {
      const { form, head, main, button, lap, pad, space } = discordPlan({ width, height, scale }, true, 5, word), at = `${width}×${height} text ${scale} word ${word}`;
      expect([form, head.lines, main, button!.height], at).toEqual(["stack", 1, null, FINGER]);
      expect(head.font, at).toBeGreaterThanOrEqual(NAME_LEAST);
      expect(head.height, at).toBeCloseTo(head.font * LINE, 5);
      expect(2 * pad + head.height + space + button!.height - lap, at).toBeLessThanOrEqual(height + close);
      // Only as far as the feet of the letters: what is drawn of a button starts below them, the line still opens the menu.
      expect(lap, at).toBeLessThanOrEqual(head.font * .45);
    }
    // Every other card has none of it.
    everywhere(({ lap, form }, { width, height }, _, at) => { if (height >= 62 || form !== "stack" || width >= 262) expect(lap, at).toBe(0); });
  });

  it("keeps the words off the card's sides, and has room for the second line wherever it promises one", () => {
    everywhere(({ form, side, head }, card, _, at) => {
      expect(form === "stack" ? (card.width - head.width) / 2 : side, at).toBeGreaterThanOrEqual(EDGE - close);
      const { note } = headText(head, { names: ["Lounge"], notes: ["4"], count: 2, alone: true }, em);
      expect(note, at).toBe(head.lines === 2 ? "4" : null);
    });
    // A flat wide card gives the channel the whole line, above the people and the buttons.
    expect(discordPlan({ width: 302, height: 103, scale: 1 }, true)).toMatchObject({ form: "side", head: { width: 286, lines: 1 } });
  });

  it("has the words on the buttons on every height where they fit the width, never in the place of a row of people", () => {
    // Cards of a phone, upright and turned, and of a tablet (px inside their border), at the text size a phone starts with.
    const said = (width: number, height: number, word: number) => keyWord(discordPlan({ width, height, scale: 1.06 }, true, 5, word).button!, 1.06, word) !== null;
    const sizes = [[[160, 276, 334], [98, 155, 211, 267, 323], [SOUND]], [[218], [98, 155, 211, 267, 323], [SOUND, VERLASSEN]], [[276], [211, 267, 323], [VERLASSEN]],
      [[143, 195], [80, 101, 139, 216], [SOUND]], [[300, 405], [63, 101, 139, 216], [SOUND]], [[614], [101, 139, 216], [SOUND, VERLASSEN]], [[511, 774], [175, 270, 364], [SOUND, VERLASSEN]]];
    for (const [widths, heights, words] of sizes) for (const width of widths) for (const height of heights) for (const word of words) expect(said(width, height, word), `${width}×${height} word ${word}`).toBe(true);
    // On the lowest narrow card the channel goes before them: its line opens the menu.
    expect([said(143, 63, SOUND), said(195, 63, SOUND)]).toEqual([false, false]);
    // Where they do not fit, the buttons are as high as without any, and the people have the room.
    expect(discordPlan({ width: 162, height: 213, scale: 1 }, true, 5, VERLASSEN)).toEqual(discordPlan({ width: 162, height: 213, scale: 1 }, true, 5));
    for (const card of cards) for (const scale of scales) for (const word of [SOUND, VERLASSEN]) for (const count of [4, 12]) {
      const [plain, worded] = [0, word].map((em1) => { const { main } = discordPlan({ ...card, scale }, true, 5, em1), plan = main && peoplePlan(main, scale, names.slice(0, count), FINGER, em); return [plan?.shown, !!plan?.names]; });
      expect(worded, `${card.width}×${card.height} text ${scale} word ${word}: ${count}`).toEqual(plain);
    }
  });

  it("leaves the buttons where they are, whatever the channel's name", () => {
    for (const card of cards) for (const word of [0, SOUND, VERLASSEN]) {
      const short = discordPlan({ ...card, scale: 1 }, true, 4, word), long = discordPlan({ ...card, scale: 1 }, true, 40, word);
      expect([long.button, long.form, long.pad]).toEqual([short.button, short.form, short.pad]);
      // From the bottom of the card, where they stand below the people.
      if (short.main) expect(long.head.height + long.main!.height).toBeCloseTo(short.head.height + short.main.height, 5);
    }
  });

  it("puts them beside each other on flat cards and below each other on narrow high ones", () => {
    const form = (width: number, height: number, buttons = true) => discordPlan({ width, height, scale: 1 }, buttons).form;
    expect([form(145, 65), form(616, 65), form(278, 100), form(336, 157), form(616, 218)]).toEqual(["stack", "bar", "side", "top", "top"]);
    expect([form(162, 100), form(162, 213), form(336, 325), form(336, 662)]).toEqual(["stack", "stack", "stack", "stack"]);
    // Beside the buttons only where the channel's name has some room there, too.
    expect([form(278, 157), form(278, 213), form(278, 269), form(302, 218), form(336, 269)]).toEqual(["top", "stack", "stack", "top", "top"]);
    // The channel in one line and three buttons on the smallest card of a turned phone, the people as soon as there is room.
    expect(discordPlan({ width: 145, height: 65, scale: 1 }, true)).toMatchObject({ head: { lines: 1 }, main: null });
    expect(discordPlan({ width: 162, height: 100, scale: 1 }, true)).toMatchObject({ head: { lines: 2 }, main: null });
    expect(discordPlan({ width: 616, height: 65, scale: 1 }, true).main).not.toBeNull();
  });
});

describe("the people in their room", () => {
  const rooms = cards.flatMap((card) => scales.flatMap((scale) => [true, false].map((buttons) => ({ scale, box: discordPlan({ ...card, scale }, buttons).main })))).filter(({ box }) => box !== null);

  it("shows whole people only, and counts the others", () => {
    for (const { scale, box } of rooms) for (const count of [1, 2, 4, 5, 12]) for (const least of [38, FINGER]) {
      const people = names.slice(0, count), plan = peoplePlan(box!, scale, people, least, em), at = `${box!.width}×${box!.height} text ${scale}: ${count}`;
      expect(plan.shown + plan.more, at).toBe(count);
      expect(plan.more, `${at}: "+1" would take the place of the one`).not.toBe(1);
      const places = plan.shown + (plan.more ? 1 : 0), rows = Math.ceil(places / plan.cols), columns = Math.min(places, plan.cols);
      // (The avatars stay in the room, the space for their green rings is in the card's margin beside it.)
      expect(columns * plan.cell.width + (columns - 1) * APART, at).toBeLessThanOrEqual(box!.width + RING + close);
      expect(columns * plan.cell.width + (columns - 1) * APART - (plan.cell.width - plan.avatar), at).toBeLessThanOrEqual(box!.width + close);
      expect(rows * plan.cell.height + (rows - 1) * plan.row, at).toBeLessThanOrEqual(box!.height + close);
      expect(Math.min(plan.cell.width, plan.cell.height), at).toBeGreaterThanOrEqual((plan.more ? FINGER : least) - nearly);
      // The green ring round somebody who speaks stays clear of the neighbours.
      expect(plan.avatar + RING, at).toBeLessThanOrEqual(Math.min(plan.cell.width, plan.cell.height) + close);
      expect(plan.avatar, at).toBeGreaterThanOrEqual(plan.names ? 28 : 31);
      if (plan.names) expect(plan.names, at).toHaveLength(plan.shown);
    }
  });

  it("lets few people grow and stand together, and names them where there is room", () => {
    const one = peoplePlan({ width: 320, height: 220 }, 1, ["Demo"], FINGER, em), four = peoplePlan({ width: 320, height: 220 }, 1, names.slice(0, 4), FINGER, em);
    expect(one.avatar).toBeGreaterThan(four.avatar);
    expect(one.names).toEqual(["Demo"]);
    expect(four).toMatchObject({ cols: 2, shown: 4, more: 0, names: names.slice(0, 4) });
    // A long name loses its last words, never half of one.
    expect(peoplePlan({ width: 180, height: 90 }, 1, ["Aurelia von Sternberg", "Bea"], FINGER, em).names).toEqual(["Aurelia", "Bea"]);
    expect(peoplePlan({ width: 320, height: 46 }, 1, names.slice(0, 5), FINGER, em)).toMatchObject({ names: null, shown: 5, more: 0 });
  });

  it("never shows less on a larger card", () => {
    // The cells of a small and a large phone and of a tablet, upright and turned (px, with the space between two cards).
    const screens = [[6, 12, 58, 56.2], [6, 12, 66.7, 62], [12, 6, 52.3, 38.3], [12, 6, 74, 57], [6, 12, 130, 100], [12, 6, 104, 122]];
    // How much a card says: its people, a little more with their names.
    const says = (width: number, height: number, scale: number, people: string[]) => {
      const { main } = discordPlan({ width: width - 12, height: height - 12, scale }, true, 5), plan = main && peoplePlan(main, scale, people, FINGER, em);
      return plan ? plan.shown * (plan.names ? 1.35 : 1) : 0;
    };
    for (const [cols, rows, w, h] of screens) for (const scale of scales) for (const count of [1, 2, 4, 5, 8, 12]) for (let x = 3; x <= cols; x++) for (let y = 2; y <= rows; y++) {
      const people = names.slice(0, count), here = says(x * w, y * h, scale, people), at = `${x}×${y} of ${w}×${h}, text ${scale}: ${count}`;
      if (x < cols) expect(says((x + 1) * w, y * h, scale, people), `${at}, wider`).toBeGreaterThanOrEqual(here);
      if (y < rows) expect(says(x * w, (y + 1) * h, scale, people), `${at}, higher`).toBeGreaterThanOrEqual(here);
    }
  });

  it("gives up one place in a line where that lets the names be read, never on a line too low for them", () => {
    const many = ["Demo", "Maximilian", ...names.slice(2)], high = peoplePlan({ width: 224, height: 80 }, 1, many, FINGER, em);
    expect(high).toMatchObject({ cols: 4, shown: 3, more: 9 });
    expect(high.names).toHaveLength(3);
    expect(peoplePlan({ width: 224, height: 46 }, 1, many, FINGER, em)).toMatchObject({ cols: 5, shown: 4, more: 8, names: null });
  });
});

describe("the texts", () => {
  it("writes the word below all three buttons or below none", () => {
    expect(keyWord({ width: 92, height: 49 }, 1, em("Verlassen"))).toBeGreaterThanOrEqual(12);
    expect(keyWord({ width: 49, height: 52 }, 1, em("Verlassen"))).toBeNull();
    expect(keyWord({ width: 92, height: 44 }, 1, em("Verlassen"))).toBeNull();
    // A higher button or larger letters never take a word away that has room.
    for (const scale of [1, 1.4]) expect(keyWord({ width: 72, height: 64 }, scale, em("Verlassen"))).toBeGreaterThanOrEqual(12);
  });

  const text = { names: ["Lounge"], notes: ["4 im Sprachkanal", "4 im Gespräch"], count: 2, alone: false };
  const wide = (words: string) => em(words);
  it("says the channel whole and as much below it as there is room for", () => {
    expect(headText({ width: 200, height: 40, lines: 2, font: 16 }, text, wide)).toMatchObject({ name: "Lounge", font: 16, rows: 1, note: "4 im Sprachkanal" });
    expect(headText({ width: 60, height: 40, lines: 2, font: 16 }, text, wide)).toMatchObject({ name: "Lounge", note: null, count: true });
    // Its letters step back a little before it is left out.
    const tight = headText({ width: wide("4 im Sprachkanal") * 13, height: 50, lines: 2, font: 20 }, { ...text, notes: ["4 im Sprachkanal"] }, wide);
    expect(tight.note).toBe("4 im Sprachkanal");
    expect(tight.small).toBeCloseTo(13, 5);
    // One line: how many stands at its end while the name keeps its room, always where no people are shown.
    expect(headText({ width: 120, height: 20, lines: 1, font: 14 }, text, wide)).toMatchObject({ note: null, count: true });
    const narrow = { width: 58, height: 20, lines: 1 as const, font: 14 };
    expect(headText(narrow, text, wide).count).toBe(false);
    expect(headText(narrow, { ...text, alone: true }, wide).count).toBe(true);
  });

  it("keeps the place of the „›“ behind the name free, and gives the line below it the whole width", () => {
    const below = "4 im Sprachkanal", box = { width: wide(below) * 13, height: 50, lines: 2 as const, font: 16 }, told = { ...text, notes: [below] };
    expect(headText(box, { ...told, cue: CUE }, wide)).toMatchObject({ note: below, small: headText(box, told, wide).small });
    // (What is too long for its one line ends with the stylesheet's "…".)
    for (const [name, lines] of [["Lounge", 1], ["Lounge", 2], ["Besprechungsraum", 2], ["Feierabendrunde und Spieleabend am Wochenende", 2]] as const) for (const width of [90, 130, 190, 260]) {
      const said = headText({ ...box, lines, width }, { ...told, names: [name], cue: CUE }, wide);
      expect(wide(said.name) * said.font / said.rows, `${name} on ${lines} of ${width}`).toBeLessThanOrEqual(width - CUE + close);
    }
    // In one line the number at its end keeps clear of it as well.
    const line = { width: wide("Lounge") * 14 + 2.7 * 12 + 4, height: 20, lines: 1 as const, font: 14 };
    expect([headText(line, text, wide).count, headText(line, { ...text, cue: CUE }, wide).count]).toEqual([true, false]);
  });

  it("gives a long name two lines, then ends it with „…“, never smaller than it reads well", () => {
    const long = { ...text, names: ["Feierabendrunde und Spieleabend am Wochenende"] };
    const two = headText({ width: 190, height: 60, lines: 2, font: 18 }, long, wide);
    expect(two).toMatchObject({ name: long.names[0], rows: 2 });
    expect(two.font).toBeGreaterThanOrEqual(NAME_LEAST);
    const cut = headText({ width: 130, height: 60, lines: 2, font: 18 }, long, wide);
    expect(cut.name).toMatch(/^Feierabendrunde .+…$/);
    expect(cut.font).toBeGreaterThanOrEqual(NAME_LEAST);
    // One endless word leaves the second line to how many are there, and letters may be made of two characters.
    const endless = headText({ width: 130, height: 44, lines: 2, font: 18 }, { ...text, names: ["🎮".repeat(40)] }, wide);
    expect(endless).toMatchObject({ rows: 1, note: "4 im Sprachkanal" });
    expect(endless.name).toMatch(/^(🎮)+…$/u);
    expect(wide(endless.name) * endless.font).toBeLessThan(130);
  });

  it("says a name whole on every card where its smallest letters have room for it", () => {
    const channels = ["Lounge", "Besprechungsraum", "Softwareentwicklung", "Announcements", "Music and chilling with friends", "Feierabendrunde und Spieleabend am Wochenende"];
    for (const name of channels) for (const card of cards) for (const scale of scales) {
      const { head, main } = discordPlan({ ...card, scale }, true, em(name)), own = head.width - CUE;
      const at = `${name} on ${card.width}×${card.height} text ${scale}`, alone = !main;
      const said = headText(head, { names: [name], notes: ["5 im Sprachkanal"], count: 2, alone, cue: CUE }, em), end = (size: number) => 2.7 * Math.max(12, size * .8);
      if (said.name === name) {
        const whole = said.rows === 2 || em(name) * said.font + (said.logo ? said.logo * 1.3 : 0) <= own + close;
        const room = own - (head.lines === 1 && alone ? end(head.font) : 0);
        expect(whole || em(name) * NAME_LEAST > room, at).toBe(true);
      } else {
        // Never "…" behind all of its letters.
        expect(said.name, at).toMatch(/^.+…$/);
        expect(name.startsWith(said.name.slice(0, -1)) && said.name.length <= name.length, `${at}: ${said.name}`).toBe(true);
        expect(em(name) * NAME_LEAST, at).toBeGreaterThan(own);
      }
    }
    // The room whole places leave beside the people of a low card is the long name's, not one of the people.
    const low = (title: number) => discordPlan({ width: 407, height: 65, scale: 1 }, true, title);
    expect(low(25).head.width).toBeGreaterThan(low(4).head.width);
    expect(low(25).head.width + low(25).main!.width).toBeCloseTo(low(4).head.width + low(4).main!.width, 5);
    for (const width of [407, 460, 512, 616]) for (const count of [3, 4, 5, 12]) {
      const shown = (title: number) => peoplePlan(discordPlan({ width, height: 65, scale: 1 }, true, title).main!, 1, names.slice(0, count), FINGER, em).shown;
      expect(shown(25), `${width}: ${count}`).toBe(shown(4));
    }
  });

  it("puts the picture in front only where it takes nothing from the words", () => {
    expect(headText({ width: 300, height: 44, lines: 2, font: 18 }, text, wide).logo).toBeGreaterThan(30);
    expect(headText({ width: 150, height: 44, lines: 2, font: 18 }, text, wide).logo).toBe(0);
    expect(headText({ width: 200, height: 44, lines: 2, font: 18 }, { ...text, names: ["Feierabendrunde und Spieleabend am Wochenende"] }, wide).logo).toBe(0);
  });
});
