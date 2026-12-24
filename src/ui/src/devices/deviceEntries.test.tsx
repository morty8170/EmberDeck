// A task, a tick or a note from a phone or tablet in the PC's interface (host event "device.entry"): what it changes in the
// profile, and that it is saved at once (fake timers that are never advanced: those of a hidden window are slow), is no undo
// step, and neither overwrites what is being typed on the PC nor is overwritten by it. The bridge is a fake.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceEntry } from "../commands";
import type { Page, Profile, Widget, WidgetConfig } from "../types";

const host = vi.hoisted(() => ({
  listeners: new Map<string, (value: unknown) => void>(),
  calls: [] as { method: string; args: unknown }[],
  profile: null as unknown,
  profileError: null as string | null,
}));
vi.mock("../bridge", () => ({
  nativeAvailable: () => true,
  call: async (method: string, args?: unknown) => {
    host.calls.push({ method, args });
    if (method === "init") return { profile: host.profile, profileError: host.profileError, snapshot: {}, requests: [], notifications: [], version: "0.35.0" };
    return true;
  },
  subscribe: (name: string, listener: (value: unknown) => void) => { host.listeners.set(name, listener); return () => { host.listeners.delete(name); }; },
}));

import { DeckProvider, useDeckActions, useHistory } from "../DeckContext";
import { allPages, newDeviceLayout } from "../deviceLayouts";
import { limits } from "../featureConfig";
import { useDebounced, useWidgetEdit } from "../featureHooks";
import { defaultProfile, validateProfile } from "../profile";
import { cleanup, render } from "../test/dom";
import { withEntry } from "./deviceEntries";

const lists = () => [{ id: "l1", title: "Einkauf", items: [{ id: "i1", text: "Milch", done: false }] }, { id: "l2", title: "Haus", items: [] }];
const card = (id: string, kind: Widget["kind"], x: number, config: WidgetConfig): Widget => ({ id, kind, x, y: 0, w: 4, h: 3, config });
/** Cards on the PC's Start page, and a phone with its own pages. */
function profile(): Profile {
  const p = defaultProfile(), page = (id: string, widgets: Widget[]): Page => ({ id, name: "Eins", widgets });
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } };
  p.layouts.standard = [page("p1", [card("w-list", "checklist", 0, { lists: lists() }), card("w-notes", "notes", 4, { notes: [{ id: "n1", title: "Idee", text: "Text", updated: 5 }] }),
    card("w-empty", "checklist", 8, {})])];
  p.deviceLayouts = [{ ...newDeviceLayout("phone", "Handy"), mode: "custom", pages: [page("q1", [card("own-list", "checklist", 0, { lists: lists() })])] }];
  return validateProfile(p);
}
const configOf = (p: Profile, id: string) => allPages(p).flatMap((page) => page.widgets).find((w) => w.id === id)!.config;
const itemsOf = (p: Profile, id: string, list = 0) => configOf(p, id).lists![list].items;

const task = (widget: string, list = "l1", more: { listTitle?: string } = {}): DeviceEntry => ({ op: "task", widget, list, ...more, item: { id: "i9", text: "Brot" } });
const tick = (done: boolean, item = "i1"): DeviceEntry => ({ op: "tick", widget: "w-list", list: "l1", item: { id: item, text: "Milch" }, done });
const note: DeviceEntry = { op: "note", widget: "w-notes", note: { id: "n9", title: "", text: "Zeile 1\nZeile 2" } };

describe("an entry from a phone or tablet in the profile", () => {
  /** The profile with the entry written, checked like every change. */
  const after = (entry: DeviceEntry, from = profile()) => { const next = structuredClone(from); withEntry(entry)(next); return validateProfile(next); };

  it("a task goes to the end of its list, on the PC's page or on the device's own, and nowhere else", () => {
    for (const [id, other] of [["w-list", "own-list"], ["own-list", "w-list"]]) {
      const next = after(task(id));
      expect(itemsOf(next, id)).toEqual([{ id: "i1", text: "Milch", done: false }, { id: "i9", text: "Brot", done: false }]);
      expect(configOf(next, other)).toEqual({ lists: lists() });
    }
  });

  it("the first task of a card makes its list, a second one that came at the same time joins it", () => {
    const first = after(task("w-empty", "l7", { listTitle: "Aufgaben" }));
    expect(configOf(first, "w-empty").lists).toEqual([{ id: "l7", title: "Aufgaben", items: [{ id: "i9", text: "Brot", done: false }] }]);
    const second = after({ op: "task", widget: "w-empty", list: "l8", listTitle: "Aufgaben", item: { id: "i10", text: "Eier" } }, first);
    expect(configOf(second, "w-empty").lists!.map((l) => [l.id, l.items.map((i) => i.text)])).toEqual([["l7", ["Brot", "Eier"]]]);
  });

  it("a tick is what the device says, never the other way round", () => {
    expect(itemsOf(after(tick(true)), "w-list")[0].done).toBe(true);
    expect(itemsOf(after(tick(false)), "w-list")[0].done).toBe(false);
    expect(itemsOf(after(tick(false), after(tick(true))), "w-list")[0].done).toBe(false);
  });

  it("a note goes to the end of its card", () => {
    vi.useFakeTimers({ now: 1_766_000_000_000 });
    const notes = configOf(after(note), "w-notes").notes!;
    vi.useRealTimers();
    expect(notes.map((n) => n.id)).toEqual(["n1", "n9"]);
    expect(notes[1]).toEqual({ id: "n9", title: "", text: "Zeile 1\nZeile 2", updated: 1_766_000_000_000 });
  });

  it("written twice it is there once (undo keeps several states of the profile)", () => {
    for (const entry of [task("w-list"), task("w-empty", "l7", { listTitle: "Aufgaben" }), tick(true), note]) {
      const write = withEntry(entry), before = profile(), once = structuredClone(before);
      write(once);
      const twice = structuredClone(once);
      write(twice);
      expect(twice).toEqual(once);
      expect(once).not.toEqual(before);
    }
  });

  it("a Discord channel goes to the end of the PC's favourites, at most 12, and away again", () => {
    const channel = (id: number) => ({ id: String(id), name: `Kanal ${id}`, guildId: "900", guildName: "Demo-Server" });
    const keep = (id: number): DeviceEntry => ({ op: "discordFavorite", on: true, channel: channel(id) });
    const drop = (id: number): DeviceEntry => ({ op: "discordFavorite", on: false, channel: { id: String(id) } });
    const two = after(keep(2), after(keep(1)));
    expect(two.settings.discordFavorites).toEqual([channel(1), channel(2)]);
    expect(after(drop(1), two).settings.discordFavorites).toEqual([channel(2)]);
    // There already, gone already, or full as on the PC: nothing changes.
    for (const entry of [keep(1), drop(7)]) expect(after(entry, two)).toEqual(two);
    const full = profile();
    full.settings.discordFavorites = Array.from({ length: 12 }, (_, i) => channel(i + 100));
    expect(after(keep(1), full)).toEqual(full);
  });

  it("changes nothing where the list, the task or the widget is gone, or the card is of another kind", () => {
    const before = profile();
    for (const entry of [task("w-list", "gone"), task("gone"), task("w-notes"), tick(true, "gone"), { ...note, widget: "w-list" } satisfies DeviceEntry])
      expect(after(entry, before)).toEqual(before);
  });

  it("a full card stays as it is: nothing makes room for the entry", () => {
    const full = profile();
    configOf(full, "w-list").lists![0].items = Array.from({ length: limits.items }, (_, i) => ({ id: `i${i + 100}`, text: "voll", done: true }));
    configOf(full, "w-notes").notes = Array.from({ length: limits.notes }, (_, i) => ({ id: `n${i + 100}`, title: "voll", text: "" }));
    for (const entry of [task("w-list"), note]) expect(after(entry, full)).toEqual(full);
  });
});

describe("an entry from a phone or tablet in the running interface", () => {
  let actions: ReturnType<typeof useDeckActions>, history: ReturnType<typeof useHistory>, type: (text: string) => void;
  /** Like the notes card: the text goes into the profile 700 ms after the last key. */
  function Probe() {
    actions = useDeckActions();
    history = useHistory();
    const edit = useWidgetEdit("w-notes");
    type = useDebounced((text: string) => edit((c) => { c.notes![0].text = text; }), 700).schedule;
    return null;
  }
  async function start() {
    await render(<DeckProvider><Probe /></DeckProvider>, { strict: false });
    for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
    host.calls.length = 0;
  }
  const arrives = async (entry: DeviceEntry) => {
    await act(async () => { host.listeners.get("device.entry")?.(entry); });
    for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
  };
  const saves = () => host.calls.filter((c) => c.method === "profile.save").map((c) => c.args as Profile);

  beforeEach(() => {
    vi.useFakeTimers();
    host.listeners.clear();
    host.calls.length = 0;
    host.profile = profile();
    host.profileError = null;
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("is saved at once, and only once", async () => {
    await start();
    await arrives(task("w-list"));
    expect(saves().map((p) => itemsOf(p, "w-list").map((i) => i.text))).toEqual([["Milch", "Brot"]]);
    expect(itemsOf(history.present, "w-list")).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(saves()).toHaveLength(1);
  });

  it("a Discord favourite is saved at once as well", async () => {
    await start();
    await arrives({ op: "discordFavorite", on: true, channel: { id: "301", name: "Lounge", guildId: "901", guildName: "Demo-Server" } });
    expect(saves().map((p) => p.settings.discordFavorites?.map((f) => f.name))).toEqual([["Lounge"]]);
  });

  it("what is being typed on the PC is written first: both are saved", async () => {
    await start();
    await act(async () => { type("gerade getippt"); });
    await arrives(note);
    expect(configOf(saves().at(-1)!, "w-notes").notes!.map((n) => n.text)).toEqual(["gerade getippt", "Zeile 1\nZeile 2"]);
  });

  it("a tick that is there but not saved yet is saved now: the device waits for it", async () => {
    await start();
    await act(async () => { actions.update((p) => { itemsOf(p, "w-list")[0].done = true; }, { entries: true }); });
    expect([itemsOf(history.present, "w-list")[0].done, saves()]).toEqual([true, []]);
    await arrives(tick(true));
    expect(itemsOf(saves().at(-1)!, "w-list")[0].done).toBe(true);
  });

  it("undoing in the layout editor or in the phone and tablet window never takes it back", async () => {
    await start();
    for (const owner of ["panel", "device"] as const) {
      act(() => { actions.setEditing(true, owner); });
      act(() => actions.update((p) => { p.layouts.standard[0].name = "Umbenannt"; }, { history: true }));
      await arrives({ op: "task", widget: "w-list", list: "l1", item: { id: `i-${owner}`, text: owner } });
      expect(history.past).toHaveLength(1);
      act(() => actions.undo());
      expect(history.present.layouts.standard[0].name).toBe("Eins");
      expect(itemsOf(history.present, "w-list").at(-1)!.text).toBe(owner);
      act(() => actions.redo());
      expect(itemsOf(history.present, "w-list").at(-1)!.text).toBe(owner);
      act(() => actions.undo());
      act(() => { actions.setEditing(false, owner); });
    }
  });

  it("nothing is written over a saved profile that could not be read", async () => {
    host.profile = null;
    host.profileError = "Profil ist beschädigt.";
    await start();
    await arrives(task("w-list"));
    expect(saves()).toEqual([]);
  });
});
