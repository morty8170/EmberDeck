// The game card of the PC while a game runs: the same number, 1 % low and line as on the Gaming page; and the hardware window, which marks the same
// temperatures and keeps the frame rate of the last hour. The DeckContext hooks read a fake; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { demoSnapshot } from "../../showcase/demo-data";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render, settle } from "../test/dom";
import type { Snapshot } from "../types";
import { HardwareDetailDialog } from "../widgets/hardware/HardwareDetail";
import { PanelGames } from "./PanelGames";

const demo = { ...emptySnapshot, ...demoSnapshot(true) } as unknown as Snapshot, now = 3_600_000;
const history = { now, from: 0, times: [now - 60_000, now - 30_000, now], series: { "fps.avg": { unit: "FPS", values: [140, 90, 144], min: 90, avg: 125, max: 144 }, "fps.low": { unit: "FPS", values: [120, 41, 118], min: 41, avg: 93, max: 120 } } };
const show = async (more: Partial<Snapshot> = {}, width = 500, height = 390) => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  fakeDeck.reset({ snapshot: { ...demo, ...more } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => method === "hardware.history" && (args as { group: string }).group === "fps" ? history : undefined);
  await render(<PanelGames game={demo.game} />);
  await settle();
};
const card = () => document.querySelector<HTMLElement>(".gm-card")!;
beforeEach(() => setLanguage("de"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("the game card on the PC", () => {
  it("has the frame rate on its line with the 1 % low, its name and where it comes from", async () => {
    await show();
    expect(card().querySelector(".gm-mega")!.textContent).toBe(String(Math.round(demo.fps!.value!)));
    expect(card().querySelector(".gm-say")!.textContent!.replace(/\s/g, " ")).toBe("1 % Low 118");
    expect(card().querySelector("h2")!.textContent).toBe(demo.game!.title);
    expect(card().querySelector(".gm-name p")!.textContent).toContain(demo.game!.source);
    expect(card().getAttribute("aria-label")!.replace(/\s/g, " ")).toMatch(/^Du spielst · .* FPS · 1 % Low 118/);
    expect(fakeDeck.actions.run.mock.calls).toContainEqual(["hardware.history", { group: "fps" }, { quiet: true }]);
  });
  it("without a frame rate shows the game large, asks for no line and claims nothing", async () => {
    await show({ fps: { value: null, status: null, source: null, needsPermission: true } as Snapshot["fps"] });
    expect(card().querySelector(".gm-mega, .gm-land, .gm-say")).toBeNull();
    expect(card().textContent).toContain("Du spielst");
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "hardware.history")).toEqual([]);
  });
});

describe("the hardware window", () => {
  const open = async (section: "gpu" | "cpu", series = true) => {
    fakeDeck.reset({ snapshot: { ...demo, sensors: demo.sensors.map((s) => (/^\/intelcpu\/0\/temperature/.test(s.id) ? { ...s, value: 92.4 } : s)) } as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => method !== "hardware.history" ? undefined : (args as { group: string }).group === "fps" ? (series ? history : { ...history, series: {} }) : { ...history, series: {} });
    await render(<HardwareDetailDialog target={{ section }} onClose={() => undefined} />);
    await settle();
  };
  const charts = () => [...document.querySelectorAll(".hw-chart figcaption strong")].map((e) => e.textContent);
  it("marks the same temperatures as the Gaming page", async () => {
    await open("cpu");
    expect(document.querySelector(".hw-facts .heat[data-hot]")!.textContent!.replace(/\s/g, " ")).toBe("92 °C, hohe Temperatur");
    cleanup();
    await open("gpu");
    expect([document.querySelector(".hw-facts .heat")!.textContent!.replace(/\s/g, " "), document.querySelector(".heat[data-hot]")]).toEqual(["68 °C", null]);
  });
  it("has the frame rate of the last hour with its lowest reading beside the graphics card, only where a game ran", async () => {
    await open("gpu");
    expect(charts()[0]).toBe("Bildrate");
    expect([...document.querySelector(".hw-chart-stats")!.querySelectorAll("dd")].map((e) => e.textContent)).toEqual(["41 FPS", "125 FPS", "144 FPS"]);
    cleanup();
    await open("gpu", false);
    expect(charts()).not.toContain("Bildrate");
  });
});
