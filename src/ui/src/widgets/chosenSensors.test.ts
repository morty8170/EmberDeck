// What sensors chosen by hand are called in the cells of a phone's or tablet's hardware card, and how their values read.
// Names as Windows and LibreHardwareMonitor give them; hardware and values are invented.
import { afterEach, describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { setLanguage } from "../i18n";
import type { Sensor } from "../types";
import { cellNames, partOf, reading } from "./chosenSensors";

const sensor = (id: string, name: string, unit = "°C"): Sensor => ({ id, name, group: "", kind: "", unit, value: 1 });
const cpuLoad = sensor("windows/cpu/load", "CPU gesamt", "%"), cpuTemp = sensor("/intelcpu/0/temperature/16", "CPU Package");
const gpuLoad = sensor("/gpu-nvidia/0/load/0", "GPU Core", "%"), gpuTemp = sensor("/gpu-nvidia/0/temperature/0", "GPU Core"), gpuSpot = sensor("/gpu-nvidia/0/temperature/2", "GPU Hot Spot");
const ram = sensor("windows/ram/load", "RAM belegt", "%");
/** "letter / name" of every cell. */
const names = (...sensors: Sensor[]) => cellNames(sensors).map(({ letter, name }) => name ? `${letter} / ${name}` : letter);
afterEach(() => setLanguage("de"));

describe("the names of chosen sensors", () => {
  it("say the part, and beside it what the sensor's name adds", () => {
    expect(names(cpuLoad, cpuTemp, gpuLoad, gpuTemp, ram)).toEqual(["CPU / gesamt", "CPU / Package", "GPU / Core", "GPU / Core", "RAM / belegt"]);
    // A phone gets a drive's id as a handle: its letter is in the name.
    expect(names(sensor("drive/hFAKEHANDLE000001", "C:\\ belegt", "%"), sensor("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)"))).toEqual(["C: / belegt", "CPU / Core"]);
    expect(partOf({ id: "windows/network/rate", name: "Netzwerk gesamt" })).toBe("Netz");
    setLanguage("en");
    expect(names(cpuLoad, ram, sensor("windows/network/rate", "Netzwerk gesamt", "MB/s"))).toEqual(["CPU / total", "RAM / used", "Network / total"]);
  });

  it("tell two of the same part and unit apart by their own words, the plain one keeps the part", () => {
    expect(names(gpuTemp, gpuSpot)).toEqual(["GPU / Core", "Hot Spot / GPU"]);
    expect(names(gpuLoad, sensor("/gpu-nvidia/0/load/7", "D3D Video Decode", "%"), sensor("/gpu-nvidia/0/load/8", "D3D Video Encode", "%"))).toEqual(["GPU / Core", "Decode / D3D Video", "Encode / D3D Video"]);
    const clocks = [sensor("windows/cpu/clock/0", "Takt (Durchschnitt)", "MHz"), sensor("windows/cpu/clock/1", "Schnellster Kern", "MHz")];
    expect(names(...clocks)).toEqual(["CPU / Durchschnitt", "CPU max / Schnellster"]);
    // Two graphics cards, two drives: numbered. The same name twice as well.
    expect(names(gpuLoad, sensor("/gpu-intel-integrated/hFAKEHANDLE000001/load/0", "D3D 3D", "%"))).toEqual(["GPU 1 / Core", "GPU 2 / D3D 3D"]);
    expect(names(cpuLoad, { ...cpuLoad, id: "windows/cpu/other" }).map((name) => name.split(" / ")[0])).toEqual(["CPU 1", "CPU 2"]);
  });

  it("are whole words that fit a cell, never cut in the middle", () => {
    const long = [sensor("/nvme/1/temperature/3", "Temperature #1 Hotspot"), sensor("/nvme/1/temperature/4", "Temperature #2"), sensor("/intelcpu/0/temperature/12", "CPU Core #12 Distance to TjMax"),
      cpuTemp, sensor("/intelcpu/0/load/13", "CPU Core #6 Thread #2", "%"), cpuLoad, sensor("/gpu-nvidia/0/temperature/3", "GPU Memory Junction"), gpuTemp, sensor("/lpc/it8688e/0/fan/2", "Lüfter Rückseite", "RPM")];
    for (const one of long) for (const { letter, name } of [...cellNames([one]), ...cellNames(long)]) {
      expect(nameWidth(letter, 1), letter).toBeLessThanOrEqual(6);
      expect(name ? nameWidth(name, 1) : 0, name).toBeLessThanOrEqual(8);
      expect(`${letter} ${name ?? ""}`).not.toContain("…");
    }
    expect(names(long[0])).toEqual(["SSD / Temp 1 Hotspot"]);
    // Every word of a cell's name is one of the sensor's, its part or a number.
    const known = new Set(long.flatMap(({ name }) => name.replace(/#/g, "").split(" ")).concat("Temp", "T1", "T2", "CPU", "GPU", "SSD", "Sensor"));
    for (const { letter, name } of cellNames(long)) for (const word of `${letter} ${name ?? ""}`.trim().split(" ")) expect(known, `${letter} / ${name}`).toContain(word);
  });

  it("stay useful for a sensor that is gone or has no name", () => {
    expect(names({ ...sensor("windows/cpu/load", "windows/cpu/load", ""), value: null })).toEqual(["CPU"]);
    expect(names({ ...sensor("/lpc/x/fan/1", "/lpc/x/fan/1", ""), value: null })).toEqual(["Sensor"]);
  });
});

describe("the values of chosen sensors", () => {
  it("read in the language's notation, short enough for a cell", () => {
    const said = (value: number | null, unit: string) => { const { value: number, unit: per } = reading({ value, unit }); return [number, per].filter(Boolean).join(" "); };
    expect([said(23.4, "%"), said(51.6, "°C"), said(15.13, "GB"), said(1180, "RPM"), said(1.234, "V"), said(12.34, "MB/s"), said(4200000, "B/s"), said(null, "%")])
      .toEqual(["23 %", "52 °C", "15,1 GB", "1.180 RPM", "1,23 V", "12,3 MB/s", "4,2 MB/s", "—"]);
    setLanguage("en");
    expect([said(15.13, "GB"), said(1180, "RPM"), said(1.234, "V")]).toEqual(["15.1 GB", "1,180 RPM", "1.23 V"]);
  });

  it("keep their letters' size while they change: the room is the widest value's", () => {
    expect(reading({ value: 7, unit: "%" }).widest).toBe("888");
    expect(reading({ value: 7, unit: "%" }).widest).toBe(reading({ value: 100, unit: "%" }).widest);
    expect(reading({ value: 900, unit: "RPM" }).widest).toBe(reading({ value: 2400, unit: "RPM" }).widest);
  });
});
