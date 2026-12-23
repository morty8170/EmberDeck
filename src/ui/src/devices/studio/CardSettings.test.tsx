// "Einstellen" in the studio's left column (happy-dom, no host), with the studio's real store: a choice counts at once,
// typed text always reaches the card it was meant for, whatever is done next, and "Rückgängig" shows in the open settings.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("./Still", async (original) => ({ ...(await original<object>()), StillWidget: () => null }));

import { act } from "react";
import { setLanguage } from "../../i18n";
import { defaultProfile } from "../../profile";
import { emptySnapshot } from "../../snapshotStore";
import { cssRules } from "../../test/cssRules";
import { allByRole, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle, type } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import { openSettingsEvent } from "../../IntegrationGuide";
import type { DeviceLayout, Snapshot, WidgetConfig, WidgetKind } from "../../types";
import { addWidget, newPage, widgetOf } from "../layout/model";
import { usualSide, type PageSet } from "../layout/types";
import { StudioContext } from "./contract";
import { ShelfColumn } from "./Shelf";
import { StudioRoomContext, useStudioRoom, type StudioRoom } from "./store";

const now = new Date().toISOString();
const device = (id: string, form: "phone" | "tablet", layoutId: string | null) => ({ id, name: form === "phone" ? "Testhandy" : "Testtablet", form, tier: "view", scopes: ["system", "media", "weather", "games"], haScripts: false, pcActions: false, layoutId,
  viewport: form === "phone" ? { w: 393, h: 852, dpr: 3 } : { w: 820, h: 1180, dpr: 2 }, connected: form === "phone", secure: false, pairedAt: now, lastSeen: now });
const status = { appAutoUpdate: true, usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null,
  devices: [device("dev-phone-0001", "phone", "own-phone"), device("dev-tablet-0001", "tablet", "own-tablet")], interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } };
/** A layout of a device's own with one page that holds these widgets. */
function layout(id: string, form: "phone" | "tablet", widgets: readonly (readonly [id: string, kind: WidgetKind])[]) {
  let set: PageSet = { form, pages: [newPage(0, false)] };
  for (const [name, kind] of widgets) {
    const { set: next, id: made } = addWidget(set, 0, { kind }, usualSide(form))!;
    set = { ...next, pages: next.pages.map((page) => ({ ...page, widgets: page.widgets.map((w) => w.id === made ? { ...w, id: name } : w) })) };
  }
  return { id, name: id, form, mode: "custom", hidden: [], pages: set.pages, seenPanelWidgets: [] } as unknown as DeviceLayout;
}

let room: StudioRoom;
function Window() {
  room = useStudioRoom({});
  return <StudioRoomContext.Provider value={room}><StudioContext.Provider value={room.studio}><div className="app"><button type="button">Karte</button><ShelfColumn /></div></StudioContext.Provider></StudioRoomContext.Provider>;
}
const open = async (id: string) => { await act(async () => { room.studio.configure(id); }); await settle(); };
const config = (id: string): WidgetConfig => {
  const all = (fakeDeck.profile.deviceLayouts ?? []).flatMap((l) => l.pages ?? []).flatMap((p) => p.widgets);
  return all.find((w) => w.id === id)!.config;
};
const settings = () => document.querySelector<HTMLElement>(".card-settings");
/** The field for the card's own name; it stands behind "Aussehen". */
const nameField = () => {
  const fold = [...settings()!.querySelectorAll("details")].find((e) => /Aussehen|Look|Appearance/.test(e.querySelector("summary")!.textContent!))!;
  fold.open = true;
  return fold.querySelector<HTMLInputElement>("input:not([type=color], [type=checkbox])")!;
};
const rename = async (text: string) => { const field = nameField(); await focus(field); await type(field, text); };

beforeEach(async () => {
  const profile = defaultProfile();
  profile.deviceLayouts = [
    layout("own-phone", "phone", [["hardware", "sensors"], ["clock", "clock"], ["notes", "notes"]]),
    layout("own-tablet", "tablet", [["tablet-clock", "clock"]]),
  ];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method) => method === "remote.status" ? structuredClone(status) : undefined);
  await render(<Window />);
  await settle();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("the settings of a card", () => {
  it("stand in the place of the shelf with the card's name and the way back, without place, size and the dialog's buttons", async () => {
    expect(room.choice).toEqual({ kind: "device", id: "dev-phone-0001" });
    expect(settings()).toBeNull();
    const from = getByRole("button", "Karte");
    await focus(from);
    await open("hardware");
    expect(document.querySelector<HTMLElement>(".shelf")!.hidden).toBe(true);
    expect([nameOf(settings()!), settings()!.querySelector("h2")!.textContent]).toEqual(["Hardware einstellen", "Hardware"]);
    expect(document.activeElement).toBe(settings());
    const words = settings()!.textContent!;
    for (const word of ["Position und Größe", "Duplizieren", "Entfernen", "Fertig", "Auf Seite"]) expect(words).not.toContain(word);
    expect(queryByRole("dialog")).toBeNull();
    await click(getByRole("button", "Zurück"));
    expect(settings()).toBeNull();
    expect(document.querySelector<HTMLElement>(".shelf")!.hidden).toBe(false);
    expect(document.activeElement).toBe(from);
  });

  it("close with Escape, but not for a window that a setting opened", async () => {
    await open("clock");
    await key(settings()!, "Escape");
    expect(settings()).toBeNull();
    await open("clock");
    await key(document.body, "Escape");
    expect(settings()).not.toBeNull();
  });

  it("follow the chosen card, and start with the look of one that has nothing of its own to set", async () => {
    await open("hardware");
    await act(async () => { room.studio.select("clock"); });
    expect(settings()!.querySelector("h2")!.textContent).toBe("Uhr & Datum");
    // Nothing is chosen any more: the shelf again.
    await act(async () => { room.studio.select(null); });
    expect(settings()).toBeNull();
  });

  it("roll as one: a long list to choose from begins with the first few and what is chosen, and one tap brings the rest", async () => {
    const { profile } = fakeDeck, hardware = profile.deviceLayouts![0].pages![0].widgets.find((w) => w.id === "hardware")!;
    hardware.config = { ...hardware.config, sensorIds: ["s20"] };
    cleanup();
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, sensors: Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, name: `Kern ${i}`, group: "CPU", type: "Load", unit: "%", value: i })) } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method) => method === "remote.status" ? structuredClone(status) : undefined);
    await render(<Window />);
    await settle();
    await open("hardware");
    const list = () => settings()!.querySelector(".sensor-picker")!, names = () => [...list().querySelectorAll("strong")].map((e) => e.textContent), first = Array.from({ length: 8 }, (_, i) => `Kern ${i}`);
    expect(names()).toEqual([...first, "Kern 20"]);
    const more = [...settings()!.querySelectorAll("button")].find((button) => button.textContent === "Alle zeigen (30)")!;
    await click(more);
    expect(names()).toHaveLength(30);
    // The keyboard goes on where the list went on.
    expect(document.activeElement).toBe(list().querySelectorAll("input")[8]);
    expect(more.isConnected).toBe(false);
    // No box of its own that rolls inside the settings.
    const box = cssRules(readFileSync(join(__dirname, "shelf.css"), "utf8")).filter((rule) => rule.selector.includes(".card-settings") && rule.selector.includes(".sensor-picker"));
    expect(box.flatMap((rule) => rule.declarations).map(({ prop, value }) => [prop, value])).toEqual([["max-height", "none"], ["overflow", "visible"]]);
  });

  it("say everything in English too", async () => {
    setLanguage("en");
    await open("hardware");
    expect(nameOf(settings()!)).toBe("Configure Hardware");
    expect(getByRole("button", "Back")).toBeTruthy();
    expect(settings()!.textContent).not.toMatch(/[äöüß]/);
  });
});

describe("what has to be set up first", () => {
  const line = () => settings()!.querySelector<HTMLElement>(".integration-line"), says = () => line()?.querySelector("span")!.textContent;
  const asked = vi.fn<(tab: string) => void>(), listen = (event: Event) => asked((event as CustomEvent<string>).detail);
  const start = async (...widgets: (readonly [id: string, kind: WidgetKind])[]) => {
    cleanup();
    const profile = defaultProfile();
    profile.deviceLayouts = [layout("own-phone", "phone", widgets)];
    fakeDeck.reset({ profile });
    fakeDeck.actions.run.mockImplementation(async (method) => method === "remote.status" ? structuredClone(status) : undefined);
    await render(<Window />);
    await settle();
  };
  beforeEach(() => { asked.mockClear(); window.addEventListener(openSettingsEvent, listen); });
  afterEach(() => window.removeEventListener(openSettingsEvent, listen));

  it("stands above the settings with the way there, and goes as soon as it is connected", async () => {
    await start(["calendar", "calendar"], ["weather", "weather"], ["home", "homecontrols"]);
    await open("calendar");
    expect(settings()!.querySelector(".card-options")!.firstElementChild).toBe(line());
    expect(says()).toBe("Home Assistant ist nicht verbunden.");
    await click(getByRole("button", "Einrichten", line()!));
    expect(asked).toHaveBeenLastCalledWith("ha");
    await open("weather");
    expect(says()).toBe("Noch kein Wetterstandort eingerichtet.");
    await click(getByRole("button", "Einrichten", line()!));
    expect(asked).toHaveBeenLastCalledWith("weather");
    // Said once, also where the settings themselves have a word about it.
    await open("home");
    expect(settings()!.textContent!.match(/Home Assistant ist nicht verbunden/g)).toHaveLength(1);
    await act(async () => { fakeDeck.actions.patchSnapshot({ haStatus: "Verbunden" }); });
    expect(line()).toBeNull();
    await open("calendar");
    expect(line()).toBeNull();
  });

  it("follows what the card is set to", async () => {
    await start(["agent", "agents"]);
    await open("agent");
    expect(says()).toBe("Codex ist nicht verbunden.");
    await click([...settings()!.querySelectorAll("button")].find((e) => e.textContent === "Claude Code")!);
    expect(says()).toBe("Claude Code ist auf diesem PC nicht eingerichtet.");
  });

  it("offers what a card can use, once, and says nothing where there is nothing to set up", async () => {
    await start(["games", "game"], ["friends", "friends"], ["clock", "clock"]);
    let steamGridDb = false;
    fakeDeck.actions.run.mockImplementation(async (method) => method === "remote.status" ? structuredClone(status)
      : method === "settings.read" ? { integrations: { games: { steamGridDb, invalidKey: false }, discord: { configured: false, consoleFallback: false } } }
      : method === "integrations.status" ? { github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: false }, spotify: { connected: false, redirectUri: "", signingIn: false }, discordText: { enabled: false } } : undefined);
    await open("games");
    expect(says()).toBe("Optional: SteamGridDB für fehlende Cover");
    await click(getByRole("button", "Einrichten", line()!));
    expect(asked).toHaveBeenLastCalledWith("integrations");
    // Back from there with the key: nothing to offer any more.
    steamGridDb = true;
    await focus(getByRole("button", "Einrichten", line()!));
    await settle();
    expect(line()).toBeNull();
    await open("friends");
    await settle();
    expect([...settings()!.querySelectorAll(".integration-line")].map((e) => e.textContent)).toEqual(["Steam-Web-API-Schlüssel fehlt.Integrationen"]);
    await open("clock");
    expect(line()).toBeNull();
  });

  it("says it in English", async () => {
    setLanguage("en");
    await start(["calendar", "calendar"]);
    await open("calendar");
    expect(line()!.textContent).toBe("Home Assistant is not connected.Set up");
  });
});

describe("tasks and notes", () => {
  const list = { id: "shop", title: "Einkauf", items: [{ id: "milk", text: "Milch", done: false }, { id: "bread", text: "Brot", done: true }] };
  const opener = () => queryByRole("button", /^(Aufgaben|Notizen) bearbeiten$/);
  const start = async (own: boolean) => {
    cleanup();
    const profile = defaultProfile();
    profile.deviceLayouts = own ? [layout("own-phone", "phone", [["tasks", "checklist"], ["notes", "notes"], ["clock", "clock"]])] : [];
    // On the PC's pages: the only card a phone that shows them has. Beside a card that is only on the device it has a list of
    // its own: the same one would be changed in both (sharedEntries.ts).
    profile.layouts.standard = [{ ...profile.layouts.standard[0], widgets: [{ id: "pc-tasks", kind: "checklist", x: 0, y: 0, w: 4, h: 4, config: { lists: [{ ...structuredClone(list), id: own ? "pc-shop" : list.id }] } }] }];
    const mine = profile.deviceLayouts[0]?.pages![0].widgets.find((w) => w.id === "tasks");
    if (mine) mine.config = { ...mine.config, lists: [structuredClone(list)] };
    fakeDeck.reset({ profile });
    const one = { ...structuredClone(status), devices: [device("dev-phone-0001", "phone", own ? "own-phone" : null)] };
    fakeDeck.actions.run.mockImplementation(async (method) => method === "remote.status" ? structuredClone(one) : undefined);
    await render(<Window />);
    await settle();
  };
  const change = async () => {
    await click(opener()!);
    const window = getByRole("dialog");
    await click(getByRole("button", "Liste bearbeiten", window));
    await click(allByRole("button", window).find((e) => nameOf(e) === "Aufgabe löschen")!);
    await settle();
    return window;
  };
  const texts = (lists: WidgetConfig["lists"]) => lists?.map((l) => [l.title, l.items.map((i) => i.text)]);

  it("of a card that is only on the device are changed and deleted here, as on the PC", async () => {
    await start(true);
    await open("clock");
    expect(opener()).toBeNull();
    await open("tasks");
    const before = fakeDeck.actions.update.mock.calls.length, window = await change();
    expect(nameOf(window)).toBe("Checkliste");
    expect(texts(config("tasks").lists)).toEqual([["Einkauf", ["Brot"]]]);
    // No step of the arrangement: while the studio is open only changes marked with `history: true` are steps (DeckContext).
    // Marked as what is written in a card (`entries`), else the change would not count.
    const options = fakeDeck.actions.update.mock.calls.slice(before).map((call) => (call as unknown[])[1]);
    expect(options.length).toBeGreaterThan(0);
    for (const given of options) expect(given).toEqual({ entries: true });
    expect(texts(fakeDeck.profile.layouts.standard[0].widgets[0].config.lists)).toEqual([["Einkauf", ["Milch", "Brot"]]]);
    await click(getByRole("button", /Schließen/, window));
    await open("notes");
    await click(opener()!);
    expect(getByRole("button", /Erste Notiz schreiben/, getByRole("dialog"))).toBeTruthy();
  });

  it("of a device that shows the PC's pages are the PC's, and it goes on showing them", async () => {
    await start(false);
    const shown = room.studio.set.pages.flatMap((p) => p.widgets).find((w) => w.kind === "checklist")!;
    expect([room.studio.own, shown.id === "pc-tasks", room.studio.savedId(shown.id)]).toEqual([false, false, "pc-tasks"]);
    await open(shown.id);
    await change();
    expect(texts(fakeDeck.profile.layouts.standard[0].widgets[0].config.lists)).toEqual([["Einkauf", ["Brot"]]]);
    expect([room.studio.own, fakeDeck.profile.deviceLayouts ?? []]).toEqual([false, []]);
  });
});

describe("what is changed there", () => {
  it("counts at once when it is a choice, and goes back with Rückgängig while the settings are open", async () => {
    await open("hardware");
    const numbers = () => allByRole("radio", settings()!).find((e) => nameOf(e) === "Zahlenwerte") ?? allByRole("button", settings()!).find((e) => nameOf(e) === "Zahlenwerte")!;
    const chosen = () => numbers().getAttribute("aria-checked") ?? numbers().getAttribute("aria-pressed");
    expect(chosen()).toBe("false");
    await click(numbers());
    expect(config("hardware").display).toBe("numbers");
    expect([chosen(), widgetOf(room.studio.set, "hardware")!.config.display]).toEqual(["true", "numbers"]);
    await act(async () => { room.undo(); });
    expect(config("hardware").display).toBeUndefined();
    expect(chosen()).toBe("false");
    await act(async () => { room.redo(); });
    expect(chosen()).toBe("true");
  });

  it("changes nothing by only looking", async () => {
    const before = JSON.stringify(fakeDeck.profile), steps = fakeDeck.history.past.length;
    for (const id of ["hardware", "clock", "notes"]) await open(id);
    await click(getByRole("button", "Zurück"));
    expect(JSON.stringify(fakeDeck.profile)).toBe(before);
    expect(fakeDeck.history.past).toHaveLength(steps);
  });

  const ways: readonly (readonly [string, () => Promise<unknown>])[] = [
    ["the way back", () => click(getByRole("button", "Zurück"))],
    ["Escape", () => key(settings()!, "Escape")],
    ["another card", () => act(async () => { room.studio.select("clock"); })],
    ["no card any more", () => act(async () => { room.studio.select(null); })],
    ["the device's settings", () => act(async () => { room.setHalf("settings"); })],
    ["another device", () => act(async () => { room.choose({ kind: "device", id: "dev-tablet-0001" }); })],
    ["closing the window", async () => cleanup()],
  ];
  for (const [name, leave] of ways) it(`keeps typed text for its own card: ${name}`, async () => {
    await open("notes");
    await rename("Einkauf");
    // A moment later than the letters: until then nothing is written.
    expect(config("notes").title).toBeUndefined();
    await leave();
    await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
    expect(config("notes").title).toBe("Einkauf");
    expect([config("clock").title, config("hardware").title, config("tablet-clock").title]).toEqual([undefined, undefined, undefined]);
  });

  it("is written when the field is left, as one step of the history", async () => {
    await open("notes");
    await rename("Einkauf");
    await act(async () => { nameField().blur(); });
    expect(config("notes").title).toBe("Einkauf");
    expect(settings()!.querySelector("h2")!.textContent).toBe("Einkauf");
    expect(settings()!.querySelector("header small")!.textContent).toBe("Notizen");
    await act(async () => { room.undo(); });
    expect(config("notes").title).toBeUndefined();
    expect(nameField().value).toBe("");
  });
});
