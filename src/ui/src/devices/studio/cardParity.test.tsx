// The settings of a card on the PC (its dialog) beside those of the same card on a phone or tablet ("Einstellen" in the studio),
// for every kind (happy-dom, no host): what the PC has and the device not is said there in words, and nothing stands there that
// does nothing on the device. Names, drives, devices and people are invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("./Still", async (original) => ({ ...(await original<object>()), StillWidget: () => null }));

import { clockDesigns, designHas, withDesign } from "../../clock/clockConfig";
import { WidgetSettings } from "../../dialogs/WidgetSettings";
import { setLanguage } from "../../i18n";
import { openSettingsEvent } from "../../IntegrationGuide";
import { defaultProfile, newWidget, widgetCatalog } from "../../profile";
import { commonConfig, neverOnDevices, remoteKinds } from "../../remote/remoteSupport";
import { emptySnapshot } from "../../snapshotStore";
import { cssRules } from "../../test/cssRules";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import type { ControlMode, DeviceLayout, Snapshot, WidgetConfig, WidgetKind } from "../../types";
import { addWidget, newPage } from "../layout/model";
import { usualSide, type PageSet } from "../layout/types";
import { StudioContext } from "./contract";
import { ShelfColumn } from "./Shelf";
import { StudioRoomContext, useStudioRoom, type StudioRoom } from "./store";

const kinds = (Object.keys(widgetCatalog) as WidgetKind[]).filter((kind) => !neverOnDevices.has(kind));
const now = new Date().toISOString(), LEFT = "0123456789abcdef", PLAN = "00000000-0000-0000-0000-00000000000";
const status = { appAutoUpdate: true, usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null,
  devices: [{ id: "dev-phone-0001", name: "Testhandy", form: "phone", tier: "launch", scopes: [], haScripts: true, pcActions: true, layoutId: "own-phone", viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: now, lastSeen: now }],
  interfaces: [], interfaceId: null, addressChangedAt: null, usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } };
const monitor = (id: string, x: number, primary = false) => ({ id, deviceName: `\\\\.\\${id}`, primary, x, y: 0, width: 1920, height: 1080, scale: 1 });
const session = (id: string) => ({ id, title: `Aufgabe ${id}`, cwd: "C:\\Beispiel", status: "idle" });
const snapshot = { ...emptySnapshot, haStatus: "Verbunden", dashboardDeviceName: "\\\\.\\DISPLAY3", monitors: [monitor("DISPLAY1", 0, true), monitor("DISPLAY2", 1920), monitor("DISPLAY3", 3840)],
  sensors: [{ id: "windows/cpu/load", name: "Prozessor", group: "CPU", kind: "Load", unit: "%", value: 12 }, { id: "windows/ram/load", name: "Speicher", group: "RAM", kind: "Load", unit: "%", value: 40 }],
  storage: { drives: [{ letter: "C:", label: "System", format: "NTFS", total: 100, free: 50, media: "ssd", ready: true }, { letter: "D:", label: "Daten", format: "NTFS", total: 100, free: 50, media: "ssd", ready: true }], at: 0 },
  batteries: { devices: [{ id: "bt-1", name: "Testmaus", type: "mouse", connection: "bluetooth", level: 60, charging: false, connected: true, source: "Bluetooth" }], unsupported: [], at: 0 },
  powerPlan: { active: PLAN + "1", plans: [{ id: PLAN + "1", name: "Ausbalanciert", builtIn: true }, { id: PLAN + "2", name: "Höchstleistung", builtIn: true }] },
  codex: { ...emptySnapshot.codex, sessions: [session("eins")] }, claude: { ...emptySnapshot.claude, installed: true, sessions: [session("zwei")] },
  capture: { shots: "ok", clips: "ok", missing: [], game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0, replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 0 },
    screens: [{ monitor: "DISPLAY2", place: "left", number: 2, key: LEFT, main: false }, { monitor: "DISPLAY1", place: "right", number: 1, key: null, main: true }] } } as unknown as Snapshot;
/** Set up as a person has it, so that everything there is to choose is there. */
const configs: Partial<Record<WidgetKind, WidgetConfig>> = {
  news: { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }] }, markets: { marketSymbols: [{ id: "s1", kind: "crypto", symbol: "test", name: "Testcoin" }] },
  custom: newWidget("custom").config, github: { githubRepos: ["demo-org/ember-tools"] }, homecontrols: { haEntities: ["light.desk", "switch.fan"] }, sensors: { showRange: true },
};
const answers = async (method: string) => method === "remote.status" ? structuredClone(status) : method === "settings.read" ? { integrations: { games: { steamGridDb: true, invalidKey: false }, discord: { configured: true } } }
  : method === "steam.friends" ? { ready: true, friends: [{ id: "76561190000000001", name: "Kestrel", state: "online", visible: true }, { id: "76561190000000002", name: "Nova", state: "offline", visible: true }] }
  : method === "integrations.status" ? { github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: true }, spotify: { connected: false, redirectUri: "", signingIn: false }, discordText: { enabled: false } } : undefined;

let room: StudioRoom;
function Window() {
  room = useStudioRoom({});
  return <StudioRoomContext.Provider value={room}><StudioContext.Provider value={room.studio}><div className="app"><ShelfColumn /></div></StudioContext.Provider></StudioRoomContext.Provider>;
}
const reset = (kind: WidgetKind, config: WidgetConfig, controlMode?: ControlMode) => {
  let set: PageSet = { form: "phone", pages: [newPage(0, false)] };
  const { set: next, id } = addWidget(set, 0, { kind, config }, usualSide("phone"))!;
  set = { ...next, pages: next.pages.map((page) => ({ ...page, widgets: page.widgets.map((w) => w.id === id ? { ...w, id: "card" } : w) })) };
  const profile = defaultProfile();
  profile.settings.weather = { ...profile.settings.weather, enabled: true };
  profile.deviceLayouts = [{ id: "own-phone", name: "Testhandy", form: "phone", mode: "custom", hidden: [], pages: set.pages, seenPanelWidgets: [], ...(controlMode ? { controlMode } : {}) } as unknown as DeviceLayout];
  profile.layouts.standard = [{ id: "p1", name: "Start", widgets: [{ ...newWidget(kind, 0, 0), id: "pc-card", config: structuredClone(config) }] }];
  fakeDeck.reset({ profile, snapshot });
  fakeDeck.actions.run.mockImplementation(answers);
};
/** The same card in the PC's dialog. */
async function onPc(kind: WidgetKind, config: WidgetConfig = configs[kind] ?? {}): Promise<HTMLElement> {
  cleanup();
  reset(kind, config);
  await render(<WidgetSettings mode="standard" pageId="p1" widget={fakeDeck.profile.layouts.standard[0].widgets[0]} onClose={vi.fn()} />);
  await settle();
  return document.querySelector<HTMLElement>(".u-config")!;
}
/** Beside the device. */
async function onDevice(kind: WidgetKind, config: WidgetConfig = configs[kind] ?? {}, controlMode?: ControlMode): Promise<HTMLElement> {
  cleanup();
  reset(kind, config, controlMode);
  await render(<Window />);
  await settle();
  await act(async () => { room.studio.configure("card"); });
  await settle();
  return document.querySelector<HTMLElement>(".card-settings .card-options")!;
}
const saved = (): WidgetConfig => fakeDeck.profile.deviceLayouts![0].pages![0].widgets.find((w) => w.id === "card")!.config;

/** The tile for an area belongs to the same settings, and beside a device the stylesheet takes it away (shelf.css). */
const gone = cssRules(readFileSync(join(__dirname, "shelf.css"), "utf8")).filter((rule) => rule.declarations.some(({ prop, value }) => prop === "display" && value === "none")).map((rule) => rule.selector).join();

/** What there is to set, by the names it has. Where a card lies and how large it is, is the device's own business (the bar below it). */
function settingsIn(root: HTMLElement): string[] {
  const place = [...root.querySelectorAll("details")].find((e) => e.querySelector("summary")!.textContent!.startsWith("Position und Größe"));
  const named = [...root.querySelectorAll<HTMLElement>("[role=switch], [role=radiogroup][aria-label], [role=group][aria-label], .field-label, .cw-picker-label, label.field, label.alert-field, .text-button, .primary-button, .secondary-button, summary strong, .screen-area > strong")];
  const words = named.filter((e) => !place?.contains(e) && !e.closest(gone)).map((e) => (e.matches("label.field, label.alert-field") ? e.firstChild!.textContent! : e.matches(".field-label, summary strong, .screen-area > strong") ? e.textContent! : nameOf(e)).trim());
  // What a choice says about itself (a number, "Aus") is none of its name.
  return [...new Set(words.map((word) => word.replace(/ · .*$/, "").replace(/[ (]*\d+\/\d+\)?$/, "")).filter(Boolean))];
}

/** The table: what the PC's settings have and the device's do not, and the words that say so beside the device. */
const everywhere = ["Bedienung", "Lang drücken auf die Karte"], onlyOnPc: Partial<Record<WidgetKind, readonly string[]>> = {
  agents: ["Sitzung anheften"], capture: ["Bereich oder Fenster"], markets: ["Über", "Unter"], news: ["Darstellung"], photos: ["Abgerundete Ecken"],
};
/** These never have a title line on a phone or tablet, however large the card is (measured on the device's own page at three sizes up to a
 * whole page, upright on a phone and turned on a tablet). With the PC's controls some of them have one. */
const untitled: readonly WidgetKind[] = ["agents", "batteries", "capture", "clock", "controls", "discord", "dnd", "limits", "media", "micmute", "network", "oled", "power", "sensors", "shortcuts", "storage", "volume", "weather"];
const said: Partial<Record<WidgetKind, string>> = {
  agents: "Sitzung anheften", capture: "Einen Bereich oder ein Fenster wählst du mit der Maus am PC.", markets: "Kurswarnungen", news: "Karten oder Ticker", photos: "Abgerundete Ecken", shortcuts: "Eigene Shortcuts je Programm",
};

beforeEach(() => setLanguage("de"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("a card's settings beside a phone or tablet", () => {
  it.each(kinds)("has everything the PC's have, or says what is only there: %s", async (kind) => {
    const pc = settingsIn(await onPc(kind)), device = await onDevice(kind), there = settingsIn(device);
    expect(pc.filter((name) => !there.includes(name)).sort()).toEqual([...everywhere, ...(untitled.includes(kind) ? ["Titelzeile ausblenden"] : []), ...(onlyOnPc[kind] ?? [])].sort());
    const line = device.querySelector(".card-only-pc")!.textContent!;
    expect(line.includes("Titelzeile ausblenden")).toBe(untitled.includes(kind));
    expect(line).toContain("Lang drücken auf die Karte");
    expect(line).toContain(said[kind] ?? "");
  });

  /** Kept in the profile for the PC: it does what the card on the device asks for (RemoteCommands.PcControl.cs, TimerService, the warnings of
   * drives and batteries). */
  const byThePc: Partial<Record<WidgetKind, readonly (keyof WidgetConfig)[]>> = { oled: ["monitorId", "hotkey", "exitOnInput"], controls: ["monitorId"], timer: ["timerDnd", "timerRepeat"], batteries: ["batteryNotify"] };
  it.each(kinds)("offers nothing that the device does not get to know: %s", async (kind) => {
    const known = new Set<string>([...commonConfig, ...(byThePc[kind] ?? []), ...remoteKinds(true).flatMap(([name, entry]) => name.split(":")[0] === kind && entry.support === "live" ? entry.config : [])]);
    const stray = new Set<string>(), root = await onDevice(kind);
    // Every control once: what it writes is a field the device is sent, or one the PC goes by.
    const controls = () => [...root.querySelectorAll<HTMLElement>("button, [role=switch], input[type=checkbox], select")].filter((e) => !e.matches(".builder-open, .text-button, .written-open, :disabled") && !e.closest(".integration-line, .cap-choice .screen-area"));
    for (let i = 0; i < controls().length && i < 80; i++) {
      const control = controls()[i], before = saved();
      if (control instanceof HTMLSelectElement) await act(async () => { control.value = "power"; control.dispatchEvent(new Event("change", { bubbles: true })); });
      else await click(control);
      const after = saved();
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof WidgetConfig>) if (JSON.stringify(before[key]) !== JSON.stringify(after[key]) && !known.has(key)) stray.add(key);
      if (queryByRole("dialog")) await act(async () => { room.studio.configure(null); room.studio.configure("card"); });
    }
    expect([...stray]).toEqual([]);
    // Nothing the profile refuses, or the rest of this would have been tried on nothing.
    expect(fakeDeck.actions.toast.mock.calls.filter(([text]) => /ngültig/.test(text))).toEqual([]);
  });

  /** Taken over from the PC with an area on it: that key does nothing on the device, so it neither fills the card nor counts as its last one. */
  it("does not count the PC's area among the keys of a capture card", async () => {
    const press = async (root: HTMLElement, name: string) => { await click([...root.querySelectorAll<HTMLElement>(".cap-choice .even-row button")].find((b) => b.textContent === name)!); };
    await press(await onDevice("capture", { captureKeys: ["area", "screen:main", "clip:15", "clip:30", "clip:60", "clip:120"] }), "5 Min");
    expect(saved().captureKeys).toEqual(["screen:main", "clip:15", "clip:30", "clip:60", "clip:120", "clip:300"]);
    await press(await onDevice("capture", { captureKeys: ["area", "clip:30"] }), "30 s");
    expect(saved().captureKeys).toEqual(["area", "clip:30"]);
    expect(fakeDeck.actions.toast.mock.calls.at(-1)).toEqual(["Die Karte braucht mindestens eine Taste."]);
  });

  it("offers the PC's look of the news only where the device shows it", async () => {
    const looks = (root: HTMLElement) => allByRole("radiogroup", root).map(nameOf).includes("Darstellung");
    expect(looks(await onDevice("news"))).toBe(false);
    expect(looks(await onDevice("news", configs.news, "direct"))).toBe(false);
    const root = await onDevice("news", configs.news, "buttons");
    expect([looks(root), root.querySelector(".card-only-pc")!.textContent!.includes("Ticker")]).toEqual([true, false]);
  });

  it("offers a drive's kind as a detail only where the card can do without it: a device always names it", async () => {
    const details = (root: HTMLElement) => allByRole("button", getByRole("group", "Details", root)).map((b) => b.textContent);
    const others = ["Lesen und Schreiben", "Temperatur", "Zustand und Lebensdauer"];
    expect(details(await onDevice("storage"))).toEqual(others);
    expect([details(await onDevice("storage", {}, "buttons")), details(await onPc("storage"))]).toEqual(Array(2).fill(["Typ (NVMe, SSD, HDD)", ...others]));
    // What was chosen for it stays chosen.
    const root = await onDevice("storage", { storageDetails: ["type", "temp"] });
    await click(getByRole("button", "Zustand und Lebensdauer", root));
    expect(saved().storageDetails).toEqual(["type", "temp", "health"]);
  });

  it("offers to hide the title line only where the device has one", async () => {
    const hides = (root: HTMLElement) => !!queryByRole("switch", "Titelzeile ausblenden", root);
    expect([hides(await onDevice("media")), hides(await onDevice("media", {}, "buttons")), hides(await onDevice("mixer"))]).toEqual([false, true, true]);
  });

  it("says that a font comes from the device itself", async () => {
    const line = async (config: WidgetConfig) => (await onDevice("clock", config)).querySelector(".card-only-pc")!.textContent;
    expect(await line({})).toContain("Eine Schrift zeigt das Gerät nur, wenn es sie selbst hat.");
    // Nothing about it where there is no font to choose.
    const without = clockDesigns.find(({ id }) => !designHas(id, "font"))!.id;
    expect(await line(withDesign({}, without))).not.toContain("Schrift");
  });

  it("says it in English too", async () => {
    setLanguage("en");
    expect((await onDevice("capture")).querySelector(".card-only-pc")!.textContent).toBe("You choose an area or a window with the mouse on the PC. Only for cards on the PC: Hide title row, Long press on the card.");
    for (const kind of ["agents", "news", "markets", "photos", "shortcuts", "clock"] as const) expect((await onDevice(kind)).textContent, kind).not.toMatch(/\b(Karte|Karten|Gerät|Lang drücken|Kurswarnungen|Sitzung)\b/);
  });
});

describe("the capture card of a device", () => {
  const screen = (name: RegExp) => getByRole("button", name, document.querySelector<HTMLElement>(".screen-map")!), pressed = () => allByRole("button", document.querySelector<HTMLElement>(".cap-choice")!).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => nameOf(b));

  it("is set up as on the PC: its screens and the lengths of its clips, each choice at once", async () => {
    await onDevice("capture");
    expect(pressed()).toEqual(["Monitor 1, 1920 × 1080", "30 s"]);
    await click(screen(/^Monitor 2/));
    await click(getByRole("button", "1 Min"));
    await click(getByRole("button", "30 s"));
    expect(saved().captureKeys).toEqual(["screen:main", `screen:${LEFT}`, "clip:60"]);
  });

  it("leads to folder, sound and quality, which are the PC's for every card", async () => {
    const asked = vi.fn(), listen = (event: Event) => asked((event as CustomEvent<string>).detail);
    window.addEventListener(openSettingsEvent, listen);
    await onDevice("capture");
    await click(getByRole("button", "Ordner, Ton und Qualität einstellen"));
    window.removeEventListener(openSettingsEvent, listen);
    expect(asked.mock.calls).toEqual([["capture"]]);
  });

  it("has no key for an area, which nobody can choose from there; one that came along from the PC goes with the next choice", async () => {
    await onDevice("capture", { captureKeys: ["area", "screen:main"] });
    await click(getByRole("button", "1 Min"));
    expect(saved().captureKeys).toEqual(["screen:main", "clip:60"]);
    // With nothing but an area the card has no key there (DeviceCapture.tsx says so): none is shown as chosen.
    await onDevice("capture", { captureKeys: ["area"] });
    expect(pressed().filter((name) => !name.startsWith("Bereich"))).toEqual([]);
    await click(screen(/^Monitor 1/));
    await click(getByRole("button", "15 s"));
    expect(saved().captureKeys).toEqual(["screen:main", "clip:15"]);
  });
});

describe("the favourites of a friends card on a device", () => {
  it("are marked on the PC's own list, for this card alone, and the card's filter stays", async () => {
    await onDevice("friends", { friendsFilter: "playing" });
    await click(getByRole("button", "Favoriten wählen"));
    const list = getByRole("dialog");
    // Also somebody who is offline.
    await click(getByRole("button", "Nova als Favorit", list));
    expect(saved()).toEqual({ friendsFilter: "playing", friendFavorites: ["76561190000000002"] });
    expect(fakeDeck.profile.layouts.standard[0].widgets[0].config.friendFavorites).toBeUndefined();
    expect(document.querySelector(".card-options")!.textContent).not.toContain("direkt in der Freundesliste");
  });
});
