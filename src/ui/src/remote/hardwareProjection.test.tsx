// The hardware card on a phone or tablet and in the device centre's preview. Finding of the first test on an iPhone: the
// preview showed the RAM and the graphics card's model, the device did not (its sensor ids were all handles, so the card
// found no CPU, GPU or RAM row). Both sides of the shared vector hardware-vector-v1.json: the preview cuts the panel's
// state (previewSnapshot), the device gets the host's projection ("device"; RemoteProjectionTests checks that the host
// sends exactly that). The card shows the same on both, model names and the RAM's use and size included. Invented hardware.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { previewSnapshot } from "../preview/previewHost";
import { normalizeSnapshot } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
import type { Snapshot, Widget, WidgetConfig } from "../types";
import { SensorWidget } from "../widgets/Sensors";
import { deviceSnapshot } from "./deviceData";
import vector from "./hardware-vector-v1.json";

/** The vector's <h1>, <h2> … as handles like the host's ("h" and 16 characters). */
const withHandles = <T,>(value: T): T => JSON.parse(JSON.stringify(value).replace(/<h(\d+)>/g, (_, n: string) => `hFAKEHANDLE${n.padStart(6, "0")}`)) as T;

async function card(snapshot: Partial<Snapshot>, config: WidgetConfig) {
  fakeDeck.reset({ snapshot: normalizeSnapshot(snapshot) });
  const widget: Widget = { id: "w-hw", kind: "sensors", x: 0, y: 0, w: 4, h: 3, config };
  const host = await render(<SensorWidget widget={widget} />);
  const rows = [...host.querySelectorAll(".sensor-row")].map((row) => row.textContent?.replace(/\s+/g, " ").trim());
  cleanup();
  return rows;
}
const preview = () => previewSnapshot(normalizeSnapshot(vector.state as unknown as Partial<Snapshot>), ["system"]);
const device = () => deviceSnapshot(withHandles(vector.device));

afterEach(() => cleanup());

describe("the hardware card on a device and in its preview", () => {
  it("shows the same rows with model names and the RAM's use, chosen automatically", async () => {
    const onDevice = await card(device(), {});
    expect(onDevice).toEqual(await card(preview(), {}));
    // The processor and the memory by name, the graphics card by its sensors' group, the RAM with use and size.
    expect(onDevice[0]).toContain("Intel Core i7-14700K");
    expect(onDevice[0]).toContain("48 °C");
    expect(onDevice[1]).toContain("NVIDIA GeForce RTX 4070");
    expect(onDevice[1]).toContain("55 °C");
    expect(onDevice[2]).toContain("32 GB DDR5-6000");
    expect(onDevice[2]).toMatch(/13[.,]2 \/ 32 GB/);
    expect(onDevice.join(" ")).not.toContain("Nicht verfügbar");
  });

  it("shows the same rows for sensors chosen on the PC, the integrated graphics and a drive included", async () => {
    const onDevice = await card(device(), withHandles(vector.deviceConfig));
    expect(onDevice).toEqual(await card(preview(), vector.config));
    expect(onDevice).toHaveLength(4);
    expect(onDevice[1]).toContain("Intel UHD Graphics 770");
    expect(onDevice[3]).toContain("61");
    expect(onDevice.join(" ")).not.toContain("Nicht verfügbar");
  });
});
