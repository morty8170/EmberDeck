// "Dienst starten": component tests (happy-dom, no host). The button appears only for the host's "stopped" hint and only
// on the PC's panel, asks the host once and says how it went.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const role = vi.hoisted(() => ({ value: "panel" as "panel" | "remote" | "preview" }));
vi.mock("./DeckContext", () => ({
  useDeck: () => deck.value,
  useDeckActions: () => deck.value,
  useSnapshotOf: () => ({}),
}));
vi.mock("./transport", () => ({ hostRole: () => role.value }));

import { partsLoading } from "./lazyPart";
import { sensorServiceMessage } from "./sensorService";
import { CPU_SENSOR_STOPPED, offersServiceStart, SensorServiceStart } from "./sensorServiceHint";

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
let toast: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  run = vi.fn(async () => "running");
  toast = vi.fn();
  deck.value = { run, toast };
  role.value = "panel";
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
  // The button loads when first shown (lazyPart).
  await act(async () => { await partsLoading(); });
}
const startButton = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Dienst starten");

describe("starting a stopped CPU sensor service", () => {
  it("is offered only for the stopped service, and only on the PC", () => {
    expect(offersServiceStart(CPU_SENSOR_STOPPED)).toBe(true);
    expect(offersServiceStart("Der CPU-Sensordienst liefert noch keinen Messwert.")).toBe(false);
    expect(offersServiceStart(null)).toBe(false);
    role.value = "remote";
    expect(offersServiceStart(CPU_SENSOR_STOPPED)).toBe(false);
    role.value = "preview";
    expect(offersServiceStart(CPU_SENSOR_STOPPED)).toBe(false);
  });

  it("shows no button for other hints", async () => {
    await render(<SensorServiceStart issue="Der letzte Wert des CPU-Sensordienstes ist veraltet." />);
    expect(startButton()).toBeUndefined();
  });

  it("asks the host and reports that the service runs again", async () => {
    await render(<SensorServiceStart issue={CPU_SENSOR_STOPPED} />);
    await act(async () => { startButton()!.click(); });
    await act(async () => { await Promise.resolve(); });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("sensor.startService");
    expect(toast).toHaveBeenCalledWith("Der CPU-Sensordienst läuft wieder.");
  });

  it("says when the Windows confirmation was declined or the service is still starting", () => {
    expect(sensorServiceMessage("declined")).toBe("Nicht gestartet: Die Windows-Bestätigung wurde abgelehnt.");
    expect(sensorServiceMessage("pending")).toBe("Der CPU-Sensordienst startet noch.");
    // An error the host reported is already shown as a toast by run().
    expect(sensorServiceMessage(undefined)).toBeNull();
  });
});
