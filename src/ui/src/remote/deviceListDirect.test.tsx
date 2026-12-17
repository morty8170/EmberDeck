// Direct controls of the list widgets (lane L9l): the window switcher, notifications, Steam friends and the calendar.
// On a phone whose card uses the direct controls every entry is a button – a window comes to the front on the PC (right
// "PC-Steuerung"; without it the tap names the way, the preview never sends), a notification, a friend or an appointment
// opens a sheet with the full text or the details; what does not fit is "+N" with a sheet of everything. A tablet card
// with room keeps the normal look, a too small one switches (the safety net), and the PC's panel is unchanged.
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
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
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
async function card(kind: WidgetKind, { role = "remote", form = "phone", width = 320, height = 180, rights = {}, config = {} }:
  { role?: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; rights?: Partial<LinkState>; config?: Widget["config"] } = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [newDeviceLayout(form, "Gerät")];
  const snapshot = { ...emptySnapshot, haStatus: "Verbunden", haControls: [{ entityId: "calendar.familie", domain: "calendar", name: "Familie" }] } as unknown as Snapshot;
  fakeDeck.reset({ profile, snapshot });
  const answers: Record<string, unknown> = { "windows.list": windows, "windows.focus": true, "notifications.list": notifications, "steam.friends": friends, "ha.events": events() };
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
const entries = (scope: ParentNode = box()) => [...scope.querySelectorAll<HTMLElement>(".direct-entry")].map((b) => b.getAttribute("aria-label"));
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);

beforeEach(() => { localStorage.clear(); clearRefused(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the list widgets on the PC's panel", () => {
  it.each(["windows", "notifications", "friends", "calendar"] as const)("%s is unchanged: no direct entry, no mark, no \"+N\"", async (kind) => {
    await card(kind, { role: "panel" });
    expect(document.querySelector(".direct-entry, .direct-list, .plus-chip")).toBeNull();
    expect(box().dataset.controlStyle).toBeUndefined();
    expect(document.querySelector(".hint-chip")).toBeNull();
  });
});

describe("the window switcher with the direct controls on a phone", () => {
  it("brings a tapped window to the front and puts the rest behind \"+N\"", async () => {
    await card("windows");
    expect(box().dataset.controlStyle).toBe("direct");
    // 2 columns × 3 rows fit: five windows and "+3".
    expect(entries()).toEqual(["Fenster 1 nach vorne holen", "Fenster 2 nach vorne holen", "Fenster 3 nach vorne holen", "Fenster 4 nach vorne holen", "Fenster 5 nach vorne holen"]);
    await click(getByRole("button", "Fenster 2 nach vorne holen"));
    expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW2" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("„Fenster 2“ am PC nach vorne geholt.");
  });

  it("shows every window in the \"+N\" sheet, where a tap brings it forward and closes the sheet", async () => {
    await card("windows");
    await click(getByRole("button", "3 weitere anzeigen"));
    expect(sheet()).not.toBeNull();
    expect(entries(sheet()!)).toHaveLength(8);
    await click(getByRole("button", "Fenster 8 nach vorne holen", sheet()!));
    expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW8" }]);
    expect(sheet()).toBeNull();
  });

  it("keeps an entry and \"+N\" in an iPhone card at 3 columns (about 90 px of content)", async () => {
    await card("windows", { width: 90, height: 60 });
    // One column, the entry shrunk to the width, one row: the window and "+7" share the row.
    expect(entries()).toEqual(["Fenster 1 nach vorne holen"]);
    const chip = getByRole("button", "7 weitere anzeigen");
    expect(chip.closest(".direct-list-last")).toBe(document.querySelector(".direct-entry")!.closest(".direct-list-last"));
    // The grid's column may shrink below one entry's width (never wider than the card).
    const css = readFileSync(join(__dirname, "../widgets/listDirect.css"), "utf8");
    expect(css).toMatch(/grid-template-columns: repeat\(auto-fill, minmax\(min\(100%, /);
  });

  it("keeps entries in a narrow half-width phone card (one column), never only \"+N\"", async () => {
    await card("windows", { width: 140, height: 200 });
    // 1 column × 4 rows: three windows and "+5".
    expect(entries()).toHaveLength(3);
    expect(queryByRole("button", "5 weitere anzeigen")).not.toBeNull();
  });

  it("names the way to „PC-Steuerung“ instead of sending without it", async () => {
    await card("windows", { rights: { pcControl: false } });
    await click(getByRole("button", "Fenster 1 nach vorne holen"));
    expect(sent("windows.focus")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way("windows.focus"));
  });

  it("keeps the \"+N\" sheet open when a window could not come forward (no right, or the PC refused)", async () => {
    await card("windows", { rights: { pcControl: false } });
    await click(getByRole("button", "3 weitere anzeigen"));
    await click(getByRole("button", "Fenster 8 nach vorne holen", sheet()!));
    expect(sent("windows.focus")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way("windows.focus"));
    expect(sheet()).not.toBeNull();
    cleanup();
    // With the right, but the PC said no (e.g. Windows is locked): the list stays for another try.
    await card("windows");
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "windows.focus" ? undefined : method === "windows.list" ? windows : undefined));
    await click(getByRole("button", "3 weitere anzeigen"));
    await click(getByRole("button", "Fenster 8 nach vorne holen", sheet()!));
    expect(sent("windows.focus")).toEqual([{ widget: "w-windows", id: "hW8" }]);
    expect(sheet()).not.toBeNull();
  });

  it("shows the direct controls in the device centre's preview but never sends", async () => {
    await card("windows", { role: "preview" });
    await click(getByRole("button", "Fenster 1 nach vorne holen"));
    expect(sent("windows.focus")).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("notifications with the direct controls on a phone", () => {
  it("opens the full text of a tapped notification, and every notification behind \"+N\"", async () => {
    await card("notifications");
    expect(box().dataset.controlStyle).toBe("direct");
    expect(entries()[0]).toBe("Akku fast leer: Maus: ganzen Text zeigen");
    expect(entries()[1]).toBe("Mitteilung am PC: ganzen Text zeigen");
    await click(getByRole("button", "Akku fast leer: Maus: ganzen Text zeigen"));
    expect(sheet()?.textContent).toContain("Noch 5 %. Bald aufladen, sonst geht sie mitten im Spiel aus.");
    expect(sheet()?.textContent).toContain("Wichtig");
    expect(getByRole("dialog").getAttribute("aria-labelledby")).toBeTruthy();
    await click(getByRole("button", "Schließen", sheet()!));
    expect(sheet()).toBeNull();
    // 2 columns × 3 rows fit: five notifications and "+3".
    await click(getByRole("button", "3 weitere anzeigen"));
    expect(entries(sheet()!)).toHaveLength(8);
    // Read-only: nothing is sent but the list itself.
    expect(fakeDeck.actions.run.mock.calls.every(([m]) => m === "notifications.list")).toBe(true);
  });
});

describe("Steam friends with the direct controls on a phone", () => {
  it("opens a friend's details; Steam's buttons only with „Programme starten“", async () => {
    await card("friends", { config: { friendsFilter: "all" } });
    expect(box().dataset.controlStyle).toBe("direct");
    // The summary stays above the entries.
    expect(box().textContent).toContain("1 online · 1 im Spiel");
    await click(getByRole("button", /^Details zu Leise/));
    expect(sheet()?.textContent).toContain("Zuletzt online");
    expect(queryByRole("button", /in Steam öffnen/, sheet()!)).toBeNull();
    cleanup();
    await card("friends", { config: { friendsFilter: "all" }, rights: { tier: "launch" } });
    await click(getByRole("button", /^Details zu Nachtfalke/));
    expect(sheet()?.textContent).toContain("Spielt Lantern Woods");
    await click(getByRole("button", "Chat mit Nachtfalke in Steam öffnen", sheet()!));
    expect(sent("steam.open")).toEqual([{ action: "chat", id: "76561190000000001" }]);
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
    expect(queryByRole("button", "3 weitere anzeigen")).not.toBeNull();
  });
});

describe("the list widgets with the normal controls on a device", () => {
  it("keeps a tablet card with room as on the PC, and switches a too small one (the safety net)", async () => {
    await card("calendar", { form: "tablet", width: 420, height: 400 });
    expect(box().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".direct-entry")).toBeNull();
    expect(document.querySelector(".calendar-list")).not.toBeNull();
    cleanup();
    await card("windows", { form: "tablet", width: 220, height: 120 });
    expect(box().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".direct-entry")).not.toBeNull();
  });
});
