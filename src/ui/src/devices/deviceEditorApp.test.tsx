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
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { openDeviceCenter } from "./openDeviceCenter";

const device: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: "dl-custom",
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
const status: RemoteStatus = { usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null,
  firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null, devices: [device], interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } };

async function renderApp() {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" };
  profile.settings.autoMode = false;
  profile.deviceLayouts = [{ id: "dl-custom", name: "Eigene Seiten", form: "phone", mode: "custom", hidden: [], seenPanelWidgets: [],
    pages: [{ id: "own-1", name: "Eigene", widgets: [{ ...newWidget("clock"), id: "own-clock" }] }] }];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "remote.status" ? status : undefined));
  const shown = await render(<App />);
  await settle();
  return shown;
}
const own = () => fakeDeck.profile.deviceLayouts![0].pages!;

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe("the panel's and the device centre's layout editors", () => {
  it("opening the device centre from the notification area ends the panel's editor; Ctrl+Z then undoes one step", async () => {
    const shown = await renderApp();
    // The panel's layout editor (settings → "Layout anpassen").
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen"));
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
