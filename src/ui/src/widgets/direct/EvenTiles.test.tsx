// The tiles of a card on a phone or tablet and the room they measure. How they share it: evenGrid.test.ts. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { EvenTiles } from "./EvenTiles";
import { longestWord } from "./evenGrid";

const names = ["Light", "Fan", "Blind", "Radio"];
const tiles = names.map((name) => ({ names: [name], node: <button key={name} className="home-control"><span>{name}</span></button> }));

afterEach(async () => { await cleanup(); vi.restoreAllMocks(); });

it("keeps its tiles in a box that takes another height with every look", async () => {
  // A box without a height of its own goes by the tiles, and the tiles by the box: it never settles.
  let height = 60;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(240);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => height = height === 60 ? 320 : 60);
  const shown = await render(<EvenTiles title="Home" icon={null} tiles={tiles} live />);
  expect(shown.querySelectorAll(".even-tiles > button").length).toBeGreaterThan(0);
});

it("shows every name whole in the sheet behind \"+N\", its tiles as wide as the longest word", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(160);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  const long = [...names, "Staircase-lamps", "A long way beyond the northern lights", "Hall", "Porch"];
  const shown = await render(<EvenTiles title="Home" icon={null} tiles={long.map((name) => ({ names: [name, "Short"], node: <button key={name} className="home-control"><span>{name}</span></button> }))} live />);
  await click(shown.querySelector(".plus-chip")!);
  const sheet = getByRole("dialog", "Home").querySelector<HTMLElement>(".even-sheet")!;
  expect([...sheet.querySelectorAll("button")].map((button) => button.textContent)).toEqual(long);
  // Words break at a space and after a hyphen only ("Staircase-"), and a longer name has more lines there than on a card.
  expect(longestWord(long, (text) => text.length)).toBe("Staircase-".length);
  expect(sheet.style.getPropertyValue("--tile-wide")).toBe(sheet.style.getPropertyValue("--tile-word"));
  const rules = cssRules(readFileSync(join(__dirname, "../../remote/deviceTiles.css"), "utf8")), declared = (end: string) => rules.find(({ selector }) => selector.endsWith(end))?.declarations ?? [];
  expect(declared(".even-sheet[data-look][data-look]")).toContainEqual({ prop: "--tile-lines", value: "4", important: false });
  // All as high as the highest content: a size container would give its row no height.
  expect(declared(".even-sheet[data-look][data-look]").find(({ prop }) => prop === "grid-auto-rows")?.value).toMatch(/,1fr\)$/);
  expect(declared(".even-sheet[data-look][data-look] > *")).toContainEqual({ prop: "container-type", value: "normal", important: false });
});

it("leaves all letters in the sheet their size beside a file's name that no phone holds", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(160);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  const files = [...names, "Mail", "Editor", "Balance_of_the_fourth_quarter_final.xlsx"];
  const shown = await render(<EvenTiles title="Files" icon={null} tiles={files.map((name) => ({ names: [name], node: <button key={name} className="shortcut-button"><span>{name}</span></button> }))} />);
  await click(shown.querySelector(".plus-chip")!);
  const { style } = getByRole("dialog", "Files").querySelector<HTMLElement>(".even-sheet")!, em = (name: string) => parseFloat(style.getPropertyValue(name));
  expect(em("--tile-word")).toBeLessThan(4);
  // Where the sheet has room its tile is as wide as the name.
  expect(em("--tile-wide")).toBeGreaterThan(15);
});

it("gives the last tile a place only where the others lose nothing by it, and all of it where there are none", async () => {
  // „Alle Server“ behind the favourites of the Discord card (remote/DiscordCard.tsx).
  const all = { names: ["All servers"], node: <button key="all" className="home-control"><span>All servers</span></button> };
  const shown = async (width: number, height: number, own: typeof tiles, last?: typeof all) => {
    cleanup();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
    return [...(await render(<EvenTiles title="Home" icon={null} tiles={own} last={last} />)).querySelectorAll(".even-tiles > button")].map((button) => button.textContent);
  };
  const seen = { there: 0, away: 0 };
  for (const [width, height] of [[90, 60], [120, 90], [160, 100], [240, 60], [200, 160], [320, 120], [200, 300], [340, 240]]) {
    const without = await shown(width, height, tiles), both = await shown(width, height, tiles, all), at = `${width}×${height}`;
    if (both.includes("All servers")) { seen.there++; expect(both, at).toEqual([...names, "All servers"]); expect(without, at).toEqual(names); }
    else { seen.away++; expect(both, at).toEqual(without); }
  }
  expect(Math.min(seen.there, seen.away)).toBeGreaterThan(0);
  expect(await shown(160, 100, [], all)).toEqual(["All servers"]);
});

it("leads elsewhere with \"+N\" where the card says so, instead of opening its own sheet", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(160);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  const onMore = vi.fn(), many = [...names, "Hall", "Porch", "Cellar", "Attic"].map((name) => ({ names: [name], node: <button key={name} className="home-control"><span>{name}</span></button> }));
  const more = (await render(<EvenTiles title="Home" icon={null} tiles={many} onMore={onMore} />)).querySelector(".plus-chip")!;
  await click(more);
  expect(onMore.mock.calls).toEqual([[more]]);
  expect(queryByRole("dialog")).toBeNull();
});

it("has the card's room whichever controls the card shows", () => {
  const rules = cssRules(readFileSync(join(__dirname, "../../remote/deviceTiles.css"), "utf8"));
  const of = (end: string) => rules.find((rule) => rule.selector.endsWith(end))?.declarations;
  // From the stylesheet every phone and tablet loads, not from the one of the card's other controls.
  for (const around of [".home-direct", ".direct-tiles"]) {
    const rule = rules.find(({ selector }) => selector.includes(around));
    expect(rule?.declarations, around).toContainEqual({ prop: "height", value: "100%", important: false });
  }
  // What is in the box never makes it larger; the sheet with all of them is as high as they are.
  expect(of(".even-tiles[data-look][data-look]")).toContainEqual({ prop: "contain", value: "size", important: false });
  expect(of(".even-sheet[data-look][data-look]")).toContainEqual({ prop: "contain", value: "none", important: false });
});
