import { describe, expect, it } from "vitest";
import { cellLabels, cleanName, columnLabels, hardwareLabels, memoryName, processorName, shortName } from "./hardwareNames";
import { pickFitting } from "./FitLabel";
import type { Sensor } from "./types";

const sensor = (id: string, group: string, value: number | null = 10, unit = "%"): Sensor => ({ id, name: id, group, kind: "Load", unit, value });

describe("hardware model names", () => {
  it("cleans the names Windows and the drivers report", () => {
    expect(cleanName("AMD Ryzen 7 7800X3D 8-Core Processor")).toBe("AMD Ryzen 7 7800X3D");
    expect(cleanName("13th Gen Intel(R) Core(TM) i9-13900K")).toBe("Intel Core i9-13900K");
    expect(cleanName("Intel(R) Core(TM) i7-8700 CPU @ 3.20GHz")).toBe("Intel Core i7-8700");
    expect(cleanName("AMD Ryzen 7 5800H with Radeon Graphics")).toBe("AMD Ryzen 7 5800H");
    expect(cleanName("NVIDIA GeForce RTX 4070")).toBe("NVIDIA GeForce RTX 4070");
  });
  it("shortens by whole words, never mid-word", () => {
    expect(shortName("AMD Ryzen 7 7800X3D", "CPU")).toBe("Ryzen 7 7800X3D");
    expect(shortName("Intel Core Ultra 7 155H", "CPU")).toBe("Core Ultra 7 155H");
    expect(shortName("NVIDIA GeForce RTX 4070", "GPU")).toBe("RTX 4070");
    expect(shortName("AMD Radeon RX 7900 XTX", "GPU")).toBe("RX 7900 XTX");
    expect(shortName("Intel Arc A770 Graphics", "GPU")).toBe("Arc A770");
    expect(shortName("AMD Radeon Graphics", "GPU")).toBe("Radeon Graphics");
  });
  it("takes the processor from the host, otherwise from its sensors", () => {
    expect(processorName({ hardwareNames: { cpu: "AMD Ryzen 5 5600X 6-Core Processor" }, sensors: [] })).toBe("AMD Ryzen 5 5600X");
    expect(processorName({ hardwareNames: null, sensors: [sensor("/intelcpu/0/load/0", "Intel Core i5-12400")] })).toBe("Intel Core i5-12400");
    expect(processorName({ sensors: [] })).toBeUndefined();
  });
  it("describes memory by size, type and speed", () => {
    const sensors = [sensor("windows/ram/total", "Windows", 31.8, "GB")];
    expect(memoryName({ hardwareNames: { memory: "DDR5-6000" }, sensors })).toEqual({ full: "32 GB DDR5-6000", short: "32 GB DDR5" });
    expect(memoryName({ hardwareNames: { memory: "4800 MT/s" }, sensors })).toEqual({ full: "32 GB 4800 MT/s", short: "32 GB" });
    expect(memoryName({ sensors })).toEqual({ full: "32 GB", short: "32 GB" });
    expect(memoryName({ sensors: [] })).toBeUndefined();
  });
  it("offers full, short and plain labels, or only the plain one when switched off", () => {
    const snapshot = { hardwareNames: { cpu: "AMD Ryzen 7 7800X3D 8-Core Processor", memory: "DDR5-6000" }, sensors: [sensor("windows/ram/total", "Windows", 32, "GB")] };
    const cpu = sensor("windows/cpu/load", "Windows");
    expect(hardwareLabels("CPU", cpu, snapshot, true)).toEqual(["AMD Ryzen 7 7800X3D", "Ryzen 7 7800X3D", "CPU"]);
    expect(hardwareLabels("GPU", sensor("/gpu-nvidia/0/load/0", "NVIDIA GeForce RTX 4070"), snapshot, true)).toEqual(["NVIDIA GeForce RTX 4070", "RTX 4070", "GPU"]);
    expect(hardwareLabels("RAM", sensor("windows/ram/load", "Windows"), snapshot, true)).toEqual(["32 GB DDR5-6000", "32 GB DDR5", "RAM"]);
    expect(hardwareLabels("CPU", cpu, snapshot, false)).toEqual(["CPU"]);
    expect(hardwareLabels("GPU", sensor("unavailable/gpu/load", ""), snapshot, true)).toEqual(["GPU"]);
  });
  it("offers narrow columns the model alone, between the short name and the plain label", () => {
    expect(columnLabels(["AMD Ryzen 7 7800X3D", "Ryzen 7 7800X3D", "CPU"], "CPU")).toEqual(["AMD Ryzen 7 7800X3D", "Ryzen 7 7800X3D", "7800X3D", "CPU"]);
    expect(columnLabels(["AMD Ryzen 5 5600", "Ryzen 5 5600", "CPU"], "CPU")[2]).toBe("5600");
    expect(columnLabels(["Intel Core i7-14700K", "Core i7-14700K", "CPU"], "CPU")[2]).toBe("i7-14700K");
    expect(columnLabels(["Intel Core Ultra 7 155H", "Core Ultra 7 155H", "CPU"], "CPU")[2]).toBe("Ultra 7 155H");
    expect(columnLabels(["AMD Ryzen AI 9 HX 370", "Ryzen AI 9 HX 370", "CPU"], "CPU")).toHaveLength(3);
    expect(columnLabels(["NVIDIA GeForce RTX 4070", "RTX 4070", "GPU"], "GPU")).toEqual(["NVIDIA GeForce RTX 4070", "GeForce RTX 4070", "RTX 4070", "GPU"]);
    expect(columnLabels(["32 GB DDR5-6000", "32 GB DDR5", "RAM"], "RAM")).toEqual(["32 GB DDR5-6000", "32 GB DDR5", "32 GB", "RAM"]);
    expect(columnLabels(["CPU"], "CPU")).toEqual(["CPU"]);
  });
  it("offers a cell that says its part beside them the models alone, without their series too", () => {
    const long = ["NVIDIA GeForce RTX 4070 Ti SUPER", "GeForce RTX 4070 Ti SUPER", "RTX 4070 Ti SUPER"];
    expect(cellLabels([...long, "GPU"])).toEqual([...long, "4070 Ti SUPER", ""]);
    const shortest = (full: string, category: "CPU" | "GPU" | "RAM") => cellLabels(columnLabels([full, shortName(full, category), category], category)).at(-2);
    expect(["Intel Core i7-14700K", "Intel Core Ultra 7 265K", "AMD Ryzen 7 7800X3D", "AMD Ryzen AI 9 HX 370"].map((name) => shortest(name, "CPU"))).toEqual(["14700K", "265K", "7800X3D", "HX 370"]);
    expect(shortest("32 GB DDR5-6000", "RAM")).toBe("32 GB");
    // Without a model number behind it the series is the name.
    expect(cellLabels(["AMD Radeon Graphics", "Radeon Graphics", "GPU"])).toEqual(["AMD Radeon Graphics", "Radeon Graphics", ""]);
    // The graphics memory: "VRAM" stands beside it already; on the PC's columns the word stays, or it would read like the RAM.
    expect(cellLabels(["12 GB Grafikspeicher", "12 GB VRAM", "VRAM"])).toEqual(["12 GB Grafikspeicher", "12 GB", ""]);
    expect(columnLabels(["12 GB Grafikspeicher", "12 GB VRAM", "VRAM"], "VRAM")).toEqual(["12 GB Grafikspeicher", "12 GB VRAM", "VRAM"]);
    expect([cellLabels(["CPU"]), cellLabels([])]).toEqual([[""], [""]]);
  });
  it("picks the longest wording that fits", () => {
    expect(pickFitting([180, 120, 30], 200)).toBe(0);
    expect(pickFitting([180, 120, 30], 150)).toBe(1);
    expect(pickFitting([180, 120, 30], 40)).toBe(2);
    expect(pickFitting([180, 120, 30], 10)).toBe(2);
  });
});
