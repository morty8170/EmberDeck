// Direct controls of the list widgets (lane L9l): the window switcher, notifications, Steam friends and the calendar.
// On a phone whose card uses the direct controls every entry is a button – a window comes to the front on the PC (right
// "PC-Steuerung"; without it the tap names the way, the preview never sends), a notification, a friend or an appointment
// opens a sheet with the full text or the details; what does not fit is "+N" with a sheet of everything. They look the same
// at every size of a phone or tablet (the calendar's card: widgets/calendarDirect.test.tsx); the PC's look comes there only
// when a person asks for it, on a card with room (the safety net).
// The PC's panel is unchanged.
// Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, DeviceLaunchContext, RefusalTextContext, WidgetFrame } from "../widgetContext";

const HOUR = 3_600_000;
const windows = Array.from({ length: 8 }, (_, i) => ({ id: `hW${i + 1}`, title: `Fenster ${i + 1}`, process: "editor", minimized: i === 7, icon: null }));
const notifications = [
  { id: "hN1", source: "Hardware", title: "Akku fast leer: Maus", message: "Noch 5 %. Bald aufladen, sonst geht sie mitten im Spiel aus.", priority: "high", time: "2026-12-16T09:30:00.000Z", read: false },
  { id: "hN2", source: null, title: null, message: null, priority: "normal", time: null, read: true },
  ...Array.from({ length: 6 }, (_, i) => ({ id: `hN${i + 3}`, source: "Codex", title: `Aufgabe ${i + 1} beendet`, message: null, priority: "normal", time: null, read: false })),
];
const friends = {
  ready: true, error: null, at: 1_765_791_000_000, partial: false, stale: null,
  friends: [
    { id: "76561190000000001", name: "Nachtfalke", state: "online", game: "Lantern Woods", gameId: "1234560", lastOnline: null, visible: true, avatar: null },
    { id: "76561190000000002", name: "Leise", state: "offline", game: null, gameId: null, lastOnline: 1_765_780_000_000, visible: true, avatar: null },
  ],
};
const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString();
const events = () => ({
  failed: ["Arbeit"],
  events: [
    { calendar: "Familie", title: "Zahnarzt", start: isoIn(HOUR), end: isoIn(2 * HOUR), allDay: false, location: "Praxis am Markt" },
    ...Array.from({ length: 7 }, (_, i) => ({ calendar: "Familie", title: `Termin ${i + 1}`, start: isoIn((i + 3) * HOUR), end: isoIn((i + 4) * HOUR), allDay: false })),
  ],
});

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
const link = (rights: Partial<LinkState>): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, secure: false, tier: "control",
    scopes: ["windows", "notifications", "friends", "games", "homeassistant", "calendar"], name: "Demo-Pixel", haScripts: false, pcActions: false,
    pcControl: true, discordControl: false, lastConnected: null, everOpen: true, identify: null, ...rights } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = (method: string) => `Für dieses Gerät nicht freigegeben – ${method}`;

/** The widget in a card of `width` × `height` px (every box measures so in jsdom), on a device with a layout of `form`. */
async function card(kind: WidgetKind, { role = "remote", form = "phone", controlMode = "auto", width = 320, height = 180, rights = {}, config = {}, list = windows, partial = false }:
  { role?: HostRole; form?: DeviceLayout["form"]; controlMode?: DeviceLayout["controlMode"]; width?: number; height?: number; rights?: Partial<LinkState>; config?: Widget["config"]; list?: typeof windows; partial?: boolean } = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), controlMode }];
  const snapshot = { ...emptySnapshot, haStatus: "Verbunden", haControls: [{ entityId: "calendar.familie", domain: "calendar", name: "Familie" }] } as unknown as Snapshot;
  fakeDeck.reset({ profile, snapshot });
  const answers: Record<string, unknown> = { "windows.list": list, "windows.focus": true, "notifications.list": notifications, "steam.friends": { ...friends, partial }, "ha.events": events() };
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  const w = widget(kind, config);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(rights)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : way}>
      {/* RemoteGate says "Programme starten" through DeviceLaunchContext. */}
      <DeviceLaunchContext.Provider value={rights.tier === "launch"}>
        <div className="app"><div className="grid-stack-item-content">
          <WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame>
        </div></div>
      </DeviceLaunchContext.Provider>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
  await settle();
}
const box = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const entries = (scope: ParentNode = box()) => [...scope.querySelectorAll<HTMLElement>(".fit-cell")].map((b) => b.getAttribute("aria-label"));
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);

beforeEach(() => { localStorage.clear(); clearRefused(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the list widgets on the PC's panel", () => {
  // Two friends, each as high as seven tenths of the list. A row with its three buttons needs more width for its name than
  // one that opens the profile as a whole (a flat card).
  it.each([[420, 200, 1], [800, 200, 1], [900, 200, 2], [210, 200, 1], [420, 120, 1], [620, 120, 2]])("Steam friends on a card of %s × %s px end below a whole one, in %s column(s)", async (width, height, columns) => {
    const rect = (top: number, bottom: number) => ({ top, bottom, height: bottom - top, left: 0, right: width, width }) as DOMRect;
    const across = (list: HTMLElement) => Number(list.style.getPropertyValue("--across")) || 1, high = height * .7;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".friend-list") ? Math.ceil(this.children.length / across(this)) * high : height; });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (!this.matches(".friend-row")) return rect(0, height);
      const list = this.parentElement!, row = Math.floor([...list.children].indexOf(this) / across(list));
      return rect(row * high, (row + 1) * high);
    });
    await card("friends", { role: "panel", width, height, config: { friendsFilter: "all" } });
    const list = document.querySelector<HTMLElement>(".friend-list")!;
    expect(list.children).toHaveLength(2);
    expect([across(list), list.style.marginBottom]).toEqual([columns, columns === 1 ? `${Math.round(height * 3) / 10}px` : ""]);
    // The stylesheet has to lay them out in as many columns.
    expect(readFileSync(join(__dirname, "../design/panelCards.css"), "utf8")).toMatch(/& \.friends-widget > \.friend-list \{display:grid;grid-template-columns:repeat\(var\(--across,1\)/);
  });

  it.each(["windows", "notifications", "friends", "calendar"] as const)("%s is unchanged: no direct entry, no mark, no \"+N\"", async (kind) => {
    await card(kind, { role: "panel" });
    expect(document.querySelector(".fit-box, .plus-chip")).toBeNull();
    expect(box().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
  });
});

describe("the window switcher with the direct controls on a phone", () => {
  it("brings a tapped window to the front and puts the rest behind \"+N\"", async () => {
    await card("windows");
    expect(box().dataset.controlStyle).toBe("direct");
    // Three rows, "+5" beside the last one.
    expect(entries()).toEqual(["Fenster 1 nach vorne holen. Editor", "Fenster 2 nach vorne holen. Editor", "Fenster 3 nach vorne holen. Editor"]);
    await click(getByRole("button", "Fenster 2 nach vorne holen. Editor"));
    expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW2" }]);
    expect(fakeDeck.actions.worked).toHaveBeenCalledWith("„Fenster 2“ am PC nach vorne geholt.");
  });

  it("shows every window in the \"+N\" sheet, where a tap brings it forward and closes the sheet", async () => {
    await card("windows");
    await click(getByRole("button", "5 weitere anzeigen"));
    expect(sheet()).not.toBeNull();
    expect(entries(sheet()!)).toHaveLength(8);
    await click(getByRole("button", "Fenster 8 nach vorne holen. Editor · minimiert", sheet()!));
    expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW8" }]);
    expect(sheet()).toBeNull();
  });

  it("shows the newest window on an iPhone card at 3 columns (about 90 px of content), which opens them all", async () => {
    await card("windows", { width: 90, height: 60 });
    expect(entries()).toEqual(["Fenster 1 nach vorne holen. Editor. 7 weitere anzeigen"]);
    await click(getByRole("button", "Fenster 1 nach vorne holen. Editor. 7 weitere anzeigen"));
    expect(sent("windows.focus")).toEqual([]);
    expect(entries(sheet()!)).toHaveLength(8);
  });

  it("says a window's title without the program's name, which the line below has", async () => {
    await card("windows", { list: [{ id: "hW1", title: "Rezepte für die Woche – Browser", process: "browser", minimized: true, icon: null }] });
    expect(entries()).toEqual(["Rezepte für die Woche nach vorne holen. Browser · minimiert"]);
    expect(document.querySelector(".fit-cell strong")?.textContent).toBe("Rezepte für die Woche");
    expect([...document.querySelectorAll(".fit-meta > span")].map((part) => part.textContent)).toEqual(["Browser", "minimiert"]);
    await click(getByRole("button", /^Rezepte/));
    expect(fakeDeck.actions.worked).toHaveBeenCalledWith("„Rezepte für die Woche – Browser“ am PC nach vorne geholt.");
  });

  it("keeps entries in a narrow half-width phone card (one column), never only \"+N\"", async () => {
    await card("windows", { width: 140, height: 200 });
    // One column, three places for titles of two lines: two windows and "+6".
    expect(entries()).toHaveLength(2);
    expect(queryByRole("button", "6 weitere anzeigen")).not.toBeNull();
  });

  it("names the way to „PC-Steuerung“ instead of sending without it", async () => {
    await card("windows", { rights: { pcControl: false } });
    await click(getByRole("button", "Fenster 1 nach vorne holen. Editor"));
    expect(sent("windows.focus")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way("windows.focus"));
  });

  it("keeps the \"+N\" sheet open when a window could not come forward (no right, or the PC refused)", async () => {
    await card("windows", { rights: { pcControl: false } });
    await click(getByRole("button", "5 weitere anzeigen"));
    await click(getByRole("button", "Fenster 8 nach vorne holen. Editor · minimiert", sheet()!));
    expect(sent("windows.focus")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way("windows.focus"));
    expect(sheet()).not.toBeNull();
    cleanup();
    // With the right, but the PC said no (e.g. Windows is locked): the list stays for another try.
    await card("windows");
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "windows.focus" ? undefined : method === "windows.list" ? windows : undefined));
    await click(getByRole("button", "5 weitere anzeigen"));
    await click(getByRole("button", "Fenster 8 nach vorne holen. Editor · minimiert", sheet()!));
    expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW8" }]);
    expect(sheet()).not.toBeNull();
  });

  it("shows the direct controls in the device centre's preview but never sends", async () => {
    await card("windows", { role: "preview" });
    await click(getByRole("button", "Fenster 1 nach vorne holen. Editor"));
    expect(sent("windows.focus")).toEqual([]);
    expect([fakeDeck.actions.toast, fakeDeck.actions.worked].flatMap((said) => said.mock.calls)).toEqual([]);
  });
});

describe("notifications with the direct controls on a phone", () => {
  it("opens the full text of a tapped notification, and every notification behind \"+N\"", async () => {
    await card("notifications");
    expect(box().dataset.controlStyle).toBe("direct");
    // The name carries the lines below the title as well (its message and source), and that it is important.
    const mouse = "Akku fast leer: Maus: ganzen Text zeigen. Wichtig · Noch 5 %. Bald aufladen, sonst geht sie mitten im Spiel aus. · Hardware";
    expect(entries()[0]?.replace(/\s/g, " ")).toBe(mouse);
    expect(entries()[1]).toBe("Meldung am PC: ganzen Text zeigen");
    await click(getByRole("button", mouse));
    expect(sheet()?.textContent).toContain("Noch 5\u202f%. Bald aufladen, sonst geht sie mitten im Spiel aus.");
    expect(sheet()?.textContent).toContain("Wichtig");
    expect(getByRole("dialog").getAttribute("aria-labelledby")).toBeTruthy();
    await click(getByRole("button", "Schließen", sheet()!));
    expect(sheet()).toBeNull();
    // Two rows with title, text and source fit.
    expect(entries()).toHaveLength(2);
    await click(getByRole("button", "6 weitere anzeigen"));
    expect(entries(sheet()!)).toHaveLength(8);
    // Read-only: nothing is sent but the list itself.
    expect(fakeDeck.actions.run.mock.calls.every(([m]) => m === "notifications.list")).toBe(true);
  });

  it("looks the same on a tablet card with room, in columns; the normal look comes with „Knöpfe wie am PC“", async () => {
    await card("notifications", { form: "tablet", width: 640, height: 300 });
    expect(box().dataset.controlStyle).toBe("direct");
    // Two columns, four rows: all eight.
    expect(entries()).toHaveLength(8);
    expect(queryByRole("button", /weitere anzeigen/)).toBeNull();
    cleanup();
    await card("notifications", { form: "tablet", controlMode: "buttons", width: 640, height: 300 });
    expect(box().dataset.controlStyle).toBe("normal");
    expect(entries()).toEqual([]);
  });
});

describe("Steam friends with the direct controls on a phone", () => {
  it("opens a friend's details; Steam's buttons only with „Programme starten“", async () => {
    await card("friends", { config: { friendsFilter: "all" } });
    expect(box().dataset.controlStyle).toBe("direct");
    // Who plays comes first, in words.
    expect(entries()).toEqual(["Details zu Nachtfalke. Spielt Lantern Woods", "Details zu Leise. Offline"]);
    await click(getByRole("button", /^Details zu Leise/));
    expect(sheet()?.textContent).toContain("Zuletzt online");
    // Without the right: the way to it.
    expect(queryByRole("button", /am PC öffnen/, sheet()!)).toBeNull();
    expect(sheet()?.textContent).toContain(way("steam.open"));
    cleanup();
    await card("friends", { config: { friendsFilter: "all" }, rights: { tier: "launch" } });
    await click(getByRole("button", /^Details zu Nachtfalke/));
    expect(sheet()?.textContent).toContain("Spielt Lantern Woods");
    await click(getByRole("button", "Chat am PC öffnen", sheet()!));
    expect(sent("steam.open")).toEqual([{ action: "chat", id: "76561190000000001" }]);
  });

  it("looks the same on a tablet card with room; the rows with Steam's buttons come with „Knöpfe wie am PC“", async () => {
    await card("friends", { form: "tablet", width: 640, height: 300, config: { friendsFilter: "all" }, rights: { tier: "launch" } });
    expect(box().dataset.controlStyle).toBe("direct");
    expect(entries()).toHaveLength(2);
    cleanup();
    await card("friends", { form: "tablet", controlMode: "buttons", width: 640, height: 300, config: { friendsFilter: "all" }, rights: { tier: "launch" } });
    expect(box().dataset.controlStyle).toBe("normal");
    expect(getByRole("button", "Chat mit Nachtfalke in Steam öffnen")).toBeTruthy();
  });

  it.each([false, true])("keeps \"+N\" on the picture of the only friend a small card holds (over the line of an outage: %s)", async (partial) => {
    await card("friends", { width: 90, height: 60, config: { friendsFilter: "all" }, partial });
    expect(!!box().querySelector(".fit-status")).toBe(partial);
    expect(entries()).toEqual(["Details zu Nachtfalke. Spielt Lantern Woods. 1 weitere anzeigen"]);
    // (The list's own mark is hidden on this card, friendsDirect.css.)
    expect(box().querySelector(".friend-face")?.textContent).toBe("+1");
  });
});

describe("the calendar with the direct controls on a phone", () => {
  // A fixed morning: "in one hour" must still be today (between 23:00 and midnight it was "Morgen" and the test failed).
  // Only the clock is faked; the timers the render waits for stay real.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 16, 10, 0)); });
  afterEach(() => { vi.useRealTimers(); });
  it("opens an appointment's details and keeps the failure note visible", async () => {
    await card("calendar");
    expect(box().dataset.controlStyle).toBe("direct");
    const first = allByRole("button").find((b) => b.getAttribute("aria-label")?.startsWith("Zahnarzt, Heute"))!;
    expect(first).toBeTruthy();
    await click(first);
    expect(sheet()?.textContent).toContain("Praxis am Markt");
    expect(sheet()?.textContent).toContain("Familie");
    await click(getByRole("button", "Schließen", sheet()!));
    // A calendar that failed is still said on the card.
    expect(box().textContent).toContain("Nicht geladen: Arbeit");
    // The next one, the others that fit and "+N" are all eight.
    const further = Number(/^(\d+) weitere anzeigen$/.exec(allByRole("button").map(nameOf).find((name) => /weitere anzeigen$/.test(name)) ?? "")?.[1]);
    expect(1 + entries().length + further).toBe(8);
  });
});

describe("the list widgets with the PC's look on a device", () => {
  it.each([["windows", ".window-tile"], ["calendar", ".calendar-list"]] as const)("%s: only when a person asks for it, on a card with room", async (kind, normal) => {
    await card(kind, { form: "tablet", width: 420, height: 400 });
    expect(box().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(normal)).toBeNull();
    cleanup();
    await card(kind, { form: "tablet", controlMode: "buttons", width: 420, height: 400 });
    expect(box().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(normal)).not.toBeNull();
    cleanup();
    // Too small for it: the safety net.
    await card(kind, { form: "tablet", controlMode: "buttons", width: 220, height: 120 });
    expect(box().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".fit-box")).not.toBeNull();
  });
});
