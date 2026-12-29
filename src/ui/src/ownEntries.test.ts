// Entries of one place go with the last thing that names them, in the same step, and come back with it.
import { describe, expect, it } from "vitest";
import type { Block } from "./custom";
import { namedShortcuts, tidyingOwn } from "./ownEntries";
import { commit, defaultProfile, newWidget, undo } from "./profile";
import { shareableProfile } from "./profileShare";
import type { DeviceLayout, Page, Profile, Shortcut, Widget } from "./types";

const entry = (id: string, over: Partial<Shortcut> = {}): Shortcut => ({ id, label: id, type: "volume", target: "output", value: 30, own: true, ...over });
const button = (id: string): Block => ({ id: `b-${id}`, type: "button", label: id, action: { kind: "shortcut", id } });
const card = (id: string, ...ids: string[]): Widget => ({ ...newWidget("custom"), id, config: { custom: { layout: "row", blocks: ids.map(button) } } });
const page = (id: string, ...widgets: Widget[]): Page => ({ id, name: id, widgets });
const profileOf = (change: (p: Profile) => void): Profile => { const p = defaultProfile(); change(p); return p; };
const ids = (p: Profile) => p.shortcuts.map(({ id }) => id);
/** As DeckContext does it: a copy, the change, one step. */
function after(p: Profile, change: (p: Profile) => void, gone = new Map<string, Shortcut>()) { const next = structuredClone(p); tidyingOwn(change, gone)(next); return next; }

describe("an entry of one place", () => {
  const start = () => profileOf((p) => {
    p.shortcuts = [entry("one"), entry("two"), entry("shared"), entry("card", { own: undefined })];
    p.layouts.standard = [page("a", card("w1", "one", "shared"), card("w2", "two")), page("b", card("w3", "shared"))];
    p.settings.widgetTemplates = [{ id: "t", name: "Vorlage", custom: { layout: "row", blocks: [button("two")] } }];
  });
  it("goes with its card, its page or its template, once nothing else names it", () => {
    const without = after(start(), (p) => { p.layouts.standard[0]!.widgets.shift(); });
    expect(ids(without)).toEqual(["two", "shared", "card"]);
    const page = after(start(), (p) => { p.layouts.standard.shift(); });
    expect(ids(page)).toEqual(["two", "shared", "card"]);
    expect(ids(after(page, (p) => { p.settings.widgetTemplates = []; }))).toEqual(["shared", "card"]);
  });
  it("one step back brings the card and what its buttons do", () => {
    const before = start(), history = commit({ past: [], present: before, future: [] }, after(before, (p) => { p.layouts.standard = [page("c")]; p.settings.widgetTemplates = []; }));
    expect(ids(history.present)).toEqual(["card"]);
    expect(undo(history).present).toEqual(before);
  });
  it("comes back with a change that puts the card back, as the messages do", () => {
    const gone = new Map<string, Shortcut>(), before = start(), removed = before.layouts.standard[0]!.widgets[0]!, without = after(before, (p) => { p.layouts.standard[0]!.widgets.shift(); }, gone);
    const back = after(without, (p) => { p.layouts.standard[0]!.widgets.unshift(structuredClone(removed)); }, gone);
    expect(back.shortcuts.find(({ id }) => id === "one")).toEqual(entry("one"));
    expect(ids(back).sort()).toEqual(ids(before).sort());
  });
  it("stays while a page nobody sees names it: a layout that shows the PC's pages again keeps its own", () => {
    const p = profileOf((p) => { p.shortcuts = [entry("held")]; p.layouts.standard = [page("a", card("w", "held"))]; p.deviceLayouts = [{ id: "d", name: "Handy", form: "phone", mode: "auto", pages: [page("x", card("y", "held"))] } as unknown as DeviceLayout]; });
    expect(ids(after(p, (p) => { p.layouts.standard = [page("c")]; }))).toEqual(["held"]);
  });
  it("one nothing named before stays: it is in the settings, and the person decides", () => {
    const p = profileOf((p) => { p.shortcuts = [entry("lost"), entry("one")]; p.layouts.standard = [page("a", card("w", "one"))]; });
    expect(ids(after(p, (p) => { p.layouts.standard = [page("c")]; }))).toEqual(["lost"]);
  });
  it("of a program that is switched off is still named", () => {
    const p = profileOf((p) => { p.shortcuts = [entry("key")]; p.layouts.standard = [page("a", { ...newWidget("shortcuts"), id: "s", config: { programs: [{ exe: "demo", name: "Demo", shortcuts: ["key"] }] } })]; });
    const off = after(p, (p) => { p.layouts.standard[0]!.widgets[0]!.config.programsOff = true; });
    expect([[...namedShortcuts(off)], ids(off)]).toEqual([["key"], ["key"]]);
  });
});

it("a profile for sharing leaves the buttons of a program behind with the program: they would say what somebody does in it", () => {
  const p = profileOf((p) => {
    p.shortcuts = [entry("key", { label: "Geheimes Kürzel", type: "hotkey", target: "CTRL+K" }), entry("mine"), entry("card", { own: undefined })];
    p.layouts.standard = [page("a", { ...newWidget("shortcuts"), id: "s", config: { programs: [{ exe: "demo", name: "Demo", shortcuts: ["key"] }] } }, card("w", "mine"))];
  });
  expect(ids(shareableProfile(p))).toEqual(["mine", "card"]);
});
