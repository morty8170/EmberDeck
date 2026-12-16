// The device centre's „Bedienung“ (lane L9a, ruling R24): under „Anzeige“ of each paired device, three choices with what
// they mean on this device's form, stored in its layout (never sent with remote.device.set) and shown by the preview at
// once (it gets the layout with the profile). Same harness as deviceCenter.test.tsx; invented devices.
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
import { setLanguage, t } from "../i18n";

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
const profileWith = (deviceLayouts?: DeviceLayout[]): Profile => { const p = defaultProfile(); if (deviceLayouts) p.deviceLayouts = deviceLayouts; return p; };

/** The host answers remote.status and applies remote.device.set (here only the layout assignment of a new layout). */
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
const display = (scope: ParentNode) => [...scope.querySelectorAll<HTMLElement>("section.device-section")].find((s) => s.querySelector("h3")?.textContent === "Anzeige")!;
const layouts = () => fakeDeck.profile.deviceLayouts ?? [];
const lastPreview = () => preview.configs[preview.configs.length - 1];

beforeEach(() => { preview.configs.length = 0; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("„Bedienung“ in the device centre", () => {
  it("offers the three choices under „Anzeige“, automatic chosen when the layout says nothing", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    const group = getByRole("radiogroup", "Bedienung", display(shown));
    expect(allByRole("radio", group).map((r) => r.querySelector("strong")?.textContent)).toEqual(
      ["Automatisch (nach Gerät)", "Direkt (für kleine Bildschirme)", "Knöpfe wie am PC"]);
    expect(allByRole("radio", group).map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    // On a phone "automatic" means the direct controls; its line says so (a tablet's says the buttons, below).
    expect(nameOf(allByRole("radio", group)[0])).toContain("Auf diesem Handy");
  });

  it("stores the choice in the device's layout, never at the host, and the preview shows it at once", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    const group = getByRole("radiogroup", "Bedienung", display(shown));
    await click(allByRole("radio", group)[2]);
    expect(layouts()[0].controlMode).toBe("buttons");
    expect(allByRole("radio", getByRole("radiogroup", "Bedienung", display(shown))).map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]);
    // A layout value: it never goes to the host as a device value.
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "remote.device.set")).toEqual([]);
    expect(previewProfile(lastPreview().profile, lastPreview().layoutId).deviceLayouts![0].controlMode).toBe("buttons");
    await click(allByRole("radio", getByRole("radiogroup", "Bedienung", display(shown)))[0]);
    expect(layouts()[0].controlMode).toBe("auto");
  });

  it("creates the layout of a device that has none with its first choice", async () => {
    const shown = await renderCenter(statusOf([device()]), profileWith());
    await click(allByRole("radio", getByRole("radiogroup", "Bedienung", display(shown)))[1]);
    expect(layouts()).toHaveLength(1);
    expect(layouts()[0]).toMatchObject({ form: "phone", controlMode: "direct" });
    // Only the new layout's assignment goes to the host, not the choice.
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "remote.device.set").map(([, a]) => a)).toEqual([{ id: "dev-phone-0001", layoutId: layouts()[0].id }]);
  });

  it("says what automatic means on a tablet", async () => {
    const tablet = device({ id: "dev-tablet-0001", name: "Demo-Tablet", form: "tablet", viewport: { w: 800, h: 1280, dpr: 2 }, layoutId: "dl-tab" });
    const shown = await renderCenter(statusOf([tablet]), profileWith([layout({ id: "dl-tab", name: "Tablet", form: "tablet", controlMode: "direct" })]));
    const radios = allByRole("radio", getByRole("radiogroup", "Bedienung", display(shown)));
    expect(nameOf(radios[0])).toContain("Auf diesem Tablet");
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
  });

  it("is called Controls in English, while the panel's widget-settings section of the same German word stays Interaction", async () => {
    setLanguage("en");
    try {
      const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
      const section = [...shown.querySelectorAll<HTMLElement>("section.device-section")].find((s) => s.querySelector("h3")?.textContent === "Display")!;
      expect(getByRole("radiogroup", "Controls", section)).toBeTruthy();
      expect(t("Bedienung")).toBe("Interaction");
    } finally { setLanguage("de"); }
  });
});
