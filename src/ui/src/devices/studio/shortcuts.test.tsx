// A shortcuts card and an own widget of a device, changed together with the shortcuts of the profile (store.ts, changeShortcuts), on the
// real profile. Devices and names are invented.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../../test/deskHost")).deskBridge }));
import { putEntry } from "../../editor/custom/ownEntry";
import { addShortcut, changeShortcut, moveShortcut, removeShortcut } from "../../editor/shortcuts/shortcutDoc";
import { resetHost } from "../../test/deskHost";
import { cleanup } from "../../test/dom";
import { deck, now, open, own, pc, phone, profile, room, widget } from "../../test/studioDesk";
import type { Profile, Shortcut } from "../../types";

const web = (id: string): Shortcut => ({ id, label: id, type: "url", target: `https://example.com/${id}` }), loud = (id: string, value: number): Shortcut => ({ id, label: "Laut", type: "volume", target: "output", value, own: true });
const start = (p: Profile) => {
  p.shortcuts = [web("a"), web("b"), web("c"), loud("e", 30)];
  p.layouts.standard[0]!.widgets = [widget("w-short", "shortcuts", 0, 0), { ...widget("w-own", "custom", 6, 0), config: { custom: { layout: "row", blocks: [{ id: "x", type: "button", label: "Laut", action: { kind: "shortcut", id: "e" } }] } } }];
};
const card = (kind: string) => room.studio.set.pages.flatMap((page) => page.widgets).find((w) => w.kind === kind)!, ids = () => profile.shortcuts.map(({ id }) => id);
beforeEach(resetHost);
afterEach(cleanup);

it("another choice makes the pages its own; two changes in one moment both count, and the steps lead back", async () => {
  await open([phone()], { from: pc([], start) });
  await now(() => { room.studio.changeShortcuts(card("shortcuts").id, (d) => removeShortcut(d, "b")); room.studio.changeShortcuts(card("shortcuts").id, (d) => moveShortcut(d, "c", 0)); });
  expect([card("shortcuts").config.shortcutIds, profile.layouts.standard[0]!.widgets[0]!.config.shortcutIds, ids()]).toEqual([["c", "a"], undefined, ["a", "b", "c", "e"]]);
  await now(() => { room.undo(); });
  await now(() => { room.undo(); });
  expect([card("shortcuts").config.shortcutIds, ids()]).toEqual([undefined, ["a", "b", "c", "e"]]);
});
it("a card added empty, by a tap or by hand, opens its editor at once; one that comes filled does not", async () => {
  const asked: { id: string; device?: boolean }[] = [], hear = (event: Event) => { asked.push((event as CustomEvent<{ id: string; device?: boolean }>).detail); };
  window.addEventListener("emberdeck:edit-widget", hear);
  const added = () => room.studio.set.pages.flatMap((page) => page.widgets).find((w) => w.id === room.studio.selected)!, soon = () => now(() => new Promise((done) => setTimeout(done, 20)));
  try {
    await open([phone()], { from: pc([], start) });
    await now(() => { room.studio.add({ kind: "shortcuts", config: { shortcutIds: [] } }); });
    await soon();
    expect([added().config, asked.map(({ id, device }) => [id, device])]).toEqual([{ shortcutIds: [] }, [[added().id, true]]]);
    await now(() => { room.studio.add({ kind: "custom", config: {} }); });
    await soon();
    expect(asked.at(-1)).toMatchObject({ id: added().id, device: true });
    expect([added().kind, asked.length]).toEqual(["custom", 2]);
    await now(() => { room.studio.add({ kind: "shortcuts", config: { shortcutIds: ["a"] } }); });
    await now(() => { room.studio.add({ kind: "notes" }); });
    await soon();
    expect(asked.length).toBe(2);
    // The PC's own cards are what they were.
    expect(profile.layouts.standard[0]!.widgets.map(({ id }) => id)).toEqual(["w-short", "w-own"]);
  } finally { window.removeEventListener("emberdeck:edit-widget", hear); }
});
it("a button itself is the same one everywhere and makes no copy of the pages", async () => {
  await open([phone()], { from: pc([], start) });
  await now(() => { room.studio.changeShortcuts(card("shortcuts").id, (d) => changeShortcut(d.profile, d.profile, "a", (one) => ({ ...one, label: "Neu" }))); });
  expect([profile.shortcuts[0]!.label, profile.deviceLayouts?.some(({ mode }) => mode === "custom") ?? false]).toEqual(["Neu", false]);
});
it("a new button and a change on the PC in the same moment are both there", async () => {
  await open([phone({ layoutId: "dl-own" })], { from: pc([own({ pages: [{ id: "o", name: "Eigene", widgets: [{ ...widget("d-short", "shortcuts", 0, 0), config: { shortcutIds: ["a", "b"] } }] }] })], start) });
  await now(() => { room.studio.changeShortcuts("d-short", (d) => addShortcut(d, web("n"))); deck.update((p) => { p.shortcuts.find(({ id }) => id === "a")!.label = "Vom PC"; }); });
  expect([profile.shortcuts[0]!.label, card("shortcuts").config.shortcutIds, ids().includes("n")]).toEqual(["Vom PC", ["a", "b", "n"], true]);
});
it("what a button of an own widget does there is that device's; the PC's goes on, and nothing is left over", async () => {
  await open([phone()], { from: pc([], start) });
  const change = (value: number, id: string) => room.studio.changeShortcuts(card("custom").id, ({ config, profile: p }) => { putEntry(p, p, loud(id, value)); config.custom!.blocks[0]!.action = { kind: "shortcut", id }; });
  await now(() => { change(40, "n1"); });
  await now(() => { change(50, "n2"); });
  expect([ids(), card("custom").config.custom!.blocks[0]!.action, profile.layouts.standard[0]!.widgets[1]!.config.custom!.blocks[0]!.action]).toEqual([["a", "b", "c", "e", "n2"], { kind: "shortcut", id: "n2" }, { kind: "shortcut", id: "e" }]);
});
