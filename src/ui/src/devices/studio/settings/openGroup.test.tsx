// Component tests (happy-dom, no host) of the group that stands open in a device's settings (openGroup.ts), in the window
// "Handy & Tablet" itself: "Aussehen" opens by itself only where nothing has to scroll for it; whoever opens or closes a
// group has chosen for every device and until EmberDeck is closed; a way that leads to a group comes before all that.
// happy-dom has no layout, so the panel gets its height here. Invented devices.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../../../commands";

vi.mock("../../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../../../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("../../../preview/PreviewFrame", () => ({ PreviewFrame: () => <div /> }));
vi.mock("../Still", async (original) => ({ ...(await original<object>()), StillWidget: () => null, StillPage: () => null }));

import { allByRole, cleanup, click, focus, getByRole, nameOf, render, settle } from "../../../test/dom";
import { fakeDeck } from "../../../test/fakeDeck";
import { openStudioAt, wishStudioAt } from "../openAt";
import { PhoneStudio } from "../Studio";

const phone: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Testhandy", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
const tablet: RemoteDeviceInfo = { ...phone, id: "dev-tablet-0001", name: "Testtablet", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, lastSeen: "2026-12-01T10:00:00Z" };
const status: RemoteStatus = { appAutoUpdate: true, usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices: [phone, tablet], interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } };

/** The panel's height. What stands in it: the five rows need 370, an open group 300 more. */
let height = 0;
const measure = (prop: "clientHeight" | "scrollHeight", of: (panel: HTMLElement) => number) =>
  vi.spyOn(HTMLElement.prototype, prop, "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("device-settings") ? of(this) : 0; });
const seen = vi.fn<(tour: string | undefined) => void>();

async function open(high: number) {
  height = high;
  await render(<PhoneStudio />);
  await settle();
}
const settings = () => click(getByRole("radio", "Einstellungen"));
/** Closes the window; what a person chose in it stays. */
const close = () => render(<p />);
const resize = async (high: number) => {
  height = high;
  await act(async () => { window.dispatchEvent(new Event("resize")); vi.advanceTimersByTime(200); });
};
const rows = () => allByRole("button").filter((button) => button.closest("h3"));
const row = (name: string) => rows().find((button) => button.querySelector("strong")!.textContent === name)!;
const opened = () => rows().filter((button) => button.getAttribute("aria-expanded") === "true").map((button) => button.querySelector("strong")!.textContent);

beforeEach(() => {
  fakeDeck.reset();
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "remote.status" ? status : undefined);
  measure("clientHeight", () => height);
  measure("scrollHeight", (panel) => 370 + 300 * panel.querySelectorAll(".device-settings-body").length);
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { seen(this.dataset.tour); };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  seen.mockClear();
  delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

describe("the group that is open", () => {
  it("is \"Aussehen\" by itself where all of it has room, and none where it would have to scroll", async () => {
    await open(670);
    await settings();
    expect(rows()).toHaveLength(5);
    expect(opened()).toEqual(["Aussehen"]);
    // It simply stands there: nothing scrolls, and only what a press opens fades in.
    expect(seen).not.toHaveBeenCalled();
    expect(document.querySelector("[data-pressed]")).toBeNull();
    await close();
    await open(669);
    await settings();
    expect(rows()).toHaveLength(5);
    expect(opened()).toEqual([]);
    await click(row("Standby"));
    expect(document.querySelectorAll("[data-pressed]")).toHaveLength(1);
  });

  it("follows the window's size until someone uses it", async () => {
    vi.useFakeTimers();
    await open(700);
    await settings();
    await resize(600);
    expect(opened()).toEqual([]);
    await resize(700);
    expect(opened()).toEqual(["Aussehen"]);
    await focus(getByRole("button", "Textgröße erhöhen"));
    await resize(600);
    expect(opened()).toEqual(["Aussehen"]);
  });

  it("stays as the person left it: in the other half, on every device and when the window opens again", async () => {
    await open(700);
    await settings();
    await click(row("Aussehen"));
    expect(opened()).toEqual([]);
    await click(getByRole("radio", "Gestalten"));
    await settings();
    expect(opened()).toEqual([]);
    const device = () => nameOf(document.querySelector(".device-settings h2")!);
    expect(device()).toBe("Testhandy");
    await click(document.querySelector('.st-device[aria-pressed="false"]')!);
    expect([device(), opened()]).toEqual(["Testtablet", []]);
    await click(row("Rechte"));
    await close();
    // Also in a low window, where it comes into view.
    seen.mockClear();
    await open(300);
    await settings();
    expect(opened()).toEqual(["Rechte"]);
    expect(seen).toHaveBeenLastCalledWith("device-rights");
  });

  it("is the one a way from elsewhere leads to, whatever was open before", async () => {
    await open(700);
    await settings();
    await act(async () => { openStudioAt({ half: "settings", group: "standby" }); });
    expect(opened()).toEqual(["Standby"]);
    await click(row("Standby"));
    await close();
    openStudioAt({ half: "settings", group: "device", deviceId: tablet.id });
    await open(300);
    expect(opened()).toEqual(["Gerät"]);
    expect(seen).toHaveBeenLastCalledWith("device-manage");
    // The half alone: the group stays.
    await act(async () => { wishStudioAt({ half: "settings" }); });
    expect(opened()).toEqual(["Gerät"]);
  });
});
