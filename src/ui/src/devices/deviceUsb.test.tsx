// Component tests (happy-dom, no host) of the device centre's USB part: the connection of the chosen device ("per USB"
// for a secure session, otherwise "WLAN (unverschlüsselt)") and the tier "Programme starten (nur per USB)", offered
// over Wi-Fi too with its note; choosing it changes only the device entry (remote.device.set), never the profile.
// Harness as in deviceCenter.test.tsx; invented devices.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
const preview = vi.hoisted(() => ({ configs: [] as { launch?: boolean }[] }));
vi.mock("../preview/previewHost", async (original) => ({
  ...(await original<object>()),
  createPreviewHost: (_deps: unknown, initial: { launch?: boolean }) => {
    preview.configs.push(initial);
    return { configure: (config: { launch?: boolean }) => { preview.configs.push(config); }, dispose: () => undefined };
  },
}));

import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, render, settle } from "../test/dom";
import { DeviceCenter } from "./DeviceCenter";
import { PairDialog } from "./PairDialog";

const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "control", scopes: ["system", "media"], haScripts: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const statusOf = (devices: RemoteDeviceInfo[]): RemoteStatus => ({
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
const tiers = (shown: HTMLElement) => getByRole("radiogroup", "Was das Gerät darf", shown);

afterEach(() => cleanup());

describe("device centre: USB", () => {
  it("names the connection: per USB for a secure session, otherwise unencrypted Wi-Fi", async () => {
    let shown = await renderCenter([device({ secure: true })]);
    expect(headLine(shown)).toBe("Handy · verbunden · per USB · Bedienen");
    cleanup();
    shown = await renderCenter([device()]);
    expect(headLine(shown)).toBe("Handy · verbunden · WLAN (unverschlüsselt) · Bedienen");
    cleanup();
    // Not connected: no connection to name.
    shown = await renderCenter([device({ connected: false })]);
    expect(headLine(shown)).toBe("Handy · getrennt · Bedienen");
  });

  it("offers launch over Wi-Fi too, with what it allows, and sets only the device entry", async () => {
    const shown = await renderCenter([device()]);
    expect(allByRole("radio", tiers(shown)).map(nameOf)).toEqual([
      "Nur ansehenZeigt das Dashboard und bedient nichts.",
      "BedienenMusik, Lautstärke und Smart Home lassen sich auch vom Gerät aus bedienen.",
      "Programme starten (nur per USB)Startet nur gespeicherte Kacheln, die der PC ohne Rückfrage startet; nicht bei gesperrtem PC. Am PC erscheint eine Mitteilung.",
    ]);
    // Off by default here (the device has "Bedienen"), and no note before it is chosen.
    expect(shown.textContent).not.toContain("Wirkt nur, wenn das Gerät per USB verbunden ist.");
    const before = fakeDeck.profile;
    await click(getByRole("radio", /^Programme starten \(nur per USB\)/, shown));
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", tier: "launch" }]);
    expect(calls("profile.save")).toEqual([]);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    expect(fakeDeck.profile).toBe(before);
    // Over Wi-Fi it stays selectable and says where it acts.
    expect(getByRole("radio", /^Programme starten/, shown).getAttribute("aria-checked")).toBe("true");
    // Over Wi-Fi the device entry never gets a secure session: the cable pairs as an entry of its own.
    expect(shown.querySelector('[role="note"]')?.textContent).toBe(
      "Wirkt nur, wenn das Gerät per USB verbunden ist. Per USB koppelt sich das Gerät als eigenes Gerät; dort freigeben.");
    // The preview shows the device as it is now: over Wi-Fi its launch tiles stay "Auf dem PC verfügbar".
    expect(preview.configs.at(-1)?.launch).toBe(false);
  });

  it("needs no note over the cable, and the preview shows the launch tiles live", async () => {
    const shown = await renderCenter([device({ secure: true, tier: "launch" })]);
    expect(headLine(shown)).toBe("Handy · verbunden · per USB · Programme starten");
    expect(shown.textContent).not.toContain("Wirkt nur, wenn das Gerät per USB verbunden ist.");
    expect(preview.configs.at(-1)?.launch).toBe(true);
    cleanup();
    await renderCenter([device({ secure: true, tier: "control" })]);
    expect(preview.configs.at(-1)?.launch).toBe(false);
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
