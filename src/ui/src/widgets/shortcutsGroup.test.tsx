// Component test (happy-dom): a Shortcuts widget filtered to a group that has no shortcut (any more, e.g. after the
// group was renamed or its last shortcut deleted) says so and leads to the shortcut settings, instead of an empty card.
// The deck is the fake from test/fakeDeck; shortcuts are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { defaultProfile } from "../profile";
import { useActionRunner } from "../CustomWidget";
import { linesOf } from "../textWidth";
import { fullGrid, nameFit, namesNeed, shortcutGrid, ShortcutsWidget } from "./Shortcuts";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { Profile } from "../types";
import { WidgetIdContext } from "../widgetContext";

function profileWith(shortcuts: Profile["shortcuts"]) {
  const profile = defaultProfile();
  profile.shortcuts = shortcuts;
  return profile;
}
const audio = { id: "a", label: "Audio", type: "system", target: "sound", group: "System" } as Profile["shortcuts"][number];
const game = { id: "g", label: "Example game", type: "url", target: "https://example.com/play", group: "Spiele" } as Profile["shortcuts"][number];

beforeEach(() => fakeDeck.reset({ profile: profileWith([audio, game]) }));
afterEach(cleanup);

describe("A tap on the PC", () => {
  // One meaning on the PC and on a device: a tile with steps is a chain, never the Windows page its kind names.
  const chain: Profile["shortcuts"][number] = { id: "c", label: "Kette", type: "system", target: "audio", steps: [{ type: "url", target: "https://example.com/" }] };
  it("runs everything through the one runner, a Windows page and steps whatever kind the tile is", async () => {
    fakeDeck.reset({ profile: profileWith([audio, game, chain]) });
    await render(<ShortcutsWidget expanded />);
    for (const name of ["Audio", "Example game", "Kette"]) await click(getByRole("button", name));
    expect(fakeDeck.actions.run.mock.calls).toEqual([["shortcut.run", audio], ["shortcut.run", game], ["shortcut.run", chain]]);
  });
  it("does the same from a button of a built widget", async () => {
    fakeDeck.reset({ profile: profileWith([audio, chain]) });
    const Buttons = () => { const execute = useActionRunner(); return <>{["a", "c"].map((id) => <button key={id} onClick={() => execute({ kind: "shortcut", id }, "x", "")}>{id}</button>)}</>; };
    await render(<Buttons />);
    for (const name of ["a", "c"]) await click(getByRole("button", name));
    expect(fakeDeck.actions.run.mock.calls).toEqual([["shortcut.run", audio], ["shortcut.run", chain]]);
  });
});

describe("Panel shortcut sizes", () => {
  it("uses a single wide row instead of putting the third shortcut behind All", () => {
    expect(shortcutGrid(3, 318, 82, 12, 12)).toEqual({ cols: 3, rows: 1 });
  });
  it("keeps all four visible in two rows of at least 44 px", () => {
    expect(shortcutGrid(4, 224, 100, 8, 12)).toEqual({ cols: 2, rows: 2 });
    // One pixel lower only one row is left: it takes as many as it can hold (three), not two wide ones.
    expect(shortcutGrid(4, 224, 99, 8, 12)).toEqual({ cols: 3, rows: 1 });
  });
  it("reserves the only place for All on a tiny card", () => {
    expect(shortcutGrid(10, 106, 52, 8, 8)).toEqual({ cols: 1, rows: 1 });
  });
});

describe("A name on a tile", () => {
  /** As wide as half a letter's height, each one. */
  const em = (text: string) => text.length * .56;
  const lines = (style: ReturnType<typeof nameFit>) => style?.WebkitLineClamp ?? 1, letters = (style: ReturnType<typeof nameFit>, usual: number) => parseFloat(String(style?.fontSize ?? usual));
  it("stays as it is where it has room", () => {
    expect(nameFit("Mikro stumm", 155, 124, 18, false, em)).toBeUndefined();
    expect(nameFit("Chat", 68, 60, 12, false, em)).toBeUndefined();
  });
  it("takes a second line where the tile is high enough, else smaller letters, never below 12 px", () => {
    // 800 x 480: tiles of 92 px, where "Mikro stumm" was cut off.
    expect(lines(nameFit("Mikro stumm", 92, 90, 14, false, em))).toBe(2);
    expect(letters(nameFit("Mikro stumm", 92, 90, 14, false, em), 14)).toBe(14);
    expect([lines(nameFit("Mikro stumm", 92, 60, 14, false, em)), lines(nameFit("Mikro stumm", 92, 67, 14, false, em))]).toEqual([1, 2]);
    for (const [w, h, font] of [[68, 60, 12], [92, 60, 14], [92, 90, 21]] as const) expect(letters(nameFit("Mikro stumm", w, h, font, false, em), font)).toBeGreaterThanOrEqual(12);
  });
  it("one line with large text gets smaller letters on a low tile, and keeps them on a high one", () => {
    expect(letters(nameFit("Browser", 130, 63, 22.26, false, em), 22.26)).toBeLessThanOrEqual(19.2);
    expect(nameFit("Browser", 130, 90, 22.26, false, em)).toBeUndefined();
    expect(nameFit("Browser", 160, 44, 20, true, em)).toBeUndefined();
  });
  it("one long word gets smaller letters before it is cut", () => {
    const style = nameFit("Spieleabend", 92, 90, 14, false, em);
    expect([lines(style), letters(style, 14) < 14, letters(style, 14) >= 12, style?.letterSpacing]).toEqual([1, true, true, undefined]);
    // In the least letters they stand a little closer together.
    expect(nameFit("Spieleabend", 78, 70, 12, false, em)).toEqual({ letterSpacing: "-.03em" });
  });
  it("beside the symbol there is only one line", () => {
    expect(lines(nameFit("Nicht stören bitte", 110, 46, 14, true, em))).toBe(1);
  });
});

describe("Panel shortcut columns follow one rule for every number", () => {
  const columnWidth = (width: number, cols: number, gap: number) => (width - (cols - 1) * gap) / cols;
  it("keeps the last row as full as possible: four are 2 × 2, never three and one", () => {
    const shape = (count: number, width: number, height: number) => { const { cols, rows } = shortcutGrid(count, width, height, 12, 12); return `${cols}x${rows}`; };
    // An upright panel's card, a wide one and a tablet's (rows of 60 px and more).
    for (const [width, height] of [[299, 220], [240, 280], [380, 300]] as const) expect([width, shape(4, width, height)]).toEqual([width, "2x2"]);
    expect(shape(4, 600, 100)).toBe("4x1");
    expect([1, 2, 3, 5, 6, 7, 8, 9].map((count) => shape(count, 380, 300))).toEqual(["1x1", "1x2", "1x3", "3x2", "2x3", "4x2", "2x4", "3x3"]);
    // Three in a narrow card: one under the other instead of two and one.
    expect(shape(3, 180, 160)).toBe("1x3");
  });
  it("never leaves a whole row's worth of holes, whatever the card's size", () => {
    for (let count = 1; count <= 12; count++) for (let width = 80; width <= 700; width += 20) for (let height = 48; height <= 420; height += 12) {
      const grid = fullGrid(count, width, height, 8, 8, (w, h) => w >= 68 && h >= 60);
      if (!grid) continue;
      const holes = grid.cols * grid.rows - count;
      expect(holes).toBeLessThan(grid.cols);
      if (count === 4) expect([width, height, holes]).toEqual([width, height, 0]);
    }
  });
  it("gives a low row's names their room beside the symbol", () => {
    // Two low rows: the name stands beside the symbol and would be cut in a narrow tile, so "Alle" has the rest.
    expect(shortcutGrid(6, 292, 105, 12, 12)).toEqual({ cols: 2, rows: 2 });
    expect(shortcutGrid(6, 292, 94, 6, 6)).toEqual({ cols: 2, rows: 2 });
    expect(shortcutGrid(3, 292, 94, 6, 6)).toEqual({ cols: 3, rows: 1 });
    // One roomy column would show a single shortcut above "Alle": two narrow ones show three.
    expect(shortcutGrid(5, 165, 133, 8, 8)).toEqual({ cols: 2, rows: 2 });
    // Twenty do not fit either way: the names keep their room, "Alle" has the rest.
    expect(shortcutGrid(20, 292, 160, 8, 8)).toEqual({ cols: 3, rows: 2 });
  });
  it("never shows fewer shortcuts on a wider card, and never narrower tiles than 68 px", () => {
    for (let count = 1; count <= 12; count++) for (const height of [48, 82, 99, 100, 128, 160, 240]) {
      let before = 0;
      for (let width = 72; width <= 640; width += 4) {
        const { cols, rows } = shortcutGrid(count, width, height, 8, 12);
        const places = Math.min(count, cols * rows);
        expect([count, height, width, places >= before]).toEqual([count, height, width, true]);
        if (cols > 1) expect(columnWidth(width, cols, 8)).toBeGreaterThanOrEqual(68);
        before = places;
      }
    }
  });
});

describe("Shortcuts card on the panel", () => {
  /** happy-dom lays nothing out: the card's inner size, and a ResizeObserver that reports it when asked. */
  let size = { width: 0, height: 0 };
  let resized: (() => void)[] = [];
  beforeEach(() => {
    resized = [];
    vi.stubGlobal("ResizeObserver", class { constructor(run: () => void) { resized.push(run); } observe() { /* reported by hand */ } disconnect() { /* nothing */ } });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => size.width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.height);
    fakeDeck.reset({ profile: profileWith([...Array.from({ length: 5 }, (_, i) => ({ ...game, id: `g${i}`, label: `Spiel ${i + 1}` })), audio]) });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const tiles = () => [...document.querySelectorAll(".shortcut-button")].map((b) => b.getAttribute("aria-label"));

  it("lays out what fits and names what “Alle” shows, with the group; it follows the card's size", async () => {
    size = { width: 200, height: 44 };
    const open = vi.fn();
    const host = await render(<ShortcutsWidget config={{ shortcutGroup: "Spiele" }} onOpen={open} />);
    const grid = host.querySelector<HTMLElement>(".quick-shortcuts")!;
    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(tiles()).toEqual(["Spiel 1"]);
    const all = getByRole("button", "Alle 5 Shortcuts der Gruppe Spiele zeigen");
    expect(all.textContent).toBe("Alle 5");
    // Under its symbol and shortened like the names beside it, so in an element of its own.
    expect(all.querySelector("svg + span")?.textContent).toBe("Alle 5");
    await click(all);
    expect(open).toHaveBeenCalledTimes(1);
    size = { width: 600, height: 100 };
    await act(async () => { for (const run of resized) run(); });
    expect(tiles()).toHaveLength(5);
    expect(queryByRole("button", /^Alle/)).toBeNull();
  });

  it("fills a phone's card with equal tiles instead (direct/EvenTiles.tsx), all four of them on a small one too", async () => {
    asRole("remote");
    try {
      fakeDeck.reset({ profile: profileWith(Array.from({ length: 4 }, (_, i) => ({ ...game, id: `g${i}`, label: `Spiel ${i + 1}` }))) });
      size = { width: 300, height: 260 };
      const host = await render(<ShortcutsWidget />);
      const grid = () => ["--cols", "--rows"].map((name) => host.querySelector<HTMLElement>(".even-tiles")!.style.getPropertyValue(name)).join("x");
      expect([grid(), host.querySelector(".quick-shortcuts")]).toEqual(["2x2", null]);
      for (const [width, height, shape] of [[140, 100, "2x2"], [300, 50, "4x1"], [110, 300, "1x4"]] as const) {
        size = { width, height };
        await act(async () => { for (const run of resized) run(); });
        expect([width, grid(), tiles()]).toEqual([width, shape, ["Spiel 1", "Spiel 2", "Spiel 3", "Spiel 4"]]);
      }
    } finally { asRole("panel"); }
  });

  it("comes to rest on a card of any size, also where only “Alle” has room and no name says how large the letters are", async () => {
    const names = ["Browser", "Einkaufsliste öffnen", "Aufnahme starten", "Mikro stumm", "Nachrichten", "PC sperren", "Task-Manager", "Datei speichern", "Energiesparen", "Nächster Titel", "Bildschirme aus", "Lautstärke"];
    fakeDeck.reset({ profile: profileWith(names.map((label, i) => ({ id: `n${i}`, label, type: "url", target: "https://example.com/" }) as Profile["shortcuts"][number])) });
    const letters = document.head.appendChild(document.createElement("style"));
    // As the styles do: other letters and gaps beside the symbol.
    letters.textContent = ".shortcut-grid{column-gap:12px;row-gap:12px} .shortcut-button>span{font-size:14px;font-weight:600} [data-beside] .shortcut-button>span{font-size:13px;font-weight:500}";
    try {
      for (let width = 60; width <= 420; width += 14) for (const height of [44, 52, 64, 92, 120, 156]) {
        size = { width, height };
        await render(<ShortcutsWidget />);
        expect(allByRole("button").length, `${width} x ${height}`).toBeGreaterThan(0);
        cleanup();
      }
    } finally { letters.remove(); }
  });
  it("without a group counts and names every shortcut", async () => {
    size = { width: 200, height: 44 };
    await render(<ShortcutsWidget />);
    expect(getByRole("button", "Alle 6 Shortcuts zeigen").textContent).toBe("Alle 6");
  });

  it("the dialog behind “Alle” shows the card's group only, or every shortcut", async () => {
    await render(<ShortcutsWidget expanded config={{ shortcutGroup: "Spiele" }} />);
    expect(tiles()).toEqual(["Spiel 1", "Spiel 2", "Spiel 3", "Spiel 4", "Spiel 5"]);
    cleanup();
    await render(<ShortcutsWidget expanded />);
    expect(tiles()).toHaveLength(6);
  });
});

describe("a grid that knows the names it holds", () => {
  const em = (text: string) => text.length * .53, labels = ["Browser", "Einkaufsliste öffnen", "Aufnahme starten", "Open shopping list", "Mikro stumm"], need = namesNeed(labels, em);
  it("never makes a tile on which one of them would be cut off, whatever the size of the card", () => {
    for (let w = 150; w <= 900; w += 13) for (let h = 50; h <= 420; h += 11) for (const count of [5, 9, 16, 24]) {
      const { cols, rows } = shortcutGrid(count, w, h, 8, 8, need), tw = Math.floor((w - (cols - 1) * 8) / cols), th = Math.floor((h - (rows - 1) * 8) / rows), beside = th < 60 && tw >= 108;
      if (cols === 1 || th < 44) continue;
      for (const label of labels) {
        const style = nameFit(label, tw, th, 14, beside, em), size = parseFloat(String(style?.fontSize ?? 14)), room = tw - (beside ? 34 : 8), lines = style?.WebkitLineClamp === 2 ? 2 : 1;
        expect(linesOf(label, room / (size * (style?.letterSpacing ? .95 : 1)), em), `${label} on ${tw} x ${th}`).toBeLessThanOrEqual(lines);
      }
    }
  });
  it("a very long name does not take the others' places", () => {
    const long = namesNeed(["Ein wirklich sehr langer Name für einen einzigen Knopf"], em);
    expect(shortcutGrid(8, 600, 300, 8, 8, long).cols).toBeGreaterThanOrEqual(4);
  });
});

describe("Shortcuts widget with a group", () => {
  it("an empty card says so and leads into its editor, whether its group or its own choice is empty, or there are none at all", async () => {
    const opened: string[] = [], listen = (event: Event) => opened.push((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener("emberdeck:edit-widget", listen);
    const card = (config: object) => render(<WidgetIdContext.Provider value="own"><ShortcutsWidget config={config} /></WidgetIdContext.Provider>);
    try {
      await card({ shortcutGroup: "Leer" });
      expect(document.body.textContent).toContain("Keine Shortcuts in der Gruppe Leer");
      expect(queryByRole("button", "Audio")).toBeNull();
      await click(getByRole("button", "Shortcuts bearbeiten"));
      cleanup();
      await card({ shortcutIds: [] });
      expect(document.body.textContent).toContain("Was soll dein erster Knopf tun?");
      // What it could be, as symbols with their word.
      expect([...document.querySelectorAll(".begin-signs small")].map((one) => one.textContent)).toEqual(["App", "Webseite", "Tasten", "Musik"]);
      await click(getByRole("button", "Knopf hinzufügen"));
      cleanup();
      fakeDeck.reset({ profile: profileWith([]) });
      await card({});
      await click(getByRole("button", "Knopf hinzufügen"));
      expect(opened).toEqual(["own", "own", "own"]);
    } finally { window.removeEventListener("emberdeck:edit-widget", listen); }
  });

  it("says on a phone only that there are none: it sets nothing up", async () => {
    asRole("remote");
    try {
      await render(<ShortcutsWidget config={{ shortcutGroup: "Leer" }} />);
      expect(document.body.textContent).toBe("Keine Shortcuts in der Gruppe LeerAm PC einrichten.");
      cleanup();
      fakeDeck.reset({ profile: profileWith([]) });
      await render(<ShortcutsWidget />);
      expect(document.body.textContent).toBe("Noch keine ShortcutsAm PC einrichten.");
      expect(allByRole("button")).toEqual([]);
    } finally { asRole("panel"); }
  });

  it("lists the group's shortcuts and no empty state when the group has some", async () => {
    await render(<ShortcutsWidget config={{ shortcutGroup: "Spiele" }} />);
    expect(getByRole("button", "Example game")).toBeTruthy();
    expect(queryByRole("button", "Audio")).toBeNull();
    expect(document.body.textContent).not.toContain("Keine Shortcuts in der Gruppe");
  });

  it("keeps the general empty state when there are no shortcuts at all", async () => {
    fakeDeck.reset({ profile: profileWith([]) });
    await render(<ShortcutsWidget config={{ shortcutGroup: "Leer" }} />);
    expect(document.body.textContent).toContain("Was soll dein erster Knopf tun?");
    expect(document.body.textContent).not.toContain("Keine Shortcuts in der Gruppe");
  });
});
