// Component tests (happy-dom, no host): the widgets show loading, empty, failed and stale states openly and never
// fill gaps with invented values. useDeck is replaced, so the WebView bridge is never reached. Fixtures are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notification, PendingRequest, Profile, Snapshot, Weather, Widget } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
// The split hooks of DeckContext (actions, profile, live data by selector …) read the same fake.
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot; notifications: Notification[]; requests: PendingRequest[] };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: value().requests, notifications: value().notifications }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { partsLoading } from "./lazyPart";
import { defaultProfile, newWidget } from "./profile";
import { setTransport, webviewTransport } from "./transport";
import { MediaWidget, WidgetContent } from "./widgets";
import { ClockFace } from "./clock/ClockFace";
import { CustomWidgetView } from "./CustomWidget";
import { soon } from "./test/soon";

const emptySnapshot = (): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
});
const sensorSnapshot = (): Snapshot => ({
  ...emptySnapshot(),
  sensors: [
    { id: "windows/cpu/load", name: "CPU gesamt", group: "CPU", kind: "Load", unit: "%", value: 23 },
    { id: "windows/ram/load", name: "RAM belegt", group: "RAM", kind: "Load", unit: "%", value: 47 },
  ],
});
const mediaSnapshot = (controls: Record<string, boolean>): Snapshot => ({
  ...emptySnapshot(),
  media: { available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: true, position: 10, positionAt: Date.now(), duration: 200, controls },
} as Snapshot);
function weather(): Weather {
  const hours = Array.from({ length: 24 }, (_, i) => `2026-12-12T${String(i).padStart(2, "0")}:00`);
  return {
    provider: "Open-Meteo", attribution: "Testdaten", updatedAt: "2026-12-12T08:00:00Z",
    data: {
      current: { time: "2026-12-12T08:00", temperature_2m: 6.4, weather_code: 2, is_day: 1 },
      hourly: { time: hours, temperature_2m: hours.map(() => 6), weather_code: hours.map(() => 2) },
      daily: { time: ["2026-12-12", "2026-12-13", "2026-12-14"], weather_code: [2, 3, 61], temperature_2m_max: [9, 8, 7], temperature_2m_min: [3, 2, 4] },
    },
  } as Weather;
}
const notifications = (): Notification[] => ["Erste", "Zweite", "Dritte", "Vierte"].map((title, i) => ({
  id: `n${i}`, source: "Hardware", title, message: "Testmeldung", priority: "normal", time: "2026-12-12T08:00:00Z", read: false,
}));
const request = (key: string, stale: boolean): PendingRequest => ({
  key, agent: "Codex", connectionId: "c", sessionId: "s", project: "demo", method: "item/commandExecution/requestApproval",
  payload: {}, choices: ["accept", "decline"], createdAt: "2026-12-12T08:00:00Z", stale,
});

function setDeck(values: { profile?: Profile; snapshot?: Snapshot; notifications?: Notification[]; requests?: PendingRequest[]; run?: (method: string, args?: unknown) => Promise<unknown> } = {}) {
  deck.value = {
    profile: defaultProfile(), snapshot: emptySnapshot(), notifications: [], requests: [],
    run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), ...values,
  };
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  setDeck();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});
// StrictMode as in the dev build: effects run, clean up and run again, so a missing clean-up shows up here.
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await act(async () => { await Promise.resolve(); });
}
const text = () => container.textContent ?? "";
const widget = (kind: Widget["kind"], config: Widget["config"] = {}): Widget => ({ ...newWidget(kind), config });

describe("weather widget", () => {
  const enabled = () => { const profile = defaultProfile(); profile.settings.weather = { ...profile.settings.weather, enabled: true, latitude: 52.5, longitude: 13.4 }; return profile; };

  it("asks for a location instead of showing any weather while none is chosen", async () => {
    const run = vi.fn(async () => undefined);
    setDeck({ run });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(text()).toContain("Wetter nicht eingerichtet");
    expect(text()).toContain("Wetterstandort wählen");
    expect(run).not.toHaveBeenCalled();
  });

  it("shows that it is loading while the host has not answered", async () => {
    setDeck({ profile: enabled(), run: () => new Promise(() => undefined) });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(text()).toContain("Wetter wird geladen …");
  });

  it("says the service is unreachable when the host returns nothing, without invented temperatures", async () => {
    setDeck({ profile: enabled(), run: async () => undefined });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(text()).toContain("Wetter nicht erreichbar");
    expect(text()).not.toMatch(/\d+°/);
  });

  it("shows the forecast with its source once data arrives", async () => {
    const run = vi.fn(async () => weather());
    setDeck({ profile: enabled(), run });
    // The card writes what fits its size, so it needs one: happy-dom has no layout. It loads with the first weather.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(490);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(270);
    await render(<WidgetContent widget={widget("weather")} />);
    await act(async () => { await partsLoading(); });
    expect(run).toHaveBeenCalledWith("weather.read", expect.objectContaining({ enabled: true, latitude: 52.5 }), { quiet: true });
    expect(text()).toContain("6°");
    expect(text()).toContain("Open-Meteo · CC BY 4.0");
  });
});

describe("hardware widget", () => {
  it("marks processor, graphics and memory as unavailable before any sensor reports, without simulated values", async () => {
    await render(<WidgetContent widget={widget("sensors")} />);
    expect([...container.querySelectorAll("strong.unavailable")].map((e) => e.textContent)).toEqual(Array(3).fill("—Nicht verfügbar"));
    expect(text()).toContain("Temperatur fehlt · Details");
    expect(text()).not.toMatch(/\d/);
  });

  it("shows reported values and marks a chosen sensor that is missing as unavailable", async () => {
    setDeck({ snapshot: sensorSnapshot() });
    await render(<WidgetContent widget={widget("sensors", { display: "numbers", sensorIds: ["windows/cpu/load", "missing/sensor"] })} />);
    expect(text()).toContain("23");
    expect(text()).toContain("Nicht verfügbar");
    expect(container.querySelectorAll("strong.unavailable")).toHaveLength(1);
  });
});

describe("notifications widget", () => {
  it("is calm when there is nothing", async () => {
    await render(<WidgetContent widget={widget("notifications")} />);
    expect(text()).toContain("Alles entspannt");
  });

  it("puts open requests first and ignores stale ones", async () => {
    setDeck({ notifications: notifications(), requests: [request("a", false), request("b", true)] });
    await render(<WidgetContent widget={widget("notifications")} />);
    expect(text()).toContain("Eine offene Anfrage");
  });

  it("lists the three newest notifications when every request is stale", async () => {
    setDeck({ notifications: notifications(), requests: [request("b", true)] });
    await render(<WidgetContent widget={widget("notifications")} />);
    expect(text()).not.toContain("offene Anfrage");
    expect(container.querySelectorAll(".notification-preview > div")).toHaveLength(3);
    expect(text()).toContain("Dritte");
    expect(text()).not.toContain("Vierte");
  });
});

/** What a card loads the first time it needs it has arrived. */
const parts = async () => { for (let loads = partsLoading(); loads; loads = partsLoading()) await act(async () => { await loads; }); };
describe("media widget", () => {
  it("shows the player's error instead of a fake track when nothing plays", async () => {
    setDeck({ snapshot: { ...emptySnapshot(), media: { available: false }, mediaError: "Medienwiedergabe nicht verfügbar." } as Snapshot });
    await render(<MediaWidget />);
    await parts();
    expect(text()).toContain("Keine Wiedergabe");
    expect(text()).toContain("Medienwiedergabe nicht verfügbar.");
  });

  it("offers the weather side only at the PC, never on a phone, tablet or in the preview", async () => {
    // The button changes the profile; a device shows the dashboard and never edits it.
    const widget = newWidget("media");
    setDeck({ snapshot: { ...emptySnapshot(), media: { available: false } } as Snapshot });
    await render(<MediaWidget widget={widget} />);
    await parts();
    expect(text()).toContain("Diese Karte kann das Wetter zeigen, solange keine Musik läuft.");
    for (const role of ["remote", "preview"] as const) {
      setTransport(webviewTransport(), role);
      try {
        await render(<MediaWidget widget={{ ...widget }} />);
        // (A device loads its own card for it the first time nothing plays.)
        await parts();
        expect(text()).toContain("Keine Wiedergabe");
        expect(text()).not.toContain("Wetter");
        expect(container.querySelector(".media-weather-on")).toBeNull();
      } finally { setTransport(webviewTransport(), "panel"); }
    }
  });

  it("disables the controls the player does not offer", async () => {
    setDeck({ snapshot: mediaSnapshot({ play: true, next: false, previous: true, seek: false, shuffle: false, repeat: false }) });
    await render(<MediaWidget />);
    // (The player loads when it is first shown.)
    await act(async () => { await partsLoading(); });
    expect(text()).toContain("Slow Ember");
    const button = (name: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
    expect(button("Nächster Titel").disabled).toBe(true);
    expect(button("Vorheriger Titel").disabled).toBe(false);
  });
});

describe("custom widget", () => {
  it("says it is empty until it is put together", async () => {
    await render(<WidgetContent widget={widget("custom")} />);
    await parts();
    expect(text()).toContain("Was willst du sehen?");
    expect(text()).toContain("Wert hinzufügen");
  });

  it("makes a value with an action reachable by keyboard and screen reader", async () => {
    const run = vi.fn(async () => true);
    setDeck({ run });
    await render(<CustomWidgetView custom={{ layout: "row", blocks: [
      { id: "plain", type: "value", label: "Nur Wert" },
      { id: "lamp", type: "value", label: "Lampe", action: { kind: "ha", entity: "light.desk" } },
    ] }} />);
    const blocks = [...container.querySelectorAll<HTMLElement>(".cw-value")];
    expect(blocks[0].getAttribute("role")).toBeNull();
    expect(blocks[1].getAttribute("role")).toBe("button");
    expect(blocks[1].tabIndex).toBe(0);
    await act(async () => { blocks[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(run).toHaveBeenCalledWith("shortcut.run", expect.objectContaining({ type: "ha", target: "light.desk", value: "toggle" }));
  });
});

describe("picture frame", () => {
  const frame = () => widget("photos", { photoSource: { id: "0123456789abcdef", name: "Urlaub", kind: "folder" } });
  it("says a folder that is still there holds only unsupported formats, not that it moved", async () => {
    setDeck({ run: async (method) => method === "photos.list" ? { found: false, exists: true, unsupported: 3, missing: 0, items: [] } : undefined });
    await render(<WidgetContent widget={frame()} />);
    expect(text()).toContain("Keine passenden Bilder");
    expect(text()).toContain("„Urlaub“ enthält 3 Bilder");
    expect(text()).not.toContain("verschoben");
  });
  it("says that screenshots were left out, and how they can be shown after all", async () => {
    setDeck({ run: async (method) => method === "photos.list" ? { found: false, exists: true, unsupported: 2, missing: 0, items: [], kept: true } : undefined });
    await render(<WidgetContent widget={frame()} />);
    expect(text()).toContain("In „Urlaub“ liegen Screenshots. Um sie zu zeigen, wähle genau ihren Ordner.");
    expect(text()).not.toContain("enthält");
  });
  it("still says moved or renamed when the folder is gone", async () => {
    setDeck({ run: async (method) => method === "photos.list" ? { found: false, exists: false, unsupported: 0, missing: 0, items: [] } : undefined });
    await render(<WidgetContent widget={frame()} />);
    expect(text()).toContain("wurde verschoben, umbenannt");
  });
  it("chooses no pictures on a phone: it says where that is done (finding E-2)", async () => {
    setTransport(webviewTransport(), "remote");
    try {
      setDeck({ run: async () => undefined });
      await render(<WidgetContent widget={widget("photos")} />);
      // (The card of a device is a part of its own, loaded where one shows it.)
      await soon(async () => { await act(async () => { await Promise.resolve(); }); expect(text()).toContain("Am PC einrichten."); });
      expect([...container.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Ordner wählen");
    } finally { setTransport(webviewTransport(), "panel"); }
  });
});

describe("news widget", () => {
  it("fetches nothing while an imported home network feed waits for a confirmation, and offers it", async () => {
    const run = vi.fn(async () => undefined);
    const update = vi.fn();
    setDeck({ run });
    deck.value.update = update;
    await render(<WidgetContent widget={widget("news", { newsFeeds: [
      { id: "f1", url: "https://example.com/feed.xml" },
      { id: "f2", url: "http://router.local/status", confirm: true },
    ] })} />);
    expect(text()).toContain("Feed im Heimnetz aus einer importierten Datei");
    expect(text()).toContain("http://router.local/status");
    expect(run).not.toHaveBeenCalledWith("feeds.read", expect.anything());
    const allow = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Abrufen erlauben"))!;
    await act(async () => { allow.click(); });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("on a phone sets nothing up and opens links in the phone's own browser", async () => {
    // Findings E-1 and E-2: the set-up buttons ran into nothing on a device, and a tapped headline sent "shortcut.run",
    // which the host refuses for every device.
    const run = vi.fn(async (method: string) => method === "feeds.read"
      ? { feeds: [{ id: "f1", ok: true, fetchedAt: 1 }], items: [{ id: "i1", feedId: "f1", title: "Schlagzeile", link: "https://example.com/a", published: Date.now() }] }
      : undefined);
    const opened = vi.fn();
    vi.stubGlobal("open", opened);
    setTransport(webviewTransport(), "remote");
    // The list on the card counts what fits.
    const sizes = [vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320), vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200)];
    /** Taps the headline and, in its details, the way to the article. */
    const follow = async () => {
      // (The list is a part of its own, loaded where a card shows it.)
      await soon(async () => { await act(async () => { await Promise.resolve(); }); expect(container.querySelector(".fit-cell")).not.toBeNull(); });
      const headline = [...container.querySelectorAll<HTMLButtonElement>(".fit-cell")].find((b) => b.textContent?.includes("Schlagzeile"))!;
      await act(async () => { headline.click(); });
      const article = [...document.querySelectorAll<HTMLButtonElement>(".widget-sheet button")].find((b) => b.textContent === "Im Browser öffnen")!;
      await act(async () => { article.click(); });
    };
    try {
      setDeck({ run });
      await render(<WidgetContent widget={widget("news")} />);
      // No feeds: the empty state says where it is set up, without a button that does nothing.
      expect(text()).toContain("Noch keine Feeds");
      expect(text()).toContain("Am PC einrichten.");
      expect([...container.querySelectorAll("button")].some((b) => b.textContent?.includes("Feed hinzufügen"))).toBe(false);
      // An imported home network feed: nothing to allow on the phone.
      await render(<WidgetContent widget={widget("news", { newsFeeds: [{ id: "f2", url: "http://router.local/status", confirm: true }] })} />);
      expect([...container.querySelectorAll("button")].some((b) => b.textContent?.includes("Abrufen erlauben"))).toBe(false);
      // Feeds there: no "+" in the bar; a headline's article opens in the phone's browser.
      await render(<WidgetContent widget={widget("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed.xml" }] })} />);
      await act(async () => { await Promise.resolve(); });
      expect(container.querySelector('button[aria-label="Feed hinzufügen"]')).toBeNull();
      await follow();
      expect(opened).toHaveBeenCalledWith("https://example.com/a", "_blank", "noopener,noreferrer");
      expect(run).not.toHaveBeenCalledWith("shortcut.run", expect.anything());
      // The preview opens nothing at all.
      setTransport(webviewTransport(), "preview");
      opened.mockClear();
      await render(<WidgetContent widget={widget("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed.xml" }] })} />);
      await act(async () => { await Promise.resolve(); });
      await follow();
      expect(opened).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalledWith("shortcut.run", expect.anything());
    } finally {
      for (const size of sizes) size.mockRestore();
      setTransport(webviewTransport(), "panel");
      vi.unstubAllGlobals();
    }
  });
});

describe("analog clock", () => {
  afterEach(() => vi.useRealTimers());
  it("shows the new minute right at the minute boundary, not up to 15 seconds later", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 12, 9, 41, 46), toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    await render(<ClockFace config={{ clockStyle: "analog", showDate: true }} />);
    expect(container.querySelector(".analog-digital")?.textContent).toBe("09:41");
    await act(async () => { vi.advanceTimersByTime(14_100); });
    expect(container.querySelector(".analog-digital")?.textContent).toBe("09:42");
  });
});
