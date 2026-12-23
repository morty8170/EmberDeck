// The hardware detail views (0.34): which view a row opens, the chart of the last hour with its gaps and figures, the
// views with what the PC reports (and "Nicht verfügbar" for what it does not), the top programs (on a device only with
// the data area windows), the speed test's states and the phone's sheet. Invented data, no host.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../DeckContext", async (original) => ({ ...(await original()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
import { defaultProfile } from "../../profile";
import { emptySnapshot } from "../../snapshotStore";
import { fakeDeck } from "../../test/fakeDeck";
import { cssRules } from "../../test/cssRules";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "../../test/dom";
import { asRole } from "../../test/roles";
import type { HostRole } from "../../transport";
import type { Sensor, Snapshot } from "../../types";
import { RemoteLinkContext } from "../../remote/useLink";
import type { LinkState, RemoteLink } from "../../remote/remoteLink";
import { SensorWidget } from "../Sensors";
import { closeHardwareDetail, currentHardwareDetail, detailOf } from "./detailTarget";
import { HardwareDetailDialog, HardwareDetailSheet } from "./HardwareDetail";
import { chartPaths, HistoryChart } from "./HistoryChart";
import type { HardwareHistory, ProcessTop, SpeedTestState } from "./hardwareTypes";
import { SpeedTest } from "./SpeedTest";

const sensor = (id: string, name: string, kind: string, unit: string, value: number | null, group = "Demo-CPU", extra: Partial<Sensor> = {}): Sensor =>
  ({ id, name, group, kind, unit, value, ...extra });
const sensors: Sensor[] = [
  sensor("windows/cpu/load", "CPU gesamt", "Load", "%", 42, "Windows"),
  sensor("windows/ram/load", "RAM belegt", "Load", "%", 61, "Windows"),
  sensor("windows/ram/used", "RAM belegt", "Data", "GB", 19.6, "Windows"),
  sensor("windows/ram/total", "RAM gesamt", "Data", "GB", 32, "Windows"),
  sensor("/intelcpu/0/load/1", "CPU Core #1", "Load", "%", 30),
  sensor("/intelcpu/0/load/2", "CPU Core #2", "Load", "%", 80),
  sensor("/intelcpu/0/clock/1", "Core #1", "Clock", "MHz", 4200),
  sensor("/intelcpu/0/clock/2", "Core #2", "Clock", "MHz", 4800),
  sensor("/intelcpu/0/temperature/0", "CPU Package", "Temperature", "°C", 55, "Demo-CPU", { min: 40, max: 81 }),
  sensor("/gpu-demo/0/load/0", "GPU Core", "Load", "%", 17, "Demo-GPU"),
  sensor("/gpu-demo/0/temperature/0", "GPU Core", "Temperature", "°C", null, "Demo-GPU"),
];
const history: HardwareHistory = {
  now: 3_600_000, from: 0, times: [600_000, 1_200_000, 1_800_000, 2_400_000],
  series: { "cpu.load": { unit: "%", values: [10, 20, null, 40], min: 10, avg: 23.3, max: 40 } },
};
const programs: ProcessTop = {
  at: 1, warming: false,
  cpu: [{ name: "Videoschnitt", count: 3, cpu: 21.5, memory: 2_000_000_000 }, { name: "Editor", count: 1, cpu: 4.2, memory: 300_000_000 }],
  memory: [{ name: "Videoschnitt", count: 3, cpu: 21.5, memory: 2_000_000_000 }],
  gpu: [],
  gpuError: "Windows liefert auf diesem PC keine Grafikwerte je Programm.",
};

function setup(role: HostRole, snap: Partial<Snapshot> = {}) {
  asRole(role);
  fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, sensors, ...snap } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => {
    if (method === "hardware.history") return history;
    if (method === "speedtest.history") return { provider: "Cloudflare", results: [{ at: Date.UTC(2026, 11, 19, 20, 0), download: 412.5, upload: 38.2, ping: 11, jitter: 1.4, connection: "lan" }] };
    return undefined;
  });
}
/** A phone's link as the PC described it in `ready`. */
const link = (state: Partial<LinkState>): RemoteLink => {
  const value = { scopes: null, tier: null, name: "Testhandy", ...state } as LinkState;
  return { subscribe: () => () => undefined, get: () => value } as unknown as RemoteLink;
};

beforeEach(() => setup("panel"));
afterEach(() => { cleanup(); sessionStorage.removeItem("emberdeck-speedtest-provider"); vi.restoreAllMocks(); });

describe("which view a row opens", () => {
  it("maps processor, graphics, memory, drives, network and temperatures", () => {
    expect(detailOf({ id: "windows/cpu/load", kind: "Load" })).toEqual({ section: "cpu" });
    expect(detailOf({ id: "/amdcpu/0/power/0", kind: "Power" })).toEqual({ section: "cpu" });
    expect(detailOf({ id: "/gpu-nvidia/0/load/0", kind: "Load" })).toEqual({ section: "gpu", adapter: "/gpu-nvidia/0" });
    // A device gets the integrated graphics' device path as a handle: still one adapter.
    expect(detailOf({ id: "/gpu-intel-integrated/h7/load/0", kind: "Load" })).toEqual({ section: "gpu", adapter: "/gpu-intel-integrated/h7" });
    expect(detailOf({ id: "unavailable/gpu/load", kind: "" })).toEqual({ section: "gpu" });
    expect(detailOf({ id: "windows/ram/load", kind: "Load" })).toEqual({ section: "ram" });
    expect(detailOf({ id: "drive/C:\\", kind: "Load" })).toEqual({ section: "drives", drive: "C:\\" });
    expect(detailOf({ id: "/nvme/0/temperature/0", kind: "Temperature" })).toEqual({ section: "temps", sensorId: "/nvme/0/temperature/0" });
    expect(detailOf({ id: "/nvme/0/load/0", kind: "Load" })).toEqual({ section: "drives" });
    expect(detailOf({ id: "windows/network/rate", kind: "Throughput" })).toEqual({ section: "network" });
    expect(detailOf({ id: "/lpc/0/fan/1", kind: "Fan" })).toBeNull();
  });
});

describe("the chart of the last hour", () => {
  it("breaks its line where nothing was read and places points by their time", () => {
    const { lines, areas } = chartPaths([0, 900_000, 1_800_000, 2_700_000, 3_600_000], [0, 50, null, 100, 100], 0, 3_600_000, 0, 100);
    expect(lines).toHaveLength(2);
    expect(areas).toHaveLength(2);
    expect(lines[0].startsWith("M0.0 86.0 L75.0 ")).toBe(true);
    expect(lines[1].startsWith("M225.0 6.0 L300.0 6.0")).toBe(true);
    // A single point between two gaps still shows as a short line.
    expect(chartPaths([0, 1, 2], [null, 5, null], 0, 2, 0, 10).lines).toHaveLength(1);
  });

  it("names the hour's lowest, average and highest reading, and says when there is none yet", async () => {
    await render(<HistoryChart title="Auslastung" series={history.series["cpu.load"]} times={history.times} from={0} now={3_600_000} format={(v) => `${v} %`} range={[0, 100]} />);
    const figure = document.querySelector("figure.hw-chart")!;
    expect(figure.textContent).toContain("Tiefstwert10 %");
    expect(figure.textContent).toContain("Durchschnitt23.3 %");
    expect(figure.textContent).toContain("Höchstwert40 %");
    expect(figure.querySelector(".sr-only")?.textContent).toBe("Letzte Stunde: Tiefstwert 10\u202f%, Durchschnitt 23.3\u202f%, Höchstwert 40\u202f%");
    expect(figure.querySelectorAll("path.hw-chart-line")).toHaveLength(2);
    cleanup();
    await render(<HistoryChart title="Leistung" series={undefined} times={[]} from={0} now={1} format={String} />);
    expect(document.body.textContent).toContain("Noch kein Verlauf");
  });
});

describe("the detail views on the PC", () => {
  it("shows the processor with its cores, history and top programs, and what is missing as missing", async () => {
    setup("panel", { processes: programs, hardwareNames: { cpu: "Demo CPU 8000", memory: "DDR5-6000" } });
    await render(<HardwareDetailDialog target={{ section: "cpu" }} onClose={() => undefined} />);
    await settle();
    const dialog = getByRole("dialog", "Prozessor");
    expect(dialog.textContent).toContain("Demo CPU 8000");
    expect(dialog.querySelector(".hw-big strong")?.textContent).toBe("42");
    // Two cores, the clock's average and fastest core, the package power the PC does not report.
    expect(dialog.textContent).not.toContain("Auslastung je Kern");
    const fact = (label: string) => [...dialog.querySelectorAll(".hw-facts > div")].find((row) => row.querySelector("dt")?.textContent === label)?.querySelector("dd")?.textContent;
    expect(fact("Takt (Durchschnitt)")).toBe("4,50 GHz");
    expect(fact("Schnellster Kern")).toBe("4,80 GHz");
    expect(fact("Kerne")).toBe("2");
    // One thread per core: no separate thread count.
    expect(fact("Threads")).toBeUndefined();
    expect(fact("Leistungsaufnahme")).toBe("Nicht verfügbar");
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("hardware.history", { group: "cpu" }, { quiet: true });
    expect(dialog.querySelectorAll("figure.hw-chart").length).toBe(4);
    const top = getByRole("heading", "Programme mit der meisten Prozessorlast", dialog).parentElement!;
    expect(top.textContent).toContain("Videoschnitt · 3 Prozesse");
    expect(top.textContent).toContain("22\u202f%");
    expect(top.textContent).toContain("Editor4,2\u202f%");
  });

  it("retains hybrid core and thread counts without the per-core chart", async () => {
    // Eight cores with two threads ("CPU Core #1 Thread #1"), twelve with one ("CPU Core #9"), the total and the maximum.
    const loads: Sensor[] = [sensor("/intelcpu/0/load/0", "CPU Total", "Load", "%", 40), sensor("/intelcpu/0/load/99", "CPU Core Max", "Load", "%", 90)];
    let id = 1;
    for (let core = 1; core <= 8; core++)
      for (let thread = 1; thread <= 2; thread++) loads.push(sensor(`/intelcpu/0/load/${id++}`, `CPU Core #${core} Thread #${thread}`, "Load", "%", core * 10 + thread));
    for (let core = 9; core <= 20; core++) loads.push(sensor(`/intelcpu/0/load/${id++}`, `CPU Core #${core}`, "Load", "%", 5));
    setup("panel", { sensors: [...sensors.filter((s) => !s.id.startsWith("/intelcpu/0/load/")), ...loads.reverse()] });
    await render(<HardwareDetailDialog target={{ section: "cpu" }} onClose={() => undefined} />);
    const dialog = getByRole("dialog", "Prozessor");
    const fact = (label: string) => [...dialog.querySelectorAll(".hw-facts > div")].find((row) => row.querySelector("dt")?.textContent === label)?.querySelector("dd")?.textContent;
    expect(fact("Kerne")).toBe("20");
    expect(fact("Threads")).toBe("28");
    expect(dialog.querySelector(".hw-core-grid")).toBeNull();
  });

  it("uses Windows readings for both clocks without a driver", async () => {
    setup("panel", { sensors: [
      sensor("/intelcpu/0/clock/0", "Bus Speed", "Clock", "MHz", 100),
      sensor("/intelcpu/0/clock/1", "P-Core #1", "Clock", "MHz", null),
      sensor("windows/cpu/clock/0", "Takt (Durchschnitt)", "Clock", "MHz", 3450),
      sensor("windows/cpu/clock/1", "Schnellster Kern", "Clock", "MHz", 4700),
    ] });
    await render(<HardwareDetailDialog target={{ section: "cpu" }} onClose={() => undefined} />);
    const facts = getByRole("dialog", "Prozessor").querySelector(".hw-facts")?.textContent;
    expect(facts).toContain("Takt (Durchschnitt)3,45 GHz");
    expect(facts).toContain("Schnellster Kern4,70 GHz");
  });

  it("calls the clock an estimate when Windows only knows the power state", async () => {
    setup("panel", { sensors: [sensor("windows/cpu/clock/2", "Takt (Schätzung)", "Clock", "MHz", 3600)] });
    await render(<HardwareDetailDialog target={{ section: "cpu" }} onClose={() => undefined} />);
    const facts = getByRole("dialog", "Prozessor").querySelector(".hw-facts")?.textContent;
    expect(facts).toContain("Takt (Schätzung)3,60 GHz");
    expect(facts).not.toContain("Takt (Durchschnitt)");
  });

  it("does not average Ryzen effective clocks, bus and summary clocks into the live core reading", async () => {
    setup("panel", { sensors: [
      sensor("/amdcpu/0/clock/1", "Core #1", "Clock", "MHz", 4500),
      sensor("/amdcpu/0/clock/2", "Core #1 (Effective)", "Clock", "MHz", 1000),
      sensor("/amdcpu/0/clock/3", "Cores (Average)", "Clock", "MHz", 5500),
      sensor("/amdcpu/0/clock/4", "Bus Speed", "Clock", "MHz", 100),
    ] });
    await render(<HardwareDetailDialog target={{ section: "cpu" }} onClose={() => undefined} />);
    const facts = getByRole("dialog", "Prozessor").querySelector(".hw-facts")?.textContent;
    expect(facts).toContain("Takt (Durchschnitt)4,50 GHz");
    expect(facts).toContain("Schnellster Kern4,50 GHz");
  });

  it("announces the drive read immediately and shows capacity while details are pending", async () => {
    await render(<HardwareDetailDialog target={{ section: "drives" }} onClose={() => undefined} />);
    expect(getByRole("dialog", "Laufwerke").querySelector('[role="status"]')?.textContent).toContain("Laufwerke werden gelesen");
    cleanup();
    setup("panel", { storage: { loading: true, at: 1, drives: [
      { letter: "D:", label: "Projekte", total: 1000000000, free: 500000000, format: "NTFS", media: "unknown", ready: true },
    ] } });
    await render(<HardwareDetailDialog target={{ section: "drives" }} onClose={() => undefined} />);
    const dialog = getByRole("dialog", "Laufwerke");
    expect(dialog.textContent).toContain("Projekte");
    expect(dialog.textContent).toContain("50\u202f%");
    expect(dialog.textContent).not.toContain("Nicht verfügbar");
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain("Laufwerke werden gelesen");
  });

  it("switches views with the tabs, also by arrow keys", async () => {
    setup("panel", { processes: programs });
    await render(<HardwareDetailDialog target={{ section: "cpu" }} onClose={() => undefined} />);
    await click(getByRole("tab", "GPU"));
    let dialog = getByRole("dialog", "Grafikkarte");
    expect(getByRole("tab", "GPU", dialog).getAttribute("aria-selected")).toBe("true");
    expect(dialog.textContent).toContain("Demo-GPU");
    // The graphics card's temperature the PC does not report, and why the programs' graphics load is missing.
    expect(dialog.textContent).toContain("Nicht verfügbar");
    expect(dialog.textContent).toContain("Windows liefert auf diesem PC keine Grafikwerte je Programm.");
    getByRole("tab", "GPU", dialog).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await settle();
    dialog = getByRole("dialog", "Arbeitsspeicher");
    expect(dialog.textContent).toContain("Privater Arbeitssatz");
    expect(document.activeElement?.textContent).toBe("RAM");
    await click(getByRole("tab", "Netzwerk", dialog));
    expect(getByRole("dialog", "Netzwerk").textContent).toContain("Messung über Cloudflare – Cloudflare sieht deine IP-Adresse und das Ergebnis.");
  });

  it("keeps the CPU package or Ryzen die, omits offsets, and retains GPU hotspot and drive temperature", async () => {
    setup("panel", { sensors: [
      ...sensors,
      sensor("/intelcpu/0/temperature/1", "P-Core #1 Distance to TjMax", "Temperature", "°C", 38),
      sensor("/intelcpu/0/temperature/2", "P-Core #1", "Temperature", "°C", 62),
      sensor("/amdcpu/0/temperature/1", "Core (Tctl)", "Temperature", "°C", 85, "Ryzen"),
      sensor("/amdcpu/0/temperature/2", "Core (Tdie)", "Temperature", "°C", 65, "Ryzen"),
      sensor("/amdcpu/0/temperature/3", "CCD1", "Temperature", "°C", 71, "Ryzen"),
      sensor("/gpu-demo/0/temperature/1", "GPU Core", "Temperature", "°C", 50, "Demo-GPU"),
      sensor("/gpu-demo/0/temperature/2", "GPU Hot Spot", "Temperature", "°C", 68, "Demo-GPU"),
      sensor("/nvme/0/temperature/1", "Temperature", "Temperature", "°C", 43, "SSD"),
      sensor("/nvme/0/temperature/2", "Temperature #2", "Temperature", "°C", 56, "SSD"),
    ] });
    await render(<HardwareDetailDialog target={{ section: "temps" }} onClose={() => undefined} />);
    const rows = [...getByRole("dialog", "Temperaturen").querySelectorAll("tbody tr")];
    expect(rows.map((row) => row.querySelector("td")?.textContent)).toEqual(["55 °C", "50 °C", "68 °C", "65 °C", "43 °C"]);
  });

  const temps = (part: ParentNode = document) => [...part.querySelectorAll(".hw-temps")].map((s) => [s.getAttribute("aria-label"),
    ...[...s.querySelectorAll("tbody tr")].map((row) => `${row.querySelector("th")!.firstChild!.textContent} ${row.querySelector("td")!.textContent}`)]);

  it("shows the tapped sensor first and marked, beside the main readings", async () => {
    setup("panel", { sensors: [
      ...sensors.filter((s) => s.kind !== "Temperature"),
      sensor("/nvme/0/temperature/0", "Temperature", "Temperature", "°C", 43, "SSD"),
      sensor("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "Temperature", "°C", 65, "Ryzen"),
      sensor("/amdcpu/0/temperature/3", "CCD1", "Temperature", "°C", 71, "Ryzen"),
      sensor("/amdcpu/0/temperature/4", "CCD2", "Temperature", "°C", null, "Ryzen"),
    ] });
    await render(<HardwareDetailDialog target={detailOf({ id: "/amdcpu/0/temperature/3", kind: "Temperature" })!} onClose={() => undefined} />);
    expect(temps()).toEqual([["Ryzen", "CCD1 71 °C", "Core (Tctl/Tdie) 65 °C"], ["SSD", "Temperature 43 °C"]]);
    const row = document.querySelector("tr[data-tapped]")!;
    expect(row.textContent).toContain("CCD1Ausgewählt");
    // Another tab and back: still there.
    await click(getByRole("tab", "CPU"));
    await click(getByRole("tab", "Temperaturen"));
    expect(document.querySelectorAll("tr[data-tapped]")).toHaveLength(1);
    cleanup();
    // The main reading itself: no second row; one without a value says so instead of being missing.
    await render(<HardwareDetailDialog target={{ section: "temps", sensorId: "/amdcpu/0/temperature/2" }} onClose={() => undefined} />);
    expect(temps()[0]).toEqual(["Ryzen", "Core (Tctl/Tdie) 65 °C"]);
    cleanup();
    await render(<HardwareDetailDialog target={{ section: "temps", sensorId: "/amdcpu/0/temperature/4" }} onClose={() => undefined} />);
    expect(temps()[0]).toEqual(["Ryzen", "CCD2 Nicht verfügbar", "Core (Tctl/Tdie) 65 °C"]);
  });

  it("keeps parts of the same model apart and numbers them", async () => {
    setup("panel", { sensors: [
      sensor("/intelcpu/0/temperature/0", "CPU Package", "Temperature", "°C", 50, "Demo-CPU"),
      sensor("/intelcpu/1/temperature/0", "CPU Package", "Temperature", "°C", 60, "Demo-CPU"),
      sensor("/gpu-demo/0/load/0", "GPU Core", "Load", "%", 17, "Demo-GPU"),
      sensor("/gpu-demo/0/temperature/0", "GPU Core", "Temperature", "°C", 40, "Demo-GPU"),
      sensor("/gpu-demo/1/load/0", "GPU Core", "Load", "%", 90, "Demo-GPU"),
      sensor("/gpu-demo/1/temperature/0", "GPU Core", "Temperature", "°C", 70, "Demo-GPU"),
      sensor("/nvme/0/temperature/0", "Temperature", "Temperature", "°C", 41, "Demo-SSD"),
      sensor("/nvme/1/temperature/0", "Temperature", "Temperature", "°C", 47, "Demo-SSD"),
      sensor("/memory/dimm/0/temperature/0", "DIMM #0", "Temperature", "°C", 38, "Demo-RAM"),
      sensor("/memory/dimm/1/temperature/0", "DIMM #1", "Temperature", "°C", 39, "Demo-RAM"),
      sensor("/hdd/0/temperature/0", "Temperature", "Temperature", "°C", 33, "Demo-HDD"),
    ] });
    await render(<HardwareDetailDialog target={{ section: "temps", sensorId: "/nvme/1/temperature/0" }} onClose={() => undefined} />);
    expect(temps()).toEqual([
      ["Demo-SSD (2)", "Temperature 47 °C"],
      ["Demo-CPU (1)", "CPU Package 50 °C"], ["Demo-CPU (2)", "CPU Package 60 °C"],
      ["Demo-GPU (1)", "GPU Core 40 °C"], ["Demo-GPU (2)", "GPU Core 70 °C"],
      ["Demo-SSD (1)", "Temperature 41 °C"],
      ["Demo-RAM (1)", "DIMM #0 38 °C"], ["Demo-RAM (2)", "DIMM #1 39 °C"], ["Demo-HDD", "Temperature 33 °C"],
    ]);
    // The graphics view: each card by its number, with its own temperature.
    await click(getByRole("tab", "GPU"));
    await click(getByRole("button", "Demo-GPU (2)"));
    const facts = document.querySelector(".hw-facts")!.textContent;
    expect(facts).toContain("Temperatur70 °C");
    await click(getByRole("button", "Demo-GPU (1)"));
    expect(document.querySelector(".hw-facts")!.textContent).toContain("Temperatur40 °C");
  });

  it("shows a graphics card that only reports its hotspot once, and a part without any value as unavailable", async () => {
    setup("panel", { sensors: [
      sensor("/gpu-demo/0/temperature/0", "GPU Core", "Temperature", "°C", null, "Demo-GPU"),
      sensor("/gpu-demo/0/temperature/2", "GPU Hot Spot", "Temperature", "°C", 68, "Demo-GPU"),
      sensor("/nvme/0/temperature/0", "Temperature", "Temperature", "°C", null, "Demo-SSD"),
    ] });
    await render(<HardwareDetailDialog target={{ section: "temps", sensorId: "/gpu-demo/0/temperature/2" }} onClose={() => undefined} />);
    expect(temps()).toEqual([["Demo-GPU", "GPU Hot Spot 68 °C"], ["Demo-SSD", "Temperature Nicht verfügbar"]]);
  });

  it("lists every temperature on request, and offers it only where something is left out", async () => {
    setup("panel", { sensors: [
      sensor("/amdcpu/0/temperature/2", "Core (Tctl/Tdie)", "Temperature", "°C", 65, "Ryzen"),
      sensor("/amdcpu/0/temperature/3", "CCD1", "Temperature", "°C", 71, "Ryzen"),
      sensor("/amdcpu/0/temperature/5", "Core #1 Distance to TjMax", "Temperature", "°C", 30, "Ryzen"),
    ] });
    await render(<HardwareDetailDialog target={{ section: "temps" }} onClose={() => undefined} />);
    expect(temps()).toEqual([["Ryzen", "Core (Tctl/Tdie) 65 °C"]]);
    await click(getByRole("button", "Alle Sensoren zeigen"));
    expect(temps()).toEqual([["Ryzen", "Core (Tctl/Tdie) 65 °C", "CCD1 71 °C"]]);
    await click(getByRole("button", "Weniger Sensoren zeigen"));
    expect(temps()).toEqual([["Ryzen", "Core (Tctl/Tdie) 65 °C"]]);
    cleanup();
    setup("panel", { sensors: [sensor("/nvme/0/temperature/0", "Temperature", "Temperature", "°C", 41, "Demo-SSD")] });
    await render(<HardwareDetailDialog target={{ section: "temps" }} onClose={() => undefined} />);
    expect(queryByRole("button", "Alle Sensoren zeigen")).toBeNull();
  });

  it("opens the temperatures at the row's own sensor", async () => {
    setup("panel", { sensors: [...sensors, sensor("/intelcpu/0/temperature/2", "P-Core #3", "Temperature", "°C", 62)] });
    await render(<SensorWidget widget={{ id: "w-s", kind: "sensors", x: 0, y: 0, w: 4, h: 3, config: { sensorIds: ["/intelcpu/0/temperature/2"] } }} />);
    await click(getByRole("button", "Details zu P-Core #3"));
    expect(currentHardwareDetail()).toEqual({ section: "temps", sensorId: "/intelcpu/0/temperature/2" });
    closeHardwareDetail();
  });

  it("preserves each selected temperature's lowest and highest value", async () => {
    await render(<HardwareDetailDialog target={{ section: "temps" }} onClose={() => undefined} />);
    const dialog = getByRole("dialog", "Temperaturen");
    const rows = [...dialog.querySelectorAll("tbody tr")].map((row) => row.textContent);
    expect(rows).toEqual(["CPU Package55 °C40 °C81 °C", "GPU CoreNicht verfügbar——"]);
  });
});

describe("the speed test", () => {
  const state = (s: Partial<SpeedTestState>): SpeedTestState => ({ running: false, phase: "done", progress: 1, ...s });

  it("starts by hand and asks first on a metered connection", async () => {
    await render(<SpeedTest />);
    await settle();
    expect(document.body.textContent).toContain("↓ 413 · ↑ 38 · 11 ms");
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) =>
      method === "speedtest.start" ? ((args as { confirmMetered?: boolean }).confirmMetered ? { started: true, metered: true } : { started: false, metered: true }) : undefined);
    await click(getByRole("button", "Speedtest starten"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("speedtest.start", {});
    const ask = getByRole("group", "Getaktete Verbindung");
    // The upper bounds of the adaptive caps (250 MB down, 100 MB up; SpeedTestOptions).
    expect(ask.textContent).toContain("je nach Leitung bis zu etwa 350 MB");
    await click(getByRole("button", "Trotzdem messen", ask));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("speedtest.start", { confirmMetered: true });
    expect(queryByRole("group", "Getaktete Verbindung")).toBeNull();
  });

  it("shows the running phase with its progress and can be cancelled", async () => {
    setup("panel", { speedtest: state({ running: true, phase: "download", progress: 0.4, mbps: 230.4, source: "device" }) });
    await render(<SpeedTest />);
    expect(document.body.textContent).toContain("Download wird gemessen …");
    expect(document.body.textContent).toContain("230");
    expect(getByRole("progressbar", "Fortschritt des Speedtests").getAttribute("aria-valuenow")).toBe("40");
    expect(document.body.textContent).toContain("Von einem Handy oder Tablet gestartet.");
    await click(getByRole("button", "Abbrechen"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("speedtest.cancel");
  });

  it("reopens the explicitly selected service in this window without starting a measurement", async () => {
    await render(<SpeedTest />);
    await click(getByRole("radio", "LibreSpeed"));
    cleanup();
    await render(<SpeedTest />);
    expect(getByRole("radio", "LibreSpeed").getAttribute("aria-checked")).toBe("true");
    expect(fakeDeck.actions.run.mock.calls.every(([method]) => method === "speedtest.history")).toBe(true);
    await click(getByRole("radio", "Cloudflare"));
    cleanup();
    await render(<SpeedTest />);
    expect(getByRole("radio", "Cloudflare").getAttribute("aria-checked")).toBe("true");
  });

  it("offers a separate test on a 403 without contacting the other provider before explicit start and confirmation", async () => {
    setup("remote", { speedtest: state({ phase: "error", provider: "Cloudflare", error: "Cloudflare hat die Messung abgelehnt (HTTP 403). Wähle LibreSpeed für eine neue Messung." }) });
    await render(<RemoteLinkContext.Provider value={link({ tier: "control", scopes: ["system"] })}><SpeedTest /></RemoteLinkContext.Provider>);
    await settle();
    expect(getByRole("status").textContent).toContain("HTTP 403");
    const choice = getByRole("radio", "LibreSpeed");
    expect(choice.getAttribute("aria-checked")).toBe("false");
    await click(choice);
    expect(getByRole("radio", "LibreSpeed").getAttribute("aria-checked")).toBe("true");
    expect(document.body.textContent).toContain("Clouvider");
    expect(document.body.textContent).not.toContain("HTTP 403");
    expect(fakeDeck.actions.run.mock.calls.every(([method]) => method === "speedtest.history")).toBe(true);
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) =>
      method === "speedtest.start" ? { started: !!(args as { confirmMetered?: boolean }).confirmMetered, metered: true } : undefined);
    await click(getByRole("button", "Speedtest starten"));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("speedtest.start", { libreSpeed: true });
    expect(queryByRole("radio", "Cloudflare")).toBeNull();
    await click(getByRole("button", "Trotzdem messen"));
    expect(fakeDeck.actions.run).toHaveBeenLastCalledWith("speedtest.start", { libreSpeed: true, confirmMetered: true });
  });

  it("always says how much data a test transfers", async () => {
    await render(<SpeedTest />);
    expect(document.body.textContent).toContain("Eine Messung überträgt bis zu etwa 350 MB.");
    await click(getByRole("radio", "LibreSpeed"));
    expect(document.body.textContent).toContain("Eine Messung überträgt bis zu etwa 350 MB.");
  });

  it("shows on the PC a failed test a phone started with another provider, by name and without useless advice", async () => {
    const blocked = "LibreSpeed hat die Messung abgelehnt (HTTP 403). Wähle Cloudflare für eine neue Messung.";
    setup("panel", { speedtest: state({ phase: "error", provider: "LibreSpeed", source: "device", at: 5, error: blocked }) });
    await render(<SpeedTest />);
    expect(getByRole("radio", "Cloudflare").getAttribute("aria-checked")).toBe("true");
    // Cloudflare is chosen already: no advice to choose it.
    expect(getByRole("status").textContent).toBe("LibreSpeed hat die Messung abgelehnt (HTTP 403). LibreSpeed · Von einem Handy oder Tablet gestartet.");
    cleanup();
    setup("panel", { speedtest: state({ phase: "error", provider: "LibreSpeed", source: "device", at: 6, error: "Zeitüberschreitung: Der Messserver antwortet nicht." }) });
    await render(<SpeedTest />);
    expect(getByRole("status").textContent).toBe("Zeitüberschreitung: Der Messserver antwortet nicht. LibreSpeed · Von einem Handy oder Tablet gestartet.");
  });

  it("tells a device that may only look about a failure without advising a choice it does not have", async () => {
    setup("remote", { speedtest: state({ phase: "error", provider: "Cloudflare", error: "Cloudflare hat die Messung abgelehnt (HTTP 403). Wähle LibreSpeed für eine neue Messung." }) });
    await render(<RemoteLinkContext.Provider value={link({ tier: "view", scopes: ["system"] })}><SpeedTest /></RemoteLinkContext.Provider>);
    expect(getByRole("status").textContent).toBe("Cloudflare hat die Messung abgelehnt (HTTP 403). Cloudflare");
    cleanup();
    setup("remote", { speedtest: state({ phase: "error", provider: "Cloudflare", error: "Cloudflare hat die Messung abgelehnt (HTTP 403). Wähle LibreSpeed für eine neue Messung." }) });
    await render(<RemoteLinkContext.Provider value={link({ tier: "control", scopes: ["system"] })}><SpeedTest /></RemoteLinkContext.Provider>);
    expect(getByRole("status").textContent).toContain("Wähle LibreSpeed für eine neue Messung.");
  });

  it("shows the result, an error as the host's words, and a cancelled test", async () => {
    setup("panel", { speedtest: state({ download: 412.5, upload: 38.2, ping: 11, jitter: 1.4, loadedPing: 35, connection: "wlan", at: Date.UTC(2026, 11, 20, 9, 0) }) });
    await render(<SpeedTest />);
    const tiles = document.querySelector(".hw-tiles")!;
    expect([...tiles.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Download", "Upload", "Ping", "Jitter", "Ping unter Last"]);
    expect(tiles.textContent).toContain("413");
    expect(tiles.textContent).toContain("35 ms");
    cleanup();
    setup("panel", { speedtest: state({ phase: "error", error: "Der Messserver ist nicht erreichbar. Besteht eine Internetverbindung?" }) });
    await render(<SpeedTest />);
    expect(getByRole("status").textContent).toBe("Der Messserver ist nicht erreichbar. Besteht eine Internetverbindung?");
    cleanup();
    setup("panel", { speedtest: state({ phase: "cancelled" }) });
    await render(<SpeedTest />);
    expect(document.body.textContent).toContain("Messung abgebrochen.");
  });

  it("on a device says whose line it measures, and a device that may only look cannot start one", async () => {
    setup("remote");
    await render(<RemoteLinkContext.Provider value={link({ tier: "view", scopes: ["system"] })}><SpeedTest /></RemoteLinkContext.Provider>);
    expect(document.body.textContent).toContain("Gemessen wird die Leitung des PCs, nicht die dieses Geräts.");
    const start = getByRole("button", "Speedtest starten") as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(queryByRole("radio", "LibreSpeed")).toBeNull();
    expect(document.body.textContent).toContain("Für dieses Gerät nicht freigegeben.");
  });
});

describe("the phone's sheet", () => {
  it("opens the tapped row's view in a sheet, and program names only with the data area windows", async () => {
    setup("remote", { processes: programs, hardwareNames: { cpu: "Demo 8000X", memory: "DDR5-6000" } });
    await render(<div className="app"><RemoteLinkContext.Provider value={link({ tier: "control", scopes: ["system", "media"] })}>
      <SensorWidget widget={{ id: "w-s", kind: "sensors", x: 0, y: 0, w: 4, h: 3, config: {} }} />
    </RemoteLinkContext.Provider></div>);
    const rows = allByRole("button").filter((b) => b.classList.contains("sensor-open"));
    // Temperature and memory are part of the name: flat rows leave them out for the eye.
    expect(rows.map((b) => b.getAttribute("aria-label"))).toEqual(["Details zu CPU, Demo 8000X: 55 °C", "Details zu GPU, Demo-GPU", "Details zu RAM, 32 GB DDR5-6000: 19,6 / 32 GB"]);
    await click(rows[0]);
    const sheet = getByRole("dialog", "Prozessor");
    expect(sheet.classList.contains("widget-sheet")).toBe(true);
    expect(sheet.textContent).toContain("Programmnamen sind für dieses Gerät nicht freigegeben.");
    expect(sheet.textContent).toContain("„Testhandy“ → Einstellungen → Rechte → Fenster");
    expect(sheet.textContent).not.toContain("Videoschnitt");
  });

  it("keeps the view tabs in one row that scrolls sideways, by touch and by keyboard", async () => {
    setup("remote", { processes: programs });
    // Opened by a tap like on the device, so the sheet finds the app it opens in from the start.
    function Opener() {
      const [open, setOpen] = useState(false);
      return <><button type="button" onClick={() => setOpen(true)}>Öffnen</button>
        {open && <HardwareDetailSheet target={{ section: "cpu" }} onClose={() => setOpen(false)} />}</>;
    }
    await render(<div className="app"><RemoteLinkContext.Provider value={link({ tier: "view", scopes: ["system"] })}><Opener /></RemoteLinkContext.Provider></div>);
    await click(getByRole("button", "Öffnen"));
    const row = getByRole("tablist", "Hardware-Bereiche", getByRole("dialog", "Prozessor"));
    // One row inside the sheet (which scrolls up and down): the row itself scrolls sideways, with a touch of its own.
    const css = cssRules(readFileSync(join(__dirname, "hardwareDetail.css"), "utf8"));
    const decl = (prop: string) => css.find((r) => r.selector === ".hw-sheet .hw-tabs")?.declarations.find((d) => d.prop === prop)?.value;
    expect([decl("flex-wrap"), decl("overflow-x"), decl("touch-action")]).toEqual(["nowrap", "auto", "pan-x"]);
    // Six tabs wider than the phone: the edge fades where more tabs follow, on both sides once scrolled.
    let scrolled = 0;
    Object.defineProperties(row, { scrollWidth: { value: 480 }, clientWidth: { value: 320 }, scrollLeft: { get: () => scrolled, set: (v: number) => { scrolled = v; } } });
    row.dispatchEvent(new Event("scroll"));
    await settle();
    expect(row.getAttribute("data-more")).toBe("right");
    scrolled = 80;
    row.dispatchEvent(new Event("scroll"));
    await settle();
    expect(row.getAttribute("data-more")).toBe("left right");
    // End and Home jump to the last and the first view, the focus goes along.
    getByRole("tab", "CPU", row).dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await settle();
    expect(getByRole("dialog", "Temperaturen")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Temperaturen");
    getByRole("tab", "Temperaturen", row).dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    await settle();
    expect(getByRole("dialog", "Prozessor")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("CPU");
  });
});
