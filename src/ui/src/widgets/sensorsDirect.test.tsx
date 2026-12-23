// Sensors chosen by hand on the hardware card of a phone or tablet: each is a cell with its value and a graph, a bar or the
// number alone, opens its detail view and stays honest when it is missing, old or failing. The PC keeps its list.
// Invented values.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { act } from "react";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { labelsMissingInName } from "../test/labelInName";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { Sensor, Snapshot, Widget } from "../types";
import { SensorWidget } from "./Sensors";

const sensor = (id: string, name: string, kind: string, unit: string, value: number | null, extra: Partial<Sensor> = {}): Sensor => ({ id, name, group: "NVIDIA GeForce RTX 4070", kind, unit, value, ...extra });
const load = sensor("windows/cpu/load", "CPU gesamt", "Load", "%", 42, { group: "Windows" }), spot = sensor("/gpu-demo/0/temperature/2", "GPU Hot Spot", "Temperature", "°C", 66, { min: 49, max: 84 });
const core = sensor("/gpu-demo/0/temperature/0", "GPU Core", "Temperature", "°C", 54, { min: 41, max: 72 }), fan = sensor("/gpu-demo/0/fan/1", "GPU Fan 1", "Fan", "RPM", 1180);
const all = [load, core, spot, fan];

async function show(config: Widget["config"] = {}, { snap = {}, role = "remote", width = 340, height = 260 }: { snap?: Partial<Snapshot>; role?: HostRole; width?: number; height?: number } = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, sensors: all, ...snap } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<div className="app"><SensorWidget widget={{ ...newWidget("sensors"), id: "hw", config: { sensorIds: all.map(({ id }) => id), ...config } }} /></div>);
}
const cells = () => [...document.querySelectorAll<HTMLElement>(".level-cells li")];
const texts = (selector: string) => cells().map((cell) => cell.querySelector(selector)?.textContent?.replace(/\u00a0/g, " "));
const spoken = () => cells().map((cell) => cell.querySelector(".card-open")?.getAttribute("aria-label"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("sensors chosen by hand on a phone or tablet", () => {
  it("are all there, each a cell with its value", async () => {
    await show();
    expect(texts(".level-head > b")).toEqual(["CPU", "GPU", "Hot Spot", "GPU"]);
    expect(texts("strong")).toEqual(["42\u202f%", "54°C", "66°C", "1.180RPM"]);
    expect(document.querySelector(".sensor-list")).toBeNull();
  });

  it("draw a graph, a bar where the value is a share, or the number alone", async () => {
    await show({ display: "graph" });
    expect(document.querySelectorAll(".level-graph :is(.sparkline, .sparkline-placeholder)")).toHaveLength(4);
    cleanup();
    await show({ display: "bars" });
    const bars = [...document.querySelectorAll<HTMLElement>(".level-bar")];
    expect(bars.map((bar) => bar.hasAttribute("data-free"))).toEqual([false, true, true, true]);
    expect(bars[0].querySelector("i")!.style.width).toBe("42%");
    cleanup();
    // Bars without a single share: the numbers alone, not four empty places.
    await show({ display: "bars", sensorIds: [core.id, fan.id] });
    expect(document.querySelector(".level-bar, .level-graph")).toBeNull();
    cleanup();
    await show({ display: "numbers" });
    expect(document.querySelector(".level-bar, .level-graph")).toBeNull();
    expect(cells()).toHaveLength(4);
  });

  it("say the whole name, the value with its range and a warning to a screen reader, with the words one sees", async () => {
    await show({ showRange: true, warning: 60 });
    expect(spoken()).toEqual(["CPU gesamt: 42\u202f% – Details zeigen", "GPU Core: 54 °C, Tiefstwert 41 °C, Höchstwert 72 °C – Details zeigen",
      "GPU Hot Spot: 66 °C, Tiefstwert 49 °C, Höchstwert 84 °C, Warnung – Details zeigen", "GPU Fan 1: 1.180 RPM – Details zeigen"]);
    expect(cells().map((cell) => cell.dataset.tone)).toEqual([undefined, undefined, "hot", undefined]);
    expect(labelsMissingInName()).toEqual([]);
  });

  it("open their own detail view", async () => {
    await show();
    await click(getByRole("button", /^GPU Hot Spot/));
    expect(getByRole("dialog", "Temperaturen")).toBeTruthy();
    cleanup();
    await show();
    await click(getByRole("button", /^CPU gesamt/));
    expect(queryByRole("dialog", "Temperaturen")).toBeNull();
    expect(queryByRole("dialog")).not.toBeNull();
  });

  it("are one button to a sheet with all of them where the cells are smaller than a finger", async () => {
    await show({}, { width: 145, height: 64 });
    expect(cells()).toHaveLength(4);
    await click(getByRole("button", /^Hardware: CPU gesamt 42 %; GPU Core 54 °C/));
    const sheet = getByRole("dialog", "Hardware").textContent!;
    for (const said of ["CPU gesamt", "GPU Hot Spot", "66", "Tiefstwert", "NVIDIA GeForce RTX 4070"]) expect(sheet).toContain(said);
  });

  it("name a missing value as missing, in a word and a symbol", async () => {
    await show({ sensorIds: [load.id, "/gpu-demo/0/load/9"] });
    expect(texts("strong")[1]).toBe("—");
    expect(spoken()[1]).toMatch(/Nicht verfügbar – Details zeigen$/);
    expect(cells()[1].querySelectorAll(".level-mark svg")).toHaveLength(1);
    expect(cells()[1].dataset.tone).toBe("old");
  });

  it("say how old the values are, and lead from a failure to the sensors' status", async () => {
    await show({}, { snap: { sensorsStale: true, sensorsAt: Date.UTC(2026, 11, 16, 9, 30) } as Partial<Snapshot> });
    expect(document.querySelector(".level-foot")!.textContent).toMatch(/^Veraltet · Stand /);
    expect(cells().every((cell) => cell.dataset.tone === "old")).toBe(true);
    expect(spoken()[0]).toBe("CPU gesamt: 42\u202f%, Veraltet – Details zeigen");
    cleanup();
    await show({}, { snap: { sensorError: "Die Sensoren antworten nicht." } as Partial<Snapshot> });
    await click(getByRole("button", "Die Sensoren antworten nicht. · Details"));
    const sheet = getByRole("dialog", "Temperaturen").textContent!;
    expect(sheet).toContain("Sensorstatus");
    expect(sheet).toContain("Die Sensoren antworten nicht.");
  });

  it("lead there from the sheet of a card too small for a line of its own as well", async () => {
    await show({}, { width: 145, height: 64, snap: { sensorError: "Die Sensoren antworten nicht." } as Partial<Snapshot> });
    await click(getByRole("button", /^Hardware: /));
    await click(getByRole("button", "Die Sensoren antworten nicht. · Details", getByRole("dialog", "Hardware")));
    expect(getByRole("dialog", "Temperaturen").textContent).toContain("Sensorstatus");
  });

  it("follow every update with their graphs", async () => {
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await show({ display: "graph" });
    for (const value of [31, 35, 30]) {
      now += 2000;
      await act(async () => { fakeDeck.actions.patchSnapshot({ sensors: [{ ...load, value }, core, spot, fan] }); });
    }
    expect(cells()[0].querySelector(".sparkline polyline")!.getAttribute("points")!.split(" ")).toHaveLength(4);
    expect(texts("strong")[0]).toBe("30\u202f%");
  });
});

it("the PC keeps its list of chosen sensors", async () => {
  await show({ display: "bars" }, { role: "panel" });
  expect(document.querySelectorAll(".sensor-list > .sensor-row .sensor-caption")).toHaveLength(4);
  expect(document.querySelector(".level-cells")).toBeNull();
});
