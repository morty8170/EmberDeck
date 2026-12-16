// The read-only cards with the direct controls (lane L9i1): hardware, weather, network, drives and batteries. On a phone
// (and a tablet card too small for the normal look) every value is a button that opens a sheet with its large history or
// details, what does not fit the card becomes "+N" (a sheet with everything), nothing is cut. The PC's panel and a tablet
// card with room keep the normal look. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cssRules } from "../test/cssRules";
import { allByRole, cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { pendingSheetFrame } from "./InfoCover";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Sensor, Snapshot, Weather, Widget, WidgetKind } from "../types";
import { NetworkWidget } from "../extraWidgets";
import { BatteriesWidget, StorageWidget } from "../SystemWidgets";
import { fitCount } from "./direct/PlusChip";
import { tilePlaces } from "./ReadOnlyDirect";
import { SensorWidget } from "./Sensors";
import { WeatherWidget } from "./Weather";

/** The register's switch for the five kinds (widgets/ never imports the register, widgetRegister.test.ts). */
function WidgetContent({ widget: w, onOpen }: { widget: Widget; onOpen?: () => void }) {
  switch (w.kind) {
    case "sensors": return <SensorWidget widget={w} onOpen={onOpen} />;
    case "network": return <NetworkWidget />;
    case "storage": return <StorageWidget widget={w} />;
    case "batteries": return <BatteriesWidget widget={w} />;
    default: return <WeatherWidget />;
  }
}

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });

const sensor = (id: string, name: string, value: number | null, unit = "%", extra: Partial<Sensor> = {}): Sensor =>
  ({ id, name, group: "Demo", kind: unit === "%" ? "Load" : "Temperature", unit, value, ...extra });
const sensors: Sensor[] = [
  sensor("windows/cpu/load", "CPU-Auslastung", 42),
  sensor("windows/ram/load", "RAM-Auslastung", 61),
  sensor("/gpu-demo/0/load/0", "GPU Core", 17),
  sensor("/demo/temp/1", "Mainboard", 38, "°C", { min: 31, max: 47 }),
  sensor("/demo/temp/2", "SSD", 44, "°C"),
  sensor("/demo/fan/1", "Lüfter 1", 52),
  sensor("/demo/fan/2", "Lüfter 2", 48),
  sensor("/demo/fan/3", "Lüfter 3", null),
];
const drives = ["C", "D", "E", "F", "G", "H", "I", "J"].map((letter, i) => ({
  letter: `${letter}:`, label: i ? `Daten ${i}` : "System", format: "NTFS", total: 1e12, free: (i + 1) * 9e10, media: i ? "hdd" : "nvme",
  model: null, ready: true, temperature: i ? null : 41, health: i ? null : "healthy", life: i ? null : 97, read: i ? null : 2.5e6, write: i ? null : 1e6,
}));
const devices = ["mouse", "keyboard", "headset", "controller", "speaker", "phone", "other", "other"].map((type, i) => ({
  id: `dev-${i}`, name: "", type, connection: "bluetooth", level: 10 + i * 10, charging: i === 2, connected: i !== 7, source: "Bluetooth",
}));
const network = { connected: true, wireless: true, linkMbps: 866, downBytes: 4_200_000, upBytes: 310_000, pingRouter: 3, pingInternet: 18, lossPercent: 0 };
const hours = Array.from({ length: 48 }, (_, i) => `2026-12-16T${String(i % 24).padStart(2, "0")}:00`).map((t, i) => i < 24 ? t : t.replace("16T", "17T"));
const weather: Weather = { provider: "Open-Meteo", attribution: "CC BY 4.0", updatedAt: "2026-12-16T10:00:00Z", data: {
  current: { time: "2026-12-16T10:00", temperature_2m: 6.4, weather_code: 3, is_day: 1 },
  hourly: { time: hours, temperature_2m: hours.map((_, i) => 2 + (i % 12)), weather_code: hours.map(() => 3) },
  daily: { time: ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"], weather_code: [3, 61, 2, 0, 71],
    temperature_2m_max: [8, 7, 9, 10, 2], temperature_2m_min: [1, 2, 0, -2, -4] },
  current_units: { temperature_2m: "°C" },
} };

const snapshot = { ...emptySnapshot, sensors, network, storage: { drives, at: 1 }, batteries: { devices, unsupported: [{ name: "", reason: "Eigenes Protokoll" }], at: 1, failedProviders: ["Logitech HID++"] } } as unknown as Snapshot;

/** A card of `width` × `height` px with one widget, on a device with a layout of `form` (or the panel). */
async function card(w: Widget, { role, form = "phone", width = 240, height = 180, controlMode, snap, onOpen }:
  { role: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"]; snap?: Partial<Snapshot>; onOpen?: () => void }) {
  asRole(role);
  const profile = defaultProfile();
  profile.settings.weather = { ...profile.settings.weather, enabled: true, name: "Demo-Stadt", latitude: 50, longitude: 8 };
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...snapshot, ...snap } });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "weather.read" ? weather : undefined);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<div className="app"><div className="grid-stack-item-content"><WidgetContent widget={w} onOpen={onOpen} /></div></div>);
}
const label = (el: Element | null) => el?.getAttribute("aria-label");
const stateOf = (el: Element | null) => el?.querySelector(".info-tile-state")?.textContent;
const cardEl = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const tiles = () => [...document.querySelectorAll<HTMLElement>(".grid-stack-item-content .info-tile")];
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const more = () => document.querySelector<HTMLElement>(".grid-stack-item-content .plus-chip");

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

const kinds: [WidgetKind, Widget["config"]][] = [
  ["sensors", { sensorIds: sensors.map((s) => s.id) }], ["network", {}], ["storage", {}], ["batteries", {}], ["weather", {}],
];

describe("the read-only cards on the PC's panel", () => {
  it.each(kinds)("%s is unchanged: no tiles, no sheet button, no mark on the card", async (kind, config) => {
    await card(widget(kind, config), { role: "panel" });
    expect(tiles()).toEqual([]);
    expect(more()).toBeNull();
    expect(document.querySelector(".info-cards, .info-cover")).toBeNull();
    expect(cardEl().dataset.controlStyle).toBeUndefined();
  });
});

describe("the read-only cards with the normal look on a device", () => {
  it.each(kinds)("%s keeps a tablet card with room as on the PC", async (kind, config) => {
    await card(widget(kind, config), { role: "remote", form: "tablet", width: 640, height: 420 });
    expect(cardEl().dataset.controlStyle).toBe("normal");
    expect(tiles()).toEqual([]);
    expect(document.querySelector(".info-cover")).toBeNull();
  });

  it.each(kinds)("%s switches a too small tablet card to the direct controls (the safety net)", async (kind, config) => {
    await card(widget(kind, config), { role: "remote", form: "tablet", width: 200, height: 110 });
    expect(cardEl().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".info-cards, .info-cover")).not.toBeNull();
  });
});

describe("hardware with the direct controls on a phone", () => {
  it("makes every value a button, the rest \"+N\"; a tap opens the large history of that value", async () => {
    await card(widget("sensors", { sensorIds: sensors.map((s) => s.id) }), { role: "remote" });
    expect(cardEl().dataset.controlStyle).toBe("direct");
    // 240 × 180: three columns, two rows of tiles – five values and "+3".
    expect(tiles()).toHaveLength(5);
    expect(more()?.textContent).toBe("+3");
    const cpu = getByRole("button", /^CPU: 42 %/);
    await click(cpu);
    expect(sheet()).not.toBeNull();
    expect(getByRole("dialog").getAttribute("aria-labelledby")).toBeTruthy();
    expect(sheet()!.querySelector(".info-big")?.textContent).toBe("42%");
    // One reading so far: the history says it fills up; the next reading draws it, live in the open sheet.
    expect(sheet()!.querySelector(".info-graph-empty")).not.toBeNull();
    const later = Date.now() + 60_000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    await act(async () => { fakeDeck.actions.patchSnapshot({ sensors: sensors.map((s) => s.id === "windows/cpu/load" ? { ...s, value: 55 } : s) }); });
    expect(sheet()!.querySelector(".info-graph-plot")?.getAttribute("aria-label")).toBe("Verlauf: Tiefstwert 42 %, Höchstwert 55 %");
    expect(sheet()!.querySelector(".info-big")?.textContent).toBe("55%");
  });

  it("lists every value in the \"+N\" sheet, the missing one as missing", async () => {
    await card(widget("sensors", { sensorIds: sensors.map((s) => s.id) }), { role: "remote" });
    await click(more()!);
    const sections = sheet()!.querySelectorAll(".info-section");
    expect(sections).toHaveLength(sensors.length);
    expect(sheet()!.textContent).toContain("Lüfter 3");
    expect(sheet()!.textContent).toContain("Nicht verfügbar");
    // The temperature range since the start comes with it.
    expect(sheet()!.textContent).toContain("↓ 31 · ↑ 47");
  });

  it("with one place only the tile and \"+N\" share it, so the chip stays in the card (fitCount, lane L9l)", async () => {
    await card(widget("sensors", { sensorIds: sensors.map((s) => s.id) }), { role: "remote", width: 80, height: 70 });
    const last = document.querySelector(".info-tiles > .info-tiles-last")!;
    expect(last.querySelectorAll(".info-tile")).toHaveLength(1);
    expect(last.querySelector(".plus-chip")?.textContent).toBe(`+${sensors.length - 1}`);
    expect(document.querySelectorAll(".info-tiles > li")).toHaveLength(1);
  });

  it("shows everything without \"+N\" when all values fit", async () => {
    await card(widget("sensors", { sensorIds: sensors.slice(0, 3).map((s) => s.id) }), { role: "remote" });
    expect(tiles()).toHaveLength(3);
    expect(more()).toBeNull();
  });

  it("shows the tiles in the device centre's preview, too", async () => {
    await card(widget("sensors", { sensorIds: sensors.map((s) => s.id) }), { role: "preview" });
    expect(tiles().length).toBeGreaterThan(0);
  });
});

describe("network with the direct controls on a phone", () => {
  it("keeps its look with download, upload and ping as buttons; a tap opens the history or the connection details", async () => {
    await card(widget("network"), { role: "remote" });
    // The normal look fits a half phone card: the values themselves are the buttons, nothing becomes "+N".
    expect(document.querySelector(".net-view")).not.toBeNull();
    expect([...document.querySelectorAll<HTMLElement>(".info-cover")].map((b) => b.dataset.tile)).toEqual(["down", "up", "ping"]);
    expect(more()).toBeNull();
    await click(getByRole("button", /^Download/));
    expect(sheet()!.querySelector(".info-graph")).not.toBeNull();
    cleanup();
    await card(widget("network"), { role: "remote" });
    await click(getByRole("button", /^Ping/));
    expect(sheet()!.textContent).toContain("18 ms");
    expect(sheet()!.textContent).toContain("866");
  });
});

describe("drives with the direct controls on a phone", () => {
  it("shows the drives that fit, \"+N\" for the others, and a drive's details on a tap", async () => {
    await card(widget("storage"), { role: "remote" });
    expect(tiles()).toHaveLength(5);
    expect(more()?.textContent).toBe("+3");
    await click(getByRole("button", /^C:/));
    expect(sheet()!.textContent).toContain("NVMe");
    expect(sheet()!.textContent).toContain("41 °C");
    expect(sheet()!.textContent).toContain("Lebensdauer 97 %");
    cleanup();
    await card(widget("storage"), { role: "remote" });
    await click(more()!);
    expect(sheet()!.querySelectorAll(".info-section")).toHaveLength(drives.length);
  });
});

describe("batteries with the direct controls on a phone", () => {
  it("shows the devices that fit, \"+N\", and what cannot be read stays visible", async () => {
    await card(widget("batteries"), { role: "remote" });
    expect(more()).not.toBeNull();
    // The failed source stays on the card (a failure is never hidden).
    expect(cardEl().textContent).toContain("Nicht lesbar: Logitech");
    await click(getByRole("button", /^Headset/));
    expect(sheet()!.textContent).toContain("Lädt");
    cleanup();
    await card(widget("batteries"), { role: "remote" });
    await click(more()!);
    // Every device, and the devices found but not readable below them.
    expect(sheet()!.querySelectorAll(".info-section")).toHaveLength(devices.length + 1);
    expect(sheet()!.textContent).toContain("Gefunden, aber nicht lesbar");
    expect(sheet()!.textContent).toContain("Eigenes Protokoll");
  });
  it("counts its places as at the body's own size, never more on a smaller level (phone fit bench FF3: stuck at zoom .7)", () => {
    const tile = { width: 66, height: 64 };
    // 95 px at the body's own size hold one row of 64; at zoom .7 the list has 136 CSS px, which must still count one row.
    // useFitCount counts the list in screen px on every level (levelZoom, FF4), so the places stay in screen px too.
    expect(tilePlaces(136, tile, 6, 0.7)).toEqual({ ...tile, gap: 6 });
    expect(fitCount({ width: 104 * 0.7, height: 136 * 0.7 }, tilePlaces(136, tile, 6, 0.7), 6, 4).capacity).toBe(1);
    expect(tilePlaces(95, tile, 6, 1)).toEqual({ ...tile, gap: 6 });
    // Lower than a tile, but a tile fits at the smallest level: one row (the body steps down); else "+N" alone.
    expect(fitCount({ width: 151, height: 59 }, tilePlaces(59, tile, 6, 1), 6, 4)).toEqual({ shown: 1, hidden: 3, capacity: 2 });
    expect(fitCount({ width: 151, height: 40 }, tilePlaces(40, tile, 6, 1), 6, 4)).toEqual({ shown: 0, hidden: 4, capacity: 0 });
  });
});

describe("hardware values that are old, missing or failing (fix round 1)", () => {
  const three = { sensorIds: sensors.slice(0, 3).map((s) => s.id) };

  it("marks and names every tile old while the PC's values are stale", async () => {
    await card(widget("sensors", three), { role: "remote", snap: { sensorsStale: true, sensorsAt: Date.UTC(2026, 11, 16, 9, 30) } as Partial<Snapshot> });
    expect(tiles()).toHaveLength(3);
    for (const tile of tiles()) {
      expect(tile.classList.contains("stale")).toBe(true);
      expect(stateOf(tile)).toBe("Veraltet");
      expect(label(tile)).toMatch(/, Veraltet – Details zeigen$/);
    }
    expect(cardEl().querySelector(".info-note")?.textContent).toMatch(/^Veraltet · Stand /);
  });

  it("names a missing value as missing, on the tile and for screen readers", async () => {
    await card(widget("sensors", { sensorIds: ["/demo/fan/3"] }), { role: "remote" });
    expect(label(tiles()[0])).toBe("Lüfter 3: Nicht verfügbar – Details zeigen");
    expect(stateOf(tiles()[0])).toBe("Kein Wert");
  });

  it("keeps the way to the failure's details, as the normal look has it", async () => {
    const onOpen = vi.fn();
    await card(widget("sensors", three), { role: "remote", onOpen, snap: { sensorError: "Die Sensoren antworten nicht." } as Partial<Snapshot> });
    await click(getByRole("button", "Die Sensoren antworten nicht. · Details"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
  });
});

describe("warnings in words, not by colour alone (fix round 1)", () => {
  it("hardware above the warning level", async () => {
    await card(widget("sensors", { sensorIds: ["windows/cpu/load", "windows/ram/load"], warning: 50 }), { role: "remote" });
    const [cpu, ram] = tiles();
    expect(label(cpu)).toBe("CPU: 42 % – Details zeigen");
    expect(stateOf(cpu)).toBeUndefined();
    expect(label(ram)).toBe("RAM: 61 %, Warnung – Details zeigen");
    expect(stateOf(ram)).toBe("Warnung");
    expect(ram.querySelector(".info-tile-state svg")).not.toBeNull();
  });

  it("a drive almost full or filling up", async () => {
    const drive = (letter: string, free: number) => ({ letter, label: "", format: "NTFS", total: 1e12, free, media: "ssd", ready: true });
    await card(widget("storage", { storageWarn: 50 }), { role: "remote",
      snap: { storage: { at: 1, drives: [drive("C:", 1e11), drive("D:", 5.5e11), drive("E:", 9e11)] } } as unknown as Partial<Snapshot> });
    const [c, d, e] = tiles();
    expect(label(c)).toMatch(/^C: .+ frei, Fast voll – Details zeigen$/);
    expect([stateOf(c), stateOf(d), stateOf(e)]).toEqual(["Fast voll", "Wird voll", undefined]);
    expect(e.querySelector(".info-bar")).not.toBeNull();
  });

  it("a battery almost empty; a half full one is no warning", async () => {
    const device = (id: string, type: string, level: number) => ({ id, name: "", type, connection: "bluetooth", level, charging: false, connected: true, source: "Bluetooth" });
    await card(widget("batteries"), { role: "remote",
      snap: { batteries: { devices: [device("m", "mouse", 10), device("k", "keyboard", 40)], unsupported: [], at: 1 } } as unknown as Partial<Snapshot> });
    const [mouse, keyboard] = tiles();
    expect(label(mouse)).toBe("Maus: 10 %, Fast leer – Details zeigen");
    expect(stateOf(mouse)).toBe("Fast leer");
    expect(label(keyboard)).toBe("Tastatur: 40 % – Details zeigen");
    expect(keyboard.classList.contains("warning")).toBe(false);
  });

  it("a slow or missing ping is said in the button's name", async () => {
    await card(widget("network"), { role: "remote", snap: { network: { ...network, pingInternet: 140 } } as Partial<Snapshot> });
    expect(label(document.querySelector("[data-tile=ping]"))).toBe("Ping: 140 ms, Warnung – Details zeigen");
    cleanup();
    await card(widget("network"), { role: "remote", snap: { network: { ...network, pingInternet: null } } as Partial<Snapshot> });
    expect(label(document.querySelector("[data-tile=ping]"))).toBe("Ping: Nicht verfügbar – Details zeigen");
  });
});

describe("the buttons over the network and weather cards (fix round 1)", () => {
  /** Each button: a visible chevron, at least 44 × 44 px, focusable with no focus ring taken away inline. */
  const checkCovers = (count: number) => {
    const covers = [...document.querySelectorAll<HTMLElement>(".info-cover")];
    expect(covers).toHaveLength(count);
    for (const cover of covers) {
      expect(cover.querySelector(".info-cue svg")).not.toBeNull();
      expect([cover.style.minWidth, cover.style.minHeight]).toEqual(["44px", "44px"]);
      expect(cover.style.outline).toBe("");
      cover.focus();
      expect(document.activeElement).toBe(cover);
    }
  };

  it("network: download, upload and ping show they can be tapped, are a finger's size and take the focus", async () => {
    await card(widget("network"), { role: "remote" });
    checkCovers(3);
  });

  it("weather: the card shows it can be tapped, is a finger's size and takes the focus", async () => {
    await card(widget("weather"), { role: "remote" });
    checkCovers(1);
  });

  it("network: each button stays inside its own value and its chevron beside the text (re-review L9i1)", async () => {
    await card(widget("network"), { role: "remote" });
    // The button fills its box (no centring that reached a few px over the neighbouring value) ...
    for (const cover of document.querySelectorAll<HTMLElement>(".info-cover"))
      expect([cover.style.top, cover.style.right, cover.style.bottom, cover.style.left, cover.style.transform]).toEqual(["0px", "0px", "0px", "0px", ""]);
    // The chevrons sit in the middle of the right edge, in the room kept for them: never on a rate's label in its top
    // row, which reaches to the edge with large text (phone fit bench: tablet turned, text 1.4).
    for (const cue of document.querySelectorAll<HTMLElement>(".info-cover .info-cue")) expect([cue.style.top, cue.style.right]).toEqual(["50%", "2px"]);
    // ... and the device page makes each box a finger high and keeps room for the chevron at its right edge.
    const rules = cssRules(readFileSync(join(__dirname, "../remote/remote.css"), "utf8"));
    const rule = (box: string, prop: string) => rules.find((r) => r.selector.includes('.app[data-role="device"]') && r.selector.includes(box)
      && r.selector.replace(/\s+/g, "").includes(":has(>.info-cover)") && r.declarations.some((d) => d.prop === prop))?.declarations.find((d) => d.prop === prop)?.value;
    expect(rule(".net-rate", "min-height")).toBe("44px");
    expect(rule(".net-ping-row", "min-height")).toBe("44px");
    expect(parseFloat(rule(".net-rate", "padding-right") ?? "0")).toBeGreaterThanOrEqual(22);
    expect(parseFloat(rule(".net-ping-row", "padding-right") ?? "0")).toBeGreaterThanOrEqual(20);
  });

  it("network: in a narrow card the values and their unit get smaller with the box instead of reaching under the chevron (fit fix FF4)", async () => {
    // Phone fit bench: rate boxes of about 60 px ("chevron on '1.9'", at text 1.4 on "Mbit/s"). The longer value's
    // characters go to the stylesheet (34 Mbit/s and 2.5 Mbit/s: 3), which keeps value and unit inside the box's text room.
    await card(widget("network"), { role: "remote" });
    expect(document.querySelector<HTMLElement>(".net-rates")!.style.getPropertyValue("--rate-chars")).toBe("3");
    const rules = cssRules(readFileSync(join(__dirname, "../remote/remote.css"), "utf8"));
    // (Only with the direct controls, which set the length: .net-rates.direct.)
    expect(document.querySelector(".net-rates")!.classList.contains("direct")).toBe(true);
    const narrow = (box: string) => rules.find((r) => r.context.some((c) => /deck-widget \(max-width: 300px\)/.test(c))
      && r.selector.includes(".net-rates.direct") && r.selector.endsWith(box))?.declarations.find((d) => d.prop === "font-size")?.value ?? "";
    expect(narrow("strong")).toMatch(/^min\(.*var\(--rate-chars\)/);
    expect(narrow("small")).toMatch(/min\(/);
    // A wide but flat card (440 × 159 at text 1.4): the label's word yields, its arrow stays (the box's name says it).
    const flatLabel = rules.find((r) => r.context.some((c) => /deck-widget \(max-height: 170px\)/.test(c)) && r.selector === ".net-rates.direct .net-rate-label");
    expect(flatLabel?.declarations).toContainEqual({ prop: "font-size", value: "0", important: false });
    cleanup();
    // The PC's panel keeps its look: no length on its card.
    await card(widget("network"), { role: "panel" });
    expect(document.querySelector<HTMLElement>(".net-rates")!.style.getPropertyValue("--rate-chars")).toBe("");
    expect(document.querySelector(".net-rates")!.className).toBe("net-rates");
  });

  it("the device page's stylesheet shows a press and the keyboard focus on them", () => {
    const css = readFileSync(join(__dirname, "../remote/remote.css"), "utf8");
    expect(css).toMatch(/\.info-cover:active\s*\{[^}]*background/);
    expect(css).toMatch(/\.info-cover:focus-visible\s*\{[^}]*outline:\s*2px/);
  });
});

describe("battery devices that are away or report nothing (fix round 1)", () => {
  const batteries = { batteries: { devices: [
    { id: "m", name: "", type: "mouse", connection: "bluetooth", level: 73, charging: false, connected: false, source: "Bluetooth" },
    { id: "k", name: "", type: "keyboard", connection: "receiver", level: null, charging: null, connected: true, source: "Logitech HID++" },
  ], unsupported: [], at: 1 } } as unknown as Partial<Snapshot>;

  it("says on the tile and in its name that a device is not connected and its value is the last one", async () => {
    await card(widget("batteries"), { role: "remote", snap: batteries });
    const mouse = getByRole("button", /^Maus/);
    expect(label(mouse)).toBe("Maus: Zuletzt 73 %, nicht verbunden – Details zeigen");
    expect(stateOf(mouse)).toBe("Getrennt");
    // A word, not only a dimmed tile: the state takes the bar's place, with its own symbol.
    expect(mouse.querySelector(".info-tile-state svg")).not.toBeNull();
    expect(mouse.querySelector(".info-bar")).toBeNull();
  });

  it("says that a device reports no value", async () => {
    await card(widget("batteries"), { role: "remote", snap: batteries });
    const keyboard = getByRole("button", /^Tastatur/);
    expect(label(keyboard)).toBe("Tastatur: Kein Akkuwert – Details zeigen");
    expect(stateOf(keyboard)).toBe("Kein Wert");
  });
});

describe("weather with the direct controls on a phone", () => {
  it("opens the hours and the next days with a tap on the card", async () => {
    await card(widget("weather"), { role: "remote" });
    // The normal look stays; the card itself is the button.
    expect(document.querySelector(".weather-content")).not.toBeNull();
    const open = getByRole("button", /Stunden und nächste Tage/);
    await click(open);
    expect(sheet()).not.toBeNull();
    expect(sheet()!.querySelectorAll(".info-hour").length).toBeGreaterThanOrEqual(12);
    expect(sheet()!.querySelectorAll(".info-day")).toHaveLength(5);
    expect(sheet()!.textContent).toContain("Open-Meteo");
    await click(getByRole("button", "Schließen"));
    expect(sheet()).toBeNull();
    expect(queryByRole("dialog")).toBeNull();
  });
});

describe("keyboard and loading (fix round 1)", () => {
  it("Escape closes a value's sheet and the focus goes back to its tile", async () => {
    await card(widget("storage"), { role: "remote" });
    const tile = getByRole("button", /^C:/);
    tile.focus();
    await click(tile);
    expect(sheet()).not.toBeNull();
    await key(sheet()!, "Escape");
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(tile);
  });

  it("a sheet that is still loading or failed to load shows a calm panel on the page, never nothing", async () => {
    // The page is there first (a sheet opens on a tap), then the card's sheet part renders its frame.
    document.body.append(Object.assign(document.createElement("div"), { className: "app" }));
    await render(<div className="grid-stack-item-content"><span id="in-card">{pendingSheetFrame(<p role="status">Wird geladen …</p>, "loading")}</span></div>);
    const panel = document.querySelector<HTMLElement>(".info-sheet-pending")!;
    expect(panel.textContent).toBe("Wird geladen …");
    // On the page (a card may hold fixed parts in its own box), not inside the card.
    expect(panel.parentElement?.classList.contains("app")).toBe(true);
    expect(document.querySelector("#in-card .info-sheet-pending")).toBeNull();
    cleanup();
    await render(<div className="app">{pendingSheetFrame(<p>x</p>, "waiting")}</div>);
    expect(document.querySelector(".info-sheet-pending")).toBeNull();
  });
});

describe("tap targets", () => {
  it("every tile and \"+N\" is a real button", async () => {
    await card(widget("storage"), { role: "remote" });
    for (const tile of tiles()) expect(tile.tagName).toBe("BUTTON");
    expect(allByRole("button").length).toBe(tiles().length + 1);
  });
});
