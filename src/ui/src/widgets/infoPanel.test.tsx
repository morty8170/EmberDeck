// News as tiles and the strip of prices on the PC (infoPanel.ts). Nothing is laid out in a test: every size is told, from a
// simple model of the letters.
import { afterEach, describe, expect, it, vi } from "vitest";
import { fitStrip, fitTiles } from "./infoPanel";

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

const SHORT = "Glatteis", LONG = "New open-source tool makes home dashboards easier to share", LONGEST = `${LONG}, says the harbour district of the old town after a long evening`;
const value = (el: HTMLElement, name: string) => parseFloat(el.style.getPropertyValue(name));

/** Tiles in a list of `width` × `room` px, every second one with a picture where `pictures` says so. */
function tiles(width: number, room: number, titles: string[], pictures = true) {
  const box = document.createElement("div");
  box.innerHTML = titles.map((title, i) => `<button>${pictures && i % 2 === 0 ? '<img class="news-image">' : ""}<span class="news-text"><strong>${title}</strong><small>x</small></span></button>`).join("");
  document.body.append(box);
  Object.defineProperties(box, { clientWidth: { value: width }, clientHeight: { value: room } });
  const all = [...box.children] as HTMLElement[], tile = () => (width + 10) / value(box, "--across") - 10;
  /** Title of at most `lines` lines, the line under it and the space around both. */
  const words = (el: HTMLElement, lines: number) => {
    const beside = box.dataset.look === "beside" && el.querySelector("img") ? value(box, "--picture") : 0, letters = value(box, "--title");
    return Math.min(lines, Math.ceil((titles[all.indexOf(el)].length * letters * .5) / (tile() - beside - 24))) * letters * 1.25 + 36;
  };
  const least = (el: HTMLElement) => (box.dataset.look === "above" && el.querySelector("img") && value(box, "--words")) || 0;
  for (const el of all) Object.defineProperty(el.querySelector(".news-text"), "offsetHeight", { get: () => Math.round(Math.max(least(el), words(el, value(el, "--lines") || value(box, "--lines")))) });
  fitTiles(box);
  const row = value(box, "--row"), across = value(box, "--across"), end = room - (parseFloat(box.style.marginBottom) || 0);
  return { box, all, tile: tile(), row, across, look: box.dataset.look, rows: Math.floor((end + 10.5) / (row + 10)), end, words };
}

describe("news as tiles on the PC", () => {
  it("ends below a whole row in every size, each tile with room for its title and its source", () => {
    for (const titles of [[LONG], [SHORT, LONG], Array(6).fill(LONG), Array.from({ length: 40 }, (_, i) => [LONG, SHORT, LONGEST][i % 3])]) for (const pictures of [true, false])
      for (let width = 300; width <= 1880; width += 131) for (let room = 116; room <= 900; room += 87) {
        const now = tiles(width, room, titles, pictures), say = `${titles.length} in ${width}x${room}${pictures ? "" : ", no pictures"}: ${now.look} ${now.across}x${now.rows}`;
        expect(now.rows, say).toBeGreaterThan(0);
        if (now.rows * now.across < titles.length) expect(Math.abs(now.rows * (now.row + 10) - 10 - now.end), say).toBeLessThan(2);
        for (const el of now.all) {
          const above = now.look === "above" && el.querySelector("img") ? .36 * now.tile : 0, summary = value(el, "--summary");
          expect(value(el, "--lines"), say).toBeGreaterThanOrEqual(above ? 3 : 2);
          expect(now.words(el, value(el, "--lines")) + summary * 13 * 1.35 + (summary ? 3 : 0) + above, say).toBeLessThanOrEqual(now.row + .6);
          expect(el.hasAttribute("data-brief"), say).toBe(!summary);
          // The title comes first: no summary under one that ends in "…".
          if (summary) expect(now.words(el, value(el, "--lines")), say).toBe(now.words(el, above ? 4 : 6));
        }
        expect(now.box.hasAttribute("data-fit"), say).toBe(false);
        document.body.replaceChildren();
      }
  });

  it("has the picture above the words on a large card, beside them where that shows more, and never one without its title", () => {
    const many = Array(40).fill(LONG);
    expect(tiles(1206, 476, many)).toMatchObject({ look: "above", rows: 2 });
    expect(tiles(789, 373, many)).toMatchObject({ look: "beside", across: 2 });
    // The usual card and a low one: two titles, each with its picture.
    expect(tiles(371, 176, many)).toMatchObject({ look: "beside", across: 1, rows: 2 });
    expect(tiles(424, 117, many)).toMatchObject({ look: "beside", rows: 1 });
    expect(tiles(789, 373, many, false).look).toBe("plain");
  });

  it("gives a few tiles the whole card", () => {
    expect(tiles(1206, 476, Array(6).fill(LONG))).toMatchObject({ look: "above", across: 3, rows: 2 });
    expect(tiles(1206, 476, Array(2).fill(LONG))).toMatchObject({ look: "above", across: 2, rows: 1 });
    // One alone has all of its width: under so wide a picture it would not fit.
    expect(tiles(1206, 476, [LONG])).toMatchObject({ look: "beside", across: 1, rows: 1 });
  });

  it("stands the same when it is measured again", () => {
    for (const count of [1, 6, 40]) for (const [width, room] of [[1206, 476], [580, 476], [371, 168]]) {
      const { box, all } = tiles(width, room, Array.from({ length: count }, (_, i) => [LONG, SHORT][i % 2])), now = () => [box.dataset.look, ...[box, ...all].map((el) => el.style.cssText.split("; ").map((set) => set.replace(";", "")).sort())];
      const first = now();
      fitTiles(box);
      expect(now(), `${count} in ${width}x${room}`).toEqual(first);
    }
  });

  it("stays where it was read when it is measured again", () => {
    const { box } = tiles(371, 168, Array(12).fill(LONG));
    let top = 178;
    Object.defineProperty(box, "scrollTop", { get: () => top, set: (next) => { top = next; } });
    const across = box.style.setProperty.bind(box.style);
    // The page moves up while the list is shorter for a moment.
    vi.spyOn(box.style, "setProperty").mockImplementation((name, to) => { if (name === "--across") top = 0; across(name, to); });
    fitTiles(box);
    expect(top).toBe(178);
  });
});

describe("prices side by side on the PC", () => {
  /** A strip `width` px wide whose numbers need so many px each. */
  function strip(width: number, needs: number[]) {
    const box = document.createElement("div");
    box.innerHTML = needs.map((_, i) => `<div><small>s${i}</small><strong>1</strong><span class="market-change">+1 %</span></div>`).join("");
    const cells = [...box.children] as HTMLElement[], shown = () => cells.filter((cell) => !cell.hidden);
    for (const [i, cell] of cells.entries()) for (const number of cell.querySelectorAll("strong, .market-change")) Object.defineProperties(number, {
      clientWidth: { get: () => cell.hidden ? 0 : (width - 14 * (shown().length - 1)) / shown().length }, scrollWidth: { get: () => cell.hidden ? 0 : Math.max(number.tagName === "STRONG" ? needs[i] : 40, number.clientWidth) } });
    fitStrip(box);
    return shown().length;
  }

  it("shows only as many as stand there whole, never a shortened number", () => {
    expect(strip(1206, Array(8).fill(70))).toBe(8);
    // 0.00001234 needs 142 px: eight cells have 138 px, seven 160 px.
    expect(strip(1206, [70, 70, 70, 142, 70, 70, 70, 70])).toBe(7);
    // One that is hidden anyway takes nothing from the others.
    expect(strip(500, [70, 70, 400])).toBe(2);
    expect(strip(100, [140, 70])).toBe(1);
  });
});
