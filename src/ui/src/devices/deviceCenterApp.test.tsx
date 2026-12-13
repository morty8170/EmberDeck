// Component tests (happy-dom, no host) of where the device centre shows in the PC window (decisions A5, E20): the main
// view with the usage "devices" (instead of the grid, with its own menu bar), else a dialog that its window event opens
// whatever the usage, and the pairing that opens from anywhere. Both load when first shown (devices/lazy.tsx). The
// preview frame is a stand-in here: the dialog renders into the document, where happy-dom would try to load the page.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remoteEvents = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remoteEvents.listeners.add(listener); return () => { remoteEvents.listeners.delete(listener); }; },
}));
vi.mock("../preview/PreviewFrame", () => ({ PreviewFrame: ({ layoutId }: { layoutId: string | null }) => <div className="preview-stand-in" data-layout={layoutId ?? ""} /> }));
// The decoration clock steps real CSS animations, which happy-dom does not have, and its inline style cannot be iterated
// (App clears old theme variables that way).
vi.mock("../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "../App";
import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { openDeviceCenter, openPairing } from "./openDeviceCenter";

const device: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
let status: RemoteStatus;

async function renderApp(usage: RemoteStatus["usage"]) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" };
  profile.settings.autoMode = false;
  fakeDeck.reset({ profile });
  status = { usage, enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
    isolated: false, startHidden: false, pairing: null, devices: [device], interfaces: [], interfaceId: null, addressChangedAt: null };
  fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "remote.status" ? status : undefined));
  const shown = await render(<App />);
  await settle();
  return shown;
}
const dockButtons = (scope: ParentNode) => [...scope.querySelectorAll(".deck-dock button")].map(nameOf);

afterEach(() => { cleanup(); remoteEvents.listeners.clear(); });

describe("device centre in the window", () => {
  it("devices usage renders center instead of grid", async () => {
    const shown = await renderApp("devices");
    await vi.waitFor(() => expect(shown.querySelector(".dashboard .device-center")).not.toBeNull());
    expect(shown.querySelector(".dashboard .grid-stack")).toBeNull();
    expect(getByRole("radio", /^Testgerät/, shown)).toBeTruthy();
    // The menu bar of the device centre: pairing and the settings.
    expect(dockButtons(shown)).toEqual(["Gerät koppeln", "Einstellungen"]);
    // "Geräte & Layouts öffnen" with the centre as the main view opens no dialog.
    await act(async () => { openDeviceCenter(); });
    expect(queryByRole("dialog", "Geräte & Layouts")).toBeNull();
    // Back to the panel ("Beides"): the grid with the usual entries.
    status = { ...status, usage: "both" };
    await act(async () => { for (const listener of [...remoteEvents.listeners]) listener(status); });
    await settle();
    expect(shown.querySelector(".dashboard .device-center")).toBeNull();
    expect(shown.querySelector(".dashboard .grid-stack")).not.toBeNull();
    expect(dockButtons(shown)).toContain("Ansichten");
  });

  it("an open event with the usage panel opens the dialog, and the pairing opens from anywhere", async () => {
    const shown = await renderApp("panel");
    expect(shown.querySelector(".dashboard .grid-stack")).not.toBeNull();
    await act(async () => { openDeviceCenter(); });
    await vi.waitFor(() => expect(queryByRole("dialog", "Geräte & Layouts")).not.toBeNull());
    expect(getByRole("radio", /^Testgerät/, getByRole("dialog", "Geräte & Layouts"))).toBeTruthy();
    await act(async () => { openPairing(); });
    await vi.waitFor(() => expect(queryByRole("dialog", "Gerät koppeln")).not.toBeNull());
  });
});
