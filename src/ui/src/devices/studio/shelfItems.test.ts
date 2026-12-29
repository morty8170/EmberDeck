// What stands on the shelf and where: every widget once, found by the words people use, in full rows without a hole, with
// its whole name in German and English at every width of the column.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sampleCustom } from "../../custom";
import { nameWidth } from "../../evenRow";
import { setLanguage, t } from "../../i18n";
import { newWidget, widgetCatalog } from "../../profile";
import { neverOnDevices } from "../../remote/remoteSupport";
import type { Page, Widget, WidgetConfig, WidgetKind } from "../../types";
import { presetOf } from "../layout/sizes";
import { usualSide, type Form } from "../layout/types";
import { boardNames, findItems, fitName, isThere, kindBoards, kindsOn, layTiles, missingFor, ownConfigs, pcItems, rowsOf, stripsFor, type Placed, type ShelfItem } from "./shelfItems";

const kinds = Object.keys(widgetCatalog) as WidgetKind[], languages = ["de", "en"] as const, presets = ["small", "medium", "large"] as const;
const page = (...widgets: Widget[]): Page => ({ id: "p", name: "Start", widgets });
const made = (kind: WidgetKind, id: string, config: WidgetConfig = {}): Widget => ({ ...newWidget(kind), id, config });
/** A cell of a usual phone upright and of a usual tablet turned (px). */
const cell = { phone: { w: 60, h: 62 }, tablet: { w: 96, h: 122 } };
/** px of the list in windows from 800 px (the first one: with large text) to 2560 px. */
const widths = [160, 178, 196, 240, 274, 320, 376, 443, 505, 620, 790];

beforeEach(() => setLanguage("de"));
afterAll(() => setLanguage("de"));

describe("the boards", () => {
  it("have every widget kind a device can show exactly once and no board of favourites", () => {
    // "Vom Handy" stays on the PC for good: here it would only be a card that never shows anything.
    expect([...neverOnDevices]).toEqual(["phone"]);
    expect(Object.values(kindsOn).flat().sort()).toEqual(kinds.filter((kind) => !neverOnDevices.has(kind)).sort());
    expect(Object.keys(boardNames)).toEqual(["pc", "time", "media", "system", "control", "more"]);
  });

  it("are found by the words people use, in both languages", () => {
    for (const language of languages) {
      setLanguage(language);
      const all = Object.values(kindBoards()).flat(), find = (query: string) => findItems(all, query).map(({ kind }) => kind);
      for (const [query, kind] of [["RAM", "sensors"], ["mute", "micmute"], ["stumm", "micmute"], ["lights", "homecontrols"], ["Licht", "homecontrols"], ["Uhr", "clock"], ["clock", "clock"], ["Wetter", "weather"], ["weather", "weather"],
        ["Termine", "calendar"], ["shutdown", "power"], ["Akku", "batteries"], ["volume", "volume"], ["Lautstärke", "volume"], ["Kopfhörer", "audiodevices"], ["bitcoin", "markets"], ["Aktien", "markets"], ["Steam", "friends"]] as const) {
        expect(find(query), `${language}: ${query}`).toContain(kind);
      }
      expect(find("xyzxyz")).toEqual([]);
    }
  });

  it("are found by their name in the other language too", () => {
    const named = languages.map((language) => { setLanguage(language); return kinds.map((kind) => widgetCatalog[kind].name); });
    languages.forEach((language, i) => {
      setLanguage(language);
      const all = Object.values(kindBoards()).flat();
      kinds.forEach((kind, k) => neverOnDevices.has(kind) || expect(findItems(all, named[1 - i][k]).map((item) => item.kind), `${language}: ${named[1 - i][k]}`).toContain(kind));
    });
  });

  it("stand in the order of what is meant, without what only sounds alike", () => {
    for (const [language, query, wanted] of [
      ["de", "Licht", ["homecontrols"]], ["en", "light", ["homecontrols"]], ["de", "Nicht stören", ["dnd", "timer", "controls"]], ["en", "do not disturb", ["dnd", "timer", "controls"]],
      ["de", "stumm", ["micmute", "volume", "mixer", "controls"]], ["en", "mute", ["micmute", "volume", "mixer", "controls"]], ["de", "Einkauf", ["checklist"]], ["en", "shopping", ["checklist"]],
      ["de", "Helligkeit", ["controls"]], ["en", "brightness", ["controls"]], ["de", "Regen", ["weather"]], ["en", "forecast", ["weather"]], ["de", "Weltzeit", ["clock"]], ["en", "world clock", ["clock"]],
      ["de", "WLAN", ["network"]], ["en", "wifi", ["network"]], ["de", "Spiele", ["game", "friends", "shortcuts"]], ["en", "games", ["game", "friends", "shortcuts"]],
      ["de", "RAM", ["sensors"]], ["en", "RAM", ["sensors", "photos"]],
      // A newer kind (HDR, capture) comes to what was found before, never in its place.
      ["de", "Foto", ["photos"]], ["en", "Foto", ["photos"]], ["de", "Fotos", ["photos"]], ["en", "photos", ["photos"]],
      ["de", "Mitteilung", ["notifications", "dnd"]], ["de", "Mitteilungen", ["notifications", "dnd"]], ["en", "notifications", ["notifications", "dnd"]],
      ["de", "Bildschirme", ["controls", "oled", "hdr"]], ["en", "screens", ["controls", "oled", "hdr", "capture"]], ["de", "Display", ["controls", "oled", "hdr"]], ["en", "display", ["controls", "oled", "hdr"]],
      ["de", "dunkel", ["controls", "oled"]], ["en", "dark", ["controls", "oled"]], ["de", "smart", ["homecontrols", "calendar", "controls", "custom"]],
      // Nothing is spelled that way: what is closest.
      ["de", "Discrod", ["discord"]], ["en", "volme", ["volume"]],
    ] as const) {
      setLanguage(language);
      const found = findItems(Object.values(kindBoards()).flat(), query).map(({ kind }) => kind);
      expect(found.slice(0, wanted.length), `${language}: ${query}`).toEqual(wanted);
      if (query !== "Discrod" && query !== "volme") expect(found, `${language}: ${query}`).toHaveLength(wanted.length);
    }
  });
});

describe("a widget on the shelf", () => {
  it("has the settings the person has given one of its kind already, the first one of the pages", () => {
    const feeds: WidgetConfig = { newsFeeds: [{ id: "a", url: "https://example.com/feed", title: "Demo" }] };
    const own = ownConfigs([page(made("news", "n0"), made("clock", "c")), page(made("news", "n1", feeds), made("news", "n2", { newsLayout: "ticker" }))]);
    expect(own).toEqual({ news: feeds });
    const { time } = kindBoards([], own), of = (kind: WidgetKind) => time.find((item) => item.kind === kind)!;
    expect(of("news").config).toBe(feeds);
    expect(of("clock").config).toBeUndefined();
    // A card somebody has yet to fill says nothing about how they want it.
    expect(ownConfigs([page(made("shortcuts", "s0", { shortcutIds: [] }), made("shortcuts", "s1", { shortcutIds: ["a"] }))])).toEqual({ shortcuts: { shortcutIds: ["a"] } });
    // The builder's widget always shows its sample.
    expect(kindBoards([], { custom: { title: "Mein" } }).more.find((item) => item.kind === "custom")!.config).not.toHaveProperty("title");
  });

  it("from the PC stands there once, the new ones for themselves", () => {
    const pages = [page(made("clock", "a"), made("clock", "b"), made("clock", "c", { title: "Büro" })), page(made("weather", "d", { title: "Zuhause" }))];
    const { fresh, others } = pcItems(pages, new Set(["d"]));
    expect(fresh.map(({ id, name }) => [id, name])).toEqual([["pc:d", "Zuhause"]]);
    expect(others.map(({ id }) => id)).toEqual(["pc:a", "pc:c"]);
  });

  it("from the PC is left out when no device ever shows its kind, new or not", () => {
    const pages = [page(made("phone", "a"), made("clock", "b"), made("phone", "c", { title: "Mein Handy" }))], { fresh, others } = pcItems(pages, new Set(["c"]));
    expect([fresh, others.map(({ id }) => id)]).toEqual([[], ["pc:b"]]);
  });

  it("is on the device when one of its kind is; a certain one only with its name and parts", () => {
    const parts = (...blocks: unknown[]) => ({ title: "Ring", custom: { blocks } }) as unknown as WidgetConfig;
    const [clock] = kindBoards().time, on = [made("clock", "a", { title: "Oben" }), made("custom", "b", parts())];
    expect(isThere(clock, on)).toBe(true);
    expect(isThere(clock, [])).toBe(false);
    const certain = (kind: WidgetKind, config: WidgetConfig) => pcItems([page(made(kind, "x", config))], new Set()).others[0];
    expect(isThere(certain("clock", { title: "Oben" }), on)).toBe(true);
    expect(isThere(certain("clock", { title: "Unten" }), on)).toBe(false);
    expect(isThere(certain("custom", parts()), on)).toBe(true);
    expect(isThere(certain("custom", parts({})), on)).toBe(false);
  });

  it("says what has to be set up first, for the way it is set up here, and only where that is known", () => {
    const nothing = { ha: false, codex: false, claude: false, discord: false, weather: false }, all = Object.values(kindBoards()).flat();
    const missing = (presence: typeof nothing) => Object.fromEntries(all.map((item) => [item.kind, missingFor(item, presence)]).filter(([, text]) => text));
    expect(missing(nothing)).toEqual({
      weather: "Noch kein Wetterstandort eingerichtet.", calendar: "Home Assistant ist nicht verbunden.", homecontrols: "Home Assistant ist nicht verbunden.",
      discord: "Discord ist nicht verbunden.", agents: "Codex ist nicht verbunden.", limits: "Weder Codex noch Claude Code ist eingerichtet.",
    });
    expect(missing({ ...nothing, ha: true, codex: true, discord: true, weather: true })).toEqual({});
    const claude = kindBoards([], { agents: { agent: "claude" } }).more.find((item) => item.kind === "agents")!;
    expect(missingFor(claude, { ...nothing, codex: true })).toBe("Claude Code ist auf diesem PC nicht eingerichtet.");
  });
});

describe("a name", () => {
  it("stands on one or two lines, words stay whole, and only a longer one ends early", () => {
    expect(fitName("Wetter", 13, 120)).toEqual({ name: "Wetter", lines: 1 });
    expect(fitName("Nicht stören", 13, 70)).toEqual({ name: "Nicht stören", lines: 2 });
    const given = "Eine sehr lange Überschrift von jemandem", long = fitName(given, 13, 90);
    expect(long.lines).toBe(2);
    expect(long.name.endsWith(" …")).toBe(true);
    for (const word of long.name.slice(0, -2).split(" ")) expect(given.split(" ")).toContain(word);
    // A hyphen of its own is a place to part it; letters as this PC draws them say where it has to.
    expect(fitName("PC-Steuerung", 13, 80)).toEqual({ name: "PC-Steuerung", lines: 2 });
    expect(fitName("PC-Steuerung", 13, 80, (text) => text.length * .45)).toEqual({ name: "PC-Steuerung", lines: 1 });
    expect(fitName("Obergeschoss-Schlafzimmer links hinten", 13, 120).name).toBe("Obergeschoss-Schlafzimmer …");
  });
});

describe("the places", () => {
  it("are six columns, once or several times beside each other: always an even number of small cards", () => {
    expect(widths.map(stripsFor)).toEqual([1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3]);
  });

  it("bring forward what fills a row, first one as high, and end with what is left over", () => {
    const tile = (id: string, slot: number, picture: number) => ({ id, slot, picture });
    const rows = rowsOf([tile("a", 3, 90), tile("b", 6, 90), tile("c", 3, 130), tile("d", 2, 60), tile("e", 3, 90), tile("f", 6, 90), tile("g", 2, 60), tile("h", 3, 130), tile("i", 3, 90)]);
    expect(rows.map((row) => row.map(({ id }) => id).join(""))).toEqual(["ae", "b", "ch", "f", "dg", "i"]);
  });

  // With three templates, and nothing that could be connected is: the most signs a tile can have.
  const templates = [{ id: "t1", name: "Klima", custom: sampleCustom() }, { id: "t2", name: "Werte vom Arbeitszimmer", custom: sampleCustom() }, { id: "t3", name: "Klima im Büro", custom: sampleCustom() }];
  const missing = (item: ShelfItem) => missingFor(item, { ha: false, codex: false, claude: false, discord: false, weather: false });
  const boardsOf = (form: Form, preset: (typeof presets)[number], width: number, letters: number) =>
    Object.entries(kindBoards(templates)).map(([board, items]) => ({ board, items, ...layTiles(items, { form, side: usualSide(form), preset, width, cell: cell[form], letters, missing }) }));
  const over = (a: Placed, b: Placed) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it("hold every widget once and whole, none over another or outside, at every width, size and text size", () => {
    const wrong: string[] = [];
    for (const language of languages) for (const form of ["phone", "tablet"] as const) for (const preset of presets) for (const width of widths) for (const letters of [1, 1.4]) {
      setLanguage(language);
      for (const { board, items, tiles, height, text } of boardsOf(form, preset, width, letters)) {
        const where = `${language} ${form} ${preset} ${width} ${letters} ${board}`;
        if (tiles.map(({ item }) => item.id).sort().join() !== items.map(({ id }) => id).sort().join()) wrong.push(`${where}: not every widget once`);
        for (const [i, tile] of tiles.entries()) {
          const { item, name, size, scale, x, y } = tile, say = (what: string) => wrong.push(`${where} ${item.kind}: ${what}`);
          if (size !== presetOf(item.kind, form, preset)[usualSide(form)]) say("another size");
          if (x < 0 || x + tile.width > width + 1 || y < 0 || y + tile.height > height + 1) say("outside the list");
          if (size.w * cell[form].w * scale > tile.width + 1) say("picture wider than its place");
          for (const other of tiles.slice(i + 1)) if (over(tile, other)) say(`over ${other.item.kind}`);
          if (name !== item.name) say(`name cut: ${name}`);
          // A template's menu stands beside its name, in the tile.
          for (const word of name.split(/ |(?<=-)/)) if (nameWidth(word) * text > tile.width - (item.template ? 28 : 0)) say(`word wider than its place: ${word}`);
          const { menu } = tile;
          if (!!menu !== !!item.template) say("menu");
          if (menu && (menu.x < 0 || menu.x + 44 > tile.width || menu.y + 44 > tile.height || menu.shift < 0 || menu.shift > 9)) say(`menu at ${JSON.stringify(menu)} of ${tile.width} x ${tile.height}`);
          // Its signs hide no more than a corner of its picture, also both of them.
          const shown = size.w * cell[form].w * scale;
          if (tile.sign < 16 || tile.sign > 23 || (tile.missing ? 2 : 1) * (tile.sign + 2) > shown / 2) say(`signs of ${tile.sign} px on ${shown}`);
          if (text < 12 || text < 12 * letters * .87) say(`letters of ${text} px`);
          // What a full page adds below the name: one line in its place, above the next tile.
          const lines = fitName(name, text, tile.width - 3 - (item.template ? 28 : 0)).lines, below = size.h * cell[form].h * scale + lines * 1.22 * text + 1.3 * tile.note;
          if (tile.note < 12 || nameWidth(t("nächste Seite")) * tile.note > tile.width + 2 || below > tile.height + 1) say(`the note of ${tile.note} px ends at ${below} of ${tile.height}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("leave no hole: only the last rows of a board may have room beside them", () => {
    const wrong: string[] = [];
    for (const form of ["phone", "tablet"] as const) for (const preset of presets) for (const width of widths) {
      const strips = stripsFor(width), strip = width / strips;
      for (const { board, tiles } of boardsOf(form, preset, width, 1)) {
        // What stands in one strip at one height is a row.
        const rows = new Map<string, { s: number; y: number; wide: number }>();
        for (const tile of tiles) { const s = Math.floor((tile.x + 2) / strip), key = `${s} ${tile.y}`, row = rows.get(key) ?? { s, y: tile.y, wide: 0 }; row.wide += tile.width; rows.set(key, row); }
        const all = [...rows.values()], open = all.filter(({ wide }) => wide < strip - 3);
        if (open.length > 2) wrong.push(`${form} ${preset} ${width} ${board}: ${open.length} rows with room`);
        for (const { s, y } of open) if (all.some((row) => row.s === s && row.y > y && !open.includes(row))) wrong.push(`${form} ${preset} ${width} ${board}: a row with room at ${y} has full ones below it`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("are read as they stand: from top to bottom, from left to right, the clock first at every size", () => {
    for (const preset of presets) for (const width of widths) for (const { tiles } of boardsOf("phone", preset, width, 1)) {
      expect(tiles).toEqual([...tiles].sort((a, b) => a.y - b.y || a.x - b.x));
      if (tiles.some(({ item }) => item.kind === "clock")) expect(tiles[0].item.kind).toBe("clock");
    }
  });

  it("show every size as large as it is to the others; only in a very narrow list the smallest cards are larger", () => {
    for (const width of widths.filter((w) => w >= 220)) {
      expect(new Set(presets.flatMap((preset) => boardsOf("phone", preset, width, 1).flatMap(({ tiles }) => tiles).map(({ scale }) => scale.toFixed(5)))).size, String(width)).toBe(1);
    }
    const [clock] = boardsOf("phone", "small", 178, 1)[0].tiles;
    expect(clock.size.w * cell.phone.w * clock.scale).toBeCloseTo(89, 0);
  });
});
