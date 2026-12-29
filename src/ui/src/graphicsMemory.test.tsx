// The graphics memory (VRAM) as a reading like the others: the fourth part of a new hardware card, a switch for the cards that
// exist, its own cell among sensors chosen by hand, the tile of the gaming view, the detail view and the shelf of an own
// widget. The host works it out (HardwareService.AddGraphicsMemory). Invented hardware.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { newDeviceLayout } from "./deviceLayouts";
import { WidgetSettings } from "./dialogs/WidgetSettings";
import { findThings, thingsOf } from "./editor/custom/things";
import { sameCardSensors } from "./hardware";
import { gpuSensorLabels } from "./hardwareNames";
import { setLanguage, t } from "./i18n";
import { ModePage } from "./ModePages";
import { defaultProfile, newWidget, validateProfile } from "./profile";
import { emptySnapshot } from "./snapshotStore";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { asRole } from "./test/roles";
import type { HostRole } from "./transport";
import type { Sensor, Snapshot, Widget, WidgetConfig } from "./types";
import { HardwareDetailDialog } from "./widgets/hardware/HardwareDetail";
import { SensorWidget } from "./widgets/Sensors";

const sensor = (id: string, name: string, kind: string, unit: string, value: number | null, group = "Windows"): Sensor => ({ id, name, group, kind, unit, value });
const base = [sensor("windows/cpu/load", "CPU gesamt", "Load", "%", 29), sensor("windows/ram/load", "RAM belegt", "Load", "%", 46), sensor("windows/ram/used", "RAM belegt", "Data", "GB", 14.9), sensor("windows/ram/total", "RAM gesamt", "Data", "GB", 32)];
/** A graphics card as the host reports it; on AMD the library's own "GPU Memory" is how busy the memory is. */
const card = (id: string, group: string, total: number, used: number | null): Sensor[] => [
  sensor(`${id}/load/1`, "GPU Memory", "Load", "%", 3, group), sensor(`${id}/load/0`, "GPU Core", "Load", "%", 41, group), sensor(`${id}/temperature/0`, "GPU Core", "Temperature", "°C", 55, group),
  sensor(`${id}/smalldata/0`, "GPU Memory Used", "SmallData", "MB", used === null ? null : used * 1024, group), sensor(`${id}/smalldata/2`, "GPU Memory Total", "SmallData", "MB", total * 1024, group),
  sensor(`${id}/load/vram`, "VRAM belegt", "Load", "%", used === null ? null : 100 * used / total, group), sensor(`${id}/vram/used`, "VRAM belegt", "Data", "GB", used, group), sensor(`${id}/vram/total`, "VRAM gesamt", "Data", "GB", total, group)];
const radeon = card("/gpu-amd/0", "AMD Radeon RX 7800 XT", 16, 8.2), small = card("/gpu-amd/1", "AMD Radeon Graphics", .5, .4);
const pc = [...base, ...small, ...radeon];

function reset(sensors: Sensor[], role: HostRole = "panel") {
  asRole(role);
  const profile = defaultProfile();
  if (role === "remote") profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, sensors, hardwareNames: { cpu: "AMD Ryzen 7 7800X3D", memory: "DDR5-6000" } } as Snapshot });
}
async function show(config: WidgetConfig, sensors = pc, role: HostRole = "panel") {
  reset(sensors, role);
  await render(<SensorWidget widget={{ id: "hw", kind: "sensors", x: 0, y: 0, w: 8, h: 3, config }} />);
}
const rows = () => [...document.querySelectorAll<HTMLElement>(".sensor-row")];
const parts = () => rows().map((row) => row.querySelector(".sensor-type")?.textContent);
const memory = () => rows()[3];
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setLanguage("de"); });

describe("the graphics memory on the hardware card", () => {
  it("is the fourth part of a new card; a card that exists stays as it is", async () => {
    expect(newWidget("sensors").config).toEqual({ showVram: true });
    for (const role of ["panel", "remote"] as const) {
      await show({ display: "graph" }, pc, role);
      expect(parts(), role).toEqual(["CPU", "GPU", "RAM"]);
      cleanup();
      await show({ display: "graph", showVram: true }, pc, role);
      expect(parts(), role).toEqual(["CPU", "GPU", "RAM", "VRAM"]);
      cleanup();
    }
  });
  it("says in percent and in GB how full it is, of the graphics card whose load is shown, and opens its details", async () => {
    await show({ display: "graph", showVram: true });
    expect(memory().querySelector("strong")!.textContent).toBe("51\u202f%");
    expect(memory().querySelector(".sensor-detail")!.textContent).toBe("8,2 / 16 GB");
    expect(memory().querySelector(".sensor-caption .fit-label")!.textContent).toBe("16 GB Grafikspeicher");
    const open = memory().querySelector(".sensor-open")!;
    expect([open.getAttribute("data-detail"), open.getAttribute("aria-label")]).toEqual(["gpu", "Details zu VRAM, 16 GB Grafikspeicher: 8,2 / 16 GB"]);
    cleanup();
    setLanguage("en");
    await show({ display: "bars", showVram: true });
    expect(memory().querySelector(".sensor-caption .fit-label")!.textContent).toBe("16 GB video memory");
    expect(parseFloat(memory().querySelector<HTMLElement>(".meter > span")!.style.width)).toBeCloseTo(51.25);
  });
  it("is not there on a PC whose graphics chip has none of its own", async () => {
    await show({ showVram: true }, [...base, sensor("/gpu-intel/0/load/0", "D3D 3D", "Load", "%", 4, "Intel UHD")]);
    expect(rows()).toHaveLength(3);
  });
  it("stays in its place and says so when it has no value for a moment", async () => {
    await show({ showVram: true }, [...base, ...card("/gpu-amd/0", "AMD Radeon RX 7800 XT", 16, null)]);
    expect([rows().length, memory().querySelector("strong")!.textContent]).toEqual([4, "—Nicht verfügbar"]);
    // The whole graphics card is gone for one reading.
    cleanup();
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await show({ showVram: true });
    now += 5000;
    await act(async () => { fakeDeck.actions.patchSnapshot({ sensors: base }); });
    expect([rows().length, memory().querySelector(".fit-label")!.textContent, memory().querySelector("strong")!.textContent]).toEqual([4, "VRAM", "—Nicht verfügbar"]);
  });
  it("is there at once when it is switched on, not only with the card's next reading; so is every other choice of sensors", async () => {
    const at = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(at);
    await show({ pollSeconds: 10 });
    expect(rows()).toHaveLength(3);
    const again = (config: WidgetConfig) => render(<SensorWidget widget={{ id: "hw", kind: "sensors", x: 0, y: 0, w: 8, h: 3, config }} />);
    await again({ pollSeconds: 10, showVram: true });
    expect(rows()).toHaveLength(4);
    await again({ pollSeconds: 10, showVram: true, sensorIds: ["windows/cpu/load"] });
    expect(rows()).toHaveLength(1);
  });
  it("leaves sensors chosen by hand alone, and is one of them when it is chosen", async () => {
    await show({ showVram: true, sensorIds: ["windows/cpu/load"] });
    expect(rows()).toHaveLength(1);
    cleanup();
    await show({ sensorIds: ["/gpu-amd/0/load/vram", "/gpu-amd/0/vram/used"] });
    expect(rows().map((row) => row.querySelector(".fit-label")!.textContent)).toEqual(["16 GB Grafikspeicher", "VRAM belegt"]);
    expect(rows().map((row) => row.querySelector("strong")!.textContent)).toEqual(["51\u202f%", "8,2GB"]);
    cleanup();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(260);
    await show({ sensorIds: ["/gpu-amd/0/load/0", "/gpu-amd/0/load/vram", "/gpu-amd/0/vram/used"] }, [...base, ...radeon], "remote");
    expect([...document.querySelectorAll(".level-cells .level-head > b")].map((b) => b.textContent)).toEqual(["GPU", "VRAM", "VRAM"]);
  });
  it("turns warm above the card's threshold like the others", async () => {
    await show({ showVram: true, warning: 50 });
    expect(rows().map((row) => row.querySelector("strong")!.className)).toEqual(["", "", "", "warning"]);
  });
  it("draws again when only its use changed, on a card that shows it", () => {
    const changed = pc.map((s) => (s.id.startsWith("/gpu-amd/0/") && /vram/.test(s.id) ? { ...s, value: s.value! + 1 } : s)), state = (sensors: Sensor[]) => ({ sensors, hardwareNames: null });
    expect(sameCardSensors(undefined, true)(state(pc), state(changed))).toBe(false);
    expect(sameCardSensors(undefined)(state(pc), state(changed))).toBe(true);
  });
  it("has the fourth place only where there is room, on a device in the arrangement of a card with three", () => {
    const css = (file: string) => readFileSync(join(__dirname, file), "utf8");
    expect(css("remote/systemCards.css")).toContain("container:deck-widget / size");
    // The frame can be taller than the card: without the clip the page made every letter smaller (contentFits).
    expect(css("remote/systemCards.css")).toMatch(/\.parts-four \{[^}]*overflow:clip/);
    expect(css("remote/systemCards.css")).toContain("[data-part=VRAM] {display:var(--vram,none)}");
    for (const file of ["widgetLayout", "widgets"]) expect(css(`design/${file}.css`), file).toMatch(/@container deck-widget \(\w+ < \d+px\) \{[^@]*?\[data-part=VRAM\] \{display:none\}/);
  });
});

describe("the switch for it", () => {
  const widget = (config: WidgetConfig): Widget => ({ id: "hw", kind: "sensors", x: 0, y: 0, w: 6, h: 3, config });
  async function settings(config: WidgetConfig, sensors = pc) {
    reset(sensors);
    const { profile } = fakeDeck;
    profile.layouts.standard[0].widgets = [widget(config)];
    await render(<WidgetSettings mode="standard" pageId={profile.layouts.standard[0].id} widget={profile.layouts.standard[0].widgets[0]} onClose={() => undefined} />);
    return queryByRole("switch", "Grafikspeicher (VRAM) zeigen") as HTMLInputElement | null;
  }
  it("is off on a card that exists and one tap switches it on", async () => {
    const toggle = (await settings({ display: "graph" }))!;
    expect(toggle.checked).toBe(false);
    await click(toggle);
    expect((getByRole("switch", "Grafikspeicher (VRAM) zeigen") as HTMLInputElement).checked).toBe(true);
  });
  it("is not offered where it would do nothing: with sensors chosen by hand", async () => {
    expect(await settings({ sensorIds: ["windows/cpu/load"] })).toBeNull();
  });
  it("says why when the PC has none", async () => {
    expect((await settings({}, base))!.disabled).toBe(true);
    expect(document.body.textContent).toContain("Dieser PC meldet keinen eigenen Grafikspeicher.");
  });
  it("is kept in the profile, and nothing but yes or no", () => {
    const profile = defaultProfile(), { config } = profile.layouts.standard[0].widgets.find((w) => w.kind === "sensors")!;
    expect(config).toEqual({ display: "graph", showVram: true });
    expect(() => validateProfile(structuredClone(profile))).not.toThrow();
    config.showVram = "yes" as unknown as boolean;
    expect(() => validateProfile(structuredClone(profile))).toThrow();
  });
});

describe("the graphics memory elsewhere", () => {
  it("in the gaming view it is how full the memory is, not how busy", async () => {
    reset(pc);
    fakeDeck.profile.settings.pages = { ...fakeDeck.profile.settings.pages, gamingStats: ["vram"] };
    await render(<ModePage mode="gaming" onOpen={() => undefined} />);
    const text = document.querySelector(".gaming-stats")!.textContent!.replace(/\s/g, " ");
    expect(text).toContain("51");
    expect(text).toContain("8,2 / 16 GB");
  });
  it("the detail view says both, and has its hour", async () => {
    reset(pc);
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "hardware.history" ? { now: 3_600_000, from: 0, times: [600_000, 1_200_000], series: { "/gpu-amd/0|vram": { unit: "MB", values: [4096, 8396], min: 4096, avg: 6246, max: 8396 } } } : undefined);
    await render(<HardwareDetailDialog target={{ section: "gpu", adapter: "/gpu-amd/0" }} onClose={() => undefined} />);
    await act(async () => undefined);
    const fact = [...document.querySelectorAll(".hw-facts > div")].find((row) => row.querySelector("dt")!.textContent === "Grafikspeicher")!;
    expect(fact.querySelector("dd")!.textContent).toBe("8,2 / 16 GB (51\u202f%)");
    expect(document.querySelector(".hw-charts")!.textContent).toContain("Grafikspeicher belegt");
  });
  it("in an own widget it stands beside the graphics card, complete from the first tap, and everyday words find it", () => {
    const things = thingsOf({ snapshot: { ...emptySnapshot, sensors: pc } as Snapshot, shortcuts: [], audioProfiles: [], ha: [] }), ids = things.map((thing) => thing.id);
    expect(ids.slice(0, 4)).toEqual(["cpu", "gpu", "vram", "ram"]);
    const vram = things[2];
    expect([vram.name, vram.make()]).toEqual(["Grafikspeicher", { type: "ring", label: "VRAM", unit: "%", min: 0, max: 100, source: { kind: "sensor", id: "/gpu-amd/0/load/vram" }, rules: vram.make().rules }]);
    expect(vram.make().rules).toHaveLength(1);
    for (const word of ["vram", "grafikspeicher", "video memory"]) expect(findThings(things, word)[0]?.id, word).toBe("vram");
    // In GB among all readings.
    expect(ids).toContain("sensor:/gpu-amd/0/vram/used");
  });
  it("its readings have names in both languages, without a word for what they are", () => {
    expect(gpuSensorLabels(radeon[5])).toEqual(["VRAM belegt"]);
    setLanguage("en");
    expect([gpuSensorLabels(radeon[5]), t("VRAM gesamt")]).toEqual([["VRAM used"], "VRAM total"]);
  });
});
