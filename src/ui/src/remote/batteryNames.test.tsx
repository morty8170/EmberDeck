// The batteries card on a phone or tablet and in the device centre's preview (ruling R46, extended at the integration):
// the names of battery devices (often Bluetooth names a person gave them) stay on the PC; the host sends an empty name
// (RemoteProjectionTests) and the preview cuts the same (previewSnapshot). The card then names each device by its kind in
// the page's language; on the PC it keeps the names. Invented devices.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { setLanguage } from "../i18n";
import { previewSnapshot } from "../preview/previewHost";
import { normalizeSnapshot } from "../snapshotStore";
import { BatteriesWidget } from "../SystemWidgets";
import { cleanup, render } from "../test/dom";
import type { Snapshot, Widget } from "../types";

const panel = () => normalizeSnapshot({ batteries: {
  devices: [
    { id: "bt-1", name: "Kopfhörer von Max Muster", type: "headset", connection: "bluetooth", level: 80, charging: false, connected: true, source: "Bluetooth" },
    { id: "lg-2", name: "MX Testmaus", type: "mouse", connection: "receiver", level: 15, charging: false, connected: true, source: "Logitech HID++" },
  ],
  unsupported: [], at: 1,
} } as unknown as Partial<Snapshot>);

async function rows(snapshot: Partial<Snapshot>) {
  fakeDeck.reset({ snapshot: normalizeSnapshot(snapshot) });
  const widget: Widget = { id: "w-bat", kind: "batteries", x: 0, y: 0, w: 4, h: 3, config: {} };
  const host = await render(<BatteriesWidget widget={widget} />);
  return [...host.querySelectorAll(".battery-row")].map((row) => ({
    label: row.getAttribute("aria-label"), title: row.querySelector("strong")?.textContent, detail: row.querySelector("small")?.textContent,
  }));
}

afterEach(() => { cleanup(); setLanguage("de"); });

describe("battery device names on a device", () => {
  it("the preview shows the kind instead of the name, as the device gets it", async () => {
    const shown = await rows(previewSnapshot(panel(), ["system"]));
    expect(shown).toEqual([
      { label: "Headset: 80\u202f%", title: "Headset", detail: "Bluetooth" },
      { label: "Maus: 15\u202f%", title: "Maus", detail: "Funkempfänger" },
    ]);
    expect(document.body.textContent).not.toContain("Muster");
    expect(document.body.textContent).not.toContain("Testmaus");
  });

  it("names the kind in English on an English page", async () => {
    setLanguage("en");
    const shown = await rows(previewSnapshot(panel(), ["system"]));
    expect(shown.map((row) => row.title)).toEqual(["Headset", "Mouse"]);
  });

  it("keeps the names on the PC", async () => {
    const shown = await rows(panel());
    expect(shown.map((row) => row.title)).toEqual(["Kopfhörer von Max Muster", "MX Testmaus"]);
    expect(shown[1].detail).toBe("Maus · Funkempfänger");
  });
});
