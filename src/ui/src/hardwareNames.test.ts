import { describe, expect, it } from "vitest";
import { cleanName, hardwareLabels, memoryName, processorName, shortName } from "./hardwareNames";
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
  it("picks the longest wording that fits", () => {
    expect(pickFitting([180, 120, 30], 200)).toBe(0);
    expect(pickFitting([180, 120, 30], 150)).toBe(1);
    expect(pickFitting([180, 120, 30], 40)).toBe(2);
    expect(pickFitting([180, 120, 30], 10)).toBe(2);
  });
});
