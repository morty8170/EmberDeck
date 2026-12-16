// Component tests (happy-dom, no host) of the device centre's USB part: the connection of the chosen device ("per USB"
// for a secure session, otherwise "WLAN (unverschlüsselt)") and the switch "Programme und Shortcuts starten" (the tier
// "launch") – since ruling R44 over
// USB and Wi-Fi, with the warning that Wi-Fi is unencrypted; choosing it changes only the device entry
// (remote.device.set), never the profile. Harness as in deviceCenter.test.tsx; invented devices.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { PreviewRights } from "../preview/previewHost";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
const preview = vi.hoisted(() => ({ configs: [] as { rights?: PreviewRights }[] }));
vi.mock("../preview/previewHost", async (original) => ({
  ...(await original<object>()),
  createPreviewHost: (_deps: unknown, initial: { rights?: PreviewRights }) => {
    preview.configs.push(initial);
    return { configure: (config: { rights?: PreviewRights }) => { preview.configs.push(config); }, dispose: () => undefined };
  },
}));
const warning = "Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.";

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, nameOf, render, settle } from "../test/dom";
import { DeviceCenter } from "./DeviceCenter";
import { PairDialog } from "./PairDialog";

const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "control", scopes: ["system", "media"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const statusOf = (devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: true },
});

let status: RemoteStatus;
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
async function renderCenter(devices: RemoteDeviceInfo[]) {
  fakeDeck.reset();
  status = statusOf(devices);
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "remote.status") return status;
    if (method === "remote.device.set") { status = { ...status, devices: status.devices.map((d) => d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d) }; return status; }
    return undefined;
  });
  const shown = await render(<DeviceCenter />, { detached: true });
  await settle();
  return shown;
}
const headLine = (shown: HTMLElement) => shown.querySelector(".device-panel-head p")!.textContent;
const launch = (shown: HTMLElement) => getByRole("switch", "Programme und Shortcuts starten", shown) as HTMLInputElement;

afterEach(() => cleanup());

describe("the Android app in the device centre", () => {
  it("deviceBarShowsAppBadge: a device that runs the app gets an “App” mark and says so in its line; a browser device does not", async () => {
    const shown = await renderCenter([
      device({ id: "dev-app-0001", name: "Demo-Pixel", secure: true, lastClient: "app 1.0.0 · WebView 124" }),
      device({ id: "dev-web-0001", name: "Demo-Browser", connected: false, lastClient: null }),
    ]);
    const chip = getByRole("radio", /^Demo-Pixel/, shown);
    expect(chip.querySelector(".device-chip-app")?.textContent).toBe("App");
    expect(chip.getAttribute("aria-label")).toContain("App");
    expect(getByRole("radio", /^Demo-Browser/, shown).querySelector(".device-chip-app")).toBeNull();
    expect(headLine(shown)).toContain("per USB (App)");
    await click(getByRole("radio", /^Demo-Browser/, shown));
    expect(headLine(shown)).not.toContain("App");
  });

  it("deviceBarShowsAppBadge: over Wi-Fi the line stays honest about the unencrypted link", async () => {
    const shown = await renderCenter([device({ id: "dev-app-0001", name: "Demo-Pixel", secure: false, lastClient: "app 1.0.0 · WebView 124" })]);
    expect(headLine(shown)).toContain("WLAN (App, unverschlüsselt)");
  });
});

describe("device centre: USB", () => {
  it("names the connection: per USB for a secure session, otherwise unencrypted Wi-Fi", async () => {
    let shown = await renderCenter([device({ secure: true })]);
    expect(headLine(shown)).toBe("Handy · verbunden · per USB · Teilweise erlaubt");
    cleanup();
    shown = await renderCenter([device()]);
    expect(headLine(shown)).toBe("Handy · verbunden · WLAN (unverschlüsselt) · Teilweise erlaubt");
    cleanup();
    // Not connected: no connection to name.
    shown = await renderCenter([device({ connected: false, tier: "view" })]);
    expect(headLine(shown)).toBe("Handy · getrennt · Nur ansehen");
  });

  it("offers launch for Wi-Fi and USB alike, warns about Wi-Fi once it is on, and sets only the device entry (R44)", async () => {
    const shown = await renderCenter([device()]);
    expect(launch(shown).checked).toBe(false);
    expect(nameOf(launch(shown))).toBe("Programme und Shortcuts starten");
    // Off by default here (the device has "Bedienen"), and no warning before it is chosen; never "nur per USB".
    expect(shown.textContent).not.toContain(warning);
    expect(shown.textContent).not.toContain("nur per USB");
    const before = fakeDeck.profile;
    await click(launch(shown));
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", tier: "launch" }]);
    expect(calls("profile.save")).toEqual([]);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    expect(fakeDeck.profile).toBe(before);
    expect(launch(shown).checked).toBe(true);
    // On: the warning that Wi-Fi is unencrypted, and the preview shows the launch tiles live as the device does.
    expect(shown.textContent).toContain(warning);
    expect(preview.configs.at(-1)?.rights).toEqual({ name: "Testgerät", tier: "launch", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false });
    // Off again: back to "Bedienen", never quietly to less or more.
    await click(launch(shown));
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-phone-0001", tier: "control" });
  });

  it("warns over the cable too (the level acts over Wi-Fi as well), and the preview follows the tier", async () => {
    const shown = await renderCenter([device({ secure: true, tier: "launch" })]);
    expect(headLine(shown)).toBe("Handy · verbunden · per USB · Teilweise erlaubt");
    expect(shown.textContent).toContain(warning);
    expect(preview.configs.at(-1)?.rights?.tier).toBe("launch");
    cleanup();
    await renderCenter([device({ secure: true, tier: "control" })]);
    expect(preview.configs.at(-1)?.rights?.tier).toBe("control");
  });
});

describe("pairing over the cable", () => {
  it("starts a pairing window with only the cable ready and says how to pair on the localhost page", async () => {
    fakeDeck.reset();
    status = { ...statusOf([]), listening: false, address: null, reason: "publicProfile", category: "public" };
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "remote.status") return status;
      if (method === "remote.pair.start") {
        status = { ...status, pairing: { url: "http://localhost:47823/#pair=AAAAAAAAAAAAAAAAAAAAAA", code: "ABCD-EFGH-JKMN-PQRS",
          expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() } };
        return status;
      }
      return undefined;
    });
    await render(<PairDialog onClose={vi.fn()} onSetUp={vi.fn()} />);
    await settle();
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(document.body.textContent).toContain(
      "Per USB-Kabel (Android): am Handy http://localhost:47823 öffnen und auf der localhost-Seite mit dem kurzen Code koppeln, nicht per QR.");
    expect(document.body.textContent).not.toContain("Koppeln geht erst, wenn Handy & Tablet bereit ist.");
  });
});
