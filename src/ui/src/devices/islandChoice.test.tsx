// The device centre's „Audio-Insel“ per device (lane L10, integration item 18): under „Anzeige“ right after „Bedienung“,
// three choices ("Wie am PC" says what the PC's setting is now), stored in the device's layout (never sent with
// remote.device.set) and shown by the preview at once (it gets the layout with the profile). Same harness as
// controlModeChoice.test.tsx; invented devices.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { PreviewConfig } from "../preview/previewHost";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
const preview = vi.hoisted(() => ({ configs: [] as PreviewConfig[] }));
vi.mock("../preview/previewHost", async (original) => ({
  ...(await original<object>()),
  createPreviewHost: (_deps: unknown, initial: PreviewConfig) => {
    preview.configs.push(initial);
    return { configure: (config: PreviewConfig) => { preview.configs.push(config); }, dispose: () => undefined };
  },
}));

import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, render, settle } from "../test/dom";
import { defaultProfile } from "../profile";
import { previewProfile } from "../preview/previewHost";
import type { DeviceLayout, Profile } from "../types";
import { DeviceCenter } from "./DeviceCenter";
import { setLanguage } from "../i18n";

const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Demo-Pixel", form: "phone", tier: "control", scopes: ["system", "media"], haScripts: false, pcActions: false,
  layoutId: null, viewport: { w: 412, h: 915, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-16T10:00:00Z", ...over,
});
const statusOf = (devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
});
const layout = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-phone", name: "Handy", form: "phone", mode: "auto", hidden: [], ...over });
const profileWith = (deviceLayouts?: DeviceLayout[], audioIsland?: boolean): Profile => {
  const p = defaultProfile();
  if (deviceLayouts) p.deviceLayouts = deviceLayouts;
  if (audioIsland !== undefined) p.settings.audioIsland = audioIsland;
  return p;
};

async function renderCenter(initial: RemoteStatus, profile: Profile) {
  let status = initial;
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Partial<RemoteDeviceInfo>;
    if (method === "remote.device.set") status = { ...status, devices: status.devices.map((d) => (d.id === a.id ? { ...d, ...a } : d)) };
    return method === "remote.status" || method === "remote.device.set" ? status : undefined;
  });
  const shown = await render(<DeviceCenter />, { detached: true });
  await settle();
  return shown;
}
const section = (scope: ParentNode, title: string) => [...scope.querySelectorAll<HTMLElement>("section.device-section")].find((s) => s.querySelector("h3")?.textContent === title)!;
const display = (scope: ParentNode) => section(scope, "Anzeige");
const island = (scope: ParentNode) => getByRole("radiogroup", "Audio-Insel", display(scope));
const checked = (scope: ParentNode) => allByRole("radio", island(scope)).map((r) => r.getAttribute("aria-checked"));
const layouts = () => fakeDeck.profile.deviceLayouts ?? [];
const lastPreview = () => preview.configs[preview.configs.length - 1];

beforeEach(() => { preview.configs.length = 0; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("„Audio-Insel“ in the device centre", () => {
  it("offers three choices under „Anzeige“ right after „Bedienung“, „Wie am PC“ chosen when the layout says nothing", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    const groups = allByRole("radiogroup", display(shown)).map((g) => g.getAttribute("aria-label"));
    expect(groups.indexOf("Audio-Insel")).toBe(groups.indexOf("Bedienung") + 1);
    expect(allByRole("radio", island(shown)).map((r) => r.querySelector("strong")?.textContent)).toEqual(["Wie am PC", "An", "Aus"]);
    expect(checked(shown)).toEqual(["true", "false", "false"]);
    // "Wie am PC" says what the PC's own setting is now (on by default).
    expect(nameOf(allByRole("radio", island(shown))[0])).toContain("gerade an");
  });

  it("says when the PC's setting is off", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout({ island: "off" })], false));
    expect(nameOf(allByRole("radio", island(shown))[0])).toContain("gerade aus");
    expect(checked(shown)).toEqual(["false", "false", "true"]);
  });

  it("stores the choice in the device's layout, never at the host, and the preview shows it at once", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    await click(allByRole("radio", island(shown))[2]);
    expect(layouts()[0].island).toBe("off");
    expect(checked(shown)).toEqual(["false", "false", "true"]);
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "remote.device.set")).toEqual([]);
    expect(previewProfile(lastPreview().profile, lastPreview().layoutId).deviceLayouts![0].island).toBe("off");
    await click(allByRole("radio", island(shown))[1]);
    expect(layouts()[0].island).toBe("on");
    await click(allByRole("radio", island(shown))[0]);
    expect(layouts()[0].island).toBe("auto");
  });

  it("creates the layout of a device that has none with its first choice", async () => {
    const shown = await renderCenter(statusOf([device()]), profileWith());
    await click(allByRole("radio", island(shown))[2]);
    expect(layouts()).toHaveLength(1);
    expect(layouts()[0]).toMatchObject({ form: "phone", island: "off" });
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "remote.device.set").map(([, a]) => a)).toEqual([{ id: "dev-phone-0001", layoutId: layouts()[0].id }]);
  });

  it("speaks English", async () => {
    setLanguage("en");
    try {
      const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
      const group = getByRole("radiogroup", "Audio island", section(shown, "Display"));
      const radios = allByRole("radio", group);
      expect(radios.map((r) => r.querySelector("strong")?.textContent)).toEqual(["Same as the PC", "On", "Off"]);
      expect(nameOf(radios[0])).toContain("currently on");
    } finally { setLanguage("de"); }
  });
});
