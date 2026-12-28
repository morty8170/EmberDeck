// The right side of an editor: every part can always be reached, on the card or below it, and nothing is said about a picture
// that is not there yet (happy-dom lays nothing out: the places are given here).
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { allByRole, cleanup, nameOf, render } from "../test/dom";
import { Bench, type BenchProps, type CardFace } from "./Bench";

const parts = [{ id: "a", name: "Ping" }, { id: "b", name: "Upload" }, { id: "c", name: "Download" }];
/** A card that shows these parts; `now`: whether its picture is the one of this moment. */
const face = (ids: string[], now = true): CardFace => ({ width: 400, height: 100, drawn: () => now, draw: () => <div className="cw">{ids.map((id) => <i key={id} data-block={id} />)}</div> });
const boxes = { current: { boxes: [], card: null } };
const bench = (over: Partial<BenchProps>) => render(<Bench face={face(["a", "b", "c"])} parts={parts} selected={null} fresh={null} guest={null} boxesRef={boxes} hiddenTitle="Gerade ausgeblendet:" onTap={vi.fn()} onLift={vi.fn()} onMove={vi.fn()} onRemove={vi.fn()} onPlain={vi.fn()} {...over} />);
const below = () => [...document.querySelectorAll<HTMLElement>(".we-hidden .we-chip")].map((chip) => chip.textContent), all = () => allByRole("button").filter((b) => b.dataset.part).map((b) => nameOf(b).split(",")[0]).sort();

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const id = (this as HTMLElement).dataset?.block;
    return id ? new DOMRect(100 + 110 * "abc".indexOf(id), 100, 100, 80) : new DOMRect(100, 100, 400, 100);
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it.each([[["a", "b", "c"], []], [["a", "c"], ["Upload"]], [["b"], ["Ping", "Download"]], [[], ["Ping", "Upload", "Download"]]])("with %j on the card, %j stand below it: always all of them", async (on, off) => {
  await bench({ face: face(on) });
  expect(below()).toEqual(off);
  expect(all()).toEqual(["Download", "Ping", "Upload"]);
});
it("the only part, hidden by a rule, is there as well", async () => {
  await bench({ face: face([]), parts: [parts[0]] });
  expect(below()).toEqual(["Ping"]);
});
it("says nothing about a part while the picture is still the one from before, and keeps the row as it was", async () => {
  await bench({ face: face(["a"]), parts: parts.slice(0, 2) });
  expect(below()).toEqual(["Upload"]);
  // "Download" was just added: the picture without it says nothing about it.
  await bench({ face: face(["a"], false) });
  expect(below()).toEqual(["Upload"]);
  await bench({ face: face(["a", "c"]) });
  expect(below()).toEqual(["Upload"]);
});
it("keeps the row while something is carried, so nothing moves below the hand", async () => {
  await bench({ face: face(["a", "c"]), guest: "a" });
  expect(below()).toEqual(["Upload"]);
});
it("shows a line where something lands on a picture that cannot make room, and no place that looks like the target", async () => {
  await bench({ line: { x: 210, y: 0, w: 4, h: 80 } });
  const line = document.querySelector<HTMLElement>(".we-line")!;
  expect([line.style.left, line.style.height]).toEqual(["210px", "80px"]);
  expect(document.querySelector("[data-guest]")).toBeNull();
  await act(async () => undefined);
});

it("tells which parts show without their ring, bar or curve, on the PC and in a device's picture, and only once the card is the one of now", async () => {
  const told: (readonly string[])[] = [], onPlain = (ids: readonly string[]) => { told.push(ids); };
  const drawn = (now: boolean): CardFace => ({ width: 400, height: 100, drawn: () => now, draw: () => <div className="cw"><div className="cw-block cw-ring" data-block="a"><div className="cw-dial" /></div><div className="cw-block cw-ring" data-block="b" /><div data-block="c"><span className="cwd-bar" /></div></div> });
  await bench({ face: drawn(false), onPlain });
  expect(told).toEqual([]);
  await bench({ face: drawn(true), onPlain });
  expect(told.at(-1)).toEqual(["b"]);
});
