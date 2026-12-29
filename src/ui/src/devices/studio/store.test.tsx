// The state of the window "Handy & Tablet" (store.ts) on the real profile with its real history (DeckContext.tsx) and a host
// that answers like the real one: which device stands on the stage and how it is drawn there, what a change writes, and what
// a step back, "Änderungen verwerfen" and "Wie am PC" bring back. The bars, a gesture (drag.test.ts) and the arithmetic of
// the pages (devices/layout) have tests of their own. Devices, names and pages are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../../test/deskHost")).deskBridge }));

import type { DeviceDefaults, RemoteDeviceInfo } from "../../commands";
import { maxDeviceLayouts, phoneMinSize } from "../../deviceLayouts";
import { scopeNames } from "../../remote/scopes";
import { host, resetHost } from "../../test/deskHost";
import { cleanup } from "../../test/dom";
import { randomProfile } from "../../test/randomLayouts";
import { answer, asked, choose, deck, give, kinds, layoutOf, messages, now, open, own, ownPages, pc, phone, press, profile, room, second, tablet, tell, texts, widget, writes } from "../../test/studioDesk";
import type { DeviceLayout, Page } from "../../types";
import { addToPage, moveBy, resizeTo, widgetOf } from "../layout/model";
import type { PageSet } from "../layout/types";

const drawn = () => [`${room.size.width} × ${room.size.height}`, room.studio.side];

beforeEach(resetHost);
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("which device stands on the stage", () => {
  it("is the connected one seen last, and stays when another one connects", async () => {
    const off = tablet({ connected: false, lastSeen: "2026-12-13T12:00:00Z" });
    await open([phone(), second({ lastSeen: "2026-12-13T11:00:00Z" }), off]);
    expect(room.device?.name).toBe("Zweites Handy");
    await choose(phone());
    await tell([phone(), second(), { ...off, connected: true }]);
    expect(room.device?.name).toBe("Testgerät");
    // Removed on the PC: one of the others takes its place, by the same rule.
    await tell([second(), { ...off, connected: true }]);
    expect(room.device?.name).toBe("Küchentablet");
  });

  it("is the one asked for as soon as it is in the list, until somebody chooses another", async () => {
    const asleep = second({ connected: false });
    await open([phone()], { prefer: asleep.id });
    expect(room.device?.name).toBe("Testgerät");
    await tell([phone(), asleep]);
    expect(room.device?.name).toBe("Zweites Handy");
    await choose(phone());
    await tell([phone(), { ...asleep, connected: true }]);
    expect(room.device?.name).toBe("Testgerät");
    await now(() => give({ prefer: asleep.id, openCount: 1 }));
    expect(room.device?.name).toBe("Zweites Handy");
  });

  it("is a typical phone or tablet while nothing is paired; the first device takes its place", async () => {
    await open([]);
    expect([room.choice, room.studio.device.name, ...drawn()]).toEqual([{ kind: "sample", form: "phone" }, "Handy", "390 × 844", "portrait"]);
    await now(() => room.choose({ kind: "sample", form: "tablet" }));
    expect([room.studio.device.name, ...drawn()]).toEqual(["Tablet", "820 × 1180", "landscape"]);
    await tell([phone()]);
    expect(room.choice).toEqual({ kind: "device", id: phone().id });
  });

  it("keeps its page, its side and its screen while another one is shown; the chosen card does not wait", async () => {
    await open([phone({ layoutId: "dl-own" }), second({ connected: false })], { from: pc([own()]) });
    await now(() => { room.studio.showPage(1); room.studio.turn("landscape"); room.setSize("android"); room.studio.configure("own-notes"); });
    const view = () => [room.studio.page, room.studio.side, room.sizeChoice, room.studio.selected, room.studio.configuring];
    expect(view()).toEqual([1, "landscape", "android", "own-notes", "own-notes"]);
    await choose(second());
    expect(view()).toEqual([0, "portrait", null, null, null]);
    await choose(phone());
    expect(view()).toEqual([1, "landscape", "android", null, null]);
  });
});

describe("how the device is drawn", () => {
  it("has the screen it reported, or a typical one chosen here", async () => {
    await open([phone(), tablet({ connected: false, viewport: null })]);
    expect(drawn()).toEqual(["393 × 852", "portrait"]);
    await now(() => room.setSize("iphone-max"));
    expect(drawn()).toEqual(["430 × 932", "portrait"]);
    await now(() => room.setSize(null));
    expect(drawn()).toEqual(["393 × 852", "portrait"]);
    // One that never said its size gets a typical one of its form.
    await choose(tablet());
    expect(drawn()[0]).toBe("820 × 1180");
    expect(asked("remote.device.set")).toEqual([]);
  });

  it("has the frame of the platform the device named, never the one its name sounds like", async () => {
    const named = second({ name: "iPhone", connected: false }), app = phone({ name: "Arbeit", lastClient: "app 1.0.0 · WebView 124", viewport: null });
    const turned = phone({ id: "dev-phone-0003", name: "Android", connected: false, viewport: { w: 852, h: 393, dpr: 3, platform: "ios" } });
    await open([named, app, turned]);
    // The EmberDeck app before its next connection: it only runs on Android.
    expect([room.size.look, ...drawn()]).toEqual(["android", "412 × 915", "portrait"]);
    await choose(named);
    expect([room.size.look, ...drawn()]).toEqual([undefined, "393 × 852", "portrait"]);
    await choose(turned);
    expect([room.size.look, ...drawn()]).toEqual(["ios", "393 × 852", "landscape"]);
  });

  it("stays still while its pages are arranged, whatever the phone in the hand does; beside its settings it follows", async () => {
    const turned = phone({ viewport: { w: 852, h: 340, dpr: 3 } });
    await open([phone()]);
    await tell([turned]);
    expect(drawn()).toEqual(["393 × 852", "portrait"]);
    await now(() => room.setHalf("settings"));
    expect(drawn()).toEqual(["340 × 852", "landscape"]);
    await tell([phone()]);
    expect(drawn()).toEqual(["393 × 852", "portrait"]);
    // Turned here it stays so, in both halves.
    await now(() => room.studio.turn("landscape"));
    await now(() => room.setHalf("design"));
    expect(drawn()).toEqual(["393 × 852", "landscape"]);
  });

  it("turns to the orientation chosen for its layout or for itself, also after it was turned by hand", async () => {
    const device = phone({ layoutId: "dl-own" }), lock = (orientation: DeviceLayout["orientation"]) => now(() => room.edit.changeLayout((l) => { l.orientation = orientation; }));
    await open([device], { from: pc([own()]) });
    await now(() => room.setHalf("settings"));
    await now(() => room.studio.turn("landscape"));
    await lock("portrait");
    expect(room.studio.side).toBe("portrait");
    // The page on the stage turns like the device; while arranging both sides can be looked at.
    expect(room.frame.profile.deviceLayouts[0].orientation).toBe("portrait");
    await lock("landscape");
    expect(room.studio.side).toBe("landscape");
    await now(() => room.studio.turn("portrait"));
    expect(room.studio.side).toBe("portrait");
    await lock("auto");
    await tell([{ ...device, preferredOrientation: "landscape" }]);
    expect(room.studio.side).toBe("landscape");
    await now(() => room.studio.turn("portrait"));
    await now(() => room.setHalf("design"));
    expect([room.studio.side, room.frame.profile.deviceLayouts[0].orientation]).toEqual(["portrait", undefined]);
  });

  it("has the design chosen for this device, or the PC's; the PC and a shared layout keep theirs", async () => {
    const glass = phone({ layoutId: "dl-own", interfaceDesign: "glass" }), other = second({ layoutId: "dl-own", connected: false });
    await open([glass, other], { from: pc([own()], (p) => { p.settings.interfaceDesign = "classic"; }) });
    const design = () => room.frame.profile.settings.interfaceDesign;
    expect(design()).toBe("glass");
    await choose(other);
    expect(design()).toBe("classic");
    await choose(glass);
    await tell([{ ...glass, interfaceDesign: null }, other]);
    expect(design()).toBe("classic");
    expect([profile.settings.interfaceDesign, profile.deviceLayouts]).toEqual(["classic", [own()]]);
  });

  it("shows changed rights and data areas at once, and tells nobody", async () => {
    const device = phone({ tier: "control" });
    await open([device]);
    for (const grant of ["pcControl", "discordControl", "agentApprovals"] as const) {
      await tell([{ ...device, [grant]: true }]);
      expect(room.rights[grant]).toBe(true);
      await tell([device]);
      expect(room.rights[grant]).toBe(false);
    }
    await tell([{ ...device, scopes: ["system", "media"] }]);
    expect(room.scopes).toEqual(["system", "media"]);
    expect(asked("remote.device.set")).toEqual([]);
    // Its own rights: nobody asks what a new device would get.
    expect([room.studio.device.grants, asked("remote.defaults")]).toEqual([undefined, []]);
  });
});

describe("the typical device while none is paired", () => {
  it("shows what a device paired now would show, and everything as long as the PC has not said it", async () => {
    // A phone full of locks was the first thing a new user saw ("PC-Steuerung", "Shortcuts": "Für dieses Gerät nicht freigegeben").
    await open([]);
    const all = { tier: "launch", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true };
    expect([room.rights, room.scopes]).toEqual([{ name: "", ...all }, scopeNames]);
    // The still pictures of its pages show the same.
    expect(room.studio.device.grants).toEqual({ rights: room.rights, scopes: room.scopes });
    // The PC says what a new device may do; changed there, it is read again.
    host.defaults = { tier: "control", scopes: ["system", "media"], haScripts: false, pcActions: true, pcControl: true, discordControl: false, agentApprovals: false, files: false } satisfies DeviceDefaults;
    await tell([]);
    expect(room.rights).toMatchObject({ tier: "control", pcActions: true, pcControl: true, discordControl: false });
    expect(room.scopes).toEqual(["system", "media"]);
    // The same answer again is the same object: no picture is drawn anew.
    const { grants } = room.studio.device;
    await tell([]);
    expect(room.studio.device.grants).toBe(grants);
  });

  it("keeps what is tried out in this window, each form for itself", async () => {
    await open([]);
    const before = structuredClone(profile), shown = kinds();
    await now(() => room.studio.add({ kind: "notes" }));
    expect([room.studio.own, room.canUndo, room.canDiscard, kinds().flat().includes("notes")]).toEqual([true, true, true, true]);
    await now(room.undo);
    expect([kinds(), room.canUndo, room.canRedo]).toEqual([shown, false, true]);
    await now(room.redo);
    await now(() => room.choose({ kind: "sample", form: "tablet" }));
    expect([room.studio.own, room.canUndo, kinds().flat().includes("notes")]).toEqual([false, false, false]);
    await now(() => room.choose({ kind: "sample", form: "phone" }));
    await now(room.discard);
    expect([kinds(), room.studio.own, room.canDiscard]).toEqual([shown, false, false]);
    expect([profile, asked("remote.device.set"), texts()]).toEqual([before, [], []]);
  });
});

describe("the first change of a device that shows the PC's pages", () => {
  const said = "Dieses Handy hat jetzt eine eigene Anordnung. Dein PC bleibt, wie er ist.";

  it("gives it a copy of its own in one step and says so; the PC keeps its pages", async () => {
    await open([phone()]);
    const before = structuredClone(profile);
    // Looking, turning, paging and choosing a card write nothing.
    await now(() => { room.studio.turn("landscape"); room.studio.showPage(3); room.studio.select(room.studio.set.pages[0].widgets[0].id); });
    expect([profile, room.studio.own, room.canUndo]).toEqual([before, false, false]);
    await now(() => room.studio.add({ kind: "notes" }));
    const [made] = profile.deviceLayouts!, ids = made.pages!.flatMap((page) => [page.id, ...page.widgets.map((w) => w.id)]);
    expect(made).toMatchObject({ name: "Testgerät", form: "phone", mode: "custom", seenPanelWidgets: ["w-clock", "w-weather"] });
    expect(kinds(made.pages).flat()).toEqual(["clock", "weather", "notes"]);
    for (const id of ["page-start", "w-clock", "w-weather"]) expect(ids).not.toContain(id);
    expect(asked("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: made.id }]);
    expect([profile.layouts, texts()]).toEqual([before.layouts, [said]]);
    // "Rückgängig" leads back to the PC's pages; the next change goes into the same layout.
    await press();
    expect([kinds().flat(), profile.deviceLayouts!.map((l) => [l.id, l.mode]), texts()]).toEqual([["clock", "weather"], [[made.id, "auto"]], []]);
    await now(() => room.studio.add({ kind: "timer" }));
    expect(profile.deviceLayouts!.map((l) => [l.id, l.mode, kinds(l.pages).flat()])).toEqual([[made.id, "custom", ["clock", "weather", "timer"]]]);
    expect(asked("remote.device.set")).toHaveLength(1);
  });

  it("says nothing about a PC that shows no dashboard of its own", async () => {
    await open([phone()], { over: { usage: "devices" } });
    await now(() => room.studio.remove(room.studio.set.pages[0].widgets[0].id));
    expect([room.withPc, room.studio.own, texts()]).toEqual([false, true, ["„Uhr & Datum“ entfernt."]]);
  });

  it("goes into one layout together with a second one before the PC has answered", async () => {
    host.mode = "later";
    await open([phone()]);
    await now(() => room.studio.add({ kind: "notes" }));
    await now(() => room.studio.add({ kind: "timer" }));
    expect(profile.deviceLayouts!.map((l) => kinds(l.pages).flat())).toEqual([["clock", "weather", "notes", "timer"]]);
    expect(asked("remote.device.set")).toHaveLength(1);
    await answer();
    expect(room.device?.layoutId).toBe(profile.deviceLayouts![0].id);
    // Two changes, two steps.
    await now(room.undo);
    expect(kinds().flat()).toEqual(["clock", "weather", "notes"]);
    await now(room.undo);
    expect([kinds().flat(), room.canUndo]).toEqual([["clock", "weather"], false]);
  });

  it("leaves everything as it was when the PC refuses it, and claims nothing", async () => {
    host.mode = "later";
    await open([phone()]);
    const before = structuredClone(profile);
    await now(() => room.studio.add({ kind: "notes" }));
    await answer("refuse");
    expect([profile, room.studio.own, kinds().flat()]).toEqual([before, false, ["clock", "weather"]]);
    expect([room.canUndo, room.canDiscard, texts()]).toEqual([false, false, ["Der PC konnte das nicht speichern."]]);
  });

  it("makes no ninth layout and says what to do", async () => {
    const eight = Array.from({ length: maxDeviceLayouts }, (_, i): DeviceLayout => ({ id: `dl-${i}`, name: `Layout ${i}`, form: "phone", mode: "auto", hidden: [] }));
    await open([phone()], { from: pc(eight) });
    await now(() => room.studio.add({ kind: "notes" }));
    expect(profile.deviceLayouts).toEqual(eight);
    expect(texts()).toEqual(["Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes löschst du unter „Einstellungen“ → „Layout“."]);
  });
});

describe("steps", () => {
  const opened = async (over: Partial<DeviceLayout> = {}) => { await open([phone({ layoutId: "dl-own" })], { from: pc([own(over)]) }); return structuredClone(layoutOf()); };

  it("go back and forth one change at a time; the PC's pages are never among them", async () => {
    const before = await opened(), panel = structuredClone(profile.layouts);
    expect(profile.deviceLayouts).toEqual([own()]);
    await now(() => room.studio.remove("own-timer"));
    const without = structuredClone(layoutOf());
    await now(() => room.renamePage(1, "Notizen"));
    expect([room.canUndo, room.canRedo]).toEqual([true, false]);
    // A setting changed meanwhile is no step and stays.
    await now(() => deck.update((p) => { p.settings.gap = 20; }));
    await now(room.undo);
    expect(layoutOf()).toEqual(without);
    await now(room.undo);
    expect([layoutOf(), room.canUndo, room.canRedo]).toEqual([before, false, true]);
    await now(room.undo);
    await now(room.redo);
    expect([layoutOf(), profile.settings.gap, profile.layouts]).toEqual([without, 20, panel]);
  });

  it("start with every opening: “Änderungen verwerfen” leads back exactly there, and can be taken back", async () => {
    const before = await opened({ columns: 12 });
    expect(room.canDiscard).toBe(false);
    await now(() => room.studio.remove("own-timer"));
    await now(() => room.addPage());
    const changed = structuredClone(layoutOf());
    expect([room.canDiscard, kinds(), changed.columns]).toEqual([true, [["clock"], ["notes"], []], undefined]);
    await now(room.discard);
    expect([layoutOf(), room.canDiscard, texts()]).toEqual([before, false, ["Alles ist wieder wie beim Öffnen."]]);
    await press();
    expect([layoutOf(), room.canDiscard]).toEqual([changed, true]);
    // The settings beside it end the session.
    await now(() => room.setHalf("settings"));
    expect([room.canUndo, room.canRedo, room.canDiscard]).toEqual([false, false, false]);
    await now(() => room.setHalf("design"));
    expect([room.canUndo, room.canDiscard, layoutOf()]).toEqual([false, false, changed]);
  });

  it.each(Array.from({ length: 8 }, (_, i) => 11 + i * 7))("only come from changes: looking, turning, paging and discarding leave the layout as it was (random layout %i)", async (seed) => {
    const from = randomProfile(seed), before = structuredClone(from.deviceLayouts!), { form } = before[0];
    from.settings.language = "de";
    await open([phone({ form, layoutId: "dl-random" })], { from });
    const all = room.studio.set.pages.length;
    for (const side of ["landscape", "portrait"] as const) for (let page = 0; page < all; page++) {
      await now(() => { room.studio.turn(side); room.studio.showPage(page); room.studio.select(room.studio.set.pages[page].widgets[0]?.id ?? null); });
      expect([room.studio.page, room.studio.side]).toEqual([page, side]);
    }
    expect([profile.deviceLayouts, room.canUndo, room.canDiscard]).toEqual([before, false, false]);
    await now(() => room.addPage());
    expect(room.studio.set.pages).toHaveLength(all + 1);
    await now(room.discard);
    expect([profile.deviceLayouts, room.studio.page < all]).toEqual([before, true]);
  });

  it("are none of what the shelf notes by itself: nothing to discard, and a widget seen meanwhile stays seen", async () => {
    const before = await opened({ seenPanelWidgets: ["w-clock"] }), all = ["w-clock", "w-weather"];
    await now(() => deck.update((p) => { p.deviceLayouts![0].seenPanelWidgets = [...all]; }, { history: false }));
    expect([layoutOf().seenPanelWidgets, room.canUndo, room.canDiscard]).toEqual([all, false, false]);
    await now(() => room.studio.remove("own-timer"));
    expect(room.canDiscard).toBe(true);
    await now(room.discard);
    expect([layoutOf(), room.canDiscard]).toEqual([{ ...before, seenPanelWidgets: all }, false]);
  });

  it("need a change that shows: the name a page has already or settings left as they are give no device a copy of its own", async () => {
    await open([phone()], { from: pc([], (p) => { p.layouts.standard[0].name = "Seite 1"; }) });
    const before = structuredClone(profile), [clock] = room.studio.set.pages[0].widgets;
    for (const name of ["", " ", "Seite 1", " Seite 1 "]) await now(() => room.renamePage(0, name));
    await now(() => room.studio.changeConfig(clock.id, () => undefined));
    await now(() => room.studio.target!.write((pages) => pages));
    expect([profile, asked("remote.device.set"), room.studio.own, room.canUndo, texts()]).toEqual([before, [], false, false, []]);
    await now(() => room.renamePage(0, "Start"));
    expect([room.studio.own, room.studio.set.pages[0].name, room.canUndo]).toEqual([true, "Start", true]);
    // An empty name is a change again: back to the number.
    await now(() => room.renamePage(0, " "));
    expect(layoutOf(room.layout!.id).pages![0].name).toBe("Seite 1");
  });

  it("leave the start page the page it is, wherever its place in the list goes", async () => {
    const before = await opened({ startPage: 1 }), start = () => { const { pages, startPage } = layoutOf(); return startPage === undefined ? null : pages![startPage].name; };
    expect(start()).toBe("Zwei");
    await now(() => room.movePage(1, 0));
    expect([layoutOf().pages!.map((page) => page.name), start()]).toEqual([["Zwei", "Eigene"], "Zwei"]);
    await now(room.undo);
    expect(layoutOf()).toEqual(before);
    await now(() => room.removePage(0));
    expect([layoutOf().pages!.length, start()]).toEqual([1, "Zwei"]);
    // Gone itself: the first page, as without a choice.
    await now(() => room.addPage());
    await now(() => room.removePage(0));
    expect(start()).toBeNull();
    await now(room.discard);
    expect(layoutOf()).toEqual(before);
    // Of a device that follows the PC the choice comes back with the PC's pages.
    cleanup();
    await open([phone({ layoutId: "dl-own" })], { from: pc([{ id: "dl-own", name: "Eigene", form: "phone", mode: "auto", hidden: [], startPage: 1 }], (p) => { p.layouts.standard.push({ id: "page-music", name: "Musik", widgets: [widget("w-media", "media", 0, 0)] }); }) });
    const follows = structuredClone(layoutOf());
    await now(() => room.movePage(1, 0));
    expect([layoutOf().mode, start()]).toEqual(["custom", "Musik"]);
    await now(room.discard);
    expect(layoutOf()).toEqual(follows);
  });

  it("wait while the PC's own editor records, and go on when it is done", async () => {
    const before = await opened(), stop = "Beende erst das Bearbeiten am PC mit „Fertig“.";
    await now(() => deck.setEditing(true));
    await now(() => room.studio.remove("own-timer"));
    expect([layoutOf(), texts()]).toEqual([before, [stop]]);
    await now(() => deck.setEditing(false));
    await now(() => room.studio.remove("own-timer"));
    expect([kinds(), room.canUndo, room.canDiscard]).toEqual([[["clock"], ["notes"]], true, true]);
    // Opened while the PC's editor records: taken over by itself a moment after it ends.
    await now(() => room.setHalf("settings"));
    await now(() => deck.setEditing(true));
    await now(() => room.setHalf("design"));
    expect(deck.setEditing(true, "device")).toBe(false);
    await now(() => deck.setEditing(false));
    await act(async () => { await new Promise((done) => setTimeout(done, 300)); });
    await now(() => room.studio.remove("own-clock"));
    expect([kinds(), room.canUndo, room.canDiscard]).toEqual([[[], ["notes"]], true, true]);
  });

  it("are told one at a time; a message's “Rückgängig” never takes back something newer", async () => {
    await opened();
    await now(() => room.studio.remove("own-timer"));
    const older = messages[0].action!;
    expect(texts()).toEqual(["„Timer“ entfernt."]);
    await now(() => room.studio.remove("own-clock"));
    expect(texts()).toEqual(["„Uhr & Datum“ entfernt."]);
    await now(() => older.run());
    expect([kinds(), texts()]).toEqual([[[], ["notes"]], ["Seitdem hast du schon etwas anderes geändert. „Rückgängig“ oben rechts geht Schritt für Schritt zurück."]]);
    // The settings of a card write by themselves: that counts as well.
    await now(room.undo);
    await now(room.undo);
    await now(() => room.studio.remove("own-timer"));
    await now(() => room.studio.target!.write((pages) => pages.map((page) => ({ ...page, widgets: page.widgets.map((w) => ({ ...w, config: { ...w.config, title: "Flur" } })) }))));
    await press();
    expect([kinds(), widgetOf(room.studio.set, "own-clock")?.config.title, texts()]).toEqual([[["clock"], ["notes"]], "Flur", ["Seitdem hast du schon etwas anderes geändert. „Rückgängig“ oben rechts geht Schritt für Schritt zurück."]]);
    await now(room.undo);
    await now(() => room.studio.remove("own-clock"));
    // Taken back with the button above, or another half or device shown: what was said about it is over.
    await now(room.undo);
    expect([kinds(), texts()]).toEqual([[["clock"], ["notes"]], []]);
    await now(() => room.studio.remove("own-clock"));
    await now(() => room.setHalf("settings"));
    expect(texts()).toEqual([]);
  });
});

describe("cards", () => {
  /** A page that takes no other card, however small. */
  const full = (id: string, name: string): Page => {
    let set: PageSet = { form: "phone", pages: [{ id, name, widgets: [], follow: "both" }] };
    for (let i = 0; i < 12; i++) set = addToPage(set, 0, { kind: "sensors", preset: "small" }, "portrait")!.set;
    return { ...(set.pages[0] as Page), widgets: set.pages[0].widgets.map((w, i) => ({ ...w, id: `${id}-${i}` })) };
  };
  const arranged = (pages: Page[], over: Partial<DeviceLayout> = {}, device: Partial<RemoteDeviceInfo> = {}) => open([phone({ layoutId: "dl-own", ...device })], { from: pc([own({ pages, ...over })]) });

  it("come onto the page shown, else onto the next one with room, else onto a new one; what is not here is said", async () => {
    await arranged([full("one", "Eins"), { id: "two", name: "Zwei", widgets: [] }]);
    await now(() => room.studio.add({ kind: "weather" }));
    expect([room.studio.page, kinds()[1], widgetOf(room.studio.set, room.studio.selected!)?.kind]).toEqual([1, ["weather"], "weather"]);
    expect(texts()).toEqual(["Hier war kein Platz. „Wetter“ liegt auf „Zwei“."]);
    cleanup();
    await arranged([full("one", "Eins")]);
    await now(() => room.studio.add({ kind: "weather" }));
    expect([room.studio.page, kinds()[1], texts()]).toEqual([1, ["weather"], ["Hier war kein Platz. „Wetter“ liegt auf einer neuen Seite."]]);
    cleanup();
    const twelve = Array.from({ length: 12 }, (_, i) => full(`p${i}`, `Seite ${i + 1}`));
    await arranged(twelve);
    await now(() => room.studio.add({ kind: "weather" }));
    expect([layoutOf().pages, texts()]).toEqual([twelve, ["Alle Seiten sind voll. Entferne zuerst etwas."]]);
    await now(() => room.studio.moveToPage("p0-0", 1));
    expect([layoutOf().pages, texts()]).toEqual([twelve, ["Auf „Seite 2“ ist kein Platz für „Hardware“."]]);
  });

  it.each([["coarse", 1], ["fine", 2]] as const)("stop at 36 on a page: the next one goes to a new page, and with twelve such pages the reason is said (%s raster)", async (_raster, f) => {
    // The smallest cards there ever were: 36 of them fill a page on both sides.
    const crowd = (id: string): Page => ({ id, name: id, ...(f === 2 ? { fine: true as const } : {}), widgets: Array.from({ length: 36 }, (_, i) =>
      widget(`${id}-${i}`, "batteries", (i % 6) * 2 * f, Math.floor(i / 6) * f, 2 * f, f, { x: (i % 3) * 2 * f, y: Math.floor(i / 3) * f, w: 2 * f, h: f })) });
    const twelve = Array.from({ length: 12 }, (_, i) => crowd(`p${i}`));
    for (const side of ["portrait", "landscape"] as const) {
      await arranged([crowd("one")]);
      await now(() => room.studio.turn(side));
      expect(room.studio.hasRoom("weather")).toBe(false);
      await now(() => room.studio.add({ kind: "weather" }));
      expect([layoutOf().pages!.map((page) => page.widgets.length), room.studio.page, texts()]).toEqual([[36, 1], 1, ["Hier war kein Platz. „Wetter“ liegt auf einer neuen Seite."]]);
      cleanup();
      await arranged(twelve);
      await now(() => room.studio.turn(side));
      await now(() => room.studio.add({ kind: "weather" }));
      expect([layoutOf().pages, texts()]).toEqual([twelve, ["Alle Seiten sind voll. Entferne zuerst etwas."]]);
      cleanup();
    }
  });

  it("from before today's smallest sizes come back as they were; a copy of one is large enough to read", async () => {
    const small = widget("own-weather", "weather", 0, 0, 2, 2, { x: 0, y: 0, w: 6, h: 4 });
    await arranged([{ id: "own-1", name: "Eigene", widgets: [small, widget("own-clock", "clock", 2, 0, 10, 6, { x: 0, y: 4, w: 6, h: 6 })] }], { columns: 12 });
    const before = JSON.stringify(layoutOf());
    await now(() => room.studio.remove("own-weather"));
    expect(kinds()).toEqual([["clock"]]);
    await press();
    expect(JSON.stringify(layoutOf())).toBe(before);
    await now(() => room.studio.remove("own-weather"));
    await now(room.discard);
    expect(JSON.stringify(layoutOf())).toBe(before);
    cleanup();
    await arranged([{ id: "own-1", name: "Eigene", widgets: [small] }]);
    await now(() => room.studio.duplicate("own-weather"));
    const [original, copy] = layoutOf().pages![0].widgets, min = phoneMinSize("weather", "phone", false, false);
    expect(original).toEqual(small);
    expect([copy.w >= min.w, copy.h >= min.h, room.studio.selected]).toEqual([true, true, copy.id]);
  });

  it.each([["phone", false], ["phone", true], ["tablet", false], ["tablet", true]] as const)("of the hardware without a chosen display block nothing and keep their settings (%s, fine %s)", async (form, fine) => {
    const f = fine ? 2 : 1, raster = fine ? { fine } : {};
    await arranged([{ id: "own-1", name: "Eigene", ...raster, widgets: [widget("own-hw", "sensors", 0, 0, 6 * f, 6 * f), widget("own-notes", "notes", 6 * f, 0, 4 * f, 3 * f)] }], { form }, { form });
    for (const side of ["landscape", "portrait"] as const) {
      await now(() => room.studio.turn(side));
      await writes(moveBy(room.studio.set, "own-notes", side, 0, f));
      const place = widgetOf(room.studio.set, "own-hw")!, size = side === "landscape" ? place : place.portrait ?? place;
      await writes(resizeTo(room.studio.set, "own-hw", side, { w: size.w, h: size.h - f }));
    }
    expect(layoutOf().pages![0].widgets.map((w) => w.config)).toEqual([{ showVram: true }, {}]);
    // The first change of a side somebody else arranged is said (nobody arranged upright here); nothing is refused.
    expect(texts().every((text) => text.endsWith("ordnest du ab jetzt selbst an."))).toBe(true);
  });

  it("gone from a page leave it to itself again: nobody is told to arrange it, only what happened is said", async () => {
    const alone = (id: string, name: string, kind: "clock" | "notes"): Page => ({ id, name, follow: "portrait", widgets: [widget(`${id}-card`, kind, 0, 0)] });
    await arranged([alone("own-1", "Eigene", "clock"), alone("own-2", "Zwei", "notes")]);
    expect([room.studio.side, room.sideBy("portrait")]).toEqual(["portrait", "itself"]);
    await now(() => room.studio.remove("own-1-card"));
    expect([texts(), room.sideBy("portrait")]).toEqual([["„Uhr & Datum“ entfernt."], "itself"]);
    await now(room.undo);
    await now(() => room.studio.moveToPage("own-1-card", 1));
    expect([kinds(), texts()]).toEqual([[[], ["notes", "clock"]], []]);
    cleanup();
    await arranged([alone("own-1", "Eigene", "clock")]);
    await now(() => room.removePage(0));
    expect([kinds(), texts(), room.sideBy("portrait")]).toEqual([[[]], ["„Eigene“ ist jetzt leer."], "itself"]);
  });

  it("built as a row of small ones stay as they are while another one goes away and comes back", async () => {
    const row = (): Page[] => [{ id: "own-1", name: "Technik", widgets: [widget("own-batteries", "batteries", 0, 0, 2, 3, { x: 0, y: 0, w: 6, h: 3 }),
      widget("own-storage", "storage", 2, 0, 2, 2, { x: 0, y: 3, w: 6, h: 4 }), widget("own-oled", "oled", 4, 0, 2, 2, { x: 0, y: 7, w: 6, h: 4 })] }];
    const upright = (pages: Page[]) => pages[0].widgets.map((w) => w.portrait), turned = (pages: Page[]) => pages[0].widgets.map(({ x, y, w, h }) => ({ x, y, w, h }));
    await arranged(row());
    expect(room.studio.set.pages).toEqual(row());
    await now(() => room.studio.turn("landscape"));
    await writes(moveBy(room.studio.set, "own-oled", "landscape", 4, 0));
    expect([layoutOf().pages![0].widgets[2].x, upright(layoutOf().pages!)]).toEqual([8, upright(row())]);
    await writes(moveBy(room.studio.set, "own-oled", "landscape", -4, 0));
    expect(layoutOf().pages).toEqual(row());
    // Upright the same: no place of the other side changes.
    await now(() => room.studio.turn("portrait"));
    await writes(moveBy(room.studio.set, "own-oled", "portrait", 0, 1));
    expect([layoutOf().pages![0].widgets[2].portrait, turned(layoutOf().pages!)]).toEqual([{ x: 0, y: 8, w: 6, h: 4 }, turned(row())]);
  });

  it("change their settings on this device only, also through a dialog that writes late", async () => {
    await open([phone()]);
    const [clock] = room.studio.set.pages[0].widgets;
    await now(() => room.studio.changeConfig(clock.id, (config) => { config.title = "Küche"; }));
    expect(widgetOf(room.studio.set, clock.id)?.config.title).toBe("Küche");
    await now(() => room.studio.target!.write((pages) => pages.map((page) => ({ ...page, widgets: page.widgets.map((w) => (w.id === clock.id ? { ...w, config: { ...w.config, title: "Flur" } } : w)) }))));
    expect(widgetOf(room.studio.set, clock.id)?.config.title).toBe("Flur");
    expect(profile.layouts.standard[0].widgets[0].config.title).toBeUndefined();
  });

  it("new pages have the raster of the others", async () => {
    await arranged([{ id: "own-1", name: "Eigene", fine: true, widgets: [] }], { columns: 24 });
    await now(() => room.addPage());
    await now(() => room.addPage());
    expect(layoutOf().pages!.map((page) => page.fine)).toEqual([true, true, true]);
  });
});

describe("a layout two devices use", () => {
  it("counts for both until one of them gets a copy", async () => {
    await open([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-own", connected: false })], { from: pc([own()]) });
    expect(room.sharedBy).toBe(2);
    await now(() => room.edit.ownCopy());
    const copy = room.device!.layoutId!;
    expect([copy === "dl-own", room.sharedBy]).toEqual([false, 1]);
    await now(() => room.studio.remove(room.studio.set.pages[0].widgets[1].id));
    expect([kinds(layoutOf(copy).pages), layoutOf().pages]).toEqual([[["clock"], ["notes"]], ownPages()]);
    await choose(second());
    expect([room.sharedBy, kinds()]).toEqual([1, [["clock", "timer"], ["notes"]]]);
  });

  it("leaves its steps behind with the shared layout: “Rückgängig” never changes the other device unseen", async () => {
    await open([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-own", connected: false })], { from: pc([own()]) });
    await now(() => room.studio.remove(room.studio.set.pages[0].widgets[1].id));
    expect([room.canUndo, room.canDiscard]).toEqual([true, true]);
    await now(() => room.edit.ownCopy());
    const copy = room.device!.layoutId!;
    expect([room.canUndo, room.canDiscard]).toEqual([false, false]);
    // Only what is said last stays: the way back of the step before is gone with it.
    expect(texts()).toEqual(["„Testgerät“ hat jetzt eine eigene Kopie. Änderungen gelten nur noch für dieses Gerät."]);
    await now(() => room.studio.remove(room.studio.set.pages[1].widgets[0].id));
    await now(room.undo);
    expect([kinds(layoutOf(copy).pages), kinds(layoutOf().pages!), room.canUndo]).toEqual([[["clock"], ["notes"]], [["clock"], ["notes"]], false]);
  });

  it("stays as it is once this device has its copy: “Änderungen verwerfen” starts with that", async () => {
    await open([phone({ layoutId: "dl-own" }), second({ layoutId: "dl-own", connected: false })], { from: pc([own()]) });
    await now(() => room.studio.remove(room.studio.set.pages[0].widgets[1].id));
    const shared = structuredClone(layoutOf());
    await now(() => room.edit.ownCopy());
    const { pages } = room.studio.set;
    await now(() => room.studio.remove(pages[1].widgets[0].id));
    await now(room.discard);
    expect([room.studio.set.pages, layoutOf(), texts().at(-1)]).toEqual([pages, shared, "Alles ist wieder wie beim Öffnen."]);
  });
});

describe("“Wie am PC”", () => {
  const opened = () => open([phone({ layoutId: "dl-own" })], { from: pc([own()]) });

  it("keeps the own pages in a backup first; the message and “Änderungen verwerfen” bring them back", async () => {
    await opened();
    await now(() => room.backToPc!());
    expect(asked("profiles.create")).toMatchObject([{ auto: true, name: expect.stringContaining("Eigene"), profile: { deviceLayouts: [{ id: "dl-own", mode: "custom", pages: ownPages() }] } }]);
    expect([layoutOf().mode, layoutOf().pages, room.studio.own, room.backToPc, kinds().flat()]).toEqual(["auto", undefined, false, null, ["clock", "weather"]]);
    expect(texts()).toEqual(["„Eigene“ zeigt wieder die Seiten vom PC. Die eigenen Seiten liegen in einer automatischen Profil-Sicherung (die fünf neuesten bleiben)."]);
    await press();
    expect(layoutOf()).toEqual(own());
    await now(() => room.backToPc!());
    expect(room.canDiscard).toBe(true);
    await now(room.discard);
    expect(layoutOf()).toEqual(own());
  });

  it("is taken back by its message also while another device is shown, without a step of that one", async () => {
    await open([phone({ layoutId: "dl-own" }), second({ connected: false })], { from: pc([own()]) });
    await now(() => room.backToPc!());
    await choose(second());
    await press();
    expect([layoutOf(), room.device?.name, room.canUndo]).toEqual([own(), "Zweites Handy", false]);
  });

  it("changes nothing without its backup, and makes one however often it is asked", async () => {
    host.mode = "refuse";
    await opened();
    await now(() => room.backToPc!());
    expect([layoutOf(), texts()]).toEqual([own(), ["Der PC konnte das nicht speichern."]]);
    host.mode = "later";
    host.calls = [];
    await now(() => { room.backToPc!(); room.backToPc!(); });
    await answer();
    expect([asked("profiles.create").length, layoutOf().mode]).toEqual([1, "auto"]);
  });

  it("drops a change that arrives after it, and says so", async () => {
    await opened();
    // The settings of a card were open; what they write comes a moment after the pages are the PC's again.
    const target = room.studio.target!;
    await now(() => room.backToPc!());
    await now(() => target.write((pages) => pages.slice(0, 1)));
    expect([layoutOf().mode, layoutOf().pages]).toEqual(["auto", undefined]);
    expect(texts()).toContain("Das Gerät zeigt wieder die Seiten vom PC. Die Änderung wurde nicht übernommen.");
  });
});
