// Component tests (happy-dom, no host) for the small parts of the app shell: the message stack at the bottom and the
// sensor status dialog. The DeckContext hooks read a fake, so the WebView bridge is never reached. Values are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "../types";

type Toast = { id: number; text: string; count: number; action?: { label: string; run: () => void } };
const deck = vi.hoisted(() => ({ toasts: [] as Toast[], snapshot: {} as Partial<Snapshot>, dismissToast: (() => undefined) as (id: number) => void }));
vi.mock("../DeckContext", async () => {
  const { defaultProfile } = await import("../profile");
  const profile = defaultProfile();
  return {
    useDeckActions: () => ({ dismissToast: deck.dismissToast }),
    useProfile: () => profile,
    useToastState: () => ({ message: "", messageAction: null, toasts: deck.toasts }),
    useSnapshotOf: () => deck.snapshot,
  };
});

import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { HardwareDialog } from "./HardwareDialog";
import { ToastHost } from "./ToastHost";

beforeEach(() => {
  deck.toasts = [];
  deck.snapshot = { sensors: [] };
  deck.dismissToast = vi.fn();
});
afterEach(cleanup);

describe("ToastHost", () => {
  it("renders nothing without messages", async () => {
    const host = await render(<ToastHost />);
    expect(host.innerHTML).toBe("");
  });

  it("shows each message with its counter, and its action runs once and closes the message", async () => {
    const undo = vi.fn();
    deck.toasts = [{ id: 1, text: "Gespeichert", count: 3 }, { id: 2, text: "Widget gelöscht", count: 1, action: { label: "Rückgängig", run: undo } }];
    await render(<ToastHost />);
    const stack = getByRole("status");
    expect(stack.textContent).toContain("Gespeichert ×3");
    expect(stack.textContent).toContain("Widget gelöscht");
    expect(stack.textContent).not.toContain("×1");
    await click(getByRole("button", "Rückgängig"));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(deck.dismissToast).toHaveBeenCalledWith(2);
  });
});

describe("HardwareDialog", () => {
  it("lists only CPU temperatures and says when a sensor has no value", async () => {
    deck.snapshot = {
      sensorsAt: new Date(2026, 11, 12, 8, 0, 0).getTime(),
      sensors: [
        { id: "/intelcpu/0/temperature/0", name: "CPU Package", group: "CPU", kind: "Temperature", unit: "°C", value: 51.4 },
        { id: "/amdcpu/0/temperature/1", name: "Core (Tctl)", group: "CPU", kind: "Temperature", unit: "°C", value: null },
        { id: "/gpu-nvidia/0/temperature/0", name: "GPU Core", group: "GPU", kind: "Temperature", unit: "°C", value: 60 },
        { id: "/intelcpu/0/load/0", name: "CPU Total", group: "CPU", kind: "Load", unit: "%", value: 12 },
      ],
    } as Partial<Snapshot>;
    const onClose = vi.fn();
    await render(<HardwareDialog onClose={onClose} />);
    const dialog = getByRole("dialog", "Sensorstatus");
    expect(dialog.textContent).toContain("CPU Package");
    expect(dialog.textContent).toContain("51 °C");
    expect(dialog.textContent).toContain("Core (Tctl)");
    expect(dialog.textContent).toContain("Nicht verfügbar");
    expect(dialog.textContent).not.toContain("GPU Core");
    expect(dialog.textContent).not.toContain("CPU Total");
    expect(dialog.textContent).toContain("Letzter Sensorabruf:");
  });

  it("shows the reading error openly instead of values", async () => {
    deck.snapshot = { sensors: [], sensorError: "Sensoren nicht verfügbar", cpuTemperatureIssue: "Kein Temperatursensor gefunden" } as Partial<Snapshot>;
    await render(<HardwareDialog onClose={() => undefined} />);
    const dialog = getByRole("dialog", "Sensorstatus");
    expect(getByRole("status", undefined, dialog).textContent).toBe("Sensoren nicht verfügbar");
    expect(dialog.textContent).toContain("Kein Temperatursensor gefunden");
    expect(queryByRole("status", "Letzter Sensorabruf:", dialog)).toBeNull();
  });
});
