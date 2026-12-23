// The shared list on a phone's or tablet's card: which entries, columns and rows a room holds (listFit), where "+N" stands,
// and what a tap opens. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../../test/dom";
import { FitList, listFit, type DirectStatus, type FitCell, type FitEntry, type FitSpec, type FitSpecOf } from "./FitList";

const row: FitSpec = { width: 150, height: () => 44, max: 84, ideal: 5 };
const box = (width: number, height: number) => ({ width, height });

describe("listFit (the entries a room holds)", () => {
  it("shows nothing before the card is measured, and nothing of an empty list", () => {
    expect(listFit(box(0, 0), 5, row).shown).toBe(0);
    expect(listFit(box(200, 200), 0, row).shown).toBe(0);
  });

  it("shows exactly as many whole entries as fit, sharing the whole height", () => {
    // Two rows of 44 px and their gap need 94 px, three 144 px.
    expect(listFit(box(140, 143), 9, row, 1, true)).toMatchObject({ cols: 1, rows: 2, shown: 2, hidden: 7, height: 68.5 });
    expect(listFit(box(140, 144), 9, row, 1, true)).toMatchObject({ cols: 1, rows: 3, shown: 3, hidden: 6, height: 44 });
    // Never higher than an entry may be: the rest of the room stays under the list. A single entry has the whole card.
    expect(listFit(box(140, 600), 2, row)).toMatchObject({ rows: 2, shown: 2, hidden: 0, height: 84 });
    expect(listFit(box(140, 600), 1, row)).toMatchObject({ rows: 1, shown: 1, hidden: 0, height: 600 });
  });

  it("puts entries without a surface close together, lower than a finger only where the widget says so", () => {
    const plain: FitSpec = { ...row, height: () => 36, gap: 0 };
    expect(listFit(box(140, 108), 9, plain, 1, true)).toMatchObject({ shown: 2, height: 54 });
    expect(listFit(box(140, 108), 9, { ...plain, least: 36 }, 1, true)).toMatchObject({ shown: 3, height: 36 });
  });

  it("lets the letters grow with the rows once every entry is on the card, and not before", () => {
    expect(listFit(box(140, 162), 9, row, 1, true)).toMatchObject({ shown: 3, height: 50, grow: 1 });
    expect(listFit(box(140, 162), 3, row, 1, true)).toMatchObject({ shown: 3, height: 50, grow: 50 / 44 });
    expect(listFit(box(140, 162), 2, row, 1, true).grow).toBe(1.25);
    expect(listFit(box(140, 162), 1, row, 1, true).grow).toBe(1.6);
  });

  it("shows lower entries only where that brings a second one or all of them", () => {
    const message: FitSpec = { ...row, height: () => 62, tight: () => 44 };
    expect(listFit(box(200, 114), 9, message, 1, true)).toMatchObject({ rows: 2, shown: 2, hidden: 7, height: 54 });
    expect(listFit(box(200, 114), 2, message, 1, true)).toMatchObject({ rows: 2, shown: 2, hidden: 0 });
    // No room for two of the low ones either; two or more of the full ones keep their height.
    expect(listFit(box(200, 93), 9, message, 1, true)).toMatchObject({ rows: 1, shown: 1, height: 93 });
    expect(listFit(box(200, 294), 9, message, 1, true)).toMatchObject({ rows: 4, shown: 4, height: 69 });
    expect(listFit(box(200, 294), 5, message, 1, true)).toMatchObject({ rows: 5, shown: 5, hidden: 0, height: 54 });
    // Side by side they have their full height; all four fit in two rows of low ones.
    expect(listFit(box(306, 114), 9, message, 1, true)).toMatchObject({ cols: 2, rows: 1, shown: 2, height: 84 });
    expect(listFit(box(306, 114), 4, message, 1, true)).toMatchObject({ cols: 2, rows: 2, shown: 4, hidden: 0, height: 54 });
  });

  it("lets a few entries grow further on a tablet's large card", () => {
    expect(listFit(box(700, 900), 3, row, 1, true)).toMatchObject({ cols: 1, shown: 3, height: 84 * 1.28, grow: 1.6 });
    expect(listFit(box(480, 900), 3, row, 1, true)).toMatchObject({ height: 84 * 1.2, grow: 1.5 });
    // Larger text is larger already.
    expect(listFit(box(480, 900), 3, row, 1.2, true)).toMatchObject({ height: 84 * 1.2, grow: 1.25 });
    // Entries behind "+N": no growth.
    expect(listFit(box(700, 900), 90, row, 1, true).grow).toBe(1);
  });

  it("rather fills a large card with rows than puts the entries side by side at its top", () => {
    for (const height of [260, 400, 560, 800]) expect(listFit(box(1224, height), 3, row, 1, true).cols).toBe(1);
    // Four in two rows of two, never one alone under three.
    expect(listFit(box(1224, 170), 4, row, 1, true)).toMatchObject({ cols: 2, rows: 2 });
  });

  it("puts entries side by side on a wide card, and no more columns than the entries allow", () => {
    expect(listFit(box(306, 94), 4, row)).toMatchObject({ cols: 2, rows: 2, shown: 4, hidden: 0, width: 150 });
    expect(listFit(box(305, 94), 4, row)).toMatchObject({ cols: 1, shown: 2, hidden: 2 });
    // Under a title line the card's margins are 6 px wider on both sides: a column may be that much narrower.
    expect(listFit(box(294, 94), 4, row, 1, true)).toMatchObject({ cols: 2, shown: 4, width: 144 });
    expect(listFit(box(293, 94), 4, row, 1, true)).toMatchObject({ cols: 1, shown: 2, hidden: 2 });
    expect(listFit(box(900, 44), 2, row)).toMatchObject({ cols: 2, shown: 2 });
    expect(listFit(box(900, 300), 40, { ...row, cols: 2, rows: 3 }, 1, true)).toMatchObject({ cols: 2, rows: 3, shown: 6, hidden: 34 });
  });

  it("puts \"+N\" where it costs no entry", () => {
    // In the card's title line; without one beside the last entry; in the last place between narrow ones.
    expect(listFit(box(180, 94), 5, row, 1, true)).toMatchObject({ shown: 2, hidden: 3, more: "title" });
    expect(listFit(box(180, 94), 5, row)).toMatchObject({ shown: 2, hidden: 3, more: "beside" });
    expect(listFit(box(140, 144), 5, row)).toMatchObject({ shown: 2, hidden: 3, more: "cell" });
    // In a single row of several columns after the last one, where they still have their width.
    expect(listFit(box(360, 44), 5, row)).toMatchObject({ cols: 2, shown: 2, hidden: 3, width: 150, more: "end" });
    expect(listFit(box(359, 44), 5, row)).toMatchObject({ cols: 1, shown: 1, hidden: 4, more: "beside" });
    // Room for one narrow entry only: the entry itself opens the sheet.
    expect(listFit(box(80, 50), 5, row)).toMatchObject({ shown: 1, hidden: 4, more: "card" });
    expect(listFit(box(80, 50), 1, row)).toMatchObject({ shown: 1, hidden: 0, more: undefined });
    // The last of several does where a tap on it does nothing else.
    expect(listFit(box(140, 144), 5, { ...row, least: 40 })).toMatchObject({ shown: 3, hidden: 2, more: "card" });
  });

  it("puts the plus for a new entry where it costs none: in the title line, at the end, beside the last entry, in a row of its own", () => {
    const add = (width: number, height: number, count: number, spec = row, title = false) => listFit(box(width, height), count, spec, 1, title, true);
    expect(add(180, 94, 2, row, true)).toMatchObject({ shown: 2, hidden: 0 });
    expect(add(180, 94, 2, row, true).plus).toBeFalsy();
    expect(add(180, 94, 2)).toMatchObject({ cols: 1, shown: 2, hidden: 0, more: "beside", plus: true });
    // Two side by side and the plus after them; the last of three widens over the empty place and has it at its end.
    expect(add(346, 44, 2)).toMatchObject({ cols: 2, shown: 2, hidden: 0, width: 150, more: "end", plus: true });
    expect(add(306, 94, 3)).toMatchObject({ cols: 2, shown: 3, hidden: 0, more: "beside", plus: true });
    // Narrow entries: below them.
    expect(add(140, 144, 2)).toMatchObject({ rows: 3, shown: 2, hidden: 0, height: 44, more: "cell", plus: true });
    // Nowhere else any room: the last place, together with "+1".
    expect(add(140, 94, 2)).toMatchObject({ rows: 2, shown: 1, hidden: 1, more: "cell", plus: true });
    expect(add(306, 94, 4)).toMatchObject({ cols: 2, shown: 3, hidden: 1, more: "cell", plus: true });
    // The only entry of the smallest card: a tap on the card adds.
    expect(add(80, 50, 1)).toMatchObject({ shown: 1, hidden: 0, more: "card", plus: true });
    // Nothing to show yet: the empty card has its own.
    expect(add(180, 94, 0)).toMatchObject({ shown: 0, hidden: 0 });
  });

  it("puts the plus beside \"+N\" where both have room; else it stands in the sheet only, and no entry goes for it", () => {
    const add = (width: number, height: number, count: number, spec = row) => listFit(box(width, height), count, spec, 1, false, true);
    expect(add(205, 94, 5)).toMatchObject({ shown: 2, hidden: 3, more: "beside", plus: true });
    expect(add(204, 94, 5)).toMatchObject({ shown: 2, hidden: 3, more: "beside", plus: false });
    expect(add(400, 44, 5)).toMatchObject({ cols: 2, shown: 2, width: 150, more: "end", plus: true });
    expect(add(399, 44, 5)).toMatchObject({ cols: 2, shown: 2, more: "end", plus: false });
    expect(add(140, 144, 5)).toMatchObject({ shown: 2, hidden: 3, more: "cell", plus: true });
    expect(add(80, 94, 5)).toMatchObject({ shown: 1, hidden: 4, more: "cell", plus: false });
    expect(add(140, 50, 5)).toMatchObject({ shown: 1, hidden: 4, more: "card", plus: false });
    // An entry with a line of its own above its text (a note's title) has room for both at its end.
    expect(add(140, 50, 5, { ...row, top: true })).toMatchObject({ shown: 1, hidden: 4, more: "card", plus: true });
    // Without a plus to place nothing changes.
    for (const [width, height] of [[180, 94], [140, 144], [360, 44], [80, 50], [306, 94]]) for (const count of [1, 2, 3, 4, 5, 9])
      expect(add(width, height, count).shown).toBeLessThanOrEqual(listFit(box(width, height), count, row).shown);
  });

  it("takes no second column whose entries would be higher than the card, where the widget wants them whole", () => {
    // A text that needs 60 px in a column of 150 px, and 44 px across the whole card.
    const text: FitSpec = { ...row, height: (width) => (width < 200 ? 60 : 44) }, whole = { ...text, whole: true };
    expect(listFit(box(306, 50), 4, text, 1, true)).toMatchObject({ cols: 2, shown: 2 });
    expect(listFit(box(306, 50), 4, whole, 1, true)).toMatchObject({ cols: 1, shown: 1, hidden: 3 });
    expect(listFit(box(306, 60), 4, whole, 1, true)).toMatchObject({ cols: 2, shown: 2, hidden: 2 });
    // The room for "+N" counts too: 360 px hold two columns of 150 px and "+N", 400 px two wide enough for one line.
    expect(listFit(box(360, 50), 4, whole)).toMatchObject({ cols: 1, shown: 1 });
    expect(listFit(box(460, 50), 4, whole)).toMatchObject({ cols: 2, shown: 2, width: 200, more: "end" });
  });

  it("leaves the whole card to the only entry there is room for, where the widget says so", () => {
    const alone = { ...row, alone: true };
    expect(listFit(box(180, 50), 5, row)).toMatchObject({ shown: 1, hidden: 4, more: "beside" });
    expect(listFit(box(180, 50), 5, alone)).toMatchObject({ shown: 1, hidden: 4, more: "card" });
    expect(listFit(box(180, 94), 5, alone)).toMatchObject({ shown: 2, hidden: 3, more: "beside" });
    expect(listFit(box(180, 50), 5, alone, 1, true)).toMatchObject({ shown: 1, hidden: 4, more: "title" });
  });

  it("shows no more entries than a widget asks for, the others behind \"+N\"", () => {
    const few: FitSpec = { ...row, max: undefined, most: 2 };
    expect(listFit(box(140, 300), 9, few, 1, true)).toMatchObject({ rows: 2, shown: 2, hidden: 7, height: 147, more: "title" });
    expect(listFit(box(306, 300), 9, few, 1, true)).toMatchObject({ shown: 2, hidden: 7 });
    expect(listFit(box(140, 300), 9, { ...few, most: 1, alone: true })).toMatchObject({ shown: 1, hidden: 8, height: 300, more: "card" });
    // Never more than there are.
    expect(listFit(box(140, 300), 2, { ...few, most: 3 }, 1, true)).toMatchObject({ shown: 2, hidden: 0 });
  });

  it("makes a row higher only where its own entry needs it", () => {
    // Texts that need 90, 44, 60 and again 90 px …
    const needs = [90, 44, 60, 90], text: FitSpec = { ...row, max: undefined, height: (_, i) => needs[i % 4] };
    // … three of them stand in 206 px (with two gaps); with more room the lower rows grow first, until all are equal.
    expect(listFit(box(140, 205), 9, text, 1, true)).toMatchObject({ rows: 2, shown: 2, heights: [99.5, 99.5] });
    expect(listFit(box(140, 206), 9, text, 1, true)).toMatchObject({ rows: 3, shown: 3, hidden: 6, heights: [90, 44, 60] });
    expect(listFit(box(140, 216), 9, text, 1, true).heights).toEqual([90, 54, 60]);
    expect(listFit(box(140, 242), 9, text, 1, true).heights).toEqual([90, 70, 70]);
    expect(listFit(box(140, 288), 3, text, 1, true).heights!.map(Math.round)).toEqual([92, 92, 92]);
    // Side by side a row is as high as the entry in it that needs most; larger letters need more.
    const beside = listFit(box(306, 186), 4, text, 1, true);
    expect(beside).toMatchObject({ cols: 2, rows: 2, shown: 4, height: 90 });
    expect(beside.heights).toBeUndefined();
    expect(listFit(box(140, 206), 9, text, 1.2, true)).toMatchObject({ shown: 2 });
    // Letters grow by what the tightest row has left.
    expect(listFit(box(140, 242), 3, text, 1, true).grow).toBe(1);
    expect(listFit(box(140, 306), 3, text, 1, true).grow).toBeCloseTo(98 / 90);
  });

  it("asks a widget that knows how good its entries look in a cell, but never shows fewer of them for it", () => {
    const free: FitSpec = { ...row, max: undefined }, tall: FitSpec = { ...free, worth: (_, height) => height / 10 };
    expect(listFit(box(306, 94), 2, free, 1, true)).toMatchObject({ cols: 1, rows: 2, shown: 2 });
    expect(listFit(box(306, 94), 2, tall, 1, true)).toMatchObject({ cols: 2, rows: 1, shown: 2, height: 94 });
    // In CSS px at text size 1, as everything a widget says.
    let seen = 0;
    listFit(box(180, 120), 1, { ...free, worth: (width) => (seen = width) }, 1.2, true);
    expect(seen).toBeCloseTo(150);
    expect(listFit(box(306, 94), 4, tall, 1, true)).toMatchObject({ cols: 2, rows: 2, shown: 4 });
  });

  it("gives larger text more room, so fewer entries fit", () => {
    expect(listFit(box(310, 94), 4, row, 1, true).shown).toBe(4);
    expect(listFit(box(310, 94), 4, row, 1.2, true)).toMatchObject({ cols: 1, shown: 1, hidden: 3 });
  });

  it("keeps the letters of a small card where its own larger ones would cost an entry", () => {
    const fits = (height: number, scale: number, count = 9) => { const fit = listFit(box(200, height), count, row, scale, true); return [fit.shown, fit.scale]; };
    // Three rows of 44 px need 144 px at text size 1, 155 px at a small card's largest letters, 166 px at 1.17.
    expect(fits(155, 1.08)).toEqual([3, undefined]);
    expect(fits(155, 1.17)).toEqual([3, 1.08]);
    expect(fits(166.5, 1.17)).toEqual([3, undefined]);
    expect(fits(154, 1.17)).toEqual([2, undefined]);
    // Everything fits already: nothing gets smaller. Large text stays large, but for a last small step.
    expect(fits(155, 1.17, 2)).toEqual([2, undefined]);
    expect(fits(203, 1.56)).toEqual([3, 1.56 * .92]);
    expect(fits(200, 1.56)).toEqual([2, undefined]);
  });

  it("never shows fewer entries on a larger card of the page", () => {
    /** The list's room in a card, and its text size (design/cardText.css, direct/fitList.css). */
    const shown = (width: number, height: number, count: number, spec: FitSpec, text: number, add = false) => {
      const flat = height <= 124, title = flat ? 0 : height < 175 ? 33 : height < 230 ? 40 : 44, side = flat || width < 260 ? 10 : 16;
      const scale = width < 190 || height < 130 ? Math.min(text, 1.08) : width < 260 || height < 180 ? Math.min(text, 1.2) : text;
      const under = spec === taps ? (flat ? 0 : 4) : height < 91 ? 12 : flat ? 16 : height < 175 ? 8 : 16;
      return listFit(box(width - 2 * side, height - title - under), count, spec, scale, !flat, add).shown;
    };
    const specs: FitSpec[] = [row, { width: 130, height: () => 61, tight: () => 41, cols: 4, ideal: 1.6 }, { ...row, width: 140, height: () => 36, least: 30, gap: 0, cols: 4 }];
    /** The same with the plus: notes, and tasks that are buttons, whose rows go to the card's edge. */
    const taps: FitSpec = { ...row, width: 140, height: () => 37.6, max: 68, gap: 0, cols: 4 };
    // The page's cells of a phone and a tablet, upright and turned.
    for (const [x, y, wide, high, text] of [[58, 56.1, 6, 12, 1.114], [64, 51, 6, 12, 1.114], [52.3, 38.2, 12, 6, 1.114], [60.3, 43.2, 12, 6, 1.114], [131, 94.2, 6, 12, 1.166], [105.7, 104.2, 12, 6, 1.166]])
      for (const [spec, add] of [...specs.map((spec) => [spec, false] as const), [specs[1], true] as const, [taps, true] as const])
        for (const count of [1, 2, 3, 4, 5, 6, 8, 10, 14, 19]) for (let w = 3; w <= wide; w++) for (let h = 2; h <= high; h++) {
          const now = shown(w * x - 12, h * y - 12, count, spec, text, add), say = `${count} entries${add ? " and the plus" : ""}, ${w}x${h} cells of ${x}x${y} px`;
          if (w < wide) expect(shown((w + 1) * x - 12, h * y - 12, count, spec, text, add), `${say}, wider`).toBeGreaterThanOrEqual(now);
          if (h < high) expect(shown(w * x - 12, (h + 1) * y - 12, count, spec, text, add), `${say}, higher`).toBeGreaterThanOrEqual(now);
        }
  });

  it("never breaks between two sizes: a larger card shows at least as much", () => {
    for (const spec of [row, { ...row, height: () => 62, tight: () => 44 }]) for (const title of [false, true])
      for (let height = 50; height < 500; height += 7) {
        let before = 0;
        for (let w = 80; w < 900; w += 11) {
          const { shown, hidden, rows, height: high } = listFit(box(w, height), 12, spec, 1, title);
          expect(shown + hidden).toBe(12);
          expect(rows * (high + 6) - 6).toBeLessThanOrEqual(height + 0.01);
          expect(shown).toBeGreaterThanOrEqual(before);
          before = shown;
        }
      }
  });
});

const entries = (count: number): FitEntry[] => Array.from({ length: count }, (_, i) => ({ key: `${i}`, label: `Eintrag ${i + 1}`, later: i === 0,
  content: () => <span className="fit-text"><strong data-text="">{`Eintrag ${i + 1}`}</strong></span> }));
/** The list in a card of `width` × `height` px, with a title line of `title` px. */
async function show(count: number, { width = 180, height = 94, title = 0, detail = true, mark, said, spec = row, list = entries(count), pick }:
  { width?: number; height?: number; title?: number; detail?: boolean; mark?: string; said?: string; spec?: FitSpec; list?: FitEntry[]; pick?: (key: string) => void | Promise<boolean> } = {}) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(title);
  await render(<div className="app"><div className="grid-stack-item-content"><header className="widget-title-bar" /><div className="widget-body">
    <FitList kind="test" entries={list} spec={spec} title="Liste" empty={<p>Leer.</p>} onPick={pick}
      detail={detail ? (key) => ({ title: `Ganz ${Number(key) + 1}`, body: <p>Alles davon.</p> }) : undefined} mark={mark} count={said} />
  </div></div></div>);
}
/** The list with these entries, its own spec and a status, in a card without a title line. */
async function showOwn(own: FitEntry[], spec: FitSpec | FitSpecOf, { width, height, status, atLeast }: { width: number; height: number; status?: DirectStatus; atLeast?: number }) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body">
    <FitList kind="test" entries={own} spec={spec} title="Liste" status={status} atLeast={atLeast} detail={(key) => ({ title: key, body: <p>Alles davon.</p> })} /></div></div></div>);
}
const card = () => document.querySelector<HTMLElement>(".widget-body")!;
const names = (scope: HTMLElement = card()) => allByRole("button", scope).map((b) => b.getAttribute("aria-label"));

describe("FitList", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  describe("with a plus for a new entry", () => {
    const added = vi.fn();
    /** The list with the plus, in a card of `width` × `height` px with a title line of `title` px. */
    async function showAdd(count: number, { width = 180, height = 94, title = 0, own = false, ...more }:
      { width?: number; height?: number; title?: number; own?: boolean; quick?: boolean; pop?: boolean; mark?: string; onAll?: (opener: HTMLElement) => void; onPick?: (key: string) => void } = {}) {
      added.mockClear();
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(title);
      const list = entries(count).map((entry): FitEntry => (own ? { ...entry, props: { role: "checkbox", "aria-checked": false } } : entry));
      await render(<div className="app"><div className="grid-stack-item-content"><header className="widget-title-bar" /><div className="widget-body">
        <FitList kind="test" entries={list} spec={row} title="Liste" empty={<p>Leer.</p>} detail={(key) => ({ title: key, body: <p>Alles davon.</p> })}
          add={{ label: "Neuer Eintrag", onAdd: added }} {...more} /></div></div></div>);
    }
    const line = () => document.querySelector<HTMLElement>(".widget-title-bar")!;

    it("stands in the card's title line, a button of its own beside \"+N\" that opens nothing else", async () => {
      await showAdd(5, { title: 33 });
      expect(names(line())).toEqual(["3 weitere anzeigen", "Neuer Eintrag"]);
      expect(queryByRole("button", "Neuer Eintrag", card())).toBeNull();
      const plus = getByRole("button", "Neuer Eintrag", line());
      expect(plus.textContent).toBe("");
      await click(plus);
      expect(added).toHaveBeenCalledWith(plus);
      expect(queryByRole("dialog")).toBeNull();
      // Also when every entry is on the card, and when there is none yet.
      for (const count of [2, 0]) {
        cleanup();
        await showAdd(count, { title: 33 });
        expect(names(line())).toEqual(["Neuer Eintrag"]);
      }
    });

    it("stands in the list on a card without a title line: after the last entry, beside \"+N\", or in the only entry's corner", async () => {
      await showAdd(2);
      expect(names()).toEqual(["Eintrag 2", "Eintrag 1", "Neuer Eintrag"].sort());
      cleanup();
      await showAdd(5, { width: 220 });
      expect(names().slice(-2)).toEqual(["3 weitere anzeigen", "Neuer Eintrag"]);
      cleanup();
      // No room for both: "+N" opens the sheet, which has the plus.
      await showAdd(5);
      expect(names()).toEqual(["Eintrag 2", "Eintrag 3", "3 weitere anzeigen"]);
      await click(getByRole("button", "3 weitere anzeigen"));
      await click(getByRole("button", "Neuer Eintrag", getByRole("dialog", "Liste")));
      expect(added).toHaveBeenCalledTimes(1);
      cleanup();
      await showAdd(1, { width: 140, height: 50 });
      expect(names()).toEqual(["Eintrag 1", "Neuer Eintrag"]);
      await click(getByRole("button", "Eintrag 1"));
      expect(getByRole("dialog", "0")).not.toBeNull();
      // An entry's own sheet has it as well.
      expect(queryByRole("button", "Neuer Eintrag", getByRole("dialog", "0"))).not.toBeNull();
    });

    it("lets a widget open its own sheet with everything in place of the list's", async () => {
      const all = vi.fn();
      await showAdd(5, { title: 33, onAll: all });
      const more = getByRole("button", "3 weitere anzeigen", line());
      await click(more);
      expect(all).toHaveBeenCalledWith(more);
      expect(queryByRole("dialog")).toBeNull();
      cleanup();
      await showAdd(5, { onAll: all });
      await click(getByRole("button", "3 weitere anzeigen"));
      expect(all).toHaveBeenCalledTimes(2);
      expect(queryByRole("dialog")).toBeNull();
    });

    it("keeps an entry's own sign a button where the entry opens the sheet, and adds from a card with room for one entry only", async () => {
      const picked = vi.fn(), all = vi.fn();
      await showAdd(5, { width: 140, height: 50, own: true, quick: true, onPick: picked, onAll: all });
      expect(names()).toEqual(["Eintrag 2. 4 weitere anzeigen"]);
      const sign = getByRole("checkbox", "Eintrag 2");
      expect(sign.getAttribute("aria-checked")).toBe("false");
      await click(sign);
      expect(picked).toHaveBeenCalledWith("1");
      expect(all).not.toHaveBeenCalled();
      await click(getByRole("button", "Eintrag 2. 4 weitere anzeigen"));
      expect(all).toHaveBeenCalledTimes(1);
      cleanup();
      // Nothing behind "+N": what the rest of the card opens is the plus.
      await showAdd(1, { width: 140, height: 50, own: true, quick: true, onPick: picked, onAll: all });
      expect(names()).toEqual(["Eintrag 1. Neuer Eintrag"]);
      expect(getByRole("checkbox", "Eintrag 1")).not.toBeNull();
      expect(card().querySelector(".fit-badge svg")).not.toBeNull();
      await click(getByRole("button", "Eintrag 1. Neuer Eintrag"));
      expect(added).toHaveBeenCalledTimes(1);
    });

    it("lets the number jump once when something came that the card does not show", async () => {
      const jumps = () => document.querySelectorAll("[data-pop]").length;
      await showAdd(5, { title: 33 });
      expect(jumps()).toBe(0);
      await showAdd(6, { title: 33, pop: true });
      expect(jumps()).toBe(1);
      expect(line().querySelector("[data-pop]")!.textContent).toBe("+4");
      cleanup();
      await showAdd(6, { title: 33, pop: true, mark: "0/6" });
      expect(line().querySelector("[data-pop]")!.textContent).toBe("0/6");
      cleanup();
      await showAdd(6, { pop: true });
      expect(card().querySelector("[data-pop]")!.textContent).toBe("+4");
    });
  });

  it("opens an entry's details with a tap, and says so when there is nothing", async () => {
    await show(2);
    expect(names()).toEqual(["Eintrag 1", "Eintrag 2"]);
    await click(getByRole("button", "Eintrag 2"));
    expect(getByRole("dialog", "Ganz 2").textContent).toContain("Alles davon.");
    cleanup();
    await show(0);
    expect(card().textContent).toBe("Leer.");
    expect(queryByRole("button")).toBeNull();
  });

  it("keeps what matters on the card when not all fit: entries that come later go behind \"+N\" first", async () => {
    await show(4);
    expect(names()).toEqual(["Eintrag 2", "Eintrag 3", "2 weitere anzeigen"]);
    await click(getByRole("button", "2 weitere anzeigen"));
    // The sheet has every entry in the list's own order.
    expect(names(getByRole("dialog", "Liste")).filter((name) => name?.startsWith("Eintrag"))).toEqual(["Eintrag 1", "Eintrag 2", "Eintrag 3", "Eintrag 4"]);
  });

  it("puts \"+N\" into the card's title line where it shows", async () => {
    await show(4, { title: 33 });
    expect(names()).toEqual(["Eintrag 2", "Eintrag 3"]);
    const more = getByRole("button", "2 weitere anzeigen", document.querySelector<HTMLElement>(".widget-title-bar")!);
    expect(more.textContent).toBe("+2");
    await click(more);
    expect(getByRole("dialog", "Liste")).not.toBeNull();
  });

  it("shows the widget's own mark in the title line in place of \"+N\": a button only when there is more to open", async () => {
    const head = () => document.querySelector<HTMLElement>(".widget-title-bar")!;
    await show(4, { title: 33, mark: "1/4", said: "1 von 4 erledigt" });
    await click(getByRole("button", "2 weitere anzeigen. 1 von 4 erledigt", head()));
    expect(head().textContent).toBe("1/4");
    expect(getByRole("dialog", "Liste").textContent).toContain("1 von 4 erledigt");
    cleanup();
    await show(2, { title: 33, mark: "1/2", said: "1 von 2 erledigt" });
    expect(queryByRole("button", undefined, head())).toBeNull();
    // Read out in words, seen as numbers.
    expect(head().querySelector(".sr-only")!.textContent).toBe("1 von 2 erledigt");
    expect(head().querySelector("[aria-hidden]")!.textContent).toBe("1/2");
  });

  it("measures its texts anew after the page hid one while the card changed its size", async () => {
    await show(2);
    const text = card().querySelector<HTMLElement>("strong")!;
    text.dataset.deviceCut = "";
    await click(getByRole("button", "Eintrag 2"));
    expect(text.dataset.deviceCut).toBeUndefined();
  });

  it("shows \"+N\" in the last entry of a narrow card where a tap on an entry does nothing else", async () => {
    await show(5, { width: 140, height: 94, spec: { ...row, least: 40 } });
    expect(names()).toEqual(["Eintrag 2", "Eintrag 3. 3 weitere anzeigen"]);
    expect(card().querySelectorAll(".fit-badge")).toHaveLength(1);
    // "+3" takes less of the text's line than "+18".
    const room = () => parseFloat(card().querySelector<HTMLElement>(".fit-cell:has(> .fit-badge)")!.style.getPropertyValue("--badge"));
    expect(room()).toBe(1.55);
    cleanup();
    await show(20, { width: 140, height: 94, spec: { ...row, least: 40 } });
    expect(room()).toBe(2.15);
    cleanup();
    await show(5, { width: 140, height: 94, spec: { ...row, least: 40 } });
    await click(getByRole("button", "Eintrag 3. 3 weitere anzeigen"));
    expect(getByRole("dialog", "Liste")).not.toBeNull();
  });

  it("tells an entry where it stands: its room, that it is alone on the card, that \"+N\" stands in it", async () => {
    let seen: FitCell[] = [];
    const own = (count: number) => entries(count).map((entry) => ({ ...entry, content: (cell: FitCell) => { seen.push(cell); return entry.content(cell); } }));
    const last = async (count: number, spec: FitSpec, width: number, height: number) => { seen = []; await showOwn(own(count), spec, { width, height }); const cell = seen.at(-1); cleanup(); return cell; };
    expect(await last(1, row, 180, 94)).toMatchObject({ width: 180, height: 94, alone: true, badge: false });
    expect(await last(4, { ...row, alone: true }, 180, 50)).toMatchObject({ width: 180, height: 50, alone: true, badge: true });
    // "+N" beside it takes its place from the cell.
    expect(await last(4, row, 180, 50)).toMatchObject({ width: 126, alone: true, badge: false });
    expect(await last(2, row, 180, 94)).toMatchObject({ width: 180, column: 180, height: 44, alone: false, badge: false });
    // The last of three in two columns widens over the empty place.
    expect(await last(3, row, 306, 94)).toMatchObject({ width: 306, column: 150, height: 44 });
  });

  it("asks a widget whose entries stand differently on small and large cards, and tells list and entries what it chose", async () => {
    const asked: unknown[] = [], looks: (string | undefined)[] = [];
    const own = entries(3).map((entry): FitEntry => ({ ...entry, content: (cell) => { looks.push(cell.look); return entry.content(cell); } }));
    const spec: FitSpecOf = (room, scale, title) => { asked.push([room.width, room.height, scale, title]); return { ...row, look: room.width < 200 ? "small" : "large" }; };
    const list = () => card().querySelector<HTMLElement>(".fit-box")!;
    await showOwn(own, spec, { width: 180, height: 94 });
    expect(asked.at(-1)).toEqual([180, 94, 1, false]);
    expect([list().dataset.look, looks.at(-1)]).toEqual(["small", "small"]);
    cleanup();
    await showOwn(own, spec, { width: 320, height: 94 });
    expect([list().dataset.look, looks.at(-1)]).toEqual(["large", "large"]);
  });

  it("writes in no smaller letters than the widget says, on the list and for its arrangement", async () => {
    const read = CSSStyleDeclaration.prototype.getPropertyValue;
    vi.spyOn(CSSStyleDeclaration.prototype, "getPropertyValue").mockImplementation(function (this: CSSStyleDeclaration, name: string) { return name === "--card-text" ? "0.8" : read.call(this, name); });
    const scales: number[] = [], spec: FitSpecOf = (_, scale) => { scales.push(scale); return row; };
    const text = () => card().querySelector<HTMLElement>(".fit-list")!.getAttribute("style")?.match(/--card-text: ?([\d.]+)/)?.[1];
    await showOwn(entries(2), spec, { width: 180, height: 94 });
    expect([scales.at(-1), text()]).toEqual([.8, undefined]);
    cleanup();
    await showOwn(entries(2), spec, { width: 180, height: 94, atLeast: 1 });
    expect([scales.at(-1), text()]).toEqual([1, "1"]);
  });

  it("leaves the entries of a card hardly higher than a finger two lines beside the status line, whatever the text size", async () => {
    const read = CSSStyleDeclaration.prototype.getPropertyValue;
    vi.spyOn(CSSStyleDeclaration.prototype, "getPropertyValue").mockImplementation(function (this: CSSStyleDeclaration, name: string) { return name === "--card-text" ? "1.08" : read.call(this, name); });
    const rooms: [number, number][] = [], spec: FitSpecOf = ({ height }, scale) => { rooms.push([height, scale]); return row; }, status: DirectStatus = { warn: true, lines: ["Demo-Funk: antwortet gerade nicht"] };
    const line = () => card().querySelector<HTMLElement>(".fit-status")!.style.height;
    // 44 px: the room in a turned phone's card of two rows.
    await showOwn(entries(1), spec, { width: 360, height: 44, status });
    expect([rooms.at(-1), line()]).toEqual([[29, 1], "15px"]);
    expect(card().querySelector(".fit-list")!.getAttribute("style")).toMatch(/--card-text: ?1;/);
    cleanup();
    await showOwn(entries(1), spec, { width: 360, height: 60, status });
    expect([rooms.at(-1), line()]).toEqual([[60 - 18 * 1.08, 1.08], ""]);
    cleanup();
    await showOwn(entries(1), spec, { width: 360, height: 44 });
    expect(rooms.at(-1)).toEqual([44, 1.08]);
  });

  it("ends the status line with \"+N\" of the only entry, whose last line it would cover; a widget may keep it in the first one", async () => {
    const status: DirectStatus = { warn: true, lines: ["Demo-Funk: antwortet gerade nicht"] };
    const badges = () => [...card().querySelectorAll<HTMLElement>(".fit-badge")].map((badge) => [badge.parentElement!.className.split(" ")[0], badge.textContent]);
    await showOwn(entries(4), row, { width: 80, height: 60, status });
    expect(badges()).toEqual([["fit-status", "+3"]]);
    // The card stays the button that says so.
    expect(names()).toEqual(["Eintrag 2. 3 weitere anzeigen"]);
    cleanup();
    await showOwn(entries(4), { ...row, top: true }, { width: 80, height: 60, status });
    expect(badges()).toEqual([["fit-cell", "+3"]]);
    cleanup();
    await showOwn(entries(4), row, { width: 80, height: 60 });
    expect(badges()).toEqual([["fit-cell", "+3"]]);
  });

  it("gives up a last line that says so, where the main text is whole only without it", async () => {
    let room = 2;
    /** The main text has `room` lines of 18 px above the last line, one more without it. */
    const high = (el: HTMLElement) => (el.tagName !== "STRONG" ? 90 : 18 * (room + +(el.parentElement!.querySelector<HTMLElement>(".fit-meta")!.style.display === "none")));
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ lineHeight: "18px", fontSize: "14px", paddingLeft: "0px", paddingRight: "0px", paddingTop: "0px", paddingBottom: "0px", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(180);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return high(this); });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return 18 * Number(this.dataset.lines ?? 1); });
    /** Whether the last line still shows under a main text of `lines` lines, and whether that is whole (else its tooltip says it). */
    const shown = async (lines: number, gives: boolean, more = 0) => {
      await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><FitList kind="test" spec={{ ...row, alone: true }} title="Liste" entries={Array.from({ length: 1 + more }, (_, i) => ({ key: `${i}`, label: "a",
        content: () => <span className="fit-text"><strong data-text="" data-lines={lines}>Ein Text</strong><span className="fit-meta" data-gives={gives ? "" : undefined}><span>vor 5 Min.</span></span></span> }))} /></div></div></div>);
      const found = [card().querySelector<HTMLElement>(".fit-meta")!.style.display !== "none", !card().querySelector("strong")!.title];
      if (more) found.push(card().querySelector<HTMLElement>(".fit-badge")!.style.display !== "none");
      cleanup();
      return found;
    };
    expect(await shown(2, true)).toEqual([true, true]);
    expect(await shown(3, true)).toEqual([false, true]);
    expect(await shown(3, false)).toEqual([true, false]);
    // "+N" stands at its end and goes with it.
    expect(await shown(2, true, 3)).toEqual([true, true, true]);
    expect(await shown(3, true, 3)).toEqual([false, true, false]);
    // Too long either way: a short text takes the line, one of three lines and more leaves it its place.
    expect(await shown(5, true)).toEqual([false, false]);
    room = 3;
    expect(await shown(5, true)).toEqual([true, false]);
  });

  it("shows more of a cut text in smaller letters on the smallest cards only, and no smaller than it takes", async () => {
    /** How many of the main text's six lines a size of letters shows. */
    let lines: (grow: number) => number = () => 6;
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ lineHeight: "18px", fontSize: "14px", paddingLeft: "0px", paddingRight: "0px", paddingTop: "0px", paddingBottom: "0px", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(140);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.tagName === "STRONG" ? 18 * lines(Number(this.closest<HTMLElement>(".fit-box")!.style.getPropertyValue("--grow"))) : 50; });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(18 * 6);
    const letters = async (title: number, shown: typeof lines) => {
      lines = shown;
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(title);
      await render(<div className="app"><div className="grid-stack-item-content"><header className="widget-title-bar" /><div className="widget-body"><FitList kind="test" spec={row} title="Liste" entries={[{ key: "a", label: "a", content: () => <strong data-text="">Ein langer Text</strong> }]} /></div></div></div>);
      const { style } = card().querySelector<HTMLElement>(".fit-box")!, found = [style.getPropertyValue("--grow"), style.getPropertyValue("--least")];
      cleanup();
      return found;
    };
    expect(await letters(0, (grow) => (grow < .9 ? 4 : 2))).toEqual(["0.8", "12px"]);
    // One step does as well; a little more of it is not worth smaller letters.
    expect(await letters(0, (grow) => (grow < .9 ? 4 : grow < 1 ? 4 : 2))).toEqual(["0.93", ""]);
    expect(await letters(0, (grow) => (grow < .9 ? 5 : 4))).toEqual(["1", ""]);
    // A card with its title line has the size its letters are made for.
    expect(await letters(33, (grow) => (grow < .9 ? 4 : 2))).toEqual(["1", ""]);
  });

  it("chooses the letters of the smallest cards with the room of a last line that gives way", async () => {
    /** How many of its three lines the main text shows: above the last line, and without it. */
    let lines: (grow: number, alone: boolean) => number = () => 3;
    const grow = (el: HTMLElement) => Number(el.closest<HTMLElement>(".fit-box")!.style.getPropertyValue("--grow")), last = () => card().querySelector<HTMLElement>(".fit-meta")!.style.display !== "none";
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ lineHeight: "18px", fontSize: "14px", paddingLeft: "0px", paddingRight: "0px", paddingTop: "0px", paddingBottom: "0px", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(220);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.tagName === "STRONG" ? 18 * lines(grow(this), !last()) : 50; });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(18 * 3);
    /** The letters, whether the last line still shows, and whether the main text is whole (else its tooltip says it). */
    const drawn = async (shown: typeof lines) => {
      lines = shown;
      await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><FitList kind="test" spec={row} title="Liste" entries={[{ key: "a", label: "a",
        content: () => <span className="fit-text"><strong data-text="">Ein Text</strong><span className="fit-meta" data-gives=""><span>vor 5 Min.</span></span></span> }]} /></div></div></div>);
      const text = card().querySelector("strong")!, found = [grow(text), last(), !text.title];
      cleanup();
      return found;
    };
    // Cut at the normal size even without the last line, whole in slightly smaller letters once that is gone.
    expect(await drawn((size, alone) => (alone && size < 1 ? 3 : 2))).toEqual([.93, false, true]);
    // Whole at the normal size without it: no smaller letters. Whole in smaller ones above it: both stay.
    expect(await drawn((_, alone) => (alone ? 3 : 2))).toEqual([1, false, true]);
    expect(await drawn((size) => (size < .9 ? 3 : 2))).toEqual([.8, true, true]);
  });

  it("keeps entries without a surface apart: of two that fill their rows one ends a line earlier, first the one that is cut anyway", async () => {
    let high = 56, room = 0;
    const grow = (el: Element) => Number(el.closest<HTMLElement>(".fit-box")?.style.getPropertyValue("--grow")) || 1;
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => ({ lineHeight: `${18 * grow(el)}px`, fontSize: `${14 * grow(el)}px`, paddingLeft: "0px", paddingRight: "0px", paddingTop: "0px", paddingBottom: "0px", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(140);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.tagName === "STRONG" ? high : room; });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return 18 * grow(this) * Number(this.textContent); });
    /** Whether the letters grow, and which of three entries, one below the other, that need so many lines are whole (else a tooltip says the text). */
    const whole = async (needs: number[], gap = 0) => {
      room = 3 * high + 2 * gap;
      await render(<div className="app"><div className="grid-stack-item-content"><div className="widget-body"><FitList kind="test" spec={{ ...row, height: () => 54, gap }} title="Liste"
        entries={needs.map((need, i) => ({ key: `${i}`, label: `${i}`, content: () => <strong data-text="">{need}</strong> }))} /></div></div></div>);
      const found = [grow(card().querySelector(".fit-list")!) > 1, ...[...card().querySelectorAll("strong")].map((el) => !el.title)];
      cleanup();
      return found;
    };
    expect(await whole([3, 3, 3])).toEqual([false, true, false, true]);
    expect(await whole([3, 4, 3])).toEqual([false, true, false, true]);
    expect(await whole([4, 3, 3])).toEqual([false, false, true, false]);
    // Room enough beside a shorter one, and with surfaces, whose margins keep them apart: all whole, letters as large as the rows allow.
    expect(await whole([3, 2, 3])).toEqual([true, true, true, true]);
    expect(await whole([3, 3, 3], 6)).toEqual([true, true, true, true]);
    // Letters do not grow into each other.
    high = 60;
    expect(await whole([3, 3, 3])).toEqual([false, true, true, true]);
    expect(await whole([2, 2, 2])).toEqual([true, true, true, true]);
  });

  it("takes a word for too long as soon as the browser cuts it, by a fraction of a pixel", async () => {
    let word = 60;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 60, height: 40 } as DOMRect);
    vi.spyOn(Range.prototype, "getClientRects").mockImplementation(function (this: Range) { return [{ top: 0, right: word * Number((this.startContainer as HTMLElement).closest<HTMLElement>(".fit-box")!.style.getPropertyValue("--grow")) }] as unknown as DOMRectList; });
    const grow = async () => { await show(2, { width: 60, height: 94 }); const found = card().querySelector<HTMLElement>(".fit-box")!.style.getPropertyValue("--grow"); cleanup(); return found; };
    expect(await grow()).toBe("1");
    word = 60.3;
    expect(await grow()).toBe("0.93");
    // A longer one: as large as it leaves the letters, down to 12 px.
    word = 68.6;
    expect(await grow()).toBe("0.87");
    word = 74;
    expect(await grow()).toBe("0.81");
    word = 90;
    expect(await grow()).toBe("1");
  });

  it("writes the only entry as small as letters may be where no size holds its longest word, several ones at their size", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 60, height: 40 } as DOMRect);
    vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([{ top: 0, right: 120 }] as unknown as DOMRectList);
    const letters = () => { const { style } = card().querySelector<HTMLElement>(".fit-box")!; return [style.getPropertyValue("--grow"), style.getPropertyValue("--least")]; };
    await show(1, { width: 60, height: 44 });
    expect(letters()).toEqual(["0.8", "12px"]);
    cleanup();
    await show(2, { width: 60, height: 94 });
    expect(letters()).toEqual(["1", ""]);
  });

  it("says a shorter status where the whole one has no room, and all of it in the sheet", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ measureText: (text: string) => ({ width: text.length * 6 }) } as unknown as CanvasRenderingContext2D);
    const status: DirectStatus = { warn: true, lines: ["Beispiel-Zeitung: antwortet gerade nicht", "Demo-Funk: antwortet gerade nicht"], short: ["2 Quellen antworten nicht", "2 fehlen"] };
    const line = () => card().querySelector(".fit-status")!;
    await showOwn(entries(2), row, { width: 600, height: 120, status });
    expect(line().textContent).toBe(status.lines.join(" · "));
    cleanup();
    await showOwn(entries(2), row, { width: 180, height: 120, status });
    expect(line().textContent).toBe("2 Quellen antworten nicht");
    expect(line().getAttribute("title")).toBe(status.lines.join(" · "));
    cleanup();
    await showOwn(entries(2), row, { width: 90, height: 120, status });
    expect(line().textContent).toBe("2 fehlen");
    await click(getByRole("button", "Eintrag 1"));
    expect([...getByRole("dialog", "0").querySelectorAll(".direct-status-full li")].map((li) => li.textContent)).toEqual(status.lines);
    // A mere note concerns the list: one entry's sheet does not repeat it.
    cleanup();
    await showOwn(entries(2), row, { width: 600, height: 120, status: { warn: false, lines: ["Stand 12:00"] } });
    expect(line().textContent).toBe("Stand 12:00");
    await click(getByRole("button", "Eintrag 1"));
    expect(getByRole("dialog", "0").querySelector(".direct-status-full")).toBeNull();
  });

  it("makes the only entry of a small card open the sheet with all of them", async () => {
    await show(4, { width: 80, height: 50 });
    expect(names()).toEqual(["Eintrag 2. 3 weitere anzeigen"]);
    await click(getByRole("button", "Eintrag 2. 3 weitere anzeigen"));
    expect(getByRole("dialog", "Liste")).not.toBeNull();
  });

  it("closes the sheet of all entries when the widget's own tap says it is done, and only then", async () => {
    const pick = vi.fn(async (key: string) => key === "3"), sheet = () => getByRole("dialog", "Liste");
    await show(4, { pick });
    await click(getByRole("button", "2 weitere anzeigen"));
    await click(getByRole("button", "Eintrag 3", sheet()));
    expect(names(sheet())).toContain("Eintrag 3");
    await click(getByRole("button", "Eintrag 4", sheet()));
    expect(queryByRole("dialog")).toBeNull();
    expect(pick.mock.calls).toEqual([["2"], ["3"]]);
    // A tap that says nothing leaves it open.
    cleanup();
    await show(4, { pick: () => undefined });
    await click(getByRole("button", "2 weitere anzeigen"));
    await click(getByRole("button", "Eintrag 4", sheet()));
    expect(names(sheet())).toContain("Eintrag 4");
  });

  /** What a stylesheet declares for exactly this selector. */
  const declared = (file: string, selector: string) => Object.fromEntries(cssRules(readFileSync(join(__dirname, file), "utf8")).filter((rule) => rule.selector === selector && !rule.context.length)
    .flatMap((rule) => rule.declarations.map((d) => [d.prop, d.value])));

  it("draws the focus ring over an entry's picture, and around the card of the only entry, not over its words", () => {
    expect(declared("fitList.css", ".fit-cell")).toMatchObject({ position: "relative" });
    expect(declared("fitList.css", ".fit-cell:focus-visible::after")).toMatchObject({ position: "absolute", inset: "0", "z-index": "1", "border-radius": "var(--ring, inherit)", "pointer-events": "none" });
    expect(declared("fitList.css", ".fit-list[data-single] .fit-cell")).toMatchObject({ position: "static", "--ring": "calc(var(--card-radius) - 1px)" });
    expect(declared("fitList.css", ":root[data-ultra] .app .fit-list[data-single] .fit-cell:focus-visible")).toEqual({ "--focus-ring": "transparent" });
    // (The calendar's only further appointment is a row of its own below the next one.)
    expect(declared("../calendarDirect.css", ".agenda-rest .fit-list[data-single] .fit-cell")).toMatchObject({ position: "relative", "--ring": "12px", "border-radius": "12px" });
  });

  it("keeps all of the only entry's card and of the title line a button while it is pressed, and each its own", () => {
    // A button that shrinks or changes its brightness when pressed frames its own ::before: the finger would let go beside it.
    const pressed = ".app :is(.fit-list[data-single] .fit-cell,.widget-title-bar > .fit-all):is(button):not(:disabled):active";
    expect(declared("fitList.css", pressed)).toEqual({ scale: "none", filter: "none" });
    expect(declared("fitList.css", `${pressed}::before`)).toHaveProperty("background");
    // The entry's button ends below a title line that opens all entries.
    expect(declared("fitList.css", ".widget-title-bar:has( > button.fit-all) + .widget-body:has([data-single])")).toEqual({ position: "relative" });
  });

  it("tells an entry whether it is the only one on the card or a row of the sheet", async () => {
    const told = (count: number) => entries(count).map((entry): FitEntry => ({ ...entry, content: ({ alone, sheet }: FitCell) => <strong>{sheet ? "row" : alone ? "alone" : "cell"}</strong> }));
    const texts = (scope: HTMLElement) => [...scope.querySelectorAll("strong")].map((el) => el.textContent);
    await show(1, { list: told(1) });
    expect(texts(card())).toEqual(["alone"]);
    cleanup();
    await show(4, { width: 80, height: 50, list: told(4) });
    expect(texts(card())).toEqual(["alone"]);
    cleanup();
    await show(4, { list: told(4) });
    expect(texts(card())).toEqual(["cell", "cell"]);
    await click(getByRole("button", "2 weitere anzeigen"));
    expect(texts(getByRole("dialog", "Liste"))).toEqual(["row", "row", "row", "row"]);
  });
});
