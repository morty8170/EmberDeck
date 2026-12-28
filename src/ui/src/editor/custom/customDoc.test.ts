import { describe, expect, it } from "vitest";
import { sampleCustom, validCustom, type Block, type CustomWidget } from "../../custom";
import { panelPlan, type Part } from "../../widgets/customPanel";
import { addPart, changePart, copyPart, limitStep, limitText, lookOf, maxParts, movePart, removePart, sameParts, sizesThatCount, warningOf, withLimit, withLook, withWarning } from "./customDoc";

const block = (id: string, over: Partial<Block> = {}): Block => ({ id, type: "value", label: id, source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", ...over });
const doc = (...ids: string[]): CustomWidget => ({ layout: "row", blocks: ids.map((id) => block(id)) });
const ids = (custom: CustomWidget | null) => custom?.blocks.map((b) => b.id).join("") ?? null;

describe("parts of an own widget", () => {
  it("are added at a place or at the end, twelve at most", () => {
    expect(ids(addPart(doc("a", "b"), block("x")))).toBe("abx");
    expect(ids(addPart(doc("a", "b"), block("x"), 1))).toBe("axb");
    expect(addPart(doc(..."abcdefghijkl"), block("x"))).toBeNull();
    expect(maxParts).toBe(12);
  });
  it("move to a place counted without themselves, and stay where they are at the ends", () => {
    expect(ids(movePart(doc("a", "b", "c"), "a", 2))).toBe("bca");
    expect(ids(movePart(doc("a", "b", "c"), "c", 0))).toBe("cab");
    const same = doc("a", "b");
    expect(movePart(same, "a", 0)).toBe(same);
    expect(movePart(same, "b", 9)).toBe(same);
    expect(movePart(same, "a", -1)).toBe(same);
  });
  it("are copied right behind the first one, with an id of their own", () => {
    const made = copyPart(doc("a", "b"), "a")!;
    expect(made.doc.blocks.map((b) => b.label)).toEqual(["a", "a", "b"]);
    expect(made.doc.blocks[1].id).toBe(made.id);
    expect(new Set(made.doc.blocks.map((b) => b.id)).size).toBe(3);
    expect(copyPart(doc(..."abcdefghijkl"), "a")).toBeNull();
  });
  it("go, also the last one: then nothing is left", () => {
    expect(ids(removePart(doc("a", "b"), "a"))).toBe("b");
    expect(removePart(doc("a"), "a").blocks).toEqual([]);
  });
  it("keep every field a change does not name, also ones this version does not know", () => {
    const strange = { ...block("a"), later: { deep: true } } as Block, custom: CustomWidget = { layout: "grid", columns: 3, blocks: [strange, block("b")] };
    const next = changePart(custom, "a", (b) => { b.label = "Neu"; });
    expect(next.blocks[0]).toEqual({ ...strange, label: "Neu" });
    expect(next).toMatchObject({ layout: "grid", columns: 3 });
    expect(custom.blocks[0].label).toBe("a");
  });
  it("say whether two widgets are the same but for their ids", () => {
    expect(sameParts(sampleCustom(), sampleCustom())).toBe(true);
    expect(sameParts(doc("a"), changePart(doc("a"), "a", (b) => { b.unit = "°C"; }))).toBe(false);
  });
});

describe("how a value looks", () => {
  it("changes only the look; a ring and a bar get a range they lack", () => {
    const temperature = block("t", { unit: "°C", rules: [{ op: ">", value: "85", color: "#ff9b8f" }] });
    expect(withLook(temperature, "ring")).toEqual({ ...temperature, type: "ring", min: 0, max: 100 });
    expect(withLook({ ...temperature, min: 20, max: 90 }, "bar")).toMatchObject({ min: 20, max: 90 });
    expect(withLook(block("d", { unit: "Mbit/s" }), "ring", 340)).toMatchObject({ max: 500 });
    expect(withLook(temperature, "graph")).not.toHaveProperty("min");
  });
  it("is one of four; a text, a picture and a button have none", () => {
    expect(["value", "ring", "bar", "graph", "text", "image", "button", "toggle"].map((type) => lookOf(block("x", { type: type as Block["type"] })))).toEqual(["value", "ring", "bar", "graph", null, null, null, null]);
  });
});

describe("the warning", () => {
  it("is one rule: red above a number", () => {
    const on = withWarning(block("a"), true, 90);
    expect(on.rules).toEqual([{ op: ">", value: "90", color: "#ff9b8f" }]);
    expect(warningOf(on)).toEqual({ limit: 90 });
    expect(withLimit(on, 85).rules).toEqual([{ op: ">", value: "85", color: "#ff9b8f" }]);
    expect(withWarning(on, false, 90)).not.toHaveProperty("rules");
    expect(warningOf(block("a"))).toBeNull();
  });
  it("never rewrites rules that say something else", () => {
    const own = [[{ op: ">", value: "80", color: "#ff9b8f" }, { op: "<", value: "5", hide: true }], [{ op: "<", value: "20", color: "#ff0000" }], [{ op: ">", value: "80", hide: true }], [{ op: "=", value: "läuft", color: "#00ff00" }], [{ op: ">", value: "viel", color: "#00ff00" }]] as Block["rules"][];
    for (const rules of own) {
      const b = block("a", { rules });
      expect(warningOf(b)).toBe("own");
      expect(withWarning(b, false, 90)).toBe(b);
      expect(withLimit(b, 10)).toBe(b);
    }
  });
  it("keeps a colour chosen for it", () => {
    expect(withLimit(block("a", { rules: [{ op: ">", value: "80,5", color: "#123456" }] }), 85).rules).toEqual([{ op: ">", value: "85", color: "#123456" }]);
    expect(warningOf(block("a", { rules: [{ op: ">", value: "80,5", color: "#123456" }] }))).toEqual({ limit: 80.5 });
  });
  it("moves in steps that suit the value", () => {
    expect([limitStep({ unit: "%" }, 90), limitStep({ unit: "°C" }, 85), limitStep({ unit: "ms" }, 60), limitStep({ unit: "Mbit/s" }, 100), limitStep({ unit: "RPM" }, 1500), limitStep({}, 3)]).toEqual([5, 5, 5, 10, 100, 1]);
    expect(limitText(5)).toBe("5");
    expect(limitText(.5)).toBe("0.5");
  });
});

describe("the sizes offered", () => {
  const part = (over: Partial<Part> = {}): Part => ({ type: "ring", label: "Prozessor", text: "88", unit: "%", ...over });
  const sizes = (count: number, room = { width: 780, height: 150 }) => sizesThatCount(Array.from({ length: count }, () => part()), { layout: "row" }, room, 0);
  it("are only those that change something in this card", () => {
    // What is offered is really drawn in another way.
    for (const count of [2, 3, 4, 5, 6, 7, 9, 12]) {
      const offered = sizes(count), drawn = offered.map((size) => { const plan = panelPlan(Array.from({ length: count }, (_, i) => part(i ? {} : { size })), { layout: "row" }, { width: 780, height: 150 }); return JSON.stringify([plan.faces[0], plan.tracks, plan.spans[0], plan.tracks ? 0 : size]); });
      expect(new Set(drawn).size, `${count} parts`).toBe(offered.length);
    }
    expect(sizes(2)).toEqual(["s", "m", "l"]);
  });
  it("are none in rows of equal places: there a size changes no place", () => {
    for (const count of [6, 7, 8, 9, 12]) for (const room of [{ width: 780, height: 150 }, { width: 460, height: 120 }]) {
      const plan = panelPlan(Array.from({ length: count }, () => part()), { layout: "row" }, room);
      if (plan.tracks) expect(sizes(count, room), `${count} at ${room.width}`).toEqual([]);
    }
  });
  it("in a raster of the person's own are the double place only", () => {
    const parts = Array.from({ length: 4 }, () => part());
    expect(sizesThatCount(parts, { layout: "grid", columns: 2 }, { width: 780, height: 339 }, 0)).toEqual(["m", "l"]);
    expect(sizesThatCount(parts, { layout: "grid", columns: 1 }, { width: 334, height: 600 }, 0)).toEqual([]);
  });
  it("are none for a part that is not on the card, whatever the others do", () => {
    for (const count of [2, 5, 9, 12]) expect(sizesThatCount(Array.from({ length: count }, () => part()), { layout: "row" }, { width: 340, height: 137 }, -1), `${count}`).toEqual([]);
  });
  it("are none where every size looks the same", () => {
    expect(sizes(12)).toEqual([]);
    expect(sizes(1)).toEqual([]);
  });
});

it("every change gives a widget the profile takes", () => {
  let custom = sampleCustom();
  custom = addPart(custom, block("n"))!;
  custom = movePart(custom, "n", 0);
  custom = changePart(custom, "n", (b) => Object.assign(b, withWarning(withLook(b, "ring"), true, 90)));
  expect(validCustom(custom)).toBe(true);
});
