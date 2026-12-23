// The read-only cards on a phone or tablet (lane L9i1): drives and batteries fill every size with cells, each with its bar,
// that open a sheet with their details; the weather is one card at every size, always the button to its details. Nothing is
// cut, what does not fit is "+N". The PC's panel keeps its look. (The network card's cells: networkCells.test.tsx.) Invented
// data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { pendingSheetFrame } from "./InfoCover";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Sensor, Snapshot, Weather, Widget, WidgetKind } from "../types";
import { NetworkWidget } from "../extraWidgets";
import { BatteriesWidget, StorageWidget } from "../SystemWidgets";
import { SensorWidget } from "./Sensors";
import { WeatherWidget } from "./Weather";

/** The register's switch for the five kinds (widgets/ never imports the register, widgetRegister.test.ts). */
function WidgetContent({ widget: w }: { widget: Widget }) {
  switch (w.kind) {
    // The hardware card opens its own detail views (0.34).
    case "sensors": return <SensorWidget widget={w} />;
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
async function card(w: Widget, { role, form = "phone", width = 240, height = 180, controlMode, snap }:
  { role: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"]; snap?: Partial<Snapshot> }) {
  asRole(role);
  const profile = defaultProfile();
  profile.settings.weather = { ...profile.settings.weather, enabled: true, name: "Demo-Stadt", latitude: 50, longitude: 8 };
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...snapshot, ...snap } });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "weather.read" ? weather : undefined);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<div className="app"><div className="grid-stack-item-content"><WidgetContent widget={w} /></div></div>);
}
const label = (el: Element | null) => el?.getAttribute("aria-label");
const cardEl = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
/** The cells of drives and batteries, the state's word a cell shows, and the buttons over them (or over the card). */
const cells = () => [...document.querySelectorAll<HTMLElement>(".level-cells li")];
const stateOf = (el: Element | null) => el?.querySelector(".level-note > b")?.textContent;
const opens = () => [...document.querySelectorAll<HTMLElement>(".level-cells .card-open")];
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

const kinds: [WidgetKind, Widget["config"]][] = [
  ["sensors", { sensorIds: sensors.map((s) => s.id) }], ["network", {}], ["storage", {}], ["batteries", {}], ["weather", {}],
];

describe("the read-only cards on the PC's panel", () => {
  it.each(kinds)("%s is unchanged: no cells, no sheet button, no mark on the card", async (kind, config) => {
    await card(widget(kind, config), { role: "panel" });
    expect(document.querySelector(".level-cells, .info-cover")).toBeNull();
    expect(cardEl().dataset.controlStyle).toBeUndefined();
  });
});

describe("the hint why drives show no temperature", () => {
  const plain = drives.slice(1, 3);
  const hint = () => document.querySelector(".storage-note")?.textContent ?? "";
  const show = (storage: object, config: Widget["config"] = {}, height = 420) => card(widget("storage", config), { role: "panel", width: 640, height, snap: { storage: { at: 1, ...storage } } as unknown as Partial<Snapshot> });
  const because = (...issues: unknown[]) => plain.map((d, i) => ({ ...d, temperatureIssue: issues[i] }));
  it("says the reason only when no drive on the card has one, and the host knows why", async () => {
    for (const [issues, words] of [[["windows10", "asleep"], "Windows 10"], [["silent", "asleep"], "Ruhende Laufwerke"], [["silent", null], "Windows meldet hier keine"]] as const) {
      await show({ drives: because(...issues) });
      expect(hint()).toContain(words);
      cleanup();
    }
    // On a low card names and free space go first; the hint does not push them out.
    await show({ drives: because("silent", "silent") }, {}, 130);
    expect(document.querySelectorAll(".drive-free")).toHaveLength(2);
    expect(hint()).toBe("");
    cleanup();
    const known = because("windows10", "asleep");
    for (const [state, config] of [[{ drives: plain }], [{ drives: [...known, { ...known[0], letter: "K:", temperature: 30 }] }], [{ drives: known }, { storageDetails: ["type", "health"] }]] as [object, Widget["config"]?][]) {
      await show(state, config);
      expect(document.querySelectorAll(".drive-row").length).toBeGreaterThan(0);
      expect(hint()).toBe("");
      cleanup();
    }
  });
});

const always = kinds.filter(([kind]) => kind === "storage" || kind === "batteries");
describe("the look of the read-only cards on a device", () => {
  it("weather is the button on a large tablet card too, unless the person asked for the normal controls", async () => {
    await card(widget("weather"), { role: "remote", form: "tablet", width: 640, height: 420 });
    expect(document.querySelectorAll(".wx .info-cover")).toHaveLength(1);
    cleanup();
    await card(widget("weather"), { role: "remote", form: "tablet", width: 640, height: 420, controlMode: "buttons" });
    expect(document.querySelector(".wx-plan")).not.toBeNull();
    expect(document.querySelector(".info-cover, .info-cue")).toBeNull();
  });

  it("weather on a too small tablet card is the button even then (the safety net)", async () => {
    await card(widget("weather"), { role: "remote", form: "tablet", width: 200, height: 110, controlMode: "buttons" });
    expect(cardEl().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".info-cover")).not.toBeNull();
  });

  it.each(always)("%s is the same widget at every size; the PC's rows come only when asked for", async (kind, config) => {
    for (const form of ["phone", "tablet"] as const) for (const [width, height] of [[94, 70], [640, 420], [1200, 900]]) {
      await card(widget(kind, config), { role: "remote", form, width, height });
      expect([form, width, cardEl().dataset.controlStyle, document.querySelectorAll(".level-cells").length]).toEqual([form, width, "direct", 1]);
      cleanup();
    }
    await card(widget(kind, config), { role: "remote", form: "tablet", width: 640, height: 420, controlMode: "buttons" });
    expect(document.querySelector(".level-cells")).toBeNull();
  });
});

describe("hardware on a device keeps its bars and graphs (0.31.1: never tiles that hide them)", () => {
  it("shows one for each part and for each chosen sensor, on a phone and in the preview", async () => {
    // Without a choice a phone draws the graph (sensorsDefault.test.tsx).
    const chosen = { sensorIds: ["windows/cpu/load", "windows/ram/load", "/gpu-demo/0/load/0"] }, graphs = ":is(.sparkline, .sparkline-placeholder)";
    for (const role of ["remote", "preview"] as const) for (const [config, cell, bar] of [[{}, ".sensor-row", ".meter"], [chosen, ".level-cells li", ".level-bar"]] as const) for (const display of ["bars", undefined] as const) {
      await card(widget("sensors", { ...config, ...(display ? { display } : {}) } as Widget["config"]), { role });
      expect(document.querySelectorAll(`${cell} ${display ? bar : graphs}`), `${role} ${cell} ${display}`).toHaveLength(3);
      expect(cardEl().dataset.controlStyle).toBeUndefined();
      cleanup();
    }
  });
});

describe("drives on a device", () => {
  it("shows every drive with its bar; a tap opens its details, with the reason for a missing temperature", async () => {
    const pair = drives.slice(0, 2).map((d, i) => ({ ...d, temperature: i ? 33 : null, life: null, temperatureIssue: i ? null : "asleep" }));
    await card(widget("storage"), { role: "remote", width: 340, height: 128,
      snap: { storage: { drives: pair, at: 1 } } as unknown as Partial<Snapshot> });
    expect(cells().map((cell) => [cell.querySelector(".level-head > b")?.textContent, cell.querySelectorAll(".level-bar").length])).toEqual([["C:", 1], ["D:", 1]]);
    expect(cardEl().textContent).not.toContain("Ruhende");
    await click(getByRole("button", /^C:/));
    expect(sheet()!.textContent).toContain("Ruhende Laufwerke weckt EmberDeck");
    expect(sheet()!.textContent).toContain("NVMe");
    cleanup();
    await card(widget("storage"), { role: "remote", width: 340, height: 128, snap: { storage: { drives: pair, at: 1 } } as unknown as Partial<Snapshot> });
    await click(getByRole("button", /^D:/));
    expect(sheet()!.textContent).toContain("33 °C");
    expect(sheet()!.textContent).not.toContain("Ruhende");
  });
  it("shows eight drives as eight buttons on a phone's card with a finger's room for each", async () => {
    await card(widget("storage"), { role: "remote", width: 340, height: 420 });
    expect(cells()).toHaveLength(8);
    expect(opens()).toHaveLength(8);
    await click(getByRole("button", /^C:/));
    for (const words of ["41 °C", "Gesund · Lebensdauer 97\u202f%", "↓ 2,5 MB/s · ↑ 1,0 MB/s"]) expect(sheet()!.textContent).toContain(words);
    // The large value and what it is of are two words, to the eye and to a screen reader.
    expect(sheet()!.querySelector(".info-big")!.textContent).toMatch(/^91\s% von 1 TB$/);
  });
  it("says only what the PC's card is set to show", async () => {
    const text = async (storageDetails: Widget["config"]["storageDetails"]) => {
      await card(widget("storage", { storageDetails }), { role: "remote", width: 600, height: 400, snap: { storage: { drives: drives.slice(0, 1), at: 1 } } as unknown as Partial<Snapshot> });
      const said = [...document.querySelectorAll(".level-note")].map((el) => el.textContent).join(" | ");
      cleanup();
      return said;
    };
    expect(await text(["type", "temp"])).toMatch(/^Fast voll · 41 °C · von 1 TB · 91\s% belegt$/);
    expect(await text(["speed"])).toMatch(/↓ 2,5 MB\/s · ↑ 1,0 MB\/s$/);
  });
  it("makes the smallest card one button that opens all of them, the most urgent ones first where not all fit", async () => {
    await card(widget("storage"), { role: "remote", width: 94, height: 70 });
    expect(cells().length).toBeLessThan(8);
    // C: has 91 % used, the others less.
    expect(cells()[0].textContent).toContain("C:");
    expect(document.querySelector(".level-foot")?.textContent).toBe(`+${8 - cells().length} weitere`);
    expect(opens()).toHaveLength(1);
    expect(label(opens()[0])).toMatch(/^Laufwerke: C 90 GB frei, Fast voll; .+ weitere – Details zeigen$/);
    await click(opens()[0]);
    expect(sheet()!.querySelectorAll(".info-section")).toHaveLength(8);
  });
  it("keeps a failure on the card at every size, short where there is little room, whole in the sheet", async () => {
    const error = "Windows liefert keine Laufwerksdetails; Belegung bleibt verfügbar.";
    for (const [width, height] of [[94, 70], [340, 200]]) {
      await card(widget("storage"), { role: "remote", width, height, snap: { storage: { drives: drives.slice(0, 2), at: 1, error } } as unknown as Partial<Snapshot> });
      expect(document.querySelector(".level-foot[data-warn] .fit-label")).not.toBeNull();
      await click(opens()[0]);
      expect(sheet()!.querySelector(".info-note-full")?.textContent).toBe(error);
      cleanup();
    }
  });
});

describe("batteries on a device", () => {
  it("shows every device with symbol, value and bar, and what cannot be read stays visible", async () => {
    await card(widget("batteries"), { role: "remote", width: 340, height: 300 });
    expect(cells()).toHaveLength(devices.length);
    for (const cell of cells()) expect([cell.querySelectorAll(".level-icon svg").length, cell.querySelectorAll(".level-bar").length]).toEqual([1, 1]);
    // The failed source stays on the card (a failure is never hidden).
    expect(cardEl().textContent).toContain("Nicht lesbar: Logitech");
    await click(opens()[2]);
    expect(sheet()!.textContent).toContain("Lädt");
    // The devices found but not readable are in every sheet.
    expect(sheet()!.textContent).toContain("Gefunden, aber nicht lesbar");
    expect(sheet()!.textContent).toContain("Eigenes Protokoll");
  });
  it("counts the devices it cannot read on cards with room for that line", async () => {
    const hint = async (width: number, height: number) => {
      await card(widget("batteries"), { role: "remote", width, height, snap: { batteries: { devices: devices.slice(0, 2), unsupported: [{ name: "", reason: "Eigenes Protokoll" }], at: 1 } } as unknown as Partial<Snapshot> });
      const foot = document.querySelector<HTMLElement>(".level-foot"), said = foot && [foot.textContent, foot.dataset.warn];
      cleanup();
      return said;
    };
    expect(await hint(94, 70)).toBeNull();
    expect(await hint(340, 300)).toEqual(["Ein weiteres Gerät nicht lesbar", undefined]);
  });
});

describe("hardware values that are old, missing or failing", () => {
  it("greys and dates the rows while the PC's values are stale", async () => {
    await card(widget("sensors"), { role: "remote", snap: { sensorsStale: true, sensorsAt: Date.UTC(2026, 11, 16, 9, 30) } as Partial<Snapshot> });
    expect(document.querySelector(".sensor-list.stale")).not.toBeNull();
    expect(document.querySelector(".sensor-source")?.textContent).toMatch(/^Veraltet · Stand /);
  });

  it("names a missing value as missing", async () => {
    await card(widget("sensors", { sensorIds: ["/demo/fan/3"] }), { role: "remote" });
    expect(label(opens()[0])).toBe("Lüfter 3: Nicht verfügbar – Details zeigen");
    expect(cells()[0].querySelector("strong")!.textContent).toBe("—");
  });

  it("keeps the way to the failure's details: the temperatures' sheet with the sensor status (0.34)", async () => {
    await card(widget("sensors"), { role: "remote", snap: { sensorError: "Die Sensoren antworten nicht." } as Partial<Snapshot> });
    await click(getByRole("button", "Die Sensoren antworten nicht. · Details"));
    const sheet = getByRole("dialog", "Temperaturen");
    expect(sheet.textContent).toContain("Sensorstatus");
    expect(sheet.textContent).toContain("Die Sensoren antworten nicht.");
  });
});

describe("warnings in words, not by colour alone (fix round 1)", () => {
  it("a drive almost full or filling up", async () => {
    const drive = (letter: string, free: number) => ({ letter, label: "", format: "NTFS", total: 1e12, free, media: "ssd", ready: true });
    await card(widget("storage", { storageWarn: 50 }), { role: "remote", width: 340, height: 300,
      snap: { storage: { at: 1, drives: [drive("C:", 1e11), drive("D:", 5.5e11), drive("E:", 9e11)] } } as unknown as Partial<Snapshot> });
    const [c, d, e] = cells();
    expect(label(opens()[0])).toMatch(/^C: .+ frei, Fast voll – Details zeigen$/);
    expect([stateOf(c), stateOf(d), stateOf(e)]).toEqual(["Fast voll", "Wird voll", undefined]);
    expect([c, d, e].map((cell) => cell.querySelectorAll(".level-mark svg").length)).toEqual([1, 1, 0]);
  });

  it("a battery almost empty; a half full one is no warning", async () => {
    const device = (id: string, type: string, level: number) => ({ id, name: "", type, connection: "bluetooth", level, charging: false, connected: true, source: "Bluetooth" });
    await card(widget("batteries"), { role: "remote",
      snap: { batteries: { devices: [device("m", "mouse", 10), device("k", "keyboard", 40)], unsupported: [], at: 1 } } as unknown as Partial<Snapshot> });
    const [mouse, keyboard] = cells();
    expect(opens().map(label)).toEqual(["Maus: 10\u202f%, Fast leer – Details zeigen", "Tastatur: 40\u202f% – Details zeigen"]);
    expect([stateOf(mouse), stateOf(keyboard)]).toEqual(["Fast leer", undefined]);
    expect(keyboard.querySelector(".level-mark")).toBeNull();
  });
});

describe("the button over the weather card (fix round 1)", () => {
  it("shows that it can be tapped, is a finger's size and takes the focus", async () => {
    await card(widget("weather"), { role: "remote" });
    const covers = [...document.querySelectorAll<HTMLElement>(".info-cover")], [cover] = covers;
    expect(covers).toHaveLength(1);
    expect(cover.parentElement!.querySelectorAll(".info-cue svg")).toHaveLength(1);
    expect([cover.style.minWidth, cover.style.minHeight]).toEqual(["44px", "44px"]);
    // No focus ring taken away inline.
    expect(cover.style.outline).toBe("");
    cover.focus();
    expect(document.activeElement).toBe(cover);
    // In the corner beside temperature and place (the card has no title row), not on the button's own box.
    expect(document.querySelector(".wx-plan > .info-cue:last-child")).not.toBeNull();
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

  it("says in the cell and in its name that a device is not connected and its value is the last one", async () => {
    await card(widget("batteries"), { role: "remote", snap: batteries });
    const mouse = cells()[0];
    expect(label(opens()[0])).toBe("Maus: Zuletzt 73\u202f%, Getrennt – Details zeigen");
    // A word with its own symbol, not only a dimmed value.
    expect(stateOf(mouse)).toBe("Getrennt");
    expect(mouse.querySelector(".level-mark svg")).not.toBeNull();
    expect([mouse.dataset.tone, mouse.dataset.mark]).toEqual(["old", "away"]);
  });

  it("says that a device reports no value", async () => {
    await card(widget("batteries"), { role: "remote", snap: batteries });
    const keyboard = cells()[1];
    expect(label(opens()[1])).toBe("Tastatur: Kein Wert – Details zeigen");
    expect([stateOf(keyboard), keyboard.querySelector("strong")?.textContent]).toEqual(["Kein Wert", "—"]);
    expect(keyboard.querySelector<HTMLElement>(".level-bar > i")!.style.width).toBe("0%");
  });
});

describe("weather with the direct controls on a phone", () => {
  it("opens the hours and the next days with a tap on the card", async () => {
    await card(widget("weather"), { role: "remote" });
    // The card keeps its look; it is the button as a whole.
    expect(document.querySelector(".wx")).not.toBeNull();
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
    await card(widget("storage"), { role: "remote", width: 340, height: 420 });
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
  it("every cell is a real button in a list with the card's name; its texts are read once", async () => {
    await card(widget("storage"), { role: "remote" });
    expect(document.querySelector(".level-cells ul")?.getAttribute("aria-label")).toBe("Laufwerke");
    expect(allByRole("button")).toEqual(opens());
    for (const cell of cells()) expect(cell.querySelector(".level-cell")?.getAttribute("aria-hidden")).toBe("true");
  });
});
