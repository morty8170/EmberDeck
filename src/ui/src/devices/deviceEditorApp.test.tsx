// Component test (happy-dom, no host) of the two layout editors in one window (task 19b, fix round 1): the panel's and
// the device centre's never run at the same time, because they share the one undo history (DeckActions.setEditing).
// With the usage "Beides" the panel's editor is open and "Geräte & Layouts öffnen" comes from the notification area:
// the panel's editor ends, the device centre's then starts, and Ctrl+Z undoes exactly one step of it. The preview
// frame is a stand-in (the dialog renders into the document, where happy-dom would try to load the page).
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("../preview/PreviewFrame", () => ({
  PreviewFrame: ({ editable }: { editable?: boolean }) => { useEffect(() => undefined, []); return <div className="preview-stand-in" data-editable={editable ? "" : undefined} />; },
}));
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "../App";
import { defaultProfile, newWidget } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { openDeviceCenter, openDeviceEditor, openPairingEvent } from "./openDeviceCenter";
import type { DeviceLayout } from "../types";

const device: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: "dl-custom",
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
const statusOf = (usage: RemoteStatus["usage"], devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true, usage, enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null,
  firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } });
const status = statusOf("both", [device]);
const customLayout = (): DeviceLayout => ({ id: "dl-custom", name: "Eigene Seiten", form: "phone", mode: "custom", hidden: [], seenPanelWidgets: [],
  pages: [{ id: "own-1", name: "Eigene", widgets: [{ ...newWidget("clock"), id: "own-clock" }] }] });

/** The app with a host that answers `remote.status` (and takes a device's layout assignment like the real one). */
async function renderApp(host: RemoteStatus = status, layouts: DeviceLayout[] = [customLayout()]) {
  let current = host;
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" };
  profile.settings.autoMode = false;
  profile.deviceLayouts = layouts;
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    if (method === "remote.status") return current;
    if (method === "remote.device.set") {
      const a = (args ?? {}) as Record<string, unknown>;
      current = { ...current, devices: current.devices.map((d) => d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d) };
      return current;
    }
    return undefined;
  });
  const shown = await render(<App />);
  await settle();
  return shown;
}
const own = () => fakeDeck.profile.deviceLayouts![0].pages!;
const choiceNames = (dialog: Element) => allByRole("button", dialog).map(nameOf);

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe("the panel's and the device centre's layout editors", () => {
  it("opening the device centre from the notification area ends the panel's editor; Ctrl+Z then undoes one step", async () => {
    const shown = await renderApp();
    // The panel's layout editor (settings → "Layout anpassen").
    await click(getByRole("button", "Einstellungen", shown));
    // With "Beides" it asks first; the PC screen is the panel's editor.
    await click(getByRole("button", "Layout anpassen …"));
    await click(getByRole("button", "PC-Bildschirm", getByRole("dialog", "Was möchtest du anpassen?")));
    await settle();
    expect(getByRole("button", "Fertig", shown.querySelector(".deck-dock")!)).toBeTruthy();
    expect(fakeDeck.recorder).toBe("panel");
    // "Geräte & Layouts öffnen" (notification area, settings): the dialog opens, the panel's editor is over.
    await act(async () => { openDeviceCenter(); });
    await vi.waitFor(() => expect(queryByRole("dialog", "Geräte & Layouts")).not.toBeNull());
    await settle();
    expect(queryByRole("button", "Fertig", shown.querySelector(".deck-dock")!)).toBeNull();
    expect(fakeDeck.recorder).toBeNull();
    // The device centre's editor starts and records alone.
    const center = getByRole("dialog", "Geräte & Layouts");
    await click(getByRole("button", "In der Vorschau bearbeiten", center));
    const tools = getByRole("toolbar", "Layout bearbeiten", center);
    expect(fakeDeck.recorder).toBe("device");
    await click(getByRole("button", "Seite hinzufügen", tools));
    expect(own()).toHaveLength(2);
    const undos = fakeDeck.actions.undo.mock.calls.length;
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
    expect(fakeDeck.actions.undo.mock.calls.length).toBe(undos + 1);
    expect(own()).toHaveLength(1);
    // Its "Fertig" leaves nothing recording.
    await click(getByRole("button", "Fertig", tools));
    expect(fakeDeck.recorder).toBeNull();
  });
});

describe("\"Layout anpassen\" by the usage", () => {
  it("editLayoutInDevicesModeOpensDeviceEditor: the phone's own layout is edited in the device centre, not the panel's grid", async () => {
    const shown = await renderApp(statusOf("devices", [device]));
    await click(getByRole("button", "Einstellungen", shown));
    // The button says what it does with this usage.
    expect(queryByRole("button", "Layout anpassen")).toBeNull();
    await click(getByRole("button", "Handy-Layout anpassen"));
    await vi.waitFor(() => expect(queryByRole("toolbar", "Layout bearbeiten")).not.toBeNull());
    expect(fakeDeck.recorder).toBe("device");
    expect(document.querySelector(".app.is-editing")).toBeNull();
    expect(queryByRole("dialog", "Dein EmberDeck")).toBeNull();
    // The preview of the device is the editing place; its own layout was not copied again.
    expect(fakeDeck.profile.deviceLayouts).toHaveLength(1);
  });

  it("editLayoutInBothModeAsks: the PC screen and every device, nothing starts before the choice", async () => {
    const tablet: RemoteDeviceInfo = { ...device, id: "dev-tab-0002", name: "Demo-Tab", form: "tablet", layoutId: null };
    const shown = await renderApp(statusOf("both", [device, tablet]));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen …"));
    const ask = getByRole("dialog", "Was möchtest du anpassen?");
    expect(choiceNames(ask)).toEqual(expect.arrayContaining(["PC-Bildschirm", "Handy „Testgerät“", "Tablet „Demo-Tab“"]));
    expect(fakeDeck.recorder).toBeNull();
    expect(document.querySelector(".app.is-editing")).toBeNull();
  });

  it("choosingPanelStartsPanelEditor", async () => {
    const shown = await renderApp(statusOf("both", [device]));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen …"));
    await click(getByRole("button", "PC-Bildschirm", getByRole("dialog", "Was möchtest du anpassen?")));
    expect(queryByRole("dialog", "Was möchtest du anpassen?")).toBeNull();
    expect(document.querySelector(".app.is-editing")).not.toBeNull();
    expect(fakeDeck.recorder).toBe("panel");
  });

  it("choosing a device from both starts that device's editor", async () => {
    const shown = await renderApp(statusOf("both", [device]));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen …"));
    await click(getByRole("button", "Handy „Testgerät“", getByRole("dialog", "Was möchtest du anpassen?")));
    const center = await vi.waitFor(() => getByRole("dialog", "Geräte & Layouts"));
    await vi.waitFor(() => expect(queryByRole("toolbar", "Layout bearbeiten", center)).not.toBeNull());
    expect(fakeDeck.recorder).toBe("device");
    expect(document.querySelector(".app.is-editing")).toBeNull();
  });

  it("automaticLayoutIsCopiedBeforeEditing: an automatic layout becomes the device's own, the panel's pages stay", async () => {
    const shown = await renderApp(statusOf("devices", [{ ...device, layoutId: "dl-auto" }]),
      [{ id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: [] }]);
    const panelPages = JSON.stringify(fakeDeck.profile.layouts);
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Handy-Layout anpassen"));
    await vi.waitFor(() => expect(queryByRole("toolbar", "Layout bearbeiten")).not.toBeNull());
    const layout = fakeDeck.profile.deviceLayouts!.find((l) => l.mode === "custom");
    expect(layout?.pages?.length).toBeGreaterThan(0);
    expect(fakeDeck.recorder).toBe("device");
    expect(JSON.stringify(fakeDeck.profile.layouts)).toBe(panelPages);
  });

  it("a device without any layout gets its own one as well", async () => {
    const shown = await renderApp(statusOf("devices", [{ ...device, layoutId: null }]), []);
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Handy-Layout anpassen"));
    await vi.waitFor(() => expect(queryByRole("toolbar", "Layout bearbeiten")).not.toBeNull());
    expect(fakeDeck.profile.deviceLayouts?.some((l) => l.mode === "custom")).toBe(true);
  });

  it("noDeviceOffersPairing: says to pair first and opens the pairing", async () => {
    const shown = await renderApp(statusOf("devices", []), []);
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Handy-Layout anpassen"));
    const note = getByRole("dialog", "Handy-Layout anpassen");
    expect(note.textContent).toContain("Koppel zuerst ein Gerät");
    const paired = vi.fn();
    window.addEventListener(openPairingEvent, paired);
    await click(getByRole("button", "Gerät koppeln", note));
    window.removeEventListener(openPairingEvent, paired);
    expect(paired).toHaveBeenCalledTimes(1);
    expect(queryByRole("dialog", "Handy-Layout anpassen")).toBeNull();
  });

  it("a request for a device that is not in the list ends without editing, and does not come back", async () => {
    await renderApp(statusOf("devices", [device]));
    await act(async () => { openDeviceEditor("dev-gone-9999"); });
    await settle();
    expect(queryByRole("toolbar", "Layout bearbeiten")).toBeNull();
    expect(fakeDeck.recorder).toBeNull();
    // Opening the centre again later starts no editing either.
    await act(async () => { openDeviceCenter(); });
    await settle();
    expect(queryByRole("toolbar", "Layout bearbeiten")).toBeNull();
    expect(fakeDeck.recorder).toBeNull();
  });

  it("keeps the panel's editor for the usage panel, under its old name", async () => {
    const shown = await renderApp(statusOf("panel", [device]));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen"));
    expect(document.querySelector(".app.is-editing")).not.toBeNull();
    expect(fakeDeck.recorder).toBe("panel");
  });
});
