// "Min/Max-Temperatur zeigen" (0.30.0, wish from the community): the hardware card shows the lowest and highest temperature
// the host kept since EmberDeck started (Sensor.min/max), only when switched on. Invented hardware.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import { normalizeSnapshot } from "./snapshotStore";
import { cleanup, render } from "./test/dom";
import { sameCardSensors } from "./hardware";
import type { Sensor, Widget, WidgetConfig } from "./types";
import { SensorWidget } from "./widgets/Sensors";

const sensors: Sensor[] = [
  { id: "windows/cpu/load", name: "CPU gesamt", group: "Windows", kind: "Load", unit: "%", value: 12 },
  { id: "/intelcpu/0/temperature/0", name: "CPU Package", group: "Intel Core i7-14700K", kind: "Temperature", unit: "°C", value: 52, min: 38, max: 81 },
  { id: "windows/ram/load", name: "RAM belegt", group: "Windows", kind: "Load", unit: "%", value: 40 },
  { id: "/nvme/0/temperature/0", name: "Temperature", group: "Example SSD", kind: "Temperature", unit: "°C", value: 41, min: 35, max: 49 },
  { id: "drive/D:\\", name: "D:\\ belegt", group: "Laufwerke", kind: "Load", unit: "%", value: 60 },
];

async function rows(config: WidgetConfig) {
  fakeDeck.reset({ snapshot: normalizeSnapshot({ sensors }) });
  const widget: Widget = { id: "w-hw", kind: "sensors", x: 0, y: 0, w: 4, h: 3, config };
  const host = await render(<SensorWidget widget={widget} />);
  return [...host.querySelectorAll(".sensor-row")].map((row) => ({
    text: row.textContent?.replace(/\s+/g, " ").trim() ?? "",
    label: row.querySelector(".sensor-range")?.getAttribute("aria-label") ?? null,
  }));
}

afterEach(() => cleanup());

describe("min/max temperature on the hardware card", () => {
  it("stays off unless switched on, so existing cards look as before", async () => {
    const shown = await rows({ display: "graph" });
    expect(shown.map((r) => r.text).join(" ")).not.toContain("↓");
  });

  it("adds the range under the processor's temperature", async () => {
    const [cpu] = await rows({ display: "graph", showRange: true });
    expect(cpu.text).toContain("52 °C");
    expect(cpu.text).toContain("↓ 38 · ↑ 81");
    expect(cpu.label).toBe("Tiefstwert 38 °C, Höchstwert 81 °C");
  });

  it("gives every column of the graph card the same lines, so names, values and graphs stand side by side", async () => {
    const shape = async (config: WidgetConfig, list = sensors) => {
      fakeDeck.reset({ snapshot: normalizeSnapshot({ sensors: list }) });
      const host = await render(<SensorWidget widget={{ id: "w-hw", kind: "sensors", x: 0, y: 0, w: 8, h: 2, config }} />);
      return [...host.querySelectorAll(".sensor-row")].map((row) => [...row.querySelectorAll(".sensor-detail")]
        .map((line) => `${line.classList.contains("sensor-range") ? "range" : "detail"}${line.getAttribute("aria-hidden") ? " (blank)" : ""}`).join(", "));
    };
    const gpu: Sensor[] = [
      { id: "/gpu-amd/0/load/0", name: "GPU Core", group: "AMD Radeon RX 7800 XT", kind: "Load", unit: "%", value: 30 },
      { id: "/gpu-amd/0/temperature/0", name: "GPU Core", group: "AMD Radeon RX 7800 XT", kind: "Temperature", unit: "°C", value: 47, min: 40, max: 66 },
    ];
    const memory: Sensor[] = [
      { id: "windows/ram/used", name: "RAM belegt", group: "RAM", kind: "Data", unit: "GB", value: 21.4 },
      { id: "windows/ram/total", name: "RAM gesamt", group: "RAM", kind: "Data", unit: "GB", value: 32 },
    ];
    const pc = [...sensors, ...gpu, ...memory];
    expect(await shape({ display: "graph", showRange: true }, pc)).toEqual(["detail, range", "detail, range", "detail, range (blank)"]);
    expect(await shape({ display: "graph" }, pc)).toEqual(["detail", "detail", "detail"]);
    // A graphics card without a temperature, and a processor without one: its note stands in the place of the value.
    expect(await shape({ display: "graph", showRange: true }, pc.filter((s) => s.id !== "/gpu-amd/0/temperature/0"))).toEqual(["detail, range", "detail (blank), range (blank)", "detail, range (blank)"]);
    expect(await shape({ display: "graph", showRange: true }, pc.filter((s) => s.id !== "/intelcpu/0/temperature/0"))).toEqual(["detail, range (blank)", "detail, range", "detail, range (blank)"]);
    // Bars have no columns to line up.
    expect((await shape({ display: "bars", showRange: true }, pc)).join()).not.toContain("blank");
  });

  it("adds the range to a temperature chosen by hand, in any display", async () => {
    const shown = await rows({ display: "numbers", showRange: true, sensorIds: ["drive/D:\\", "/nvme/0/temperature/0"] });
    expect(shown[1].text).toContain("↓ 35 · ↑ 49");
    expect(shown[1].label).toBe("Tiefstwert 35 °C, Höchstwert 49 °C");
    // A load has no range.
    expect(shown[0].text).not.toContain("↓");
  });

  it("renders the card again when only the range changed", () => {
    const same = sameCardSensors(undefined);
    const hotter = sensors.map((s) => s.id === "/intelcpu/0/temperature/0" ? { ...s, max: 85 } : s);
    expect(same({ sensors }, { sensors: [...sensors] })).toBe(true);
    expect(same({ sensors }, { sensors: hotter })).toBe(false);
  });
});
