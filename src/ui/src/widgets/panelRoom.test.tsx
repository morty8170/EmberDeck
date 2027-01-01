import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allByRole, cleanup, nameOf, render } from "../test/dom";
import { asRole } from "../test/roles";
import { fitColumns, fitEntries, fitTabs, useFitEntries } from "./panelRoom";
import { PanelTabs } from "./PanelTabs";

afterEach(() => { cleanup(); document.body.replaceChildren(); vi.restoreAllMocks(); asRole("panel"); });
const rect = (top: number, bottom: number) => ({ top, bottom, height: bottom - top, left: 0, right: 100, width: 100 }) as DOMRect;
const across = (box: HTMLElement) => Number(box.style.getPropertyValue("--across")) || 1;

/** A box `room` px high whose text has lines of 20 px, `space` px apart. Nothing is laid out in a test: every size is told. */
function text(room: number, lines: number, space = 2, width = 300, scrolled = 0) {
  const box = document.createElement("div");
  box.innerHTML = "<p>words</p>";
  document.body.append(box);
  const all = Array.from({ length: lines }, (_, i) => rect(i * (20 + space) - scrolled, i * (20 + space) + 20 - scrolled));
  Object.defineProperties(box, { clientWidth: { value: width }, clientHeight: { value: room }, offsetHeight: { value: room }, scrollTop: { value: scrolled }, scrollHeight: { get: () => Math.ceil(all.length / across(box)) * (20 + space) - space } });
  vi.spyOn(box, "getBoundingClientRect").mockReturnValue(rect(0, room));
  vi.spyOn(Range.prototype, "getClientRects").mockReturnValue(all as unknown as DOMRectList);
  fitColumns(box, 140);
  return box.style;
}

describe("a text longer than its card on the PC", () => {
  it("runs in the fewest columns that show it all, none narrower than asked", () => {
    expect(text(100, 4).getPropertyValue("--across")).toBe("1");
    expect(text(100, 8).getPropertyValue("--across")).toBe("2");
    expect(text(100, 8, 2, 279).getPropertyValue("--across")).toBe("1");
    expect(text(100, 24, 2, 900).getPropertyValue("--across")).toBe("6");
  });

  it("stays in one column where it scrolls anyway", () => {
    expect(text(100, 30, 2, 900).getPropertyValue("--across")).toBe("1");
  });

  it("ends between two lines where it scrolls, never in the middle of one", () => {
    // Lines at 0, 22, 44, 66 …: 56 px would show the upper part of the third, 43 px end just below the second.
    expect(text(56, 9, 2, 100).marginBottom).toBe("12px");
    expect(text(43, 9, 2, 100).marginBottom).toBe("0px");
    // The same where it is read on: the height of the text never follows the scrolling.
    expect(text(56, 9, 2, 100, 37).marginBottom).toBe("12px");
    // Whole anyway: nothing scrolls. No room for a single line: better a part of it than nothing.
    expect(text(100, 4).marginBottom).toBe("");
    expect(text(15, 9, 2, 100).marginBottom).toBe("0px");
  });
});

describe("a list longer than its card on the PC", () => {
  /** `count` entries in rows as high as their highest entry; `high` tells the height of one, by the number of columns. */
  function list(room: number, width: number, count: number, high: (columns: number) => number, scrolled = 0) {
    const box = document.createElement("div");
    const place = (i: number) => { const columns = across(box), row = Math.floor(i / columns), height = high(columns); return rect(row * height - scrolled, (row + 1) * height - scrolled); };
    for (let i = 0; i < count; i++) box.appendChild(document.createElement("button")).getBoundingClientRect = () => place(i);
    Object.defineProperties(box, { clientWidth: { value: width }, clientHeight: { value: room }, offsetHeight: { value: room }, scrollTop: { value: scrolled }, scrollHeight: { get: () => place(count - 1).bottom + scrolled } });
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue(rect(0, room));
    fitEntries(box, 300);
    return { columns: across(box), below: box.style.marginBottom };
  }

  it("ends below a whole entry", () => {
    expect(list(150, 280, 9, () => 44)).toEqual({ columns: 1, below: "18px" });
    expect(list(150, 280, 9, () => 44, 60)).toEqual({ columns: 1, below: "18px" });
    expect(list(150, 280, 3, () => 44)).toEqual({ columns: 1, below: "" });
  });

  it("stands in the columns that show most of its entries, not in the narrowest", () => {
    // In four columns every name would take two lines, and only one row had room.
    expect(list(92, 1468, 12, (columns) => columns > 3 ? 60 : 44)).toEqual({ columns: 3, below: "4px" });
    expect(list(300, 1468, 6, () => 44)).toEqual({ columns: 1, below: "" });
    expect(list(300, 1468, 12, () => 44)).toEqual({ columns: 2, below: "" });
  });

  it("stays where it was scrolled to", () => {
    // 9 entries of 44 px in 150 px: 18 px stay free below the third, so there are 264 px to scroll, and 18 fewer while it is
    // measured without them.
    const box = document.createElement("div"), high = () => box.style.marginBottom ? 132 : 150;
    let at = 264;
    const now = () => (at = Math.min(at, 9 * 44 - high()));
    for (let i = 0; i < 9; i++) box.appendChild(document.createElement("button")).getBoundingClientRect = () => rect(i * 44 - now(), (i + 1) * 44 - now());
    Object.defineProperties(box, { clientWidth: { value: 280 }, clientHeight: { get: high }, offsetHeight: { get: high }, scrollHeight: { value: 9 * 44 }, scrollTop: { get: now, set: (to: number) => { at = to; } } });
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => rect(0, high()));
    box.style.marginBottom = "18px";
    fitEntries(box);
    expect([box.style.marginBottom, box.scrollTop]).toEqual(["18px", 264]);
  });

  it("fits again when entries come or go; the list of a phone or tablet stays as it is", async () => {
    // Every entry is 44 px high, the list has 150 px.
    const place = (el: Element) => el.tagName === "LI" ? [...el.parentElement!.children].indexOf(el) * 44 : 0;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) { return this.tagName === "LI" ? rect(place(this), place(this) + 44) : rect(0, 150); });
    for (const side of ["clientHeight", "offsetHeight"] as const) vi.spyOn(HTMLElement.prototype, side, "get").mockReturnValue(150);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return this.children.length * 44; });
    const List = ({ names }: { names: string }) => <ul ref={useFitEntries<HTMLUListElement>()}>{[...names].map((name) => <li key={name}>{name}</li>)}</ul>;
    const below = async (names: string) => { await render(<List names={names} />); await act(async () => { await Promise.resolve(); }); return document.querySelector("ul")!.style.marginBottom; };
    expect(await below("abc")).toBe("");
    expect(await below("abcdef")).toBe("18px");
    expect(await below("ab")).toBe("");
    cleanup();
    asRole("remote");
    expect(await below("abcdef")).toBe("");
  });
});

describe("a row of tabs on the PC", () => {
  /** Tabs of 100 px and a button of 44 px behind them, 6 px apart, in a row `width` px wide. */
  function tabs(names: string[], open: number, width: number, add = false) {
    const row = document.createElement("div");
    row.innerHTML = names.map((name, i) => `<button role="tab" aria-selected="${i === open}">${name}</button>`).join("") + (add ? '<button class="notes-add"></button>' : "") + '<button class="tabs-more" hidden></button>';
    document.body.append(row);
    const shown = () => ([...row.children] as HTMLElement[]).filter((e) => !e.hidden);
    Object.defineProperties(row, { clientWidth: { value: width }, scrollWidth: { get: () => Math.max(width, shown().reduce((sum, e) => sum + (e.role === "tab" ? 106 : 50), -6)) } });
    fitTabs(row);
    const more = row.querySelector<HTMLElement>(".tabs-more")!;
    return { names: shown().filter((e) => e.role === "tab").map((e) => e.textContent), more: more.hidden ? null : more, alone: row.hasAttribute("data-alone"), add: !!row.querySelector(".notes-add:not([hidden])") };
  }

  it("shows whole names only, always the open one, and counts the others", () => {
    expect(tabs(["A", "B", "C"], 0, 312)).toMatchObject({ names: ["A", "B", "C"], more: null });
    const five = tabs(["A", "B", "C", "D", "E"], 4, 380);
    expect(five.names).toEqual(["A", "B", "E"]);
    expect(five.more?.dataset.more).toBe("2");
    expect(five.more?.getAttribute("aria-label")).toBe("Alle zeigen");
  });

  it("switches to the only other list where the row has room for one name", () => {
    const two = tabs(["Heute", "Einkaufsliste"], 0, 113);
    expect(two).toMatchObject({ names: ["Heute"], alone: true });
    expect(two.more?.getAttribute("aria-label")).toBe("Einkaufsliste");
    expect(two.more?.hasAttribute("data-swaps")).toBe(true);
  });

  it("moves adding one more behind the same button", () => {
    expect(tabs(["A", "B"], 0, 260, true)).toMatchObject({ names: ["A", "B"], more: null, add: true });
    const less = tabs(["A", "B"], 0, 200, true);
    expect(less).toMatchObject({ names: ["A"], add: false });
    expect(less.more?.hasAttribute("data-swaps")).toBe(false);
  });

  it("brings back the last name and adding one after the open one was deleted", async () => {
    // The sizes of above in a row for one name and one button.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(160);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) { return ([...this.children] as HTMLElement[]).filter((e) => !e.hidden).reduce((sum, e) => sum + (e.role === "tab" ? 106 : 50), -6); });
    const show = async (names: string[]) => {
      await render(<PanelTabs label="Notizen" onAll={() => undefined} entries={names.map((name) => ({ id: name, name }))} active={names.at(-1)!} onPick={() => undefined} add={{ label: "Neue Notiz", onAdd: () => undefined }} />);
      return allByRole("tablist")[0];
    };
    const shown = (row: HTMLElement) => ([...row.children] as HTMLElement[]).filter((e) => !e.hidden).map(nameOf);
    expect(shown(await show(["Einkauf", "Urlaub"]))).toEqual(["Urlaub", "Alle zeigen"]);
    const row = await show(["Einkauf"]);
    expect(shown(row)).toEqual(["Einkauf", "Neue Notiz"]);
    expect(row.hasAttribute("data-alone")).toBe(false);
  });
});
