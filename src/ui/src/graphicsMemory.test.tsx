// The graphics memory (VRAM): the hardware card's graphics part says it beside the temperature, as its memory part says
// "15,1 / 32 GB"; where there is no room for it the part is what it was. Also a reading like the others for sensors chosen by hand,
// the tile of the gaming view, the detail view and the shelf of an own widget. The host works it out
// (HardwareService.AddGraphicsMemory). Invented hardware. Which sizes have the room is checked in a real browser
// (scripts/showcase/Test-Fit.ps1).
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
// Nothing can be drawn here: every letter is 10 px wide.
vi.mock("./textWidth", async (original) => ({ ...(await original<object>()), textWidth: (text: string) => text.length * 10 }));

import { newDeviceLayout } from "./deviceLayouts";
import { WidgetSettings } from "./dialogs/WidgetSettings";
import { findThings, thingsOf } from "./editor/custom/things";
import { memoryInUse, sameCardSensors } from "./hardware";
import { gpuSensorLabels } from "./hardwareNames";
import { setLanguage, t } from "./i18n";
import { GamingPage } from "./gaming/GamingPage";
import { defaultProfile, newWidget, validateProfile } from "./profile";
import { emptySnapshot } from "./snapshotStore";
import { cleanup, queryByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { asRole } from "./test/roles";
import type { HostRole } from "./transport";
import type { Sensor, Snapshot, Widget, WidgetConfig } from "./types";
import { HardwareDetailDialog } from "./widgets/hardware/HardwareDetail";
import { SensorWidget } from "./widgets/Sensors";

const sensor = (id: string, name: string, kind: string, unit: string, value: number | null, group = "Windows"): Sensor => ({ id, name, group, kind, unit, value });
const base = [sensor("windows/cpu/load", "CPU gesamt", "Load", "%", 29), sensor("windows/ram/load", "RAM belegt", "Load", "%", 46), sensor("windows/ram/used", "RAM belegt", "Data", "GB", 14.9), sensor("windows/ram/total", "RAM gesamt", "Data", "GB", 32)];
/** A graphics card as the host reports it, a memory below 1 GB in MB; on AMD the library's own "GPU Memory" is how busy the memory is. */
const card = (id: string, group: string, total: number, used: number | null, [unit, size]: [string, number] = total < 1 ? ["MB", 1024] : ["GB", 1]): Sensor[] => [
  sensor(`${id}/load/1`, "GPU Memory", "Load", "%", 3, group), sensor(`${id}/load/0`, "GPU Core", "Load", "%", 41, group), sensor(`${id}/temperature/0`, "GPU Core", "Temperature", "°C", 55, group),
  sensor(`${id}/smalldata/0`, "GPU Memory Used", "SmallData", "MB", used === null ? null : used * 1024, group), sensor(`${id}/smalldata/2`, "GPU Memory Total", "SmallData", "MB", total * 1024, group),
  sensor(`${id}/load/vram`, "VRAM belegt", "Load", "%", used === null ? null : 100 * used / total, group), sensor(`${id}/vram/used`, "VRAM belegt", "Data", unit, used === null ? null : used * size, group), sensor(`${id}/vram/total`, "VRAM gesamt", "Data", unit, total * size, group)];
const radeon = card("/gpu-amd/0", "AMD Radeon RX 7800 XT", 16, 8.2), small = card("/gpu-amd/1", "AMD Radeon Graphics", .5, 440 / 1024);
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
const graphics = () => rows()[1];
const text = (element: Element | null | undefined) => element?.textContent?.replace(/[\s\u200b]+/g, " ") ?? null;
/** The unseen lines that are as wide as the room: in the line of the temperature or the name, and in a place of its own. */
const room = (beside: number, apart = 0) => vi.spyOn(HTMLElement.prototype, "clientWidth", "get")
  .mockImplementation(function (this: HTMLElement) { return !this.classList.contains("vram-room") ? 1000 : this.classList.contains("apart") ? apart : beside; });
/** The card without what only measures. */
function drawn() {
  const card = document.querySelector(".sensor-list")!.cloneNode(true) as HTMLElement;
  card.querySelectorAll(".vram-room").forEach((line) => line.remove());
  for (const element of [card, ...card.querySelectorAll(".sensor-row")]) element.removeAttribute("style");
  return card.outerHTML;
}
const without = (sensors: Sensor[]) => sensors.filter(({ id }) => !/\bvram\b/.test(id));
const displays = ["graph", "bars", "numbers"] as const;
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setLanguage("de"); });

describe("the graphics memory in the graphics card's part", () => {
  it("is no value of its own: every card has three parts, also one whose profile still asks for a fourth", async () => {
    expect(newWidget("sensors").config).toEqual({});
    for (const role of ["panel", "remote"] as const) for (const display of displays) {
      await show({ display, showVram: true } as WidgetConfig, pc, role);
      expect(rows().map((row) => /CPU|GPU|RAM/.exec(row.querySelector(".sensor-open")!.getAttribute("aria-label")!)![0]), role + display).toEqual(["CPU", "GPU", "RAM"]);
      cleanup();
    }
  });
  it("a profile of a test version with the old switch loads and loses nothing", () => {
    const profile = defaultProfile(), { config } = profile.layouts.standard[0].widgets.find((w) => w.kind === "sensors")!;
    expect(config).toEqual({ display: "graph" });
    Object.assign(config, { showVram: true, warning: 80, showRange: true });
    expect(validateProfile(structuredClone(profile)).layouts).toEqual(profile.layouts);
  });
  it("stands beside the temperature in the PC's columns, as the memory's part says how much is in use", async () => {
    room(1000);
    await show({ display: "graph" });
    expect(text(graphics().querySelector(".sensor-detail"))).toBe("55 °C · VRAM 8,2 / 16 GB");
    expect(text(rows()[2].querySelector(".sensor-detail"))).toBe("14,9 / 32 GB");
    expect(graphics().querySelector(".sensor-open")!.getAttribute("aria-label")).toBe("Details zu GPU, AMD Radeon RX 7800 XT: 55 °C, VRAM 8,2 / 16 GB");
    cleanup();
    setLanguage("en");
    await show({ display: "graph", showRange: true });
    expect(text(graphics().querySelector(".sensor-detail"))).toBe("55 °C · VRAM 8.2 / 16 GB");
  });
  it("in the PC's rows it stands behind the whole name, or below the bar where the rows are high", async () => {
    for (const display of ["bars", "numbers"] as const) for (const [hardwareNames, name] of [[undefined, "AMD Radeon RX 7800 XT"], [false, "GPU"]] as const) {
      room(1000);
      await show({ display, hardwareNames });
      expect(text(graphics().querySelector(".sensor-caption .fit-label"))).toBe(name + " · VRAM 8,2 / 16 GB");
      cleanup();
      room(1000, 1000);
      await show({ display, hardwareNames });
      expect(text(graphics().querySelector(".sensor-caption .fit-label"))).toBe(name);
      expect(text(graphics().querySelector(":scope > .sensor-vram"))).toBe("VRAM 8,2 / 16 GB");
      cleanup();
    }
  });
  it("on a phone or tablet it stands behind the temperature in every display, also where the lowest and highest share its line", async () => {
    for (const display of displays) {
      room(1000);
      await show({ display, showRange: true }, pc.map((s) => (s.id === "/gpu-amd/0/temperature/0" ? { ...s, min: 40, max: 71 } : s)), "remote");
      expect(text(graphics().querySelector(".sensor-detail")), display).toBe("55 °C · VRAM 8,2 / 16 GB");
      expect(text(graphics().querySelector(".sensor-both")), display).toMatch(/^55 °C .*40.*71.* · VRAM 8,2 \/ 16 GB$/);
      cleanup();
      // Beside a large value it has a place of its own above the temperature, which stays what it is.
      room(1000, "VRAM 100 %".length * 10);
      await show({ display }, pc, "remote");
      expect([".sensor-detail", ":scope > .sensor-vram"].map((place) => text(graphics().querySelector(place))), display).toEqual(["55 °C", "VRAM 51 %"]);
      cleanup();
    }
  });
  it("with less room it is the share, without room the part is what it was", async () => {
    for (const role of ["panel", "remote"] as const) for (const display of displays) {
      const at = role + display, of = role === "panel" && display !== "graph" ? ".sensor-caption .fit-label" : ".sensor-detail";
      room(" · VRAM 100 %".length * 10);
      await show({ display }, pc, role);
      expect(text(graphics().querySelector(of)), at).toMatch(/ · VRAM 51 %$/);
      cleanup();
      room(" · VRAM 100 %".length * 10 - 1);
      await show({ display }, pc, role);
      const now = drawn();
      cleanup();
      await show({ display }, without(pc), role);
      expect(now.replace(", VRAM 8,2 / 16 GB", ""), at).toBe(drawn());
      cleanup();
    }
  });
  it("is alone in the line where the graphics card has no temperature", async () => {
    const cold = pc.filter(({ kind }) => kind !== "Temperature");
    for (const role of ["panel", "remote"] as const) {
      room(1000);
      await show({ display: "graph" }, cold, role);
      expect(text(graphics().querySelector(".sensor-detail")), role).toBe("VRAM 8,2 / 16 GB");
      // The room is the same, so the wording stays when a temperature is only missing for a moment.
      const kept = () => document.querySelector<HTMLElement>(".sensor-list")!.style.getPropertyValue("--told"), without = kept();
      cleanup();
      await show({ display: "graph" }, pc, role);
      expect(kept(), role).toBe(without);
      cleanup();
    }
  });
  it("a chip that uses the PC's memory shows nothing more", async () => {
    room(1000);
    await show({ display: "graph" }, [...base, sensor("/gpu-intel/0/load/0", "D3D 3D", "Load", "%", 4, "Intel UHD")]);
    expect(document.querySelector(".sensor-vram, .vram-room")).toBeNull();
  });
  it("a processor's graphics with a small piece of its own say it only where they are the card's graphics", async () => {
    room(1000);
    await show({ display: "graph" });
    expect(document.body.textContent).not.toContain("512");
    cleanup();
    await show({ display: "graph" }, [...base, ...small]);
    expect(text(graphics().querySelector(".sensor-detail"))).toBe("55 °C · VRAM 440 / 512 MB");
  });
  it("keeps its place and says so while it has no value, also when the reading itself is missing", async () => {
    room(1000);
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await show({ display: "graph" });
    for (const sensors of [[...base, ...card("/gpu-amd/0", "AMD Radeon RX 7800 XT", 16, null)], without(pc)]) {
      now += 5000;
      await act(async () => { fakeDeck.actions.patchSnapshot({ sensors }); });
      expect(text(graphics().querySelector(".sensor-detail"))).toBe("55 °C · VRAM — / 16 GB");
    }
  });
  it("chooses the wording by the most it can say, so a growing number never changes it", async () => {
    // "9,9 / 16 GB" would fit, "16,0 / 16 GB" does not.
    room(" · VRAM 9,9 / 16 GB".length * 10);
    await show({ display: "graph" }, [...base, ...card("/gpu-amd/0", "AMD Radeon RX 7800 XT", 16, 9.9)]);
    expect(text(graphics().querySelector(".sensor-detail"))).toBe("55 °C · VRAM 62 %");
  });
  it("does not count for the card's threshold; chosen by hand it does", async () => {
    room(1000);
    for (const display of displays) {
      await show({ display, warning: 50 });
      expect(document.querySelector(".warning"), display).toBeNull();
      cleanup();
    }
    await show({ sensorIds: ["/gpu-amd/0/load/vram", "/gpu-amd/0/load/0"], warning: 50 });
    expect(rows().map((row) => row.querySelector("strong")!.className)).toEqual(["warning", ""]);
  });
  it("draws the card again when only its use changed", () => {
    const changed = pc.map((s) => (s.id.startsWith("/gpu-amd/0/") && /vram/.test(s.id) ? { ...s, value: s.value! + 1 } : s)), state = (sensors: Sensor[]) => ({ sensors, hardwareNames: null });
    expect(sameCardSensors(undefined)(state(pc), state(changed))).toBe(false);
    expect(sameCardSensors(["windows/cpu/load"])(state(pc), state(changed))).toBe(true);
  });
  it("its sizes fit the share: a small memory in MB, and no total is rounded up to more than there is or down to nothing", () => {
    const said = (total: number, used: number) => memoryInUse(card("/gpu-amd/0", "Demo", total, used), "/gpu-amd/0/load/vram")!.text;
    expect([said(.5, 440 / 1024), said(.25, 200 / 1024), said(1.5, .7), said(1.36, 1.36), said(12, 5)]).toEqual(["440 / 512 MB", "200 / 256 MB", "0,7 / 1,5 GB", "1,3 / 1,3 GB", "5,0 / 12 GB"]);
    // What the driver keeps for itself does not make a card of 16 GB one of 15,9.
    expect(said(15.98, 2.42)).toBe("2,4 / 16 GB");
    expect(memoryInUse(base, "windows/ram/load")!.text).toBe("14,9 / 32 GB");
    // The top of the chart in the detail view, whose history is in MB.
    const top = (total: number) => memoryInUse(card("/gpu-amd/0", "Demo", total, .1), "/gpu-amd/0/load/vram")!.mb;
    expect([top(.5), top(12)]).toEqual([512, 12288]);
  });
});

describe("the settings of the card", () => {
  it("have no switch for it", async () => {
    reset(pc);
    const { profile } = fakeDeck, widget: Widget = { id: "hw", kind: "sensors", x: 0, y: 0, w: 6, h: 3, config: { display: "graph" } };
    profile.layouts.standard[0].widgets = [widget];
    await render(<WidgetSettings mode="standard" pageId={profile.layouts.standard[0].id} widget={widget} onClose={() => undefined} />);
    expect(queryByRole("switch", "Modellnamen zeigen")).not.toBeNull();
    expect(document.body.textContent).not.toContain("(VRAM) zeigen");
  });
  it("another choice of sensors is there at once, not only with the card's next reading", async () => {
    const at = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(at);
    await show({ pollSeconds: 10 });
    expect(rows()).toHaveLength(3);
    await render(<SensorWidget widget={{ id: "hw", kind: "sensors", x: 0, y: 0, w: 8, h: 3, config: { pollSeconds: 10, sensorIds: ["windows/cpu/load"] } }} />);
    expect(rows()).toHaveLength(1);
  });
});

describe("the graph of the card", () => {
  it("gets no second point from a profile that was only written anew, and a chosen sensor is there at once with its first", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const again = (config: Widget["config"]) => render(<SensorWidget widget={{ id: "hw", kind: "sensors", x: 0, y: 0, w: 8, h: 3, config }} />);
    await show({ display: "graph" });
    const once = document.body.innerHTML;
    for (let i = 0; i < 3; i++) await again({ display: "graph" });
    expect(document.body.innerHTML).toBe(once);
    await again({ display: "graph", sensorIds: ["windows/cpu/load"] });
    expect(document.body.innerHTML).not.toBe(once);
  });
});

describe("the graphics memory elsewhere", () => {
  it("is one of the sensors chosen by hand, and only where it is chosen", async () => {
    await show({ sensorIds: ["/gpu-amd/0/load/0"] });
    expect([rows().length, document.querySelector(".sensor-vram, .vram-room")]).toEqual([1, null]);
    cleanup();
    await show({ sensorIds: ["/gpu-amd/0/load/vram", "/gpu-amd/0/vram/used"] });
    expect(rows().map((row) => row.querySelector(".fit-label")!.textContent)).toEqual(["VRAM belegt", "VRAM belegt"]);
    expect(rows().map((row) => row.querySelector("strong")!.textContent)).toEqual(["51\u202f%", "8,2GB"]);
    cleanup();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(260);
    await show({ sensorIds: ["/gpu-amd/0/load/0", "/gpu-amd/0/load/vram", "/gpu-amd/0/vram/used"] }, [...base, ...radeon], "remote");
    expect([...document.querySelectorAll(".level-cells .level-head > b")].map((b) => b.textContent)).toEqual(["GPU", "VRAM", "VRAM"]);
  });
  it("in the gaming view it is how full the memory is, not how busy", async () => {
    reset(pc);
    fakeDeck.profile.settings.pages = { ...fakeDeck.profile.settings.pages, gamingStats: ["vram"] };
    fakeDeck.actions.patchSnapshot({ game: { id: "steam:1", title: "Testspiel", source: "Steam", process: "testspiel" } });
    await render(<GamingPage onOpen={() => undefined} />);
    expect(document.querySelector(".gm-part")!.getAttribute("aria-label")!.replace(/\s/g, " ")).toContain("Speicher 8,2 von 16 GB");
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
