// Component tests of the data widgets (happy-dom, no host): failures stay visible as failures (never "Keine Termine" or
// an empty list), kept values say how old they are, and background reloads ask quietly. useDeck is replaced, so the
// WebView bridge is never reached. Fixtures are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot, Weather, Widget } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeck: () => deck.value,
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useHistory: () => ({ past: [], present: value().profile, future: [] }),
    useSaving: () => "",
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useToastState: () => ({ message: "", messageAction: null, toasts: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { defaultProfile, newWidget } from "./profile";
import { GameCover, WidgetContent } from "./widgets";
import { SymbolEditor } from "./FeatureSettings";
import { closeHardwareDetail, currentHardwareDetail } from "./widgets/hardware/detailTarget";

type Run = (method: string, args?: unknown, options?: unknown) => Promise<unknown>;
const emptySnapshot = (): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] },
});
function setDeck(values: { profile?: Profile; snapshot?: Snapshot; run?: Run } = {}) {
  deck.value = { profile: defaultProfile(), snapshot: emptySnapshot(), run: vi.fn(async () => undefined), update: vi.fn(), toast: vi.fn(), ...values };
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
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await act(async () => { await Promise.resolve(); });
}
async function later(ms: number) {
  await act(async () => { vi.advanceTimersByTime(ms); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}
const text = () => container.textContent ?? "";
const widget = (kind: Widget["kind"], config: Widget["config"] = {}): Widget => ({ ...newWidget(kind), config });

/* ---------------- Weather ---------------- */
function weather(updatedAt = new Date().toISOString(), code = 1, isDay = 1): Weather {
  const hours = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 11, 12, i)).toISOString().slice(0, 16));
  return {
    provider: "Open-Meteo", attribution: "Testdaten", updatedAt,
    data: {
      current: { time: hours[8], temperature_2m: 6.4, weather_code: code, is_day: isDay },
      hourly: { time: hours, temperature_2m: hours.map(() => 6), weather_code: hours.map(() => code) },
      daily: { time: ["2026-12-12", "2026-12-13", "2026-12-14"], weather_code: [code, 3, 61], temperature_2m_max: [9, 8, 7], temperature_2m_min: [3, 2, 4] },
      current_units: { temperature_2m: "°C" },
    },
  };
}
const weatherOn = () => { const profile = defaultProfile(); profile.settings.weather = { ...profile.settings.weather, enabled: true, latitude: 52.5, longitude: 13.4 }; return profile; };

describe("weather widget", () => {
  it("asks quietly and names the weather precisely (code 1 is mostly clear, not cloudy)", async () => {
    const run = vi.fn(async () => weather());
    setDeck({ profile: weatherOn(), run });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(run).toHaveBeenCalledWith("weather.read", expect.objectContaining({ latitude: 52.5 }), { quiet: true });
    expect(text()).toContain("Überwiegend klar");
    expect(text()).not.toContain("Bewölkt");
  });

  it("keeps the last weather when a refresh fails and says how old it is", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let online = true;
    setDeck({ profile: weatherOn(), run: async () => online ? weather() : undefined });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(text()).toContain("6°");
    online = false;
    await later(900_000);
    expect(text()).toContain("6°");
    expect(text()).toMatch(/Stand \d{2}:\d{2} · Aktualisierung fehlgeschlagen/);
  });

  it("replaces weather that is more than three hours old instead of showing an old forecast", async () => {
    const old = { ...weather(new Date(Date.now() - 4 * 3_600_000).toISOString()), stale: "Open-Meteo ist nicht erreichbar." };
    setDeck({ profile: weatherOn(), run: async () => old });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(text()).toContain("Wetter nicht erreichbar");
    expect(text()).not.toContain("6°");
  });

  it("treats an answer without the hours as a failure, not as a broken card", async () => {
    const broken = weather();
    delete (broken.data as Partial<Weather["data"]>).hourly;
    setDeck({ profile: weatherOn(), run: async () => broken });
    await render(<WidgetContent widget={widget("weather")} />);
    expect(text()).toContain("Wetter nicht erreichbar");
    expect(text()).not.toContain("NaN");
  });

  it("names the source on every card size: tooltip and screen reader text", async () => {
    setDeck({ profile: weatherOn(), run: async () => weather() });
    await render(<WidgetContent widget={widget("weather")} />);
    const card = container.querySelector(".weather-content")!;
    expect(card.getAttribute("title")).toBe("Wetterdaten: Open-Meteo · CC BY 4.0");
    expect(container.querySelector(".weather-content > .sr-only")?.textContent).toBe("Wetterdaten: Open-Meteo · CC BY 4.0");
  });
});

/* ---------------- Calendar ---------------- */
const haConnected = (): Snapshot => ({ ...emptySnapshot(), haStatus: "Verbunden", haControls: [{ id: "calendar.home", domain: "calendar", state: "off", name: "Familie" }] } as Snapshot);
const soon = () => new Date(Date.now() + 2 * 3_600_000).toISOString();
const events = () => ({ events: [{ calendar: "Familie", title: "Zahnarzt", start: soon(), end: new Date(Date.now() + 3 * 3_600_000).toISOString(), allDay: false }], failed: [] });

describe("calendar widget", () => {
  it("says the dates could not be fetched instead of \"Keine Termine\" when the first request fails", async () => {
    const run = vi.fn(async () => undefined);
    setDeck({ snapshot: haConnected(), run });
    await render(<WidgetContent widget={widget("calendar")} />);
    expect(run).toHaveBeenCalledWith("ha.events", { days: 7 }, { quiet: true });
    expect(text()).toContain("Termine nicht abrufbar");
    expect(text()).not.toContain("Keine Termine");
  });

  it("keeps the last dates when a refresh fails and marks them as not updated", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let online = true;
    setDeck({ snapshot: haConnected(), run: async () => online ? events() : undefined });
    await render(<WidgetContent widget={widget("calendar")} />);
    expect(text()).toContain("Zahnarzt");
    online = false;
    await later(300_000);
    expect(text()).toContain("Zahnarzt");
    expect(text()).toMatch(/Stand \d{2}:\d{2} · nicht aktualisiert/);
  });

  it("does not read calendars that all failed as a free week", async () => {
    setDeck({ snapshot: haConnected(), run: async () => ({ events: [], failed: ["Familie"] }) });
    await render(<WidgetContent widget={widget("calendar")} />);
    expect(text()).toContain("Termine nicht abrufbar");
    expect(text()).toContain("Nicht geladen: Familie");
    expect(text()).not.toContain("In den nächsten 7 Tagen steht nichts an.");
  });

  it("still says nothing is on when every calendar answered without dates", async () => {
    setDeck({ snapshot: haConnected(), run: async () => ({ events: [], failed: [] }) });
    await render(<WidgetContent widget={widget("calendar")} />);
    expect(text()).toContain("Keine Termine");
    expect(text()).toContain("In den nächsten 7 Tagen steht nichts an.");
  });
});

/* ---------------- Window switcher, markets ---------------- */
describe("window switcher", () => {
  it("reports a list that could not be read instead of \"Keine offenen Fenster\"", async () => {
    const run = vi.fn(async () => undefined);
    setDeck({ run });
    await render(<WidgetContent widget={widget("windows")} />);
    expect(run).toHaveBeenCalledWith("windows.list", {}, { quiet: true });
    expect(text()).toContain("Fensterliste nicht verfügbar");
    expect(text()).not.toContain("Keine offenen Fenster");
  });
});

describe("markets widget", () => {
  const symbols = [{ id: "s1", kind: "crypto" as const, symbol: "bitcoin", name: "Bitcoin", above: 100_000 }];
  it("says prices could not be fetched instead of loading forever", async () => {
    const run = vi.fn(async () => undefined);
    setDeck({ run });
    await render(<WidgetContent widget={widget("markets", { marketSymbols: symbols })} />);
    expect(run).toHaveBeenCalledWith("markets.quotes", expect.anything(), { quiet: true });
    expect(text()).toContain("Kurse nicht abrufbar");
    expect(text()).not.toContain("Kurse werden geladen");
  });
  it("tells in the settings that price alerts only run while the widget is shown", async () => {
    await render(<SymbolEditor symbols={symbols} onChange={vi.fn()} />);
    expect(text()).toContain("Kurswarnungen (Über/Unter) kommen nur, solange das Kurs-Widget angezeigt wird.");
  });
});

/* ---------------- Hardware ---------------- */
const gpuSensors = (): Snapshot => ({
  ...emptySnapshot(),
  sensors: [
    { id: "windows/cpu/load", name: "CPU gesamt", group: "CPU", kind: "Load", unit: "%", value: 23 },
    { id: "/gpu-nvidia/0/load/0", name: "GPU Core", group: "NVIDIA GeForce RTX 4070", kind: "Load", unit: "%", value: 90 },
    { id: "/gpu-nvidia/0/load/1", name: "GPU Memory", group: "NVIDIA GeForce RTX 4070", kind: "Load", unit: "%", value: 40 },
    { id: "/gpu-nvidia/0/temperature/0", name: "GPU Core", group: "NVIDIA GeForce RTX 4070", kind: "Temperature", unit: "°C", value: 70 },
    { id: "/gpu-nvidia/0/clock/0", name: "GPU Core", group: "NVIDIA GeForce RTX 4070", kind: "Clock", unit: "MHz", value: 2600 },
    { id: "/gpu-nvidia/0/fan/0", name: "GPU Fan", group: "NVIDIA GeForce RTX 4070", kind: "Fan", unit: "RPM", value: 1200 },
  ],
});
const chosen = ["/gpu-nvidia/0/load/0", "/gpu-nvidia/0/load/1", "/gpu-nvidia/0/temperature/0", "/gpu-nvidia/0/clock/0", "/gpu-nvidia/0/fan/0"];

describe("hardware widget", () => {
  it("gives the model name only to the GPU load and tells the other GPU rows apart", async () => {
    setDeck({ snapshot: gpuSensors() });
    await render(<WidgetContent widget={widget("sensors", { display: "numbers", sensorIds: chosen })} />);
    const labels = [...container.querySelectorAll(".sensor-caption > .fit-label")].map((e) => e.textContent);
    expect(labels).toEqual(["NVIDIA GeForce RTX 4070", "GPU Memory · Last", "GPU Core · Temperatur", "GPU Core · Takt", "GPU Fan"]);
    // Symbol only on the main row.
    expect(container.querySelectorAll(".sensor-symbol")).toHaveLength(1);
  });

  it("warns only for percent and degrees above the threshold, not for a clock or a fan", async () => {
    setDeck({ snapshot: gpuSensors() });
    await render(<WidgetContent widget={widget("sensors", { display: "numbers", sensorIds: chosen, warning: 60 })} />);
    const warned = [...container.querySelectorAll("strong.warning")].map((e) => e.closest(".sensor-caption")!.querySelector(".fit-label")!.textContent);
    expect(warned).toEqual(["NVIDIA GeForce RTX 4070", "GPU Core · Temperatur"]);
  });

  it("shows why the sensors fail in the card, with details", async () => {
    setDeck({ snapshot: { ...gpuSensors(), sensorError: "Die Sensoren antworten nicht." } });
    await render(<WidgetContent widget={widget("sensors", { display: "numbers", sensorIds: chosen })} />);
    const issue = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Die Sensoren antworten nicht."))!;
    expect(issue.textContent).toContain("Details");
    expect(text()).not.toContain("Live · Windows");
    // On the PC the details are the temperatures of the hardware detail dialog, with the sensor status (0.34).
    closeHardwareDetail();
    await act(async () => { issue.click(); });
    expect(currentHardwareDetail()).toEqual({ section: "temps" });
    closeHardwareDetail();
  });

  it("opens the detail view of the row a tap lands on (0.34)", async () => {
    setDeck({ snapshot: gpuSensors() });
    await render(<WidgetContent widget={widget("sensors", { display: "numbers", sensorIds: chosen })} />);
    const rows = [...container.querySelectorAll<HTMLButtonElement>("button.sensor-open")];
    expect(rows.length).toBe(chosen.length);
    expect(rows.every((row) => row.getAttribute("aria-label")?.startsWith("Details zu "))).toBe(true);
    await act(async () => { rows[0].click(); });
    expect(currentHardwareDetail()?.section).toBe(rows[0].dataset.detail);
    closeHardwareDetail();
  });
});

/* ---------------- Usage limits ---------------- */
describe("usage limits widget", () => {
  it("shows a window whose reset has passed as reset, not with its old use", async () => {
    const past = (Date.now() - 60_000) / 1000, future = (Date.now() + 3 * 86_400_000) / 1000;
    const snapshot = { ...emptySnapshot(), codex: { status: "Verbunden", sessions: [], limitsAt: new Date().toISOString(),
      limits: { rateLimits: { primary: { usedPercent: 95, windowDurationMins: 300, resetsAt: past }, secondary: { usedPercent: 42, windowDurationMins: 10080, resetsAt: future } } } } } as Snapshot;
    setDeck({ snapshot });
    await render(<WidgetContent widget={widget("limits", { limitsAgent: "codex" })} />);
    const gauges = [...container.querySelectorAll(".limit-gauge")];
    expect(gauges[0].textContent).toContain("Zurückgesetzt");
    expect(gauges[0].textContent).not.toContain("95");
    expect(gauges[0].getAttribute("aria-label")).toContain("zurückgesetzt");
    expect(gauges[1].textContent).toContain("42");
  });
});

/* ---------------- Home switches ---------------- */
describe("home switches widget", () => {
  const lights = ["Stehlampe", "Deckenlicht", "Ventilator", "Leselampe", "Flurlicht"].map((name, i) => ({ id: `light.demo_${i}`, domain: "light", state: i % 2 ? "on" : "off", name }));
  it("puts switches that do not fit behind +N, which lists all of them", async () => {
    // Room for two rows of two tiles (as the browser would lay it out).
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 135, width: 320, top: 0, left: 0, right: 320, bottom: 135, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element: Element) => element.classList.contains("home-controls")
      ? ({ gridTemplateColumns: "150px 150px", rowGap: "8px" } as CSSStyleDeclaration) : real(element));
    setDeck({ snapshot: { ...emptySnapshot(), haStatus: "Verbunden", haControls: lights } as Snapshot });
    await render(<WidgetContent widget={widget("homecontrols", { haEntities: lights.map((l) => l.id) })} />);
    const tiles = [...container.querySelectorAll(".home-controls > .home-control")];
    expect(tiles).toHaveLength(4);
    const more = container.querySelector<HTMLButtonElement>(".home-more")!;
    expect(more.textContent).toContain("+2");
    expect(more.getAttribute("aria-label")).toBe("Alle 5 Schalter zeigen, 2 weitere");
    await act(async () => { more.click(); });
    const list = document.querySelector(".home-controls-all")!;
    expect(list.querySelectorAll(".home-control")).toHaveLength(5);
    expect(list.textContent).toContain("Flurlicht");
  });
  it("shows every switch without +N while all fit", async () => {
    setDeck({ snapshot: { ...emptySnapshot(), haStatus: "Verbunden", haControls: lights } as Snapshot });
    await render(<WidgetContent widget={widget("homecontrols", { haEntities: lights.slice(0, 2).map((l) => l.id) })} />);
    expect(container.querySelectorAll(".home-controls > .home-control")).toHaveLength(2);
    expect(container.querySelector(".home-more")).toBeNull();
  });
});

/* ---------------- Game covers ---------------- */
describe("game covers", () => {
  it("asks once for a cover two tiles show at the same time, quietly, and keeps only its address", async () => {
    const run = vi.fn(async () => "https://games.emberdeck.local/0123456789abcdef0123456789abcdef.jpg?v=1");
    setDeck({ run });
    const game = { id: "steam:test-shared", title: "Ember Quest", source: "Steam" };
    await render(<><GameCover game={game} /><GameCover game={game} /></>);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("games.cover", { id: "steam:test-shared" }, { quiet: true });
    const images = [...container.querySelectorAll<HTMLImageElement>(".game-cover img")];
    expect(images.map((i) => i.getAttribute("src"))).toEqual(Array(2).fill("https://games.emberdeck.local/0123456789abcdef0123456789abcdef.jpg?v=1"));
  });
  it("shows a program icon address smaller, like a PNG data URI", async () => {
    setDeck({ run: async () => "https://games.emberdeck.local/0123456789abcdef0123456789abcdef.png?v=2" });
    await render(<GameCover game={{ id: "manual:test-icon", title: "Kleines Tool", source: "Manuell" }} />);
    expect(container.querySelector(".game-cover")?.classList.contains("is-icon")).toBe(true);
  });
  it("shows the initials when the cover cannot be read", async () => {
    setDeck({ run: async () => undefined });
    await render(<GameCover game={{ id: "steam:test-missing", title: "Night Harbor", source: "Steam" }} />);
    expect(container.querySelector(".game-initials")?.textContent).toBe("NH");
  });
});
