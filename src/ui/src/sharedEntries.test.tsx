// What is written by hand in checklists and notes cards is never lost on the way (sharedEntries.ts): a card that is being
// written in takes in what comes from elsewhere, and nothing but the card itself and a device's entry changes what it says –
// not its settings, not "Verwerfen", not bringing it back. And a list or note is the same one on the PC and on every phone and
// tablet with pages of its own. On the real profile with its real history (test/deskHost.ts); devices, names and texts are
// invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceEntry } from "./commands";
import type { Page, Profile, Widget, WidgetConfig } from "./types";

vi.mock("./bridge", async (original) => ({ ...(await original<object>()), ...(await import("./test/deskHost")).deskBridge }));

import { allPages } from "./deviceLayouts";
import { useProfile } from "./DeckContext";
import { CardSettings } from "./devices/studio/CardSettings";
import { WidgetSettings } from "./dialogs";
import { limits, type Checklist, type Note } from "./featureConfig";
import { useOwnCopy } from "./featureHooks";
import { discardSession, sessionChanged } from "./layoutEdit";
import { panelTarget } from "./layoutTarget";
import { ChecklistWidget, NotesWidget } from "./NotesWidgets";
import { loadRepairedProfile, loadSavedProfile, profileSchema, validateProfile } from "./profile";
import { mergeLists, mergeNotes, sharingEntries } from "./sharedEntries";
import { host, resetHost, send } from "./test/deskHost";
import { allByRole, cleanup, click, getByRole, render, type } from "./test/dom";
import { deck, layoutOf, now, open, own, pc, phone, press, profile, room } from "./test/studioDesk";
import { confirmArmMs } from "./twoStep";

const task = (id: string, text: string, done = false) => ({ id, text, done });
const shopping = (): Checklist => ({ id: "l1", title: "Einkauf", items: [task("i1", "Milch"), task("i2", "Eier")] });
const idea = (): Note => ({ id: "n1", title: "Idee", text: "Text", updated: 5 });

describe("a card's own copy of its lists and notes", () => {
  it("takes in what comes from elsewhere, and what is being typed stays", () => {
    const typed: Checklist[] = [{ ...shopping(), title: "Einkaufen", items: [task("i1", "Milch und"), task("i2", "Eier")] }];
    const added: Checklist[] = [{ ...shopping(), items: [task("i1", "Milch", true), task("i2", "Eier"), task("i9", "Brot")] }, { id: "l2", title: "Haus", items: [] }];
    expect(mergeLists(typed, [shopping()], added)).toEqual([{ id: "l1", title: "Einkaufen", items: [task("i1", "Milch und", true), task("i2", "Eier"), task("i9", "Brot")] }, { id: "l2", title: "Haus", items: [] }]);
    const note: Note = { id: "n9", title: "", text: "Vom Handy", updated: 9 };
    expect(mergeNotes([{ ...idea(), text: "Text, weiter" }], [idea()], [idea(), note])).toEqual([{ ...idea(), text: "Text, weiter" }, note]);
  });

  it("is not set back by what was written here a moment ago and comes back", () => {
    const text = (value: string): Checklist[] => [{ ...shopping(), items: [task("i1", value)] }];
    expect(mergeLists(text("Milch!!"), text("Milch"), text("Milch!"))).toEqual(text("Milch!!"));
    expect(mergeNotes([{ ...idea(), text: "abc" }], [{ ...idea(), text: "a" }], [{ ...idea(), text: "ab", updated: 6 }])).toEqual([{ ...idea(), text: "abc" }]);
    expect(mergeLists([], [shopping()], [])).toEqual([]);
  });

  it("follows what is deleted or put in another order elsewhere, but never drops what only it has", () => {
    const [milk, eggs] = shopping().items, bread = task("i9", "Brot");
    expect(mergeLists([shopping()], [shopping()], [{ ...shopping(), items: [eggs, milk] }])[0].items).toEqual([eggs, milk]);
    expect(mergeLists([{ ...shopping(), items: [milk, eggs, bread] }], [shopping()], [{ ...shopping(), items: [eggs] }])[0].items).toEqual([eggs, bread]);
    expect(mergeLists([{ ...shopping(), items: [milk, eggs, bread] }], [shopping()], [])).toEqual([{ ...shopping(), items: [bread] }]);
    expect(mergeNotes([{ ...idea(), text: "anders" }], [idea()], [])).toEqual([{ ...idea(), text: "anders" }]);
  });

  it("is the profile's again while nothing is written in the card", async () => {
    let copy: Note[] = [], write: (next: Note[]) => void;
    function Card({ saved, busy }: { saved: Note[]; busy: boolean }) { [copy, write] = useOwnCopy(saved, busy, mergeNotes); return null; }
    await render(<Card saved={[idea()]} busy />);
    await act(async () => write([{ ...idea(), text: "getippt" }]));
    const more: Note = { id: "n2", title: "", text: "Vom Handy" };
    await render(<Card saved={[idea(), more]} busy />);
    expect(copy.map((n) => n.text)).toEqual(["getippt", "Vom Handy"]);
    await render(<Card saved={[idea()]} busy={false} />);
    expect(copy).toEqual([idea()]);
    cleanup();
  });
});

const card = (id: string, kind: Widget["kind"], x: number, config: WidgetConfig): Widget => ({ id, kind, x, y: 0, w: 4, h: 3, config });
const page = (id: string, widgets: Widget[]): Page => ({ id, name: "Eins", widgets });
/** A PC with a checklist, a notes card and a clock, and a phone with a checklist of its own. */
const start = () => pc([own({ pages: [page("own-1", [card("own-list", "checklist", 0, { lists: [{ id: "l5", title: "Handy", items: [task("i5", "Anrufen")] }] }), card("own-clock", "clock", 4, {})])] })], (p) => {
  p.layouts.standard = [page("p1", [card("w-list", "checklist", 0, { lists: [shopping()] }), card("w-notes", "notes", 4, { notes: [idea()] }), card("w-clock", "clock", 8, {})])];
});
const configOf = (id: string, p: Profile = profile) => allPages(p).flatMap((all) => all.widgets).find((w) => w.id === id)?.config;
const tasks = (id: string) => configOf(id)?.lists?.flatMap((list) => list.items.map((item) => item.text));
/** The phone adds "Brot". */
const bread = (widget: string, list: string, id = "i9"): Promise<void> => now(() => send("device.entry", { op: "task", widget, list, item: { id, text: "Brot" } } satisfies DeviceEntry));

/** The settings of a card, opened as in the app: with the card as the profile has it now. */
function Settings({ id }: { id: string }) {
  const widget = useProfile().layouts.standard[0].widgets.find((w) => w.id === id);
  return widget ? <WidgetSettings mode="standard" pageId="p1" widget={widget} onClose={() => undefined} /> : null;
}

describe("an entry from a phone while its card is written otherwise on the PC", () => {
  beforeEach(resetHost);
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("stays when an option is changed in settings opened before it came", async () => {
    await open([], { from: start(), show: <Settings id="w-list" /> });
    await bread("w-list", "l1");
    await click(getByRole("switch", "Fortschrittsbalken"));
    await click(getByRole("button", "Fertig"));
    expect([configOf("w-list")!.showProgress, tasks("w-list")]).toEqual([false, ["Milch", "Eier", "Brot"]]);
  });

  it("stays when an option is changed beside a phone's card", async () => {
    await open([phone({ layoutId: "dl-own" })], { from: start(), show: <CardSettings /> });
    await now(() => room.studio.configure("own-list"));
    await bread("own-list", "l5");
    await click(getByRole("switch", "Fortschrittsbalken"));
    expect([configOf("own-list")!.showProgress, tasks("own-list")]).toEqual([false, ["Anrufen", "Brot"]]);
  });

  it("is in a copy of the card, and in the card when it is removed and brought back", async () => {
    await open([], { from: start(), show: <Settings id="w-list" /> });
    await click(getByRole("switch", "Fortschrittsbalken"));
    await bread("w-list", "l1");
    await click(getByRole("button", "Duplizieren"));
    const copy = profile.layouts.standard[0].widgets.at(-1)!;
    expect([copy.id === "w-list", tasks(copy.id)]).toEqual([false, ["Milch", "Eier", "Brot"]]);
    await click(getByRole("button", "Entfernen"));
    await act(async () => { await new Promise((done) => setTimeout(done, confirmArmMs + 30)); });
    await click(getByRole("button", "Entfernen", getByRole("dialog", /entfernen\?$/)));
    expect(configOf("w-list")).toBeUndefined();
    await press();
    expect([configOf("w-list")!.showProgress, tasks("w-list")]).toEqual([false, ["Milch", "Eier", "Brot"]]);
  });

  it("stays when arranging the pages of the PC is discarded, also in a card taken away meanwhile", async () => {
    await open([], { from: start() });
    const target = () => panelTarget(profile, deck.update, { portrait: false, columns: 12 }, 8), before = structuredClone(profile.layouts.standard);
    await now(() => deck.setEditing(true));
    await bread("w-list", "l1");
    // Nothing is arranged yet, so there is nothing to discard.
    expect(sessionChanged(before, profile.layouts.standard)).toBe(false);
    await now(() => target().write((pages) => pages.map((all) => ({ ...all, name: "Zwei", widgets: all.widgets.filter((w) => w.id !== "w-list") }))));
    expect([configOf("w-list"), sessionChanged(before, profile.layouts.standard)]).toEqual([undefined, true]);
    await now(() => discardSession(target(), before));
    expect([profile.layouts.standard[0].name, tasks("w-list"), sessionChanged(before, profile.layouts.standard)]).toEqual(["Eins", ["Milch", "Eier", "Brot"], false]);
  });

  it("stays when arranging a phone's pages is discarded, also in a card taken away meanwhile", async () => {
    await open([phone({ layoutId: "dl-own" })], { from: start() });
    await bread("own-list", "l5");
    expect(room.canDiscard).toBe(false);
    await now(() => room.studio.remove("own-list"));
    expect([layoutOf().pages![0].widgets.map((w) => w.id), room.canDiscard]).toEqual([["own-clock"], true]);
    await now(() => room.discard());
    expect([layoutOf().pages![0].widgets.map((w) => w.id), tasks("own-list"), room.canDiscard]).toEqual([["own-list", "own-clock"], ["Anrufen", "Brot"], false]);
  });
});

describe("the same list or note on the PC and on phones and tablets with pages of their own", () => {
  const lists = (): Checklist[] => [shopping(), { id: "l2", title: "Haus", items: [] }];
  const cards = (owner: string, more: WidgetConfig = {}) => [card(`${owner}-list`, "checklist", 0, { lists: lists() }), card(`${owner}-notes`, "notes", 4, { notes: [idea()], ...more })];
  /** The PC's cards and their copies on a phone and a tablet. */
  const shared = (change?: (p: Profile) => void) => pc([own({ pages: [page("own-1", cards("phone", { noteSize: "l" }))] }), own({ id: "dl-two", form: "tablet", pages: [page("two-1", cards("tablet"))] })],
    (p) => { p.layouts.standard = [page("p1", cards("pc"))]; change?.(p); });
  const all = ["pc", "phone", "tablet"];
  /** What was written in one card, as the profile then is. */
  const written = (id: string, write: (config: WidgetConfig) => void, from = shared()) => {
    const next = structuredClone(from);
    sharingEntries((p) => write(configOf(id, p)!))(next);
    return validateProfile(next);
  };

  it("what is done in one is done in all, whichever it was", () => {
    const edits: ((of: Checklist[]) => unknown)[] = [
      ([first]) => first.items.push(task("i9", "Brot")), ([first]) => { first.items[0].done = true; }, ([first]) => { first.items[0].text = "Hafermilch"; }, ([first]) => first.items.shift(),
      ([first]) => first.items.reverse(), ([first]) => { first.title = "Markt"; }, (of) => of.push({ id: "l9", title: "Garten", items: [task("i8", "Hecke")] }), (of) => of.shift(),
    ];
    for (const from of all) for (const change of edits) {
      const next = written(`${from}-list`, (config) => { change(config.lists!); }), expected = lists();
      change(expected);
      for (const to of all) expect(configOf(`${to}-list`, next)).toEqual({ lists: expected });
    }
    const notes: ((of: Note[]) => unknown)[] = [([first]) => Object.assign(first, { title: "Plan", text: "Neu", updated: 9 }), (of) => of.push({ id: "n2", title: "", text: "Zweite", updated: 9 }), (of) => of.pop()];
    for (const from of all) for (const change of notes) {
      const next = written(`${from}-notes`, (config) => { change(config.notes!); }), expected = [idea()];
      change(expected);
      // How large it is written stays the matter of each card.
      expect(all.map((to) => configOf(`${to}-notes`, next))).toEqual([{ notes: expected }, { notes: expected, noteSize: "l" }, { notes: expected }]);
    }
  });

  it("a copy of a card on the same pages stays a list of its own, and one that went its own way gets nothing from a phone", () => {
    const twice = shared((p) => { p.layouts.standard.push(page("p2", [card("pc-copy", "checklist", 0, { lists: lists() })])); });
    const apart = written("pc-copy", (config) => { config.lists![0].items[1].done = true; }, twice);
    expect(configOf("pc-list", apart)).toEqual({ lists: lists() });
    const next = written("phone-list", (config) => { config.lists![0].items[0].done = true; }, validateProfile({ ...apart, deviceLayouts: twice.deviceLayouts }));
    expect(["pc-list", "pc-copy"].map((id) => configOf(id, next)!.lists![0].items.map((item) => item.done))).toEqual([[true, false], [false, true]]);
  });

  it("a note that says something else there is neither replaced nor deleted", () => {
    const from = shared((p) => { configOf("phone-notes", p)!.notes![0].text = "Nur am Handy"; });
    const renamed = written("pc-notes", (config) => { Object.assign(config.notes![0], { title: "Plan", text: "Neu" }); }, from);
    expect(["phone", "tablet"].map((id) => configOf(`${id}-notes`, renamed)!.notes!.map((note) => [note.title, note.text]))).toEqual([[["Plan", "Nur am Handy"]], [["Plan", "Neu"]]]);
    const gone = written("pc-notes", (config) => { config.notes = []; }, from);
    expect(["phone", "tablet"].map((id) => configOf(`${id}-notes`, gone)!.notes!.length)).toEqual([1, 0]);
  });

  it("a full card leaves out what has no room there, and a card with other lists stays as it is", () => {
    const from = shared((p) => {
      configOf("phone-list", p)!.lists![0].items.push(...Array.from({ length: limits.items - 2 }, (_, i) => task(`x${i}`, "voll")));
      configOf("tablet-list", p)!.lists = [{ id: "l7", title: "Einkauf", items: [task("i7", "Milch")] }];
    });
    const next = written("pc-list", (config) => { config.lists![0].items.push(task("i9", "Brot")); }, from);
    expect(configOf("pc-list", next)!.lists![0].items).toHaveLength(3);
    for (const id of ["phone-list", "tablet-list"]) expect(configOf(id, next)).toEqual(configOf(id, from));
  });

  describe("in the running interface", () => {
    beforeEach(resetHost);
    afterEach(() => { cleanup(); vi.useRealTimers(); });

    it("an entry from the phone is on the PC and on the tablet, saved in one go", async () => {
      await open([phone({ layoutId: "dl-own" })], { from: shared() });
      host.saved = undefined;
      await bread("phone-list", "l1");
      expect(all.map((id) => tasks(`${id}-list`))).toEqual(all.map(() => ["Milch", "Eier", "Brot"]));
      expect(host.saved, "saved at once").toBeDefined(); // (configOf without a profile would look at the running one)
      expect(tasks("tablet-list")).toEqual(configOf("tablet-list", host.saved as unknown as Profile)!.lists!.flatMap((list) => list.items.map((item) => item.text)));
      const before = profile;
      await now(() => deck.update((p) => { configOf("pc-list", p)!.lists![0].items[0].done = false; }, { entries: true }));
      expect(profile).toBe(before);
    });

    /** The real cards of the PC, and the phone's as the studio shows them for writing; saved a moment after the last key. */
    const Cards = ({ of }: { of: "list" | "notes" }) => allPages(useProfile()).flatMap((p) => p.widgets).filter((w) => [`pc-${of}`, `phone-${of}`].includes(w.id))
      .map((w) => <section key={w.id} id={w.id}>{of === "list" ? <ChecklistWidget widget={w} /> : <NotesWidget widget={w} />}</section>);
    const on = (id: string) => document.getElementById(id)!;
    // Stepped: on a busy PC the moment after the last key was over before the test looked at what is not saved yet.
    const stepped = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pause = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

    it("nothing is lost while a card of the same list is being typed in on the PC", async () => {
      await open([phone({ layoutId: "dl-own" })], { from: shared(), show: <Cards of="list" /> });
      const milk = () => allByRole("textbox", on("pc-list")).find((field) => (field as HTMLInputElement).value.startsWith("Milch"))!;
      await click(getByRole("button", "Liste bearbeiten", on("pc-list")));
      stepped();
      await type(milk(), "Milch, 2 l");
      await bread("phone-list", "l1");
      await type(milk(), "Milch, 3 l");
      // A tick in the phone's card before the last words are saved.
      await click(getByRole("checkbox", "Eier", on("phone-list")));
      expect(tasks("pc-list")).toEqual(["Milch, 2 l", "Eier", "Brot"]);
      await pause(620);
      expect(all.map((id) => configOf(`${id}-list`)!.lists![0].items)).toEqual(all.map(() => [task("i1", "Milch, 3 l"), task("i2", "Eier", true), task("i9", "Brot")]));
    });

    it("nor while a note is", async () => {
      await open([phone({ layoutId: "dl-own" })], { from: shared(), show: <Cards of="notes" /> });
      await click(getByRole("button", "Idee bearbeiten", on("pc-notes")));
      stepped();
      await type(getByRole("textbox", "Notiztext"), "Text, weiter");
      await now(() => send("device.entry", { op: "note", widget: "phone-notes", note: { id: "n9", title: "", text: "Vom Handy" } } satisfies DeviceEntry));
      await type(getByRole("textbox", "Notiztext"), "Text, fertig");
      await pause(820);
      expect(all.map((id) => configOf(`${id}-notes`)!.notes!.map((n) => n.text))).toEqual(all.map(() => ["Text, fertig", "Vom Handy"]));
    });

    it("a card duplicated on the PC or for the phone is a list of its own from the start", async () => {
      await open([phone({ layoutId: "dl-own" })], { from: shared(), show: <Settings id="pc-list" /> });
      const last = (pages: Page[]) => pages[0].widgets.at(-1)!.id;
      await click(getByRole("button", "Duplizieren"));
      await now(() => room.studio.duplicate("phone-list"));
      const twins = [last(profile.layouts.standard), last(layoutOf().pages!)];
      expect(twins.map(tasks)).toEqual([["Milch", "Eier"], ["Milch", "Eier"]]);
      await bread("phone-list", "l1");
      expect(["pc-list", "phone-list", ...twins].map(tasks)).toEqual([["Milch", "Eier", "Brot"], ["Milch", "Eier", "Brot"], ["Milch", "Eier"], ["Milch", "Eier"]]);
    });

    it("stays when the first pages of its own are taken back, and when they come again", async () => {
      await open([phone()], { from: pc([], (p) => { p.layouts.standard = [page("p1", cards("pc"))]; }) });
      await now(() => room.addPage());
      const copy = profile.deviceLayouts![0].pages![0].widgets.find((w) => w.kind === "checklist")!.id;
      await bread(copy, "l1");
      await now(() => room.undo());
      expect([configOf(copy), tasks("pc-list")]).toEqual([undefined, ["Milch", "Eier", "Brot"]]);
      await bread("pc-list", "l1", "i10");
      await now(() => room.redo());
      expect([copy, "pc-list"].map(tasks)).toEqual([["Milch", "Eier", "Brot", "Brot"], ["Milch", "Eier", "Brot", "Brot"]]);
      await now(() => room.discard());
      expect([configOf(copy), tasks("pc-list")]).toEqual([undefined, ["Milch", "Eier", "Brot", "Brot"]]);
    });
  });

  it("a profile from before gets the devices' copies up to date once, where it is clear which card they are of", () => {
    const old = (change?: (p: Profile) => void) => shared((p) => {
      p.settings.schema = 10;
      Object.assign(configOf("pc-list", p)!, { lists: [{ ...shopping(), items: [task("i2", "Eier", true), task("i3", "Käse")] }, { id: "l3", title: "Neu", items: [] }], showDone: false });
      configOf("pc-notes", p)!.notes![0].text = "Weitergeschrieben";
      change?.(p);
    });
    for (const load of [loadSavedProfile, (value: unknown) => loadRepairedProfile(value).profile]) {
      const next = load(old());
      expect(next.settings.schema).toBe(profileSchema);
      for (const id of ["phone", "tablet"]) expect([configOf(`${id}-list`, next), configOf(`${id}-notes`, next)!.notes]).toEqual([{ lists: configOf("pc-list", old())!.lists }, configOf("pc-notes", old())!.notes]);
      // Two cards of the PC that say different things: nobody knows which one it was.
      const two = old((p) => { p.layouts.gaming.push(page("p9", [card("pc-copy", "checklist", 0, { lists: lists() })])); });
      expect(configOf("phone-list", load(two))).toEqual({ lists: lists() });
      // Once: what differs later was written that way.
      const later = { ...old(), settings: { ...old().settings, schema: profileSchema } };
      expect(configOf("phone-list", load(later))).toEqual({ lists: lists() });
    }
  });
});
