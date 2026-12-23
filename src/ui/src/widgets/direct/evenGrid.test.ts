// How buttons of one rank share a card on a phone or tablet (evenGrid.ts): every size from the smallest card to a whole
// page, every number of tiles, names in German and English. Invented names.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../../evenRow";
import { evenGrid, type EvenGrid, type TileRoom, type TileText } from "./evenGrid";

const named = (...names: (string | string[])[]): TileText[] => names.map((name) => ({ names: typeof name === "string" ? [name] : name }));
const tiles = (count: number) => named(...["Browser", "Musik", "Spiele", "Editor", "Kalender", "Mail", "Karten", "Wetter", "Rechner", "Fotos", "Notizen", "Terminal"].slice(0, count));
/** Names as the cards have them, with their shorter wordings. */
const cardsOfNames: Record<string, { live: boolean; tiles: TileText[] }> = {
  "PC-Steuerung": { live: true, tiles: named(["Lautstärke", "Audio"], ["OLED-Schutz", "OLED"], ["Mikrofon", "Mikro"], ["Nicht stören", "Stille"]) },
  "PC controls": { live: true, tiles: named(["Volume", "Audio"], ["OLED protection", "OLED"], ["Microphone", "Mic"], ["Do not disturb", "Quiet"]) },
  "PC-Aktionen": { live: false, tiles: named("Sperren", ["Energiesparen", "Ruhe"], ["Bildschirme aus", "Anzeige aus", "Bild aus"], "Abmelden", ["Neu starten", "Neustart"], ["Herunterfahren", "Ausschalten", "Aus"]) },
  "PC actions": { live: false, tiles: named("Lock", "Sleep", ["Displays off", "Screen off", "Screen"], "Sign out", "Restart", ["Shut down", "Off"]) },
  "Home-Schalter": { live: true, tiles: named("Stehlampe", "Deckenlampe", "Ventilator", "Abendlicht", "Rollladen Wohnzimmer") },
  "Home switches": { live: true, tiles: named("Floor lamp", "Ceiling light", "Fan", "Evening", "Living room shutter") },
  Shortcuts: { live: false, tiles: named("Browser", "Rechner", "Musik", "Einstellungen", "Tabellenkalkulation", "Bildbearbeitung") },
};
const em = (text: string) => nameWidth(text, 1);
const room = (width: number, height: number, scale = 1.06, gap = 6): TileRoom => ({ width, height, gap, scale, em });
const shape = (g: { cols: number; rows: number; hidden: number }) => `${g.cols}x${g.rows}${g.hidden ? `+${g.hidden}` : ""}`;
const size = (g: EvenGrid, r: TileRoom) => ({ w: (r.width - (g.slim && g.slim + r.gap) - (g.cols - 1) * r.gap) / g.cols, h: (r.height - (g.rows - 1) * g.apart) / g.rows });
const words = (name: string) => name.match(/[^ -]+[ -]*/g)!;
/** On how many lines a name stands in `width` px, broken at a space or a hyphen as a browser does; 0: a word is wider. */
const lines = (name: string, width: number, font: number) => {
  let count = 1, line = "";
  for (const word of words(name)) {
    if (em(word.trim()) * font > width) return 0;
    if (em((line + word).trim()) * font > width) { count++; line = word; } else line += word;
  }
  return count;
};
/** Every card from one finger to a whole tablet page. */
const cards = [80, 104, 145, 162, 197, 220, 278, 336, 407, 616, 780, 1260].flatMap((width) => [44, 57, 65, 100, 103, 141, 157, 213, 269, 437, 662, 1200].map((height) => room(width, height)));

describe("the tiles of a card on a phone or tablet", () => {
  it("fill the card without a hole: two, four, five and eight of them", () => {
    expect([1, 2, 3, 4, 5, 6, 8].map((count) => shape(evenGrid(tiles(count), room(336, 100))))).toEqual(["1x1", "2x1", "3x1", "2x2", "5x1", "3x2", "4x2"]);
    expect([1, 2, 3, 4, 6, 8].map((count) => shape(evenGrid(tiles(count), room(162, 269))))).toEqual(["1x1", "1x2", "1x3", "1x4", "2x3", "2x4"]);
    // Two beside each other in a wide card, one above the other in a narrow one.
    expect([shape(evenGrid(tiles(2), room(278, 100))), shape(evenGrid(tiles(2), room(104, 213)))]).toEqual(["2x1", "1x2"]);
  });

  it("never leave a whole row empty, and what does not fit is behind \"+N\" in the last place or beside them", () => {
    for (const r of cards) for (let count = 1; count <= 12; count++) {
      const g = evenGrid(tiles(count), r), places = g.cols * g.rows;
      expect([r, count, g.shown + g.hidden]).toEqual([r, count, count]);
      if (g.hidden) expect([r, count, g.shown]).toEqual([r, count, g.slim ? places : places - 1]);
      else expect([r, count, places - count < g.cols, g.slim]).toEqual([r, count, true, 0]);
    }
  });

  it("are as large as a finger wherever the card is", () => {
    for (const r of cards) for (let count = 1; count <= 12; count++) {
      const g = evenGrid(tiles(count), r), { w, h } = size(g, r);
      expect([r, count, w >= 44, h >= 44, !g.slim || g.slim >= 44]).toEqual([r, count, true, true, true]);
    }
  });

  it("stand a little closer where one more row has a finger's height then", () => {
    // Three rows of 44 px and two gaps of 12 px need 156 px.
    const g = evenGrid(tiles(6), room(162, 154, 1.06, 12));
    expect([shape(g), g.apart, size(g, room(162, 154, 1.06, 12)).h]).toEqual(["2x3", 11, 44]);
    expect(evenGrid(tiles(6), room(162, 240, 1.06, 12)).apart).toBe(12);
  });

  it("have text of 12 px and more at every text size, and content that fits their height", () => {
    // 70 %, 90 % (what a phone begins with), 100 % and 140 %, each with the 6 % a device adds.
    for (const scale of [.742, .954, 1.06, 1.48]) for (const r of cards) for (let count = 1; count <= 12; count++) for (const live of [false, true]) {
      const g = evenGrid(tiles(count), { ...r, scale }, live), { h } = size(g, r), case_ = [r, count, scale, live, g.look];
      expect([...case_, g.font >= 12, g.small >= 12, g.icon >= 16]).toEqual([...case_, true, true, true]);
      const text = g.font * (g.lines > 1 ? g.lines * 1.25 : 1.17), state = g.state ? g.small * 1.17 : 0;
      const used = g.look === "stack" ? g.icon + g.space + text + state : g.look === "low" ? g.icon + text : Math.max(g.icon, text + state);
      expect([...case_, used <= h + .5]).toEqual([...case_, true]);
    }
  });

  it("keep the symbol larger than the letters below it, and room for a state beside it", () => {
    for (const [card, { live, tiles: all }] of Object.entries(cardsOfNames)) for (const scale of [1.06, 1.27, 1.48]) for (const r of cards) {
      const g = evenGrid(all, { ...r, scale }, live, card), { w } = size(g, r), case_ = [card, scale, r.width, r.height, g.look, g.lines];
      if (g.look === "stack" && g.font > 14) expect([...case_, g.icon >= g.font * 1.2]).toEqual([...case_, true]);
      // "100 %" at the smallest text.
      if (g.look === "low") expect([...case_, g.font <= 15, w - 2 - 2 * g.side - g.icon - g.space >= em("100 %") * 12]).toEqual([...case_, true, true]);
    }
  });

  it("leave a state longer than the names the free room beside them", () => {
    for (const [card, { live, tiles: all }] of Object.entries(cardsOfNames)) for (const scale of [1.06, 1.48]) for (const r of cards) {
      const g = evenGrid(all, { ...r, scale }, live, card), { w } = size(g, r), case_ = [card, scale, r.width, r.height, g.look];
      const used = g.look === "row" ? 2 + 2 * g.side + g.icon + g.space + g.text + 2 * g.spare : w;
      expect([...case_, g.spare >= 0, Math.abs(used - w) < .01]).toEqual([...case_, true, true]);
    }
  });

  it("show their names whole, broken only at a space or a hyphen, in both languages and at every text size", () => {
    for (const [card, { live, tiles: all }] of Object.entries(cardsOfNames)) for (const scale of [1.06, 1.48]) for (const r of cards) {
      const g = evenGrid(all, { ...r, scale }, live, card), { w } = size(g, r);
      const inner = w - 2 - 2 * g.side - (g.look === "row" ? g.icon + g.space : 0) + .01;
      all.slice(0, g.shown).forEach(({ names }, i) => {
        const name = names[g.wording[i]], count = lines(name, inner, g.font), whole = count > 0 && count <= g.lines;
        // "…" only where not even one tile a row has room for the shortest wording's longest word at the smallest text.
        const narrow = Math.max(...words(names.at(-1)!).map((word) => em(word.trim()))) * 12 > r.width - 4;
        if (!whole) expect([card, scale, r.width, r.height, name, g.cols, narrow]).toEqual([card, scale, r.width, r.height, name, 1, true]);
      });
    }
  });

  it("have corners that no name reaches into, and are as round as they can be", () => {
    for (const [card, { live, tiles: all }] of Object.entries(cardsOfNames)) for (const scale of [1.06, 1.27, 1.48]) for (const r of cards) {
      const g = evenGrid(all, { ...r, scale }, live, card), { w, h } = size(g, r), case_ = [card, scale, r.width, r.height, g.look, g.lines];
      expect([...case_, g.round >= Math.min(6, h * .22), g.round <= Math.min(w, h) * .22 + .01]).toEqual([...case_, true, true]);
      if (g.look !== "stack" || g.lines > 1 || g.round <= 6) continue;
      // Inside the border: how far the corner reaches in at the height where letters like "g" end.
      const at = g.top - 1 - g.font * .04 + (g.state ? g.small * 1.17 + 1 : 0), corner = g.round - 1;
      const into = at >= corner ? 0 : corner - Math.sqrt(corner ** 2 - (corner - at) ** 2);
      all.slice(0, g.shown).forEach(({ names }, i) => expect([...case_, names[g.wording[i]], (w - 2 - Math.min(w - 2 - 2 * g.side, em(names[g.wording[i]]) * g.font)) / 2 >= into - .1]).toEqual([...case_, names[g.wording[i]], true]));
    }
  });

  it("leave the bar of a value its room along the lower edge, the same in all tiles", () => {
    const withBar = named("Lautstärke", "OLED-Schutz", "Mikrofon", "Nicht stören").map((tile, i) => ({ ...tile, bar: !i }));
    for (const scale of [1.06, 1.27, 1.78]) for (const r of cards) {
      const g = evenGrid(withBar, { ...r, scale }, true), { h } = size(g, r);
      // Lower than that the tiles have the direct controls, which fill instead (pcDirect.ts).
      if (h < 72 || g.look === "low") continue;
      const used = (g.look === "stack" ? g.icon + g.space : 0) + g.font * (g.lines > 1 ? g.lines * 1.25 : 1.17) + (g.state ? g.small * 1.17 + 1 : 0);
      expect([scale, r.width, r.height, g.look, (h - used) / 2 >= Math.max(6, Math.min(h * .046, 14)) + 5 + 3]).toEqual([scale, r.width, r.height, g.look, true]);
    }
  });

  it("show every name in the longest wording that fits, and short ones instead of fewer tiles", () => {
    const actions = named("Sperren", ["Energiesparen", "Ruhe"], ["Herunterfahren", "Ausschalten", "Aus"]);
    const wide = evenGrid(actions, room(336, 100));
    expect([shape(wide), wide.wording]).toEqual(["3x1", [0, 0, 0]]);
    const narrow = evenGrid(actions, room(197, 57));
    expect([shape(narrow), narrow.lines, narrow.wording]).toEqual(["3x1", 1, [0, 1, 2]]);
  });

  it("give their names more room with a narrow \"+N\" beside them", () => {
    const g = evenGrid(cardsOfNames["Home-Schalter"].tiles, room(162, 100), true);
    expect([shape(g), g.slim, g.shown]).toEqual(["1x2+3", 44, 2]);
  });

  it("keep the others when one has a file's long name, which may end in \"…\"", () => {
    const g = evenGrid([...tiles(5), ...named("Steuererklaerung2025_endgueltig.xlsx")], room(336, 157));
    expect([g.shown, g.hidden]).toEqual([6, 0]);
    // Beside a word that is too long for its tile the other names still stand whole, on two lines.
    const home = evenGrid([...tiles(9), ...named("Rollladen Wohnzimmer", "Lautsprecher in der Küche", "Treppenhausbeleuchtung")], room(260, 530), true);
    expect([shape(home), home.lines, home.state]).toEqual(["2x6", 2, true]);
  });

  it("make large letters a little smaller where a long name stands whole then, not where it ends in \"…\" anyway", () => {
    const r = room(324, 424, 1.48), long = "Treppenhausbeleuchtung";
    const lamp = evenGrid([...tiles(11), ...named(long)], r, true), file = evenGrid([...tiles(11), ...named("Steuererklaerung2025_endgueltig.xlsx")], r, true);
    expect([shape(lamp), em(long) * lamp.font <= size(lamp, r).w - 2 - 2 * lamp.side]).toEqual(["2x6", true]);
    expect([shape(file), file.font > 13]).toEqual(["2x6", true]);
  });

  it("show what the tiles are set to wherever there is room, an explanation only where all of them have it", () => {
    const states = (width: number, height: number) => evenGrid(tiles(4), room(width, height), true).state;
    expect([states(162, 100), states(220, 157), states(336, 269), states(616, 57)]).toEqual([true, true, true, true]);
    const explained = tiles(4).map((tile) => ({ ...tile, detail: "Öffnet das Programm" }));
    expect(evenGrid(explained, room(336, 662)).state).toBe(true);
    expect(evenGrid(explained, room(162, 157)).state).toBe(false);
  });

  it("explain nothing where a name on two lines leaves no room for it", () => {
    const channels = named("Game night", "Lounge", "Study room", "Music").map((tile) => ({ ...tile, detail: "Board Games" }));
    for (const scale of [1.06, 1.48]) for (let width = 120; width <= 400; width += 10) for (let height = 60; height <= 260; height += 8) for (const count of [2, 3, 4]) {
      const r = room(width, height, scale), g = evenGrid(channels.slice(0, count), r);
      const used = (g.look === "stack" ? g.icon + g.space : 0) + g.font * (g.lines > 1 ? g.lines * 1.25 : 1.17) + (g.state ? g.small * 1.17 : 0);
      expect([scale, width, height, count, used <= size(g, r).h]).toEqual([scale, width, height, count, true]);
    }
  });

  it("with room for one button the card is that button, with its own name; one tile alone stays that tile", () => {
    const g = evenGrid(tiles(5), room(84, 57), false, "Shortcuts");
    expect([g.cols, g.rows, g.shown, g.hidden]).toEqual([1, 1, 0, 5]);
    expect(evenGrid(tiles(1), room(84, 57)).shown).toBe(1);
    expect(evenGrid(named("Unterwasserbeleuchtung"), room(84, 57), true, "Home").shown).toBe(1);
  });

  it("show no fewer tiles on a larger card", () => {
    const sets = [...[2, 4, 5, 6, 8, 12].flatMap((count) => [{ live: false, tiles: tiles(count) }, { live: true, tiles: tiles(count) }]), ...Object.values(cardsOfNames)];
    for (const { live, tiles: all } of sets) for (let height = 44; height <= 440; height += 22) {
      let before = 0;
      for (let width = 60; width <= 640; width += 10) {
        const { shown } = evenGrid(all, room(width, height), live, "Karte");
        expect([all[0].names, all.length, live, width, height, shown >= before]).toEqual([all[0].names, all.length, live, width, height, true]);
        before = shown;
      }
    }
  });

  it("shows everything before the card is laid out", () => {
    expect(evenGrid(tiles(5), room(0, 0))).toMatchObject({ shown: 5, hidden: 0 });
    expect(evenGrid([], room(300, 200)).shown).toBe(0);
  });
});
