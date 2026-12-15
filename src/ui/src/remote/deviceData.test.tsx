// Notifications, Steam friends, AI usage limits and AI approvals on a phone or tablet (Android app plan, lane L8c). Each
// is live with its data area or right; the device asks the host itself (plain commands over its own connection, so the
// same works in Safari on an iPhone or iPad without the app), sends only the widget's id and handles, and never edits
// anything of the PC's profile. The host is a stand-in (fakeDeck); invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render, settle } from "../test/dom";
import { setTransport, webviewTransport } from "../transport";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import type { Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

function fakeLink(scopes: Scope[] | null, rights: Partial<LinkState> = {}): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: "control",
    name: "Demo-Pixel", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
const onPhone = (w: Widget, scopes: Scope[] | null, rights: Partial<LinkState> = {}) => render(
  <RemoteLinkContext.Provider value={fakeLink(scopes, rights)}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></WidgetGateContext.Provider>
  </RemoteLinkContext.Provider>);
const placeholder = () => document.querySelector<HTMLElement>(".remote-placeholder");
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method);
const remote = () => setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");

const notifications = [
  { id: "hA0000000000000001", source: "Hardware", title: "Akku fast leer: Maus", message: "Noch 5 %. Bald aufladen.", priority: "high", time: "2026-12-15T09:30:00.0000000+00:00", read: false },
  { id: "hA0000000000000002", source: null, title: null, message: null, priority: "normal", time: null, read: true },
  { id: "hA0000000000000003", source: "Codex", title: "Aufgabe beendet", message: null, priority: "normal", time: null, read: false },
  { id: "hA0000000000000004", source: "Windows", title: "Vierte", message: "Nicht mehr im Bild", priority: "normal", time: null, read: false },
];

beforeEach(() => {
  fakeDeck.reset();
  clearRefused();
  remote();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("notifications on a device (data area “Mitteilungen”)", () => {
  it("asks the host for its list with the widget's id only and shows the newest three", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "notifications.list" ? notifications : undefined));
    await onPhone(widget("notifications"), ["system", "notifications"]);
    await settle();
    expect(placeholder()).toBeNull();
    // Only the widget's id (the host checks it against the dashboard), quietly in the background.
    expect(calls("notifications.list")[0]).toEqual(["notifications.list", { widget: "w-notifications" }, { quiet: true }]);
    const rows = [...document.querySelectorAll(".notification-preview > div")];
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toBe("Akku fast leer: MausNoch 5 %. Bald aufladen.Hardware");
    expect(rows[0].querySelector(".status-dot.amber")).not.toBeNull();
    // A title the host kept on the PC (it carried a path or an address) still shows that something is there.
    expect(rows[1].textContent).toBe("Mitteilung am PC");
    expect(rows[2].textContent).toBe("Aufgabe beendetCodex");
    // Read-only: no button, nothing that deletes or marks.
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("is calm while the list is on its way and when there is none", async () => {
    let answer: (value: unknown) => void = () => undefined;
    fakeDeck.actions.run.mockImplementation((method: string) => (method === "notifications.list" ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve(undefined)));
    await onPhone(widget("notifications"), ["notifications"]);
    expect(document.body.textContent).toContain("Mitteilungen werden geladen …");
    answer([]);
    await settle();
    expect(document.body.textContent).toContain("Alles entspannt");
  });

  it("without the data area shows the way to it instead (R43), and asks nothing", async () => {
    await onPhone(widget("notifications"), ["system", "media"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → Mitteilungen freigeben.");
    expect(calls("notifications.list")).toHaveLength(0);
  });

  it("on the panel keeps its own list and never asks for one", async () => {
    setTransport(webviewTransport(), "panel");
    await render(<WidgetContent widget={widget("notifications")} />);
    expect(calls("notifications.list")).toHaveLength(0);
    expect(document.body.textContent).toContain("Alles entspannt");
  });
});

describe("AI usage limits on a device (data area “KI-Agenten”)", () => {
  // The limits come with the agents' state (status, counts and the two windows; never plan, account or sessions).
  const inAnHour = Math.round(Date.now() / 1000) + 3600;
  const agent = (used: number) => ({ status: "Bereit", installed: true, sessions: [], sessionCount: 0, activeCount: 0, waitingCount: 0,
    limits: { rateLimits: { primary: { usedPercent: used, windowDurationMins: 300, resetsAt: inAnHour }, secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: inAnHour + 86_400 } } },
    limitsAt: new Date().toISOString() });

  it("shows both rings of each agent and leaves the PC's own switch out", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: agent(42), claude: agent(87) } as unknown as Snapshot });
    await onPhone(widget("limits"), ["agents"]);
    expect(placeholder()).toBeNull();
    const gauges = [...document.querySelectorAll(".limit-gauge")].map((g) => g.getAttribute("aria-label"));
    expect(gauges).toHaveLength(4);
    expect(gauges[0]).toMatch(/^5 Std\.: 42 % genutzt/);
    expect(gauges[2]).toMatch(/^5 Std\.: 87 % genutzt/);
    // "Claude-Limits automatisch aktualisieren" is a setting of the PC: no note that leads into settings a device lacks.
    expect(document.querySelector(".limits-auto-note")).toBeNull();
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("without the data area shows the way to “KI-Agenten”", async () => {
    await onPhone(widget("limits"), ["system"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → KI-Agenten freigeben.");
  });
});

const friends = {
  ready: true, error: null, at: 1_765_791_000_000, partial: false, stale: null,
  friends: [
    { id: "76561190000000001", name: "Nachtfalke", state: "online", game: "Lantern Woods", gameId: "1234560", lastOnline: null, visible: true, avatar: null },
    { id: "76561190000000002", name: "Leise", state: "away", game: null, gameId: null, lastOnline: null, visible: true, avatar: null },
  ],
};
const friendsCard = (config: Widget["config"] = { friendsFilter: "all", friendFavorites: ["76561190000000002"] }) => widget("friends", config);

describe("Steam friends on a device (data area “Steam-Freunde”)", () => {
  beforeEach(() => fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? friends : undefined)));
  const names = () => [...document.querySelectorAll(".friend-row strong")].map((n) => n.textContent);
  const rowButtons = () => [...document.querySelectorAll(".friend-row button")].map((b) => b.getAttribute("aria-label"));

  it("shows who is online read-only without “Programme starten”, favourites first, and asks with the widget's id", async () => {
    await onPhone(friendsCard(), ["friends", "games"], { tier: "control" });
    await settle();
    expect(placeholder()).toBeNull();
    expect(calls("steam.friends")[0]).toEqual(["steam.friends", { widget: "w-friends" }, { quiet: true }]);
    expect(names()).toEqual(["Leise", "Nachtfalke"]);
    expect(document.body.textContent).toContain("Spielt Lantern Woods");
    // Neither Steam's windows (they need the tier "Programme starten") nor the favourite star (it would edit the PC's
    // profile): the rows are only there to look at.
    expect(rowButtons()).toEqual([]);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("opens a friend's chat or profile in Steam on the PC with “Programme starten”, by the friend's id only", async () => {
    await onPhone(friendsCard(), ["friends", "games"], { tier: "launch" });
    await settle();
    expect(rowButtons()).toEqual([
      "Chat mit Leise in Steam öffnen", "Steam-Profil von Leise öffnen",
      "Chat mit Nachtfalke in Steam öffnen", "Steam-Profil von Nachtfalke öffnen",
    ]);
    (document.querySelector<HTMLButtonElement>('[aria-label="Chat mit Nachtfalke in Steam öffnen"]'))!.click();
    expect(calls("steam.open")).toEqual([["steam.open", { action: "chat", id: "76561190000000001" }]]);
    // Still no star: a device never edits the PC's favourites.
    expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  });

  it("names the data area when it is off, and the way to set Steam up only on the PC", async () => {
    await onPhone(friendsCard(), ["games"]);
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Datenbereiche → Steam-Freunde freigeben.");
    expect(calls("steam.friends")).toHaveLength(0);
    cleanup();
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "steam.friends" ? { ready: false, error: "Steam-Web-API-Schlüssel fehlt.", friends: [] } : undefined));
    await onPhone(friendsCard(), ["friends"]);
    await settle();
    expect(document.body.textContent).toContain("Steam-Freunde nicht verfügbar");
    expect(document.body.textContent).toContain("Steam-Web-API-Schlüssel fehlt.");
    // Setting Steam up is a PC thing: no button that would lead into settings the device does not have.
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });
});
