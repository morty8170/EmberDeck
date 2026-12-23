// The hardware card on a phone or tablet: processor, graphics card and memory as three cells (remote/systemCards.css
// arranges them by the card's shape). Every cell says its part, its model, the load and what stands beside it, opens its
// detail view, and a failure or old values are one line below the cells. Sensor values and names are invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
/** Nothing is drawn here: how wide a letter counts, 0 = every text fits. */
const letters = vi.hoisted(() => ({ width: 0 }));
vi.mock("../textWidth", async (original) => ({ ...(await original<object>()), textWidth: (text: string) => text.length * letters.width }));

import { newDeviceLayout } from "../deviceLayouts";
import { nameWidth } from "../evenRow";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { Sensor, Snapshot, Widget } from "../types";
import { SensorWidget } from "./Sensors";

const sensor = (id: string, group: string, kind: string, unit: string, value: number, name = id): Sensor => ({ id, name, group, kind, unit, value });
const processor = [sensor("windows/cpu/load", "Windows", "Load", "%", 29), sensor("/amdcpu/0/temperature/2", "AMD Ryzen 7 7800X3D", "Temperature", "°C", 53, "Core (Tctl/Tdie)")];
const graphics = [sensor("/gpu-demo/0/load/0", "NVIDIA GeForce RTX 4070", "Load", "%", 41, "GPU Core"), sensor("/gpu-demo/0/temperature/0", "NVIDIA GeForce RTX 4070", "Temperature", "°C", 55, "GPU Core")];
const memory = [sensor("windows/ram/load", "Windows", "Load", "%", 46), sensor("windows/ram/used", "Windows", "Data", "GB", 14.9), sensor("windows/ram/total", "Windows", "Data", "GB", 32)];

async function show(config: Widget["config"] = {}, snap: Partial<Snapshot> = {}) {
  asRole("remote");
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, sensors: [...processor, ...graphics, ...memory], hardwareNames: { cpu: "AMD Ryzen 7 7800X3D", memory: "DDR5-6000" }, ...snap } as Snapshot });
  return render(<SensorWidget widget={{ ...newWidget("sensors"), id: "hw", config }} />);
}
const cells = () => [...document.querySelectorAll<HTMLElement>(".sensor-parts > .part-cells > .sensor-row")];
const texts = (selector: string) => cells().map((cell) => cell.querySelector(selector)?.textContent);
afterEach(() => { cleanup(); asRole("panel"); letters.width = 0; vi.restoreAllMocks(); });

describe("the hardware card's cells on a device", () => {
  it("say the part, its model, the load and the temperature or the memory in use", async () => {
    await show();
    expect(texts(".sensor-type")).toEqual(["CPU", "GPU", "RAM"]);
    expect(texts(".part-head .fit-label")).toEqual(["AMD Ryzen 7 7800X3D", "NVIDIA GeForce RTX 4070", "32 GB DDR5-6000"]);
    expect(texts("strong")).toEqual(["29\u202f%", "41\u202f%", "46\u202f%"]);
    expect(texts(".sensor-detail")).toEqual(["53 °C", "55 °C", "14,9 / 32 GB"]);
    // Current values are the normal case: no line about it.
    expect(document.querySelector(".sensor-source, .sensor-error")).toBeNull();
  });

  it("say how wide their longest name and reading are, so the letters grow only as far as those fit", async () => {
    const em = (what: string) => Number(document.querySelector<HTMLElement>(".sensor-parts")!.style.getPropertyValue(what));
    await show();
    expect(em("--name")).toBeCloseTo(nameWidth("NVIDIA GeForce RTX 4070", 1));
    const reading = em("--beside");
    expect(reading).toBeGreaterThanOrEqual(nameWidth("14,9 / 32 GB", 1));
    cleanup();
    // Memory that comes and goes does not make the letters jump.
    await show({}, { sensors: [...processor, ...graphics, memory[0], { ...memory[1], value: 9.8 }, memory[2]] });
    expect(texts(".sensor-detail")[2]).toBe("9,8 / 32 GB");
    expect(em("--beside")).toBe(reading);
    cleanup();
    // The names switched off: nothing to leave room for.
    await show({ hardwareNames: false });
    expect(texts(".part-head .fit-label")).toEqual(["", "", ""]);
    expect(em("--name")).toBe(1);
    cleanup();
    // The line below the cells, so a taller card does not fall back to its short wording.
    await show({}, { sensorError: "Die Sensoren antworten nicht." });
    expect(em("--notice")).toBeCloseTo(nameWidth("Die Sensoren antworten nicht. · Details", 1));
  });

  it("draw a graph, a bar or the number alone", async () => {
    const drawn = { graph: ":is(.sparkline, .sparkline-placeholder)", bars: ".meter" };
    for (const display of ["graph", "bars", "numbers"] as const) {
      await show({ display });
      for (const [kind, selector] of Object.entries(drawn)) expect(document.querySelectorAll(`.sensor-row > ${selector}`), `${display}: ${kind}`).toHaveLength(kind === display ? 3 : 0);
      cleanup();
    }
  });

  it("go on with their graphs when the card is built anew, as when the phone turns", async () => {
    const points = () => cells()[0].querySelector(".sparkline polyline")?.getAttribute("points")?.split(" ").length ?? 0;
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    await show();
    for (const value of [31, 35, 30]) {
      now += 2000;
      await act(async () => { fakeDeck.actions.patchSnapshot({ sensors: [{ ...processor[0], value }, ...processor.slice(1), ...graphics, ...memory] }); });
    }
    expect(points()).toBe(4);
    await render(<></>);
    await render(<SensorWidget widget={{ ...newWidget("sensors"), id: "hw", config: {} }} />);
    expect(points()).toBe(5);
    // Another card has readings of its own.
    await render(<SensorWidget key="other" widget={{ ...newWidget("sensors"), id: "other", config: {} }} />);
    expect(points()).toBe(0);
  });

  it("name a missing part as missing, for the ear too, and draw nothing for it", async () => {
    await show({}, { sensors: [...processor, ...memory] });
    const gpu = cells()[1];
    expect(gpu.querySelector("strong")!.textContent).toBe("—");
    expect(gpu.querySelector(".sensor-detail")!.textContent).toBe("Nicht verfügbar");
    expect(gpu.querySelector(".sparkline, .sparkline-placeholder")).toBeNull();
    for (const button of gpu.querySelectorAll(".sensor-open")) expect(button.getAttribute("aria-label")).toContain("Nicht verfügbar");
  });

  it("keep the way to a missing processor temperature", async () => {
    await show({}, { sensors: [processor[0], ...graphics, ...memory] });
    await click(getByRole("button", "Temperatur fehlt · Details"));
    expect(getByRole("dialog", "Temperaturen")).toBeTruthy();
  });

  it("say below them how old the values are or why there are none", async () => {
    await show({}, { sensorsStale: true, sensorsAt: Date.UTC(2026, 11, 16, 9, 30) });
    expect(document.querySelector(".sensor-parts.stale > .sensor-source")!.textContent).toMatch(/^Veraltet · Stand /);
    cleanup();
    await show({}, { sensorsStale: true, sensorsAt: 0, sensorError: "Die Sensoren antworten nicht." });
    expect(document.querySelector(".sensor-source")).toBeNull();
    expect(cells()).toHaveLength(3);
    await click(getByRole("button", "Die Sensoren antworten nicht. · Details"));
    expect(getByRole("dialog", "Temperaturen").textContent).toContain("Die Sensoren antworten nicht.");
  });

  it("on one line with the lowest and highest temperature: the temperature is whole before those have any room", async () => {
    const hot = [{ ...processor[0], value: 100 }, { ...processor[1], value: 100, min: 72, max: 104 }];
    letters.width = 1;
    const shown = new Set<string>();
    for (let room = 0; room < 24; room++) {
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(room);
      await show({ showRange: true }, { sensors: [...hot, ...graphics, ...memory] });
      shown.add(texts(".sensor-both")[0]!);
      // The ear hears all of it at every size.
      expect(cells()[0].querySelector(".sensor-open")!.getAttribute("aria-label")).toContain("100 °C, Tiefstwert 72 °C, Höchstwert 104 °C");
      cleanup();
    }
    expect([...shown]).toEqual(["100°", "100 °C", "100 °C\u2003↓72 ↑104", "100 °C\u2003↓ 72 · ↑ 104"]);
  });

  it("leave the last word to the card's shape: a rule for the temperature range is no stronger than the ones for columns", () => {
    const css = readFileSync(join(__dirname, "../remote/systemCards.css"), "utf8");
    expect(css).toContain(".sensor-parts:where(:has(.sensor-range)) {");
    expect(css).not.toMatch(/\.sensor-parts:has\(/);
    // Two texts side by side would cut the temperature first: where they share a line, they are one (.sensor-both).
    expect(css).not.toMatch(/detail range/);
  });

  it("are for the default choice only: sensors chosen by hand have cells of their own (sensorsDirect.test.tsx)", async () => {
    await show({ sensorIds: ["windows/cpu/load", "/gpu-demo/0/temperature/0"] });
    expect(document.querySelector(".sensor-parts, .part-cells")).toBeNull();
    expect(document.querySelectorAll(".level-cells li")).toHaveLength(2);
  });
});
