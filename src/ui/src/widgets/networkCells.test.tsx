// The network card on a phone or tablet: download, upload and ping as three cells (remote/systemCards.css arranges them by
// the card's shape). Every cell is one button over the whole cell that opens its history or the connection's details, and
// its name says what the cell shows. The PC's panel keeps its own look. Readings are invented.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { newDeviceLayout } from "../deviceLayouts";
import { nameWidth } from "../evenRow";
import { NetworkWidget } from "../extraWidgets";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { Snapshot } from "../types";
import { RECENT_MS } from "./recentReadings";

const network = { connected: true, wireless: true, linkMbps: 866, downBytes: 4_200_000, upBytes: 310_000, pingRouter: 3, pingInternet: 18, lossPercent: 0 };
async function show(net: Record<string, unknown> = {}, { role = "remote" as HostRole, unit = "mbit" as "mbit" | "mbyte", strict = true } = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.settings.rateUnit = unit;
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, network: { ...network, ...net } } as unknown as Snapshot });
  return render(<div className="app"><NetworkWidget /></div>, { strict });
}
const read = (net: Record<string, unknown>) => act(async () => { fakeDeck.actions.patchSnapshot({ network: { ...network, ...net } } as unknown as Partial<Snapshot>); });
const cells = () => [...document.querySelectorAll<HTMLElement>(".net-parts > .part-cells > .sensor-row")];
const texts = (selector: string) => cells().map((cell) => cell.querySelector(selector)?.textContent);
const names = () => cells().map((cell) => cell.querySelector("button")!.getAttribute("aria-label"));
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const style = (what: string) => document.querySelector<HTMLElement>(".net-parts")!.style.getPropertyValue(what);
afterEach(() => { cleanup(); asRole("panel"); });

describe("the network card's cells on a device", () => {
  it("say what they are, the value and its unit", async () => {
    await show();
    expect(texts(".part-head")).toEqual(["Download", "Upload", "PingWLAN"]);
    expect(texts("strong")).toEqual(["34", "2,5", "18"]);
    expect(texts(".sensor-detail")).toEqual(["Mbit/s", "Mbit/s", "ms"]);
    cleanup();
    await show({ wireless: false }, { unit: "mbyte" });
    expect(texts(".part-head")).toEqual(["Download", "Upload", "PingKabel"]);
    expect(texts("strong")).toEqual(["4,2", "0,31", "18"]);
    expect(texts(".sensor-detail")).toEqual(["MB/s", "MB/s", "ms"]);
  });

  it("are one button each, over the whole cell, named with what it shows", async () => {
    await show();
    expect(names()).toEqual(["Download: 34 Mbit/s – Details zeigen", "Upload: 2,5 Mbit/s – Details zeigen", "Ping: 18 ms – Details zeigen"]);
    for (const cell of cells()) {
      expect(cell.querySelectorAll("button")).toHaveLength(1);
      expect(cell.querySelector("button")!.className).toBe("sensor-open");
      // The rest of the cell is for the eye: the name has said it.
      expect([...cell.children].slice(1).every((part) => part.getAttribute("aria-hidden") === "true" || part.matches(".sparkline-placeholder"))).toBe(true);
    }
  });

  it("open the history of a rate, and the ping's with the connection's details", async () => {
    await show();
    await click(getByRole("button", /^Download/));
    expect(sheet()!.querySelector(".info-graph")).not.toBeNull();
    expect(sheet()!.textContent).toContain("Mbit/s");
    cleanup();
    await show();
    await click(getByRole("button", /^Ping/));
    expect(sheet()!.textContent).toContain("18 ms");
    expect(sheet()!.textContent).toContain("866");
  });

  it("say a slow ping, lost pings and a missing answer in words, not by colour alone", async () => {
    await show({ pingInternet: 140, lossPercent: 12 });
    expect(texts(".sensor-detail")[2]).toBe("ms · 12\u202f% Verlust");
    expect(cells()[2].querySelector("strong")!.className).toBe("warning");
    expect(names()[2]).toBe("Ping: 140 ms · 12\u202f% Verlust, Warnung – Details zeigen");
    // The card keeps room for the loss, the same for one lost ping and for many, and its values stay as large as without.
    expect(Number(style("--units"))).toBeCloseTo(nameWidth("ms · 88\u202f% Verlust", 1), 2);
    expect(style("--chars")).toBe("3.5");
    cleanup();
    await show({ pingInternet: null, lossPercent: 100 });
    expect([texts("strong")[2], texts(".sensor-detail")[2]]).toEqual(["—", "Keine Antwort"]);
    expect(names()[2]).toBe("Ping: Keine Antwort – Details zeigen");
    // The first ping is still on its way: nothing to say yet.
    cleanup();
    await show({ pingInternet: null, lossPercent: null });
    expect(texts(".sensor-detail")[2]).toBe("");
    expect(names()[2]).toBe("Ping: Nicht verfügbar – Details zeigen");
  });

  it("keep one size for all three values, whatever digits come and go", async () => {
    const chars = () => style("--chars");
    for (const downBytes of [0, 400, 4_200, 1_100_000, 4_200_000, 31_000_000]) {
      await show({ downBytes });
      expect(chars(), String(downBytes)).toBe("3.5");
      cleanup();
    }
    // Next to nothing is nothing at a glance; four digits need a little more room.
    await show({ downBytes: 400 });
    expect(texts("strong")[0]).toBe("0");
    cleanup();
    await show({ downBytes: 140_000_000 });
    expect([texts("strong")[0], chars()]).toEqual(["1.120", "4.5"]);
  });

  it("say how wide their longest head is, so a word that fits once fits on every taller card", async () => {
    await show();
    expect(Number(style("--head-em"))).toBeGreaterThan(nameWidth("Download", 1) + 1.25);
    expect(style("--units")).toBe("");
  });

  it("draw what was read, from zero, and no line for a ping without an answer", async () => {
    await show({}, { strict: false });
    for (const downBytes of [2_000_000, 8_000_000]) await read({ downBytes });
    const line = cells()[0].querySelector(".sparkline polyline")!.getAttribute("points")!.split(" ").map((point) => Number(point.split(",")[1]));
    // 4.2, 2 and 8 MB/s: the highest reading at the top, the others in proportion.
    expect(line).toHaveLength(3);
    expect(line[2]).toBeCloseTo(3);
    expect((27 - line[1]) / (27 - line[2])).toBeCloseTo(.25);
    cleanup();
    await show({ pingInternet: null, lossPercent: 100 });
    expect(cells()[2].querySelector(".sparkline, .sparkline-placeholder")).toBeNull();
  });

  it("go on with their graphs when the card is built anew, as when the phone turns, but not after a longer break", async () => {
    const points = () => cells()[0].querySelector(".sparkline polyline")?.getAttribute("points")?.split(" ").length ?? 0;
    const again = async () => { await render(<></>, { strict: false }); await render(<div className="app"><NetworkWidget /></div>, { strict: false }); };
    await show({}, { strict: false });
    for (const downBytes of [2_000_000, 8_000_000]) await read({ downBytes });
    await again();
    expect(points()).toBe(4);
    const later = Date.now() + RECENT_MS;
    vi.spyOn(Date, "now").mockReturnValue(later);
    await again();
    expect(points()).toBe(0);
    vi.restoreAllMocks();
  });

  it("are not the PC's look: the panel keeps download, upload and ping as before, without buttons", async () => {
    await show({}, { role: "panel" });
    expect(document.querySelector(".net-parts, button")).toBeNull();
    expect(document.querySelectorAll(".net-view > .net-rates > .net-rate > strong")).toHaveLength(2);
    expect(document.querySelector(".net-view > .net-ping-row")!.textContent).toContain("18 ms");
  });
});
