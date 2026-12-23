// Arranging a device by hand and with the keys, as it is done in the window (happy-dom): the stage with its layer (Stage.tsx,
// StageOverlay.tsx), what lies in the hand (HandLayer.tsx) and the gestures (drag.ts), on the real profile. The phone page
// below is a stand-in with a raster of 40 px cells (the real one: stageFrame.test.tsx), and every part has the place it has in
// a window of 1280 × 720.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../../test/deskHost")).deskBridge }));
/** What the page below was asked to show. */
const asked = vi.hoisted(() => ({ page: -1, side: "" }));
vi.mock("../../preview/PreviewFrame", () => ({ PreviewFrame: ({ stage, orientation, onFrame }: { stage: number; orientation: string; onFrame(frame: unknown): void }) => {
  useEffect(() => { Object.assign(asked, { page: stage, side: orientation }); }, [stage, orientation]);
  useEffect(() => onFrame(document.createElement("div")), [onFrame]);
  return null;
} }));
vi.mock("./stageFrame", () => ({ watchStage: () => below }));
vi.mock("./Still", async (original) => ({ ...(await original<object>()), StillWidget: ({ kind }: { kind: string }) => <i data-picture={kind} /> }));

import { setLanguage } from "../../i18n";
import { cssRules } from "../../test/cssRules";
import { resetHost } from "../../test/deskHost";
import { allByRole, cleanup, click, getByRole, nameOf } from "../../test/dom";
import { kinds, layoutOf, now, open, own, ownPages, pc, phone, press, room, second, tell, texts, widget } from "../../test/studioDesk";
import type { Page } from "../../types";
import { boxesOf } from "../layout/follow";
import { boardOf } from "../layout/types";
import { HOLD_MS, REST_MS } from "./drag";
import { HandLayer } from "./HandLayer";
import { Stage } from "./Stage";
import type { Draft, StageFrame } from "./stageFrame";
import { gripAt } from "./StageOverlay";
import { useStudioRoomContext } from "./store";

interface Point { x: number; y: number }
const CELL = 40, board = () => boardOf(room.studio.set.pages[room.studio.page], room.studio.side);
/** What the page below was told last. */
let draft: Draft | null = null;
const below: StageFrame = {
  document: Object.defineProperty(document.implementation.createHTMLDocument(""), "defaultView", { value: window }),
  geometry: () => { const { cols, rows } = board(); return { x: 200, y: 20, cell: { w: CELL, h: CELL }, gap: 8, radius: 10, cols, rows, scale: .66, screen: { x: 190, y: 10, width: cols * CELL + 20, height: rows * CELL + 20 } }; },
  shows: () => true, draft: (next) => { draft = next; }, settle: async (_boxes, out) => { draft = out ? { out } : null; }, card: () => null, dispose: () => undefined,
};
/** The places of the window's parts; cards lie where the layer puts them. */
function placeOf(this: Element): DOMRect {
  const element = this as HTMLElement, over = element.closest(".st-over");
  if (element === over) return new DOMRect(640, 100, board().cols * CELL, board().rows * CELL);
  if (over) { const [x, y] = [...element.style.transform.matchAll(/-?[\d.]+(?=px)/g)].map(Number); return new DOMRect(640 + x, 100 + y, parseFloat(element.style.width), parseFloat(element.style.height)); }
  if (element.matches(".st-stage")) return new DOMRect(440, 80, 640, 572);
  if (element.matches(".st-left")) return new DOMRect(16, 78, 392, 572);
  if (element.matches(".tile")) return new DOMRect(40, 200, 100, 80);
  if (element.matches(".list")) return new DOMRect(1140, 80, 130, 560);
  if (element.dataset.dropPage) return new DOMRect(1150, 90 + 100 * Number(element.dataset.dropPage), 110, 90);
  return new DOMRect(0, 0, 1280, 720);
}
function Window() {
  const { studio } = useStudioRoomContext();
  return <div className="reduce-motion">
    <div className="st-left"><button type="button" className="tile" onPointerDown={(event) => studio.lift(event, { kind: "notes", preset: studio.preset }, event.currentTarget)}
      onClick={() => studio.add({ kind: "notes", preset: studio.preset })}>Notizen</button></div>
    <Stage />
    <ol className="list">{[...studio.set.pages, null].map((_, i) => <li key={i} data-drop-page={i} />)}</ol>
    <HandLayer />
  </div>;
}
/** A page without a free cell on either side. */
const fullPage = (): Page => ({ id: "own-2", name: "Voll", widgets: Array.from({ length: 18 }, (_, i) => widget(`full-${i}`, "timer", i % 6 * 2, Math.floor(i / 6) * 2, 2, 2, { x: i % 3 * 2, y: Math.floor(i / 3) * 2, w: 2, h: 2 })) });
const start = (pages = ownPages()) => open([phone({ layoutId: "dl-own" })], { from: pc([own({ pages })]), show: <Window /> });
/** With a second device that has pages of its own. */
const startTwo = () => open([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-second", connected: false })], { show: <Window />,
  from: pc([own(), own({ id: "dl-second", name: "Zweite", pages: [{ id: "two-1", name: "", widgets: [widget("two-news", "news", 0, 0)] }, { id: "two-2", name: "", widgets: [widget("two-mixer", "mixer", 0, 0)] }] })]) });

const card = (id: string) => document.querySelector<HTMLElement>(`[data-card="${id}"]`)!, tile = () => document.querySelector<HTMLElement>(".tile")!, entry = (page: number) => document.querySelector<HTMLElement>(`[data-drop-page="${page}"]`)!;
const middle = (element: Element): Point => { const { x, y, width, height } = element.getBoundingClientRect(); return { x: x + width / 2, y: y + height / 2 }; };
const fire = (type: string, { x, y }: Point, { on = window, touch = false }: { on?: EventTarget; touch?: boolean } = {}) => act(async () => {
  on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: touch ? "touch" : "mouse", clientX: x, clientY: y }));
});
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const over = async (to: Point, touch = false) => { await fire("pointermove", to, { touch }); await wait(100); };
const letGo = async (at: Point, touch = false) => { await fire("pointerup", at, { touch }); await wait(60); };
/** Takes something up at its middle and brings it there; it stays in the hand. */
async function take(element: Element, to: Point, touch = false) {
  const from = middle(element);
  await fire("pointerdown", from, { on: element, touch });
  if (touch) await wait(HOLD_MS); else await fire("pointermove", { x: from.x + 6, y: from.y });
  await over(to, touch);
}
/** So many cells from where a card lies. */
const cellsFrom = (element: Element, columns: number, rows: number): Point => { const { x, y } = middle(element); return { x: x + 6 + columns * CELL, y: y + rows * CELL }; };
const nowhere: Point = { x: 1100, y: 690 };
const places = (page = 0) => Object.fromEntries(boxesOf(room.studio.set.pages[page], room.studio.side).map(({ id, x, y, w, h }) => [id, [x, y, w, h]]));
const inHand = () => room.drag.hand()?.name ?? null;

beforeEach(() => { resetHost(); draft = null; vi.useFakeTimers(); vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(placeOf); });
afterEach(async () => { await letGo(nowhere); cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); setLanguage("de"); });

it("the stage shows the page and the side chosen beside it, in both halves; only „Gestalten“ takes a card", async () => {
  await start();
  const stage = () => [asked.page, asked.side, nameOf(document.querySelector(".st-stage")!), !!document.querySelector(".st-over")];
  expect(stage()).toEqual([0, "portrait", "Anordnung von „Testgerät“", true]);
  await now(() => room.setHalf("settings"));
  await now(() => { room.studio.showPage(1); room.studio.turn("landscape"); });
  expect(stage()).toEqual([1, "landscape", "Vorschau von „Testgerät“", false]);
  await now(() => room.setHalf("design"));
  expect(stage()).toEqual([1, "landscape", "Anordnung von „Testgerät“", true]);
});

describe("a card of the device", () => {
  const before = { "own-clock": [0, 0, 6, 4], "own-timer": [0, 4, 6, 4] }, swapped = { "own-clock": [0, 4, 6, 4], "own-timer": [0, 0, 6, 4] };

  it("goes to the nearest place on a full page, and without a word stays where it was when there is none", async () => {
    // A low card above a high one: these two can only change places.
    await start([{ id: "own-1", name: "Eigene", widgets: [widget("own-clock", "clock", 0, 0, 4, 6, { x: 0, y: 0, w: 6, h: 4 }), widget("own-timer", "timer", 4, 0, 8, 6, { x: 0, y: 4, w: 6, h: 8 })] }]);
    const full = { "own-clock": [0, 0, 6, 4], "own-timer": [0, 4, 6, 8] }, middle = cellsFrom(card("own-clock"), 0, 4);
    await take(card("own-clock"), middle);
    expect(document.querySelector(".st-full")?.textContent).toBe("Hier ist kein Platz");
    await letGo(middle);
    expect([places(), room.canUndo, room.studio.selected, texts()]).toEqual([full, false, "own-clock", []]);
    const lower = cellsFrom(card("own-clock"), 0, 5.2);
    await take(card("own-clock"), lower);
    expect([document.querySelector(".st-full"), draft?.places?.get("own-timer")]).toEqual([null, { x: 0, y: 0, w: 6, h: 8 }]);
    await letGo(lower);
    expect(places()).toEqual({ "own-clock": [0, 8, 6, 4], "own-timer": [0, 0, 6, 8] });
  });

  it("is found by a press up to the middle of the gap beside it", async () => {
    await start();
    expect(document.querySelector<HTMLElement>(".st-over")!.style.getPropertyValue("--st-gap")).toBe("8px");
    const area = cssRules(readFileSync(join(__dirname, "stage.css"), "utf8")).find((rule) => rule.selector === ".st-box::before")!;
    expect(Object.fromEntries(area.declarations.map(({ prop, value }) => [prop, value]))).toEqual({ content: '""', position: "absolute", inset: "calc(var(--st-gap) / -2)" });
  });

  it("is only chosen by a click, also by one that slips a little; beside the cards none is", async () => {
    await start();
    const timer = card("own-timer"), from = middle(timer);
    await fire("pointerdown", from, { on: timer });
    await fire("pointermove", { x: from.x + 3, y: from.y + 3 });
    await wait(500);
    expect(inHand()).toBeNull();
    await letGo({ x: from.x + 3, y: from.y + 3 });
    await click(timer);
    expect([room.studio.selected, timer.getAttribute("aria-pressed"), places(), room.canUndo]).toEqual(["own-timer", "true", before, false]);
    await click(document.querySelector(".st-stage")!);
    expect(room.studio.selected).toBeNull();
  });

  it("follows the mouse after 5 px, the others make room, and letting go is one step", async () => {
    await start();
    const to = cellsFrom(card("own-timer"), 0, -4);
    await take(card("own-timer"), to);
    // The page below shows where everything would lie; nothing is written yet.
    expect([inHand(), draft?.out, draft?.places?.get("own-clock")]).toEqual(["Timer", "own-timer", { x: 0, y: 4, w: 6, h: 4 }]);
    expect([places(), room.canUndo]).toEqual([before, false]);
    await letGo(to);
    expect([places(), room.studio.selected, inHand(), draft, texts()]).toEqual([swapped, "own-timer", null, null, []]);
    await now(() => room.undo());
    expect([places(), room.canUndo]).toEqual([before, false]);
  });

  it("the click that ends a gesture chooses nothing else", async () => {
    await start();
    const to = cellsFrom(card("own-timer"), 0, -4);
    await take(card("own-timer"), to);
    await fire("pointerup", to);
    await click(document.querySelector(".st-stage")!);
    expect(room.studio.selected).toBe("own-timer");
    await wait(60);
    await click(document.querySelector(".st-stage")!);
    expect(room.studio.selected).toBeNull();
  });

  it("a finger has to rest on it first: a swipe across it moves nothing", async () => {
    await start();
    const timer = card("own-timer"), from = middle(timer), to = cellsFrom(timer, 0, -4);
    await fire("pointerdown", from, { on: timer, touch: true });
    expect(timer.dataset.stHold).toBe("");
    await wait(HOLD_MS - 50);
    await over(to, true);
    await wait(HOLD_MS);
    expect([inHand(), timer.dataset.stHold]).toEqual([null, undefined]);
    await letGo(to, true);
    expect(places()).toEqual(before);
    await take(timer, to, true);
    expect(inHand()).toBe("Timer");
    await letGo(to, true);
    expect(places()).toEqual(swapped);
  });

  it("goes back with Escape, beside everything, with a cancelled touch and when the window goes out of sight", async () => {
    await start();
    const dialog = vi.fn();
    window.addEventListener("keydown", dialog);
    const ends: Record<string, () => Promise<unknown>> = {
      Escape: () => act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); }),
      beside: () => letGo(nowhere),
      cancelled: () => fire("pointercancel", nowhere),
      hidden: () => act(async () => { vi.spyOn(document, "hidden", "get").mockReturnValue(true); document.dispatchEvent(new Event("visibilitychange")); }),
    };
    for (const [name, end] of Object.entries(ends)) {
      await take(card("own-timer"), name === "beside" ? nowhere : cellsFrom(card("own-timer"), 0, -4));
      expect(inHand(), name).toBe("Timer");
      await end();
      await wait(60);
      expect([inHand(), draft, places(), room.canUndo, texts()], name).toEqual([null, null, before, false, []]);
    }
    // Escape belongs to the gesture: a dialog around the window stays open.
    expect(dialog).not.toHaveBeenCalled();
    window.removeEventListener("keydown", dialog);
  });

  it("put down where it was arranges nothing", async () => {
    await start();
    const timer = card("own-timer"), to = middle(timer);
    await take(timer, cellsFrom(timer, 0, -4));
    await over({ x: to.x + 6, y: to.y });
    await letGo({ x: to.x + 6, y: to.y });
    expect([places(), room.canUndo]).toEqual([before, false]);
  });

  it("let go on a page of the list goes there, and the stage stays with a message", async () => {
    await start();
    await take(card("own-timer"), middle(entry(1)));
    expect([room.dropPage, room.dropRoom]).toEqual([1, true]);
    await letGo(middle(entry(1)));
    expect([kinds(), room.studio.page, room.studio.selected, texts()]).toEqual([[["clock"], ["notes", "timer"]], 0, null, ["„Timer“ liegt jetzt auf „Zwei“."]]);
    await press();
    expect(places()).toEqual(before);
  });

  it("resting on a page turns the stage to it, and it can be put down there", async () => {
    await start();
    await take(card("own-timer"), middle(entry(1)));
    expect(room.studio.page).toBe(0);
    await wait(REST_MS);
    expect(room.studio.page).toBe(1);
    const to = { x: 760, y: 500 };
    await over(to);
    await letGo(to);
    expect([kinds(), room.studio.page, room.studio.selected]).toEqual([[["clock"], ["notes", "timer"]], 1, "own-timer"]);
    // Escape after turning brings the first page back too.
    await now(() => room.undo());
    await now(() => room.studio.showPage(0));
    await take(card("own-timer"), middle(entry(1)));
    await wait(REST_MS);
    await fire("pointercancel", middle(entry(1)));
    await wait(60);
    expect([room.studio.page, places()]).toEqual([0, before]);
  });

  it("rests on „Neue Seite“ for an empty page of its own", async () => {
    await start();
    await take(card("own-timer"), middle(entry(2)));
    await wait(REST_MS);
    expect(draft?.empty).toBe(true);
    const to = { x: 760, y: 200 };
    await over(to);
    await letGo(to);
    expect([kinds(), room.studio.page, room.studio.selected]).toEqual([[["clock"], ["notes"], ["timer"]], 2, "own-timer"]);
  });

  it("let go on the shelf leaves the device, with a way back", async () => {
    await start();
    const shelf = { x: 200, y: 400 }, bin = document.querySelector<HTMLElement>(".st-bin")!;
    await take(card("own-timer"), shelf);
    expect([bin.dataset.over, bin.textContent]).toEqual(["true", "Hier loslassen entfernt „Timer“"]);
    await letGo(shelf);
    expect([kinds(), texts(), bin.dataset.on]).toEqual([[["clock"], ["notes"]], ["„Timer“ entfernt."], undefined]);
    await press();
    expect(places()).toEqual(before);
  });

  it("a page without room says so, in the list and on the stage", async () => {
    await start([ownPages()[0], fullPage()]);
    await take(card("own-timer"), middle(entry(1)));
    expect(room.dropRoom).toBe(false);
    await wait(REST_MS);
    const to = { x: 760, y: 340 };
    await over(to);
    expect(document.querySelector(".st-full")?.textContent).toBe("Hier ist kein Platz");
    await letGo(to);
    expect([places(), room.studio.page, room.canUndo, texts()]).toEqual([before, 0, false, ["Auf „Voll“ ist kein Platz für „Timer“."]]);
  });

  it("is let go when another window takes it off the device meanwhile", async () => {
    await start();
    await take(card("own-timer"), cellsFrom(card("own-timer"), 0, -4));
    await now(() => room.edit.editLayout("dl-own", (layout) => { layout.pages![0].widgets.pop(); }));
    await wait(100);
    expect([inHand(), draft, places()]).toEqual([null, null, { "own-clock": [0, 0, 6, 4] }]);
  });

  it("lies in the hand with every style its page has, also those a widget brought along only now", async () => {
    const { head, body } = below.document, style = (name: string) => { const made = below.document.createElement("style"); made.textContent = `.${name}{color:red}`; head.append(made); };
    body.innerHTML = '<div class="grid-stack-item"><div class="grid-stack-item-content"><b class="late">12:00</b></div></div>';
    vi.spyOn(below, "card").mockReturnValue(body.querySelector<HTMLElement>(".grid-stack-item-content"));
    style("page");
    await start();
    await wait(500);
    style("late");
    await take(card("own-timer"), cellsFrom(card("own-timer"), 0, -4));
    const held = room.drag.get(), sheets = held?.what === "card" ? held.picture!.sheets : [];
    expect(sheets.flatMap((sheet) => [...sheet.cssRules].map((rule) => (rule as CSSStyleRule).selectorText))).toEqual(expect.arrayContaining([".page", ".late"]));
    // They are read as soon as they come, not only once something is taken up.
    const read = vi.fn(async (_address: string) => ({ ok: true, text: async () => "" })), link = below.document.createElement("link");
    vi.stubGlobal("fetch", read);
    link.rel = "stylesheet";
    Object.defineProperty(link, "href", { value: "https://example.com/later.css" });
    head.append(link);
    await wait(20);
    expect(read.mock.calls).toEqual([["https://example.com/later.css"]]);
    head.replaceChildren();
    body.replaceChildren();
  });

  it("goes back without turning another device's page when its own is removed on the PC", async () => {
    await startTwo();
    await take(card("own-timer"), middle(entry(1)));
    await wait(REST_MS);
    expect([room.device?.name, room.studio.page]).toEqual(["Testgerät", 1]);
    await tell([second({ layoutId: "dl-second" })]);
    expect([room.device?.name, room.studio.page, inHand(), draft]).toEqual(["Zweites Handy", 0, null, null]);
    await letGo({ x: 760, y: 500 });
    expect([kinds(), room.canUndo, texts()]).toEqual([[["news"], ["mixer"]], false, []]);
  });
});

describe("a widget of the shelf", () => {
  it("lands where it is let go, in the size chosen above the shelf, as one step", async () => {
    await start();
    await now(() => room.studio.setPreset("small"));
    const to = { x: 700, y: 480 };
    await take(tile(), to);
    expect([inHand(), document.querySelector<HTMLElement>("[data-picture]")?.dataset.picture, document.querySelector<HTMLElement>(".st-slot")?.style.width]).toEqual(["Notizen", "notes", `${3 * CELL - 8}px`]);
    await letGo(to);
    expect(kinds()).toEqual([["clock", "timer", "notes"], ["notes"]]);
    const added = room.studio.set.pages[0].widgets.at(-1)!;
    expect([places()[added.id], room.studio.selected]).toEqual([[0, 8, 3, 2], added.id]);
    await now(() => room.undo());
    expect([kinds(), room.canUndo]).toEqual([[["clock", "timer"], ["notes"]], false]);
  });

  it("beside the device it is none, and the shelf is no bin for it", async () => {
    await start();
    await take(tile(), nowhere);
    expect(document.querySelector<HTMLElement>(".st-bin")!.dataset.on).toBeUndefined();
    await letGo(nowhere);
    await take(tile(), { x: 200, y: 400 });
    await letGo({ x: 200, y: 400 });
    expect([kinds(), room.canUndo, texts()]).toEqual([[["clock", "timer"], ["notes"]], false, []]);
  });

  it("put back with Escape over its own tile it is none either, however late the button goes up", async () => {
    await start();
    const back = middle(tile());
    await take(tile(), { x: back.x + 20, y: back.y });
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await wait(500);
    expect(inHand()).toBeNull();
    // The browser makes a click of it: pressed and let go on the same tile.
    await fire("pointerup", back, { on: tile() });
    await click(tile());
    expect(kinds()).toEqual([["clock", "timer"], ["notes"]]);
    // The next press counts again, at once.
    await fire("pointerdown", back, { on: tile() });
    await fire("pointerup", back, { on: tile() });
    await click(tile());
    expect(kinds()).toEqual([["clock", "timer", "notes"], ["notes"]]);
  });

  it("is let go when the device it was meant for is removed on the PC", async () => {
    await startTwo();
    const to = { x: 700, y: 480 };
    await take(tile(), to);
    expect([room.device?.name, inHand()]).toEqual(["Testgerät", "Notizen"]);
    await tell([second({ layoutId: "dl-second" })]);
    expect([room.device?.name, inHand(), draft]).toEqual(["Zweites Handy", null, null]);
    await over(to);
    await letGo(to);
    expect([kinds(), room.canUndo, texts()]).toEqual([[["news"], ["mixer"]], false, []]);
  });
});

describe("the size by hand", () => {
  /** Takes the lower right corner of the chosen card and pulls it by so many cells. */
  const pull = async (columns: number, rows: number) => {
    const { right, bottom } = card("own-timer").getBoundingClientRect(), to = { x: right + columns * CELL, y: bottom + rows * CELL };
    await fire("pointerdown", { x: right, y: bottom }, { on: card("own-timer") });
    await fire("pointermove", { x: right + 2, y: bottom + 3 });
    await over(to);
    return to;
  };
  const sign = () => document.querySelector<HTMLElement>(".st-size"), size = () => places()["own-timer"].slice(2);

  it("says the size while the corner is pulled, and is one step", async () => {
    await start();
    await click(card("own-timer"));
    const to = await pull(0, 1);
    expect([sign()?.textContent, size(), draft?.pulled]).toEqual(["Groß", [6, 4], "own-timer"]);
    await letGo(to);
    expect([size(), sign(), draft]).toEqual([[6, 5], null, null]);
    await now(() => room.undo());
    expect([size(), room.canUndo]).toEqual([[6, 4], false]);
  });

  it("never gets smaller than the widget works at, and the sign shows the end", async () => {
    await start();
    await click(card("own-timer"));
    const to = await pull(-5, -4);
    expect([sign()?.textContent, sign()?.dataset.limited]).toEqual(["Klein", "true"]);
    await letGo(to);
    expect(size()).toEqual([2, 2]);
  });

  it("pulled back to where it was writes nothing", async () => {
    await start();
    await click(card("own-timer"));
    const { x, y } = await pull(0, 2);
    await over({ x, y: y - 2 * CELL });
    await letGo({ x, y: y - 2 * CELL });
    expect([size(), room.canUndo, draft]).toEqual([[6, 4], false, null]);
  });

  it("takes an edge all along with the mouse, with a finger the corners and the middle, and leaves a small card to the finger", () => {
    const box = { x: 0, y: 0, width: 200, height: 160 }, small = { x: 0, y: 0, width: 72, height: 72 };
    expect([gripAt(box, 200, 160, false), gripAt(box, 4, 60, false), gripAt(box, 60, 155, false), gripAt(box, 100, 80, false)]).toEqual([[1, 1], [-1, 0], [0, 1], null]);
    expect([gripAt(box, 185, 145, true), gripAt(box, 60, 155, true), gripAt(box, 100, 155, true)]).toEqual([[1, 1], null, [0, 1]]);
    expect([gripAt(small, 66, 66, true), gripAt(small, 6, 6, true), gripAt(small, 36, 36, true)]).toEqual([[1, 1], null, null]);
  });
});

describe("by keyboard", () => {
  const key = (name: string, over: KeyboardEventInit = {}, on: Element = document.activeElement!) => act(async () => { on.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...over })); });
  const said = () => getByRole("status", undefined, document.querySelector(".st-over")!).textContent!.trim();
  const names = () => allByRole("button", document.querySelector(".st-over")!).map(nameOf);

  it("every card says its name, size and place, in reading order", async () => {
    await start();
    expect(names()).toEqual(["Uhr & Datum, Groß, Platz 1 von 2", "Timer, 6 × 4, Platz 2 von 2"]);
    expect(document.getElementById(card("own-clock").getAttribute("aria-describedby")!)!.textContent).toContain("Pfeiltasten verschieben");
    cleanup();
    resetHost();
    setLanguage("en");
    await open([phone({ layoutId: "dl-own" })], { from: pc([own()], (profile) => { profile.settings.language = "en"; }), show: <Window /> });
    expect(names()).toEqual(["Clock & date, Large, 1 of 2", "Timer, 6 × 4, 2 of 2"]);
  });

  it("the arrows move it and say where it is, or that there is no room", async () => {
    await start();
    await act(async () => card("own-timer").focus());
    await key("ArrowDown");
    expect([places()["own-timer"], said(), room.studio.selected]).toEqual([[0, 5, 6, 4], "Timer: Spalte 1, Zeile 6", "own-timer"]);
    await key("ArrowLeft");
    expect([places()["own-timer"], said()]).toEqual([[0, 5, 6, 4], "Dort ist kein Platz."]);
    expect(document.activeElement).toBe(card("own-timer"));
    await now(() => room.undo());
    expect(places()["own-timer"]).toEqual([0, 4, 6, 4]);
  });

  it("with Shift they change the size, down to the smallest and up to the edge", async () => {
    await start();
    await act(async () => card("own-timer").focus());
    await key("ArrowDown", { shiftKey: true });
    expect([places()["own-timer"], said()]).toEqual([[0, 4, 6, 5], "Timer: 6 mal 5 Felder"]);
    await key("ArrowRight", { shiftKey: true });
    expect(said()).toBe("„Timer“ kann hier nicht größer werden.");
    for (let i = 0; i < 4; i++) await key("ArrowLeft", { shiftKey: true });
    for (let i = 0; i < 3; i++) await key("ArrowUp", { shiftKey: true });
    expect([places()["own-timer"], said()]).toEqual([[0, 4, 2, 2], "Timer: 2 mal 2 Felder"]);
    await key("ArrowUp", { shiftKey: true });
    expect(said()).toBe("„Timer“ kann nicht kleiner werden.");
  });

  it("Enter opens its settings, page keys take it to the next page, Delete removes it, and the focus stays with the cards", async () => {
    await start();
    await act(async () => card("own-timer").focus());
    await key("Enter");
    expect(room.studio.configuring).toBe("own-timer");
    await now(() => room.studio.configure(null));
    await key("PageDown");
    expect([kinds(), room.studio.page, (document.activeElement as HTMLElement).dataset.card]).toEqual([[["clock"], ["notes", "timer"]], 1, "own-timer"]);
    await key("Delete");
    expect([kinds(), (document.activeElement as HTMLElement).dataset.card, texts()]).toEqual([[["clock"], ["notes"]], "own-notes", ["„Timer“ entfernt."]]);
  });

  it("the focus goes along on a device that showed the PC's pages, too", async () => {
    await open([phone()], { from: pc([], (profile) => { profile.layouts.standard.push({ id: "page-two", name: "Zwei", widgets: [widget("w-notes", "notes", 0, 0)] }); }), show: <Window /> });
    const { id } = room.studio.set.pages[0].widgets[0];
    await act(async () => card(id).focus());
    await key("PageDown");
    expect([kinds(), room.studio.own, room.studio.page, (document.activeElement as HTMLElement).dataset.card]).toEqual([[["weather"], ["notes", "clock"]], true, 1, id]);
  });

  it("a page without room leaves the focus where it is, and nothing later takes it there", async () => {
    await start([ownPages()[0], fullPage()]);
    const refused = async () => { await act(async () => card("own-clock").focus()); await key("PageDown"); };
    await refused();
    expect([texts(), document.activeElement]).toEqual([["Auf „Voll“ ist kein Platz für „Uhr & Datum“."], card("own-clock")]);
    await act(async () => card("own-timer").focus());
    await key("ArrowDown");
    expect([places()["own-timer"], document.activeElement]).toEqual([[0, 5, 6, 4], card("own-timer")]);
    // Someone who writes in a card's settings goes on writing.
    await refused();
    await act(async () => tile().focus());
    await now(() => room.studio.changeConfig("own-timer", (config) => { Object.assign(config, { title: "Tee" }); }));
    expect(document.activeElement).toBe(tile());
  });

  it("Escape lets go of the chosen card first, and only then belongs to the window", async () => {
    await start();
    const around = vi.fn();
    window.addEventListener("keydown", around);
    await click(card("own-clock"));
    await key("Escape", {}, card("own-clock"));
    expect([room.studio.selected, around.mock.calls.length]).toEqual([null, 0]);
    await key("Escape", {}, card("own-clock"));
    expect(around).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", around);
  });

  it("nothing of it is written for a device that is only looked at", async () => {
    await start();
    expect([layoutOf().pages, room.canUndo]).toEqual([ownPages(), false]);
    await act(async () => card("own-clock").focus());
    await key("Tab");
    expect([room.canUndo, room.studio.selected]).toEqual([false, null]);
  });
});
