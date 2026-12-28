// Something else in place of what a part shows or does: what the person set by hand stays.
import { describe, expect, it } from "vitest";
import { validCustom, type Action, type Block } from "../../custom";
import { asButton, asSwitch, swapped, untouched } from "./swap";

const cpu: Omit<Block, "id"> = { type: "ring", label: "Prozessor", source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100, rules: [{ op: ">", value: "90", color: "#ff9b8f" }] };
const heat: Omit<Block, "id"> = { type: "value", label: "Prozessor-Temperatur", source: { kind: "sensor", id: "/cpu/t" }, unit: "°C", rules: [{ op: ">", value: "85", color: "#ff9b8f" }] };
const mute: Omit<Block, "id"> = { type: "button", label: "Mikro stumm", sign: "micOff", action: { kind: "deck", action: "micMute" } };
const lock: Omit<Block, "id"> = { type: "button", label: "Sperren", sign: "lock", action: { kind: "power", action: "lock" } };
const dnd: Omit<Block, "id"> = { type: "toggle", label: "Nicht stören", source: { kind: "deck", field: "dnd" }, action: { kind: "deck", action: "dnd" } };
const block = (made: Omit<Block, "id">, over: Partial<Block> = {}): Block => ({ id: "b", ...made, ...over });

describe("another value", () => {
  it("brings its unit, range and warning, and keeps the look", () => {
    expect(swapped(block(cpu), cpu, heat, "source")).toEqual({ id: "b", type: "ring", label: "Prozessor-Temperatur", source: heat.source, unit: "°C", min: 0, max: 100, rules: heat.rules });
  });
  it("keeps a name, a colour, a size and rules the person made", () => {
    const own = [{ op: "<" as const, value: "5", hide: true }], before = block(cpu, { label: "Herz", color: "#112233", size: "l", rules: own });
    expect(swapped(before, cpu, heat, "source")).toMatchObject({ label: "Herz", color: "#112233", size: "l", rules: own });
  });
  it("that is said in words brings that along, and a number takes it away again", () => {
    const state: Omit<Block, "id"> = { type: "value", label: "Mikrofon", source: { kind: "audio", field: "micMuted" }, word: true };
    expect(swapped(block(heat), heat, state, "source")).toEqual({ id: "b", ...state });
    expect(swapped(block(state), state, heat, "source")).toEqual({ id: "b", ...heat });
  });
  it("for a text or a button changes only what it reads", () => {
    const text = block({ type: "text", text: "Jetzt {wert}", label: "A" });
    expect(swapped(text, undefined, heat, "source")).toEqual({ ...text, source: heat.source });
    expect(swapped(block(mute), mute, heat, "source")).toEqual({ ...block(mute), source: heat.source });
  });
  it("inside a sum takes the place of one of its values", () => {
    const sum = block({ type: "value", label: "Summe", source: { kind: "formula", expr: "a+b", vars: { a: cpu.source!, b: cpu.source! } } });
    expect(swapped(sum, undefined, heat, "var:b").source).toEqual({ kind: "formula", expr: "a+b", vars: { a: cpu.source, b: heat.source } });
  });
});
describe("another action", () => {
  it("brings its name and symbol, unless the person chose their own", () => {
    expect(swapped(block(mute), mute, lock, "action")).toEqual({ id: "b", ...lock });
    expect(swapped(block(mute, { label: "Psst", sign: "star" }), mute, lock, "action")).toEqual({ id: "b", ...lock, label: "Psst", sign: "star" });
  });
  it("turns a button into a switch where the choice is one", () => {
    expect(swapped(block(mute), mute, dnd, "action")).toEqual({ id: "b", ...dnd });
  });
  it("leaves a switch a switch: its state, name and look stay, only the tap is another one", () => {
    expect(swapped(block(dnd), dnd, lock, "action")).toEqual({ ...block(dnd), action: lock.action });
    // One ready-made switch for another brings its own state; a state the person chose stays.
    const mic: Omit<Block, "id"> = { type: "toggle", label: "Mikro stumm", source: { kind: "audio", field: "micMuted" }, action: { kind: "deck", action: "micMute" } };
    expect(swapped(block(dnd), dnd, mic, "action")).toEqual({ id: "b", ...mic });
    const own = block(dnd, { label: "Lampe", source: { kind: "ha", entity: "light.a" } });
    expect(swapped(own, dnd, mic, "action")).toEqual({ ...own, action: mic.action });
  });
  it("is a button or a switch as the person says, and nothing else of it changes", () => {
    expect(asButton(block(dnd, { size: "l", color: "#112233" }), "bellOff")).toEqual({ id: "b", type: "button", label: "Nicht stören", sign: "bellOff", action: dnd.action, size: "l", color: "#112233" });
    expect(asSwitch(block(mute, { longAction: lock.action }), { kind: "audio", field: "micMuted" })).toEqual({ id: "b", type: "toggle", label: "Mikro stumm", source: { kind: "audio", field: "micMuted" }, action: mute.action, longAction: lock.action });
    // A value it showed already is what the switch shows.
    expect(asSwitch(block(lock, { source: dnd.source }), undefined).source).toEqual(dnd.source);
  });
  it("on a long press, or on a value, adds only the action", () => {
    expect(swapped(block(mute), mute, lock, "longAction")).toEqual({ ...block(mute), longAction: lock.action });
    expect(swapped(block(cpu), cpu, lock, "action")).toEqual({ ...block(cpu), action: lock.action });
  });
  it("no longer comes from a file once it was chosen here; the switch \"Jedes Mal fragen\" is the button's and stays", () => {
    const chosen = { type: "button" as const, label: "Licht", action: { kind: "ha" as const, entity: "light.a" } }, after = (marks: Partial<Action>, what: "action" | "longAction" = "action") => swapped(block({ type: "button", label: "Licht", [what]: { kind: "ha", entity: "light.b", ...marks } }), undefined, chosen, what)[what];
    for (const what of ["action", "longAction"] as const) {
      expect(after({ confirm: true, imported: true }, what)).toEqual(chosen.action);
      expect(after({ confirm: true, imported: "always" }, what)).toEqual({ ...chosen.action, confirm: true });
      expect(after({ confirm: true }, what)).toEqual({ ...chosen.action, confirm: true });
    }
    // A shortcut has the switch itself.
    expect(swapped(block({ type: "button", label: "Licht", action: { ...chosen.action, confirm: true } }), undefined, { type: "button", label: "Chat", action: { kind: "shortcut", id: "s" } }, "action").action).toEqual({ kind: "shortcut", id: "s" });
  });
});
it("every result is one the profile takes", () => {
  for (const from of [cpu, heat, mute, lock, dnd]) for (const to of [cpu, heat]) expect(validCustom({ layout: "row", blocks: [swapped(block(from), from, to, "source")] })).toBe(true);
  for (const from of [cpu, heat, mute, lock, dnd]) for (const to of [mute, lock, dnd]) for (const what of ["action", "longAction"] as const) expect(validCustom({ layout: "row", blocks: [swapped(block(from), from, to, what)] })).toBe(true);
});
it("a widget nobody changed yet gives way at once; one built by hand does not", () => {
  const known = [{ layout: "row" as const, blocks: [block(cpu), block(heat)] }];
  expect(untouched({ layout: "row", blocks: [] }, known)).toBe(true);
  expect(untouched({ layout: "row", blocks: [{ ...block(cpu), id: "x" }, { ...block(heat), id: "y" }] }, known)).toBe(true);
  expect(untouched({ layout: "row", blocks: [block(cpu)] }, known)).toBe(false);
});
