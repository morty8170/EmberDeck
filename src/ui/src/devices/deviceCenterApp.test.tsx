// Component tests (happy-dom, no host) of where the device centre shows in the PC window (decisions A5, E20): the main
// view with the usage "devices" (instead of the grid, with its own menu bar, from the first moment when that usage was
// heard before), else a dialog that its window event opens whatever the usage, the pairing that opens from anywhere,
// and never two previews at once. Both load when first needed (devices/lazy.tsx). The preview frame is a stand-in here:
// the dialog renders into the document, where happy-dom would try to load the page.
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remoteEvents = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remoteEvents.listeners.add(listener); return () => { remoteEvents.listeners.delete(listener); }; },
}));
// The stand-in counts how many previews are shown at the same time.
const previews = vi.hoisted(() => ({ live: 0, most: 0 }));
vi.mock("../preview/PreviewFrame", () => ({
  PreviewFrame: ({ layoutId }: { layoutId: string | null }) => {
    useEffect(() => { previews.live++; previews.most = Math.max(previews.most, previews.live); return () => { previews.live--; }; }, []);
    return <div className="preview-stand-in" data-layout={layoutId ?? ""} />;
  },
}));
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
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
let status: RemoteStatus;
const statusOf = (usage: RemoteStatus["usage"]): RemoteStatus => ({ appAutoUpdate: true, usage, enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null,
  firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null, devices: [device], interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } });

/** Renders the window; `answer` is how remote.status answers (a status, nothing as without a host, or a promise). */
async function renderApp(usage: RemoteStatus["usage"], answer: (status: RemoteStatus) => unknown = (s) => s) {
  const profile = defaultProfile();
  profile.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" };
  profile.settings.autoMode = false;
  fakeDeck.reset({ profile });
  status = statusOf(usage);
  fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "remote.status" ? answer(status) : undefined));
  const shown = await render(<App />);
  await settle();
  return shown;
}
const emitStatus = async (next: RemoteStatus) => {
  status = next;
  await act(async () => { for (const listener of [...remoteEvents.listeners]) listener(next); });
  await settle();
};
const dockButtons = (scope: ParentNode) => [...scope.querySelectorAll(".deck-dock button")].map(nameOf);

beforeEach(() => { previews.live = 0; previews.most = 0; localStorage.clear(); });
afterEach(() => { cleanup(); remoteEvents.listeners.clear(); localStorage.clear(); });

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
    await emitStatus({ ...status, usage: "both" });
    expect(shown.querySelector(".dashboard .device-center")).toBeNull();
    expect(shown.querySelector(".dashboard .grid-stack")).not.toBeNull();
    expect(dockButtons(shown)).toContain("Ansichten");
  });

  it("starts as the device centre when that usage was heard before, and falls back to the grid without an answer", async () => {
    localStorage.setItem("emberdeck-remote-usage", "devices");
    let answer!: (value: unknown) => void;
    const shown = await renderApp("devices", () => new Promise((resolve) => { answer = resolve; }));
    // Before the host answers: no grid (no widgets, no readers for them), the centre's place instead.
    expect(shown.querySelector(".dashboard .grid-stack")).toBeNull();
    expect(dockButtons(shown)).toEqual(["Gerät koppeln", "Einstellungen"]);
    // No answer (an older host): the panel as before.
    await act(async () => { answer(undefined); });
    await settle();
    expect(shown.querySelector(".dashboard .grid-stack")).not.toBeNull();
    expect(shown.querySelector(".dashboard .device-center")).toBeNull();
  });

  it("an open event with the usage panel opens the dialog, and the pairing opens from anywhere", async () => {
    const shown = await renderApp("panel");
    expect(shown.querySelector(".dashboard .grid-stack")).not.toBeNull();
    await act(async () => { openDeviceCenter(); });
    await vi.waitFor(() => expect(queryByRole("dialog", "Geräte & Layouts")).not.toBeNull());
    await settle();
    expect(getByRole("radio", /^Testgerät/, getByRole("dialog", "Geräte & Layouts"))).toBeTruthy();
    await act(async () => { openPairing(); });
    await settle();
    await vi.waitFor(() => expect(queryByRole("dialog", "Gerät koppeln")).not.toBeNull());
  });

  it("shows only the setup's preview while the setup is open with the usage devices", async () => {
    // Finding C1-1: the workspace under the setup rendered the device centre with its own preview beside the setup's
    // step "So sieht es aus"; closing that step freed the centre's preview leases. Neither the centre nor its dialogs
    // show under the setup.
    const profile = defaultProfile();
    profile.settings.onboarding = { step: "devicelayout", usage: "devices", path: "custom" };
    profile.settings.autoMode = false;
    fakeDeck.reset({ profile });
    status = statusOf("devices");
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "remote.status" ? status : undefined));
    const shown = await render(<App />);
    await settle();
    await vi.waitFor(() => expect(previews.live).toBe(1));
    expect(shown.querySelector(".dashboard .device-center")).toBeNull();
    await act(async () => { openDeviceCenter(); openPairing(); });
    await settle();
    expect(queryByRole("dialog", "Geräte & Layouts")).toBeNull();
    expect(queryByRole("dialog", "Gerät koppeln")).toBeNull();
    expect(previews.most).toBe(1);
  });

  it("shows one preview when the usage turns to devices while the dialog is open", async () => {
    const shown = await renderApp("both");
    await act(async () => { openDeviceCenter(); });
    await settle();
    expect(queryByRole("dialog", "Geräte & Layouts")).not.toBeNull();
    expect(previews.live).toBe(1);
    await emitStatus({ ...status, usage: "devices" });
    expect(shown.querySelector(".dashboard .device-center")).not.toBeNull();
    expect(queryByRole("dialog", "Geräte & Layouts")).toBeNull();
    expect(previews.live).toBe(1);
    expect(previews.most).toBe(1);
  });

  it("opens nothing from the screen edge while the device centre is the main view", async () => {
    // Finding C2-9: a swipe down from the top edge opened the notifications over the device centre's own menu bar.
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    const swipeDown = async (root: Element) => {
      const touch = (type: string, y: number) => Object.assign(new Event(type, { bubbles: true }),
        { touches: type === "touchend" ? [] : [{ clientX: 100, clientY: y }], changedTouches: [{ clientX: 100, clientY: y }] });
      await act(async () => { root.dispatchEvent(touch("touchstart", 20)); root.dispatchEvent(touch("touchend", 200)); });
      await settle();
    };
    const dialogs = () => document.querySelectorAll("[role=dialog]").length;
    const centre = await renderApp("devices");
    await vi.waitFor(() => expect(centre.querySelector(".dashboard .device-center")).not.toBeNull());
    const before = dialogs();
    await swipeDown(centre.querySelector(".dashboard")!);
    expect(dialogs()).toBe(before);
    cleanup();
    // The same swipe on the panel's grid opens the notifications.
    const grid = await renderApp("panel");
    const onGrid = dialogs();
    await swipeDown(grid.querySelector(".dashboard")!);
    expect(dialogs()).toBe(onGrid + 1);
  });
});
