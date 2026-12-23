// The phone page on the stage as the panel sees it (stageFrame.ts): where its raster and its cards lie, how they make room
// while something is in the hand, and that nothing of it is left on the page afterwards. The page is one the grid would
// write: 6 × 12 cells of 60 × 70 px on a screen of 384 × 900, drawn at half its size.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newWidget } from "../../profile";
import type { Page } from "../../types";
import type { Box } from "../layout/types";
import { GLIDE_MS, watchStage, type StageFrame } from "./stageFrame";

const box = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });
const first = [box("a", 0, 0, 6, 4), box("b", 0, 4, 3, 3), box("c", 3, 4, 1, 1)];
/** The grid leaves out a place at the start and a length of one cell. */
const attributes = ({ id, x, y, w, h }: Box) => [["gs-id", id], ...x ? [["gs-x", x]] : [], ...y ? [["gs-y", y]] : [], ...w > 1 ? [["gs-w", w]] : [], ...h > 1 ? [["gs-h", h]] : []].map(([name, value]) => `${name}="${value}"`).join(" ");
const pageOf = (boxes: readonly Box[]): Page => ({ id: "p", name: "Start", widgets: boxes.map(({ id, ...place }) => ({ ...newWidget("clock"), id, x: 0, y: 0, w: 4, h: 3, portrait: place })) });

let doc: Document, grid: HTMLElement, stage: HTMLElement, frame: HTMLIFrameElement, watched: StageFrame;
const changed = vi.fn();
/** Where the stage and the frame lie in the window. */
let places: { stage: DOMRect; frame: DOMRect };
const card = (id: string) => doc.querySelector<HTMLElement>(`[gs-id="${id}"]`)!;
const marks = () => Object.fromEntries([...doc.querySelectorAll<HTMLElement>("[gs-id]")].map((item) => [item.getAttribute("gs-id"), item.dataset.hand]));
const shift = (id: string) => ["x", "y", "w", "h"].map((name) => card(id).style.getPropertyValue(`--hand-${name}`));
const write = (boxes: readonly Box[]) => { grid.innerHTML = boxes.map((one) => `<div class="grid-stack-item" ${attributes(one)}><div class="grid-stack-item-content" data-of="${one.id}"></div></div>`).join(""); };
/** The grid moves a card. */
const put = ({ id, x, y, w, h }: Box) => { for (const [name, value] of Object.entries({ x, y, w, h })) card(id).setAttribute(`gs-${name}`, String(value)); };
/** What the page's observers heard arrives. */
const heard = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  changed.mockClear();
  doc = document.implementation.createHTMLDocument("");
  doc.body.innerHTML = '<div class="app"><div class="grid-stack" data-raster="6x12" data-orientation="portrait"></div></div>';
  grid = doc.querySelector<HTMLElement>(".grid-stack")!;
  write(first);
  for (const [name, value] of Object.entries({ offsetLeft: 12, offsetTop: 40, offsetParent: null, clientWidth: 360, clientHeight: 840, offsetWidth: 360 })) Object.defineProperty(grid, name, { configurable: true, value });
  grid.getBoundingClientRect = () => new DOMRect(12, 40, 360, 840);
  places = { stage: new DOMRect(440, 80, 640, 572), frame: new DOMRect(700, 100, 192, 450) };
  stage = document.createElement("section");
  Object.defineProperty(stage, "offsetWidth", { value: 640 });
  stage.getBoundingClientRect = () => places.stage;
  frame = { contentDocument: doc, contentWindow: window, offsetWidth: 384, getBoundingClientRect: () => places.frame, closest: () => null } as unknown as HTMLIFrameElement;
  watched = watchStage(stage, frame, changed)!;
});
afterEach(() => { watched.dispose(); vi.useRealTimers(); });

describe("where the page lies", () => {
  const seen = { x: 266, y: 40, screen: { x: 260, y: 20, width: 192, height: 450 }, scale: .5, cols: 6, rows: 12, cell: { w: 30, h: 35 }, gap: 6, radius: 11 };

  it("is told in px of the window, from the corner of the stage", () => {
    expect(watched.geometry()).toEqual(seen);
  });

  it("is the same while the window itself is still growing onto the screen", () => {
    places = { stage: new DOMRect(600, 200, 320, 286), frame: new DOMRect(730, 210, 96, 225) };
    expect(watched.geometry()).toEqual(seen);
  });

  it("is unknown without a page or a size", () => {
    Object.defineProperty(grid, "clientWidth", { configurable: true, value: 0 });
    expect(watched.geometry()).toBeNull();
    grid.remove();
    expect(watched.geometry()).toBeNull();
  });

  it("the page counts as drawn once its raster, its side and its cards are there", async () => {
    expect([watched.shows(pageOf(first), "portrait"), watched.shows(pageOf(first), "landscape"), watched.shows(undefined, "portrait")]).toEqual([true, false, false]);
    // Another page's cards; none yet; an empty page.
    expect(watched.shows(pageOf([box("z", 0, 0, 2, 2)]), "portrait")).toBe(false);
    write([]);
    await heard();
    expect([watched.shows(pageOf(first), "portrait"), watched.shows(pageOf([]), "portrait")]).toEqual([false, true]);
  });

  it("is told anew when the cards, their places or the page are other ones, and for nothing else", async () => {
    changed.mockClear();
    card("a").querySelector(".grid-stack-item-content")!.append("17:30");
    await heard();
    expect(changed).not.toHaveBeenCalled();
    put(box("b", 3, 8, 3, 3));
    await heard();
    expect(changed).toHaveBeenCalledTimes(1);
    grid.dataset.orientation = "landscape";
    await heard();
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("gives the drawn card of a widget", () => {
    expect([watched.card("b")?.dataset.of, watched.card("z")]).toEqual(["b", null]);
  });
});

describe("while something is in the hand", () => {
  it("the others glide to their planned places, the one in the hand is out of sight, and the cells show", () => {
    watched.draft({ out: "a", places: new Map([["b", { x: 3, y: 8, w: 2, h: 3 }]]) });
    expect(marks()).toEqual({ a: "out", b: "", c: "" });
    expect(shift("b")).toEqual(["180px", "280px", "calc(2 * var(--gs-column-width))", "calc(3 * var(--gs-cell-height))"]);
    expect(shift("c").slice(0, 2)).toEqual(["0px", "0px"]);
    expect([grid.hasAttribute("data-hand-cells"), grid.style.getPropertyValue("--hand-cell-w"), grid.style.getPropertyValue("--hand-cell-h")]).toEqual([true, "60px", "70px"]);
    watched.draft({ pulled: "b" });
    expect(marks()).toEqual({ a: "", b: "pulled", c: "" });
    watched.draft({ out: null, empty: true });
    expect(marks()).toEqual({ a: "away", b: "away", c: "away" });
  });

  it("the page is as it was once it is over: no mark, no shift, no cells", () => {
    const before = card("b").outerHTML;
    watched.draft({ out: "a", places: new Map([["b", { x: 3, y: 8, w: 3, h: 3 }]]) });
    watched.draft(null);
    expect(marks()).toEqual({ a: undefined, b: undefined, c: undefined });
    expect(card("b").outerHTML.replace(' style=""', "")).toBe(before);
    expect(grid.hasAttribute("data-hand-cells")).toBe(false);
  });

  it("keeps the planned places until the page itself shows what was written", async () => {
    const after = [box("a", 0, 3, 6, 4), box("b", 0, 0, 3, 3), box("c", 3, 0, 1, 1)], done = vi.fn();
    watched.draft({ out: "a", places: new Map(after.map(({ id, ...place }) => [id, place])) });
    void watched.settle(after, "a").then(done);
    put(after[0]);
    await heard();
    // Only one of them is there: the others would jump back.
    expect([done.mock.calls.length, marks().b]).toEqual([0, ""]);
    put(after[1]); put(after[2]);
    await heard();
    expect([done.mock.calls.length, marks()]).toEqual([1, { a: "out", b: "", c: "" }]);
    expect(shift("b").slice(0, 2)).toEqual(["0px", "0px"]);
  });

  it("never waits for good: a page that shows something else ends the plan by itself", async () => {
    const done = vi.fn();
    void watched.settle([box("a", 0, 6, 6, 4)]).then(done);
    await vi.advanceTimersByTimeAsync(800);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect([done.mock.calls.length, marks().a]).toEqual([1, undefined]);
  });
});

describe("a change without a hand", () => {
  it("lets the cards glide to their new places, and leaves nothing behind", async () => {
    put(box("b", 3, 8, 3, 3));
    await heard();
    expect([marks(), shift("b").slice(0, 2)]).toEqual([{ a: undefined, b: "", c: undefined }, ["0px", "0px"]]);
    await vi.advanceTimersByTimeAsync(GLIDE_MS + 60);
    expect(marks().b).toBeUndefined();
  });

  it("another page is simply there", async () => {
    write([box("x", 0, 0, 3, 3), box("b", 3, 0, 3, 3)]);
    grid.replaceWith(grid = Object.assign(grid.cloneNode(true) as HTMLElement));
    await heard();
    expect(marks()).toEqual({ x: undefined, b: undefined });
  });
});

it("leaves the page as it found it", async () => {
  const sheets = doc.adoptedStyleSheets.length, done = vi.fn();
  watched.draft({ out: "a" });
  void watched.settle([box("a", 0, 6, 6, 4)], "a").then(done);
  watched.dispose();
  await heard();
  expect([doc.adoptedStyleSheets.length, done.mock.calls.length, marks()]).toEqual([sheets - 1, 1, { a: undefined, b: undefined, c: undefined }]);
  changed.mockClear();
  put(box("b", 3, 8, 3, 3));
  await heard();
  expect(changed).not.toHaveBeenCalled();
});
