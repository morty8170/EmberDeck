// How the hardware card draws without a chosen display: bars on the PC and on tablets, the graph on a phone. It is a
// default of the drawing only: the card's settings stay as they are saved (deviceLayouts.ts resolveDeviceLayout), a
// choice always counts. Sensor values are invented.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { setTransport } from "../transport";
import type { DeviceLayout, Sensor, Widget } from "../types";
import { SensorWidget } from "./Sensors";

const load: Sensor = { id: "windows/cpu/load", name: "CPU", group: "CPU", kind: "Load", unit: "%", value: 42 };
const transport = { kind: "preview" as const, send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined };

async function drawn(role: "panel" | "preview", form: DeviceLayout["form"], display?: Widget["config"]["display"]) {
  setTransport(transport, role);
  const profile = defaultProfile();
  // On a device the profile holds only its own layout.
  profile.deviceLayouts = [newDeviceLayout(form, "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, sensors: [load] } });
  const widget: Widget = { ...newWidget("sensors"), id: "hw", config: { sensorIds: [load.id], ...(display ? { display } : {}) } };
  const before = structuredClone(widget);
  const shown = await render(<SensorWidget widget={widget} />);
  const graph = !!shown.querySelector(".sensor-list.graphs, [data-picture=graph]") && !!shown.querySelector(".sparkline, .sparkline-placeholder");
  const bars = !!shown.querySelector(".meter, .level-bar");
  expect(widget).toEqual(before);
  cleanup();
  return graph ? bars ? "both" : "graph" : bars ? "bars" : "numbers";
}
afterEach(() => { cleanup(); setTransport(transport, "panel"); });

describe("the hardware card without a chosen display", () => {
  it("draws the graph on a phone, bars on a tablet and on the PC", async () => {
    expect(await drawn("preview", "phone")).toBe("graph");
    expect(await drawn("preview", "tablet")).toBe("bars");
    // The PC keeps its bars, whatever device layouts its profile has.
    expect(await drawn("panel", "phone")).toBe("bars");
  });
  it("a choice counts everywhere", async () => {
    for (const [role, form] of [["preview", "phone"], ["preview", "tablet"], ["panel", "phone"]] as const)
      for (const display of ["graph", "bars", "numbers"] as const) expect(await drawn(role, form, display), `${role} ${form}`).toBe(display);
  });
});
