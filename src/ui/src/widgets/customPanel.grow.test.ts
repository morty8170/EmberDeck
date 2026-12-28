// "A larger card never shows less than a smaller one" (quality standard): names whole and rings drawn, from one size of a card
// to the next, with the mouse's and the finger's least target, for three to twelve parts in both languages. It counts from the
// card on that shows every number and has room to hit every button; below that a number comes before another one's name. And
// how the parts of one row or column stand to each other.
import { describe, expect, it } from "vitest";
import type { CustomWidget } from "../custom";
import { panelPlan, type PanelPlan, type PanelRoom, type Part } from "./customPanel";

type Wish = Pick<CustomWidget, "layout" | "columns">;
const value = (label: string, text: string, unit: string | undefined, type: Part["type"] = "value"): Part => ({ type, label, text, unit });
const widgets = (de: boolean): Record<string, [Part[], Wish]> => {
  const cpu = value(de ? "Prozessor" : "Processor", "888", "%", "ring"), gpu = value(de ? "Grafik" : "Graphics", "888", "%", "ring"), ram = value(de ? "Arbeitsspeicher" : "Memory", "888", "%", "ring"), battery = value(de ? "Niedrigster Akku" : "Lowest battery", "888", "%", "ring");
  const net = de ? "88,8" : "88.8", down = value("Download", net, "Mbit/s", "graph"), up = value("Upload", net, "Mbit/s", "graph"), ping = value("Ping", "888", "ms"), heat = value(de ? "Wärme" : "Heat", "888", "°C"), drive = value(de ? "Laufwerk belegt" : "Drive used", "888", "%", "bar");
  const button = (text: string): Part => ({ type: "button", text, sign: true }), mute = button(de ? "Mikro stumm" : "Mute mic"), lock = button(de ? "Sperren" : "Lock"), mic: Part = { type: "toggle", text: de ? "Mikro stumm" : "Mute mic" }, quiet: Part = { type: "toggle", text: de ? "Nicht stören" : "Do not disturb" };
  return {
    game: [[value("FPS", "888", undefined), gpu, { ...heat, type: "ring" }, mic, quiet], { layout: "row" }],
    music: [[{ type: "value", text: "Slow Ember", words: true, size: "l" }, { type: "value", text: "Demo Ensemble", words: true }, button(de ? "Zurück" : "Back"), button("Play / Pause"), button(de ? "Weiter" : "Next")], { layout: "grid", columns: 3 }],
    three: [[cpu, gpu, ram], { layout: "row" }], four: [[cpu, gpu, ram, battery], { layout: "row" }], five: [[cpu, gpu, ram, down, mute], { layout: "row" }],
    eight: [[cpu, gpu, ram, heat, down, up, ping, mute], { layout: "row" }], twelve: [[cpu, gpu, ram, battery, heat, drive, down, up, ping, value("FPS", "888", undefined), mute, lock], { layout: "row" }],
    column: [[cpu, gpu, ram, down], { layout: "column" }], grid: [[cpu, gpu, ram, heat, ping, mute], { layout: "grid", columns: 3 }],
  };
};
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const widths = range(96, 1468, 28), heights = range(40, 616, 24);
const rings = (parts: readonly Part[], plan: PanelPlan) => plan.faces.filter((face, i) => parts[i]!.type === "ring" && face.mark > 0).length;
const signs = (parts: readonly Part[], plan: PanelPlan) => plan.faces.filter((face, i) => ["ring", "bar", "graph"].includes(parts[i]!.type) && face.mark > 0).length;
const named = (plan: PanelPlan) => plan.faces.filter((face) => face.whole && !face.bare).length;
/** Buttons with their symbol, and switches that show as one. */
const symbols = (parts: readonly Part[], plan: PanelPlan) => plan.faces.filter((face, i) => (parts[i]!.type === "button" || parts[i]!.type === "toggle") && face.mark > 0).length;

for (const target of [32, 44]) for (const de of [true, false]) describe(`${target === 44 ? "finger" : "mouse"}, ${de ? "German" : "English"}`, () => {
  it.each(Object.keys(widgets(de)))("a larger card never has fewer whole names, rings, bars or curves: %s", (name) => {
    const [parts, wish] = widgets(de)[name]!, less: string[] = [];
    const seen = widths.map((width) => heights.map((height) => { const plan = panelPlan(parts, wish, { width, height, target }); return { fair: !plan.lost[0], names: named(plan), rings: rings(parts, plan), signs: signs(parts, plan) }; }));
    widths.forEach((width, i) => heights.forEach((height, j) => {
      for (const was of [seen[i - 1]?.[j], seen[i]![j - 1]]) for (const what of ["names", "rings", "signs"] as const) if (was?.fair && seen[i]![j]![what] < was[what]) less.push(`${width}x${height}: ${what} ${was[what]} > ${seen[i]![j]![what]}`);
    }));
    expect(less).toEqual([]);
  });
  // A symbol says less than a name or a ring does: it may give way to one of those, or to a button a finger can hit, never to nothing.
  it.each(["five", "eight", "twelve", "game", "music"])("nor does a button lose its symbol or a switch its look for nothing: %s", (name) => {
    const [parts, wish] = widgets(de)[name]!, less: string[] = [];
    const seen = widths.map((width) => heights.map((height) => { const plan = panelPlan(parts, wish, { width, height, target }); return { fair: !plan.lost[0], worth: named(plan) + signs(parts, plan), low: plan.lost[2], symbols: symbols(parts, plan) }; }));
    widths.forEach((width, i) => heights.forEach((height, j) => {
      const now = seen[i]![j]!;
      for (const was of [seen[i - 1]?.[j], seen[i]![j - 1]]) if (was?.fair && now.worth <= was.worth && now.low >= was.low && now.symbols < was.symbols) less.push(`${width}x${height}: ${was.symbols} > ${now.symbols}`);
    }));
    expect(less).toEqual([]);
  });
});

/** Rows of a plan: the parts that stand beside each other. */
function rows(plan: PanelPlan, count: number, wish: Wish): number[][] {
  if (!plan.tracks) return wish.layout === "row" ? [Array.from({ length: count }, (_, i) => i)] : Array.from({ length: count }, (_, i) => [i]);
  const list: number[][] = [[]];
  let used = 0;
  plan.spans.forEach((span, i) => { if (used + span > plan.tracks!) { list.push([]); used = 0; } used += span; list.at(-1)!.push(i); });
  return list;
}
const usual: PanelRoom[] = [334, 340, 460, 586, 712, 830].flatMap((width) => [104, 137, 150, 236, 339, 560].map((height) => ({ width, height })));
it("rings beside each other have captions of one height, so they stand in one line", () => {
  let several = 0;
  for (const de of [true, false]) for (const [name, [parts, wish]] of Object.entries(widgets(de))) for (const room of usual) {
    const plan = panelPlan(parts, wish, room);
    for (const row of rows(plan, parts.length, wish)) {
      const dials = row.filter((i) => parts[i]!.type === "ring" && plan.faces[i]!.mark && plan.faces[i]!.look === "stack").map((i) => plan.faces[i]!);
      if (dials.length > 1) several++;
      expect(new Set(dials.map((face) => `${face.mark} ${face.rows}`)).size, `${name} ${room.width}x${room.height}`).toBeLessThanOrEqual(1);
      for (const face of dials) expect(face.rows, `${name} ${room.width}x${room.height}`).toBeGreaterThan(0);
    }
  }
  expect(several).toBeGreaterThan(20);
});
it("rings below each other with the name beside them keep one width for all names, so they stand in one line", () => {
  let several = 0;
  for (const de of [true, false]) for (const [parts, wish] of [widgets(de).column!, widgets(de).three!, widgets(de).twelve!]) for (const room of [{ width: 300, height: 500 }, { width: 340, height: 616 }, { width: 460, height: 560 }, { width: 334, height: 339 }]) {
    const { faces } = panelPlan(parts, wish, room), side = faces.filter((face, i) => parts[i]!.type === "ring" && face.look === "side");
    if (side.length > 1) several++;
    if (side.length) expect(side.every((face) => face.wide! > 0)).toBe(true);
    expect(new Set(side.map((face) => `${face.mark} ${face.wide}`)).size).toBeLessThanOrEqual(1);
  }
  expect(several).toBeGreaterThan(2);
});
it("a unit stands below its number where there is room, the same way on all values; a percent sign stays beside it", () => {
  const plan = panelPlan([value("Wärme", "888", "°C"), value("Download", "88,8", "Mbit/s", "graph"), value("Last", "888", "%")], { layout: "row" }, { width: 460, height: 150 });
  expect(plan.faces.map((face) => !!face.under)).toEqual([true, true, false]);
  expect(panelPlan([value("Wärme", "888", "°C"), value("Ping", "888", "ms")], { layout: "row" }, { width: 460, height: 50 }).faces.map((face) => !!face.under)).toEqual([false, false]);
});
it("a name too long for its place anyway does not cost the switch its look nor the button its symbol", () => {
  const lamp: Part = { type: "toggle", text: "Wohnzimmerbeleuchtung" }, scene: Part = { type: "button", text: "Arbeitszimmerbeleuchtung", sign: true };
  for (const [width, height] of [[142, 137], [146, 180], [142, 236]] as const) {
    const { faces } = panelPlan([lamp, scene], { layout: "row" }, { width, height });
    expect(faces.map((face) => [face.mark > 0, face.whole, face.read]), `${width}x${height}`).toEqual([[true, false, true], [true, false, true]]);
  }
});
it("one long name of the person's own costs neither the rings nor the other names", () => {
  const long = value("Arbeitszimmerbeleuchtung", "888", "%", "ring"), others = widgets(true).three![0].slice(0, 2);
  const { faces } = panelPlan([...others, long], { layout: "row" }, { width: 460, height: 150 });
  expect(faces.map((face) => [face.mark > 60, face.whole])).toEqual([[true, true], [true, true], [true, false]]);
});
