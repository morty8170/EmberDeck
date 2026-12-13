// Component tests (happy-dom, no host) of the device centre and the pairing dialog: the device bar, the live preview's
// size, rotation and identify, hiding widgets per device (the list and the tap in the preview), shared layouts and the
// pairing countdown (where the centre shows in the window: deviceCenterApp.test.tsx). The host is the fake deck's `run`
// answering with invented statuses; the "remote" event is delivered by hand. happy-dom loads no frame pages: the centre
// renders outside the document (the frames would otherwise be loaded), and the preview's host is replaced to record
// what it gets.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { PreviewConfig } from "../preview/previewHost";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remoteEvents = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remoteEvents.listeners.add(listener); return () => { remoteEvents.listeners.delete(listener); }; },
}));
const preview = vi.hoisted(() => ({ configs: [] as PreviewConfig[] }));
vi.mock("../preview/previewHost", async (original) => ({
  ...(await original<object>()),
  createPreviewHost: (_deps: unknown, initial: PreviewConfig) => {
    preview.configs.push(initial);
    return { configure: (config: PreviewConfig) => { preview.configs.push(config); }, dispose: () => undefined };
  },
}));
const pick = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("./previewPick", async (original) => ({ ...(await original<object>()), widgetAtPoint: () => pick.id }));

import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { defaultProfile, newWidget } from "../profile";
import { previewProfile } from "../preview/previewHost";
import type { DeviceLayout, Profile } from "../types";
import { DeviceCenter } from "./DeviceCenter";
import { PairDialog } from "./PairDialog";
import { openPairingEvent } from "./openDeviceCenter";

const defaultScopes: RemoteDeviceInfo["scopes"] = ["system", "media", "weather", "games", "homeAssistant", "agents"];
const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: defaultScopes, haScripts: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const tablet = (over: Partial<RemoteDeviceInfo> = {}) => device({ id: "dev-tablet-0001", name: "Küchentablet", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, connected: false, ...over });
const statusOf = (devices: RemoteDeviceInfo[], over: Partial<RemoteStatus> = {}): RemoteStatus => ({
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null, ...over,
});
const layout = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-phone", name: "Handy", form: "phone", mode: "auto", hidden: [], ...over });

/** A profile with two Start widgets ("Uhr & Datum", "Wetter") and the given device layouts. */
function profileWith(deviceLayouts?: DeviceLayout[]): Profile {
  const profile = defaultProfile();
  const clock = { ...newWidget("clock"), id: "w-clock" };
  const weather = { ...newWidget("weather", 4, 0), id: "w-weather" };
  profile.layouts.standard = [{ id: "page-start", name: "Start", widgets: [clock, weather] }];
  if (deviceLayouts) profile.deviceLayouts = deviceLayouts;
  return profile;
}

/** The host: answers remote.status with `status`, applies remote.device.set to it (as the host does) and records calls. */
let status: RemoteStatus;
function host(initial: RemoteStatus) {
  status = initial;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "remote.status") return status;
    if (method === "remote.device.set") {
      status = { ...status, devices: status.devices.map((d) => d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d) };
      return status;
    }
    if (method === "remote.device.identify") return true;
    return undefined;
  });
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const emitStatus = async (next: RemoteStatus) => {
  status = next;
  await act(async () => { for (const listener of [...remoteEvents.listeners]) listener(next); });
  await settle();
};
const frameOf = (scope: ParentNode) => scope.querySelector("iframe")!;
const frameSize = (scope: ParentNode) => `${frameOf(scope).style.width} × ${frameOf(scope).style.height}`;
const lastPreview = () => preview.configs[preview.configs.length - 1];

async function renderCenter(initial: RemoteStatus, profile = profileWith()) {
  fakeDeck.reset({ profile });
  host(initial);
  const shown = await render(<DeviceCenter />, { detached: true });
  await settle();
  return shown;
}

beforeEach(() => { preview.configs.length = 0; remoteEvents.listeners.clear(); pick.id = null; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("device center", () => {
  it("bar lists devices and preview-only sizes", async () => {
    const shown = await renderCenter(statusOf([device(), tablet()]));
    const devices = getByRole("radiogroup", "Geräte", shown);
    expect(allByRole("radio", devices).map(nameOf)).toEqual(["Testgerät, Handy, verbunden, Automatisch", "Küchentablet, Tablet, getrennt, Automatisch"]);
    // The connected device is chosen first; its settings are beside the preview.
    expect(getByRole("radio", /^Testgerät/, shown).getAttribute("aria-checked")).toBe("true");
    expect(getByRole("heading", "Testgerät", shown)).toBeTruthy();
    const sizes = getByRole("radiogroup", "Vorschau ohne Gerät", shown);
    expect(allByRole("radio", sizes).map((radio) => nameOf(radio).replace(/\d+ × \d+$/, ""))).toEqual(
      ["iPhone", "Großes iPhone", "Android", "Kleines Android", "iPad", "Großes iPad", "Android-Tablet"]);
    // A typical size without a device: its real viewport, the Start dashboard automatically, the default data areas.
    await click(getByRole("radio", "iPad820 × 1180", sizes));
    expect(frameSize(shown)).toBe("820px × 1180px");
    expect(getByRole("heading", "Vorschau ohne Gerät", shown)).toBeTruthy();
    expect(lastPreview().layoutId).toBeNull();
    expect(lastPreview().scopes).toEqual(defaultScopes);
    // "Gerät koppeln" opens the pairing through its window event (App listens to it).
    const asked = vi.fn();
    window.addEventListener(openPairingEvent, asked);
    await click(getByRole("button", "Gerät koppeln", shown));
    window.removeEventListener(openPairingEvent, asked);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("size from device uses reported viewport", async () => {
    const shown = await renderCenter(statusOf([device(), tablet({ viewport: null })]));
    expect(frameSize(shown)).toBe("393px × 852px");
    expect(getByRole("button", "Größe: wie Gerät", shown)).toBeTruthy();
    // Another size for the same device, then back to the reported one.
    await click(getByRole("button", "Größe: wie Gerät", shown));
    await click(getByRole("radio", "Großes iPhone430 × 932", getByRole("radiogroup", "Größe", shown)));
    expect(frameSize(shown)).toBe("430px × 932px");
    await click(getByRole("button", "Größe: Großes iPhone", shown));
    await click(getByRole("radio", "wie Gerät393 × 852", getByRole("radiogroup", "Größe", shown)));
    expect(frameSize(shown)).toBe("393px × 852px");
    // A device that reported no size starts with a typical one of its form and offers no "wie Gerät".
    await click(getByRole("radio", /^Küchentablet/, shown));
    expect(frameSize(shown)).toBe("820px × 1180px");
    await click(getByRole("button", "Größe: iPad", shown));
    expect(queryByRole("radio", /^wie Gerät/, shown)).toBeNull();
  });

  it("rotate swaps frame size", async () => {
    const shown = await renderCenter(statusOf([device()]));
    expect(frameSize(shown)).toBe("393px × 852px");
    await click(getByRole("button", "Drehen", shown));
    expect(frameSize(shown)).toBe("852px × 393px");
    await click(getByRole("button", "Drehen", shown));
    expect(frameSize(shown)).toBe("393px × 852px");
  });

  it("identify calls remote.device.identify", async () => {
    const shown = await renderCenter(statusOf([device(), tablet()]));
    await click(getByRole("button", "Identifizieren", shown));
    expect(calls("remote.device.identify")).toEqual([{ id: "dev-phone-0001" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("„Testgerät“ zeigt jetzt 5 Sekunden lang seinen Namen.");
    // A device that is not connected cannot show its name.
    await click(getByRole("radio", /^Küchentablet/, shown));
    expect((getByRole("button", "Identifizieren", shown) as HTMLButtonElement).disabled).toBe(true);
  });

  it("hide toggle updates hidden list and preview", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    expect(lastPreview().layoutId).toBe("dl-phone");
    expect(shown.querySelector("summary")!.textContent).toBe("Ausgeblendet: keine Widgets");
    const weather = getByRole("switch", "Wetter", shown) as HTMLInputElement;
    expect(weather.checked).toBe(true);
    await click(weather);
    // The layout in the profile (the host sends it to the connected device), the list and the preview follow at once.
    expect(fakeDeck.profile.deviceLayouts![0].hidden).toEqual(["w-weather"]);
    expect(calls("remote.device.set")).toEqual([]);
    expect((getByRole("switch", "Wetter", shown) as HTMLInputElement).checked).toBe(false);
    expect(shown.querySelector("summary")!.textContent).toBe("Ausgeblendet: 1 Widget");
    const shownInPreview = previewProfile(lastPreview().profile, lastPreview().layoutId);
    expect(shownInPreview.deviceLayouts![0].hidden).toEqual(["w-weather"]);
    // And back.
    await click(getByRole("switch", "Wetter", shown));
    expect(fakeDeck.profile.deviceLayouts![0].hidden).toEqual([]);
    expect(previewProfile(lastPreview().profile, lastPreview().layoutId).deviceLayouts![0].hidden).toEqual([]);
  });

  it("a tap on a widget in the preview offers to hide it on this device", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    const layer = shown.querySelector<HTMLElement>(".device-preview-pick")!;
    // Nothing under the tap: no menu.
    await click(layer);
    expect(queryByRole("group", "Wetter", shown)).toBeNull();
    pick.id = "w-weather";
    await click(layer);
    const menu = getByRole("group", "Wetter", shown);
    await click(getByRole("button", "Auf diesem Gerät ausblenden", menu));
    expect(fakeDeck.profile.deviceLayouts![0].hidden).toEqual(["w-weather"]);
    expect(queryByRole("group", "Wetter", shown)).toBeNull();
    // The message offers to take it back.
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("„Wetter“ ist auf „Testgerät“ ausgeblendet.");
    act(() => action!.run());
    expect(fakeDeck.profile.deviceLayouts![0].hidden).toEqual([]);
  });

  it("the first change of a device without a layout creates its layout and assigns it", async () => {
    const shown = await renderCenter(statusOf([device()]));
    expect(lastPreview().layoutId).toBeNull();
    await click(getByRole("switch", "Wetter", shown));
    const [created] = fakeDeck.profile.deviceLayouts!;
    expect(created).toMatchObject({ name: "Testgerät", form: "phone", mode: "auto", hidden: ["w-weather"] });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: created.id }]);
    await settle();
    expect(lastPreview().layoutId).toBe(created.id);
    // Device values go to the host, not into the profile.
    await click(getByRole("radio", /^Bedienen/, shown));
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-phone-0001", tier: "control" });
  });

  it("shared layout shows chip and offers own layout", async () => {
    const shared = layout({ id: "dl-shared", name: "Gemeinsam", hidden: ["w-clock"] });
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-shared" }), device({ id: "dev-phone-0002", name: "Zweites Handy", layoutId: "dl-shared" })]),
      profileWith([shared]));
    expect(shown.querySelector(".device-shared-chip")!.textContent).toBe("gilt für 2 Geräte");
    await click(getByRole("button", "Eigenes Layout für dieses Gerät", shown));
    const own = fakeDeck.profile.deviceLayouts!.find((l) => l.id !== "dl-shared")!;
    // A copy of the shared layout, used by this device only; the other device keeps the shared one.
    expect(own).toMatchObject({ name: "Testgerät", form: "phone", mode: "auto", hidden: ["w-clock"] });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: own.id }]);
    await settle();
    expect(shown.querySelector(".device-shared-chip")).toBeNull();
    expect(status.devices.find((d) => d.id === "dev-phone-0002")!.layoutId).toBe("dl-shared");
  });
});

describe("pairing dialog", () => {
  it("pair dialog counts down and shows detected form", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
    fakeDeck.reset({ profile: profileWith() });
    host(statusOf([device()]));
    const pairing = { url: "http://192.0.2.20:47823/#pair=TESTSECRET", code: "ABCD-EFGH-JKMN-PQRS", expires: "2026-12-13T12:02:00Z", manualExpires: "2026-12-13T12:10:00Z" };
    const run = fakeDeck.actions.run.getMockImplementation()!;
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "remote.pair.start") { status = { ...status, pairing }; return status; }
      return run(method, args);
    });
    const onSetUp = vi.fn();
    await render(<PairDialog onClose={() => undefined} onSetUp={onSetUp} />);
    await settle();
    expect(calls("remote.pair.start")).toHaveLength(1);
    const bar = getByRole("progressbar", "QR-Code gültig");
    expect(bar.getAttribute("aria-valuenow")).toBe("120");
    expect(document.body.textContent).toContain("Noch 120 s gültig");
    expect(document.body.textContent).toContain("ABCD-EFGH-JKMN-PQRS");
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(getByRole("progressbar", "QR-Code gültig").getAttribute("aria-valuenow")).toBe("119");
    expect(document.body.textContent).toContain("Noch 119 s gültig");
    // The host confirmed a new device: the dialog names it and the form it found.
    await emitStatus({ ...status, pairing: null, devices: [device(), tablet({ id: "dev-tablet-0002", name: "Neues Tablet", connected: true })] });
    expect(document.body.textContent).toContain("„Neues Tablet“ ist gekoppelt.");
    expect(document.body.textContent).toContain("Erkannt: Tablet");
    await click(getByRole("button", "Einrichten"));
    expect(onSetUp).toHaveBeenCalledWith("dev-tablet-0002");
  });

  it("closing before a device paired ends the pairing window; an expired QR code offers a new one", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
    fakeDeck.reset({ profile: profileWith() });
    host(statusOf([]));
    const run = fakeDeck.actions.run.getMockImplementation()!;
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "remote.pair.start") {
        const now = Date.now();
        status = { ...status, pairing: { url: "http://192.0.2.20:47823/#pair=TESTSECRET", code: "ABCD-EFGH-JKMN-PQRS",
          expires: new Date(now + 120_000).toISOString(), manualExpires: new Date(now + 600_000).toISOString() } };
        return status;
      }
      return run(method, args);
    });
    const onClose = vi.fn();
    await render(<PairDialog onClose={onClose} onSetUp={() => undefined} />);
    await settle();
    await act(async () => { vi.advanceTimersByTime(121_000); });
    expect(document.body.textContent).toContain("Der QR-Code ist abgelaufen.");
    await click(getByRole("button", "Neuen Code zeigen"));
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(getByRole("progressbar", "QR-Code gültig").getAttribute("aria-valuenow")).toBe("120");
    await click(getByRole("button", "Schließen"));
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says why pairing cannot start while the server does not listen", async () => {
    fakeDeck.reset({ profile: profileWith() });
    host(statusOf([], { listening: false, reason: "noFirewallRule" }));
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    expect(calls("remote.pair.start")).toEqual([]);
    expect(getByRole("button", "Handy & Tablet öffnen")).toBeTruthy();
  });
});

describe("preview pick", () => {
  it("finds the widget under a point of the scaled frame", async () => {
    const { widgetAtPoint } = await vi.importActual<typeof import("./previewPick")>("./previewPick");
    const item = (id: string, left: number, top: number, width: number, height: number) => ({
      getAttribute: () => id, getBoundingClientRect: () => ({ left, top, right: left + width, bottom: top + height }),
    });
    const page = { querySelectorAll: () => [item("w-clock", 0, 0, 195, 200), item("w-weather", 195, 0, 195, 200)] };
    // A 390 px wide page drawn at half size, 100 px from the left of the panel.
    const frame = { contentDocument: page, offsetWidth: 390, getBoundingClientRect: () => ({ left: 100, top: 50, width: 195 }) } as unknown as HTMLIFrameElement;
    expect(widgetAtPoint(frame, 150, 100)).toBe("w-clock");
    expect(widgetAtPoint(frame, 250, 100)).toBe("w-weather");
    expect(widgetAtPoint(frame, 250, 300)).toBeNull();
    expect(widgetAtPoint({ contentDocument: null } as unknown as HTMLIFrameElement, 0, 0)).toBeNull();
  });
});
