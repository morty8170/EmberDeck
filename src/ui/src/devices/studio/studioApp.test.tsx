// Component tests (happy-dom, no host) of "Handy & Tablet" in the PC window: where it shows (the main view with the usage
// "devices", from the first moment when that usage was heard before, else a dialog that its window event opens whatever the
// usage), the pairing that opens from anywhere, never two previews at once, where "Layout anpassen" leads by the usage, and
// that the PC's layout editor and this window never record the one undo history at the same time. The preview frame is a
// stand-in: the parts render into the document, where happy-dom would try to load the page.
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../../commands";

vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
const remoteEvents = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../../remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remoteEvents.listeners.add(listener); return () => { remoteEvents.listeners.delete(listener); }; },
}));
// The stand-in counts how many previews are shown at the same time.
const previews = vi.hoisted(() => ({ live: 0, most: 0 }));
vi.mock("../../preview/PreviewFrame", () => ({
  PreviewFrame: ({ layoutId }: { layoutId: string | null }) => {
    useEffect(() => { previews.live++; previews.most = Math.max(previews.most, previews.live); return () => { previews.live--; }; }, []);
    return <div className="preview-stand-in" data-layout={layoutId ?? ""} />;
  },
}));
// The decoration clock steps real CSS animations, which happy-dom does not have, and its inline style cannot be iterated
// (App clears old theme variables that way).
vi.mock("../../decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "../../App";
import { defaultProfile, newWidget } from "../../profile";
import { fakeDeck } from "../../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../../test/dom";
import type { DeviceLayout, Profile } from "../../types";
import { openSettingsTab } from "../../IntegrationGuide";
import { openDeviceCenter, openPairing, openPairingEvent } from "../openDeviceCenter";
import { openStudioAt } from "./openAt";
import { editWidget } from "../../editor/entrances";

const phone: RemoteDeviceInfo = {
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
};
const tablet: RemoteDeviceInfo = { ...phone, id: "dev-tab-0002", name: "Demo-Tab", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, lastSeen: "2026-12-01T10:00:00Z" };
const statusOf = (usage: RemoteStatus["usage"], devices: RemoteDeviceInfo[] = [phone]): RemoteStatus => ({ appAutoUpdate: true, usage, enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null,
  firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } });
const ownLayout = (): DeviceLayout => ({ id: "dl-custom", name: "Eigene Seiten", form: "phone", mode: "custom", hidden: [], seenPanelWidgets: [],
  pages: [{ id: "own-1", name: "Eigene", widgets: [{ ...newWidget("clock"), id: "own-clock" }] }] });
const arranged = { ...phone, layoutId: "dl-custom" };

let status: RemoteStatus;
/** The window with a host that answers `remote.status` (`answer`: how) and takes the assignment of a layout like the real one. */
async function renderApp(next: RemoteStatus, { layouts, answer = (s) => s, onboarding, moving = false }: { layouts?: DeviceLayout[]; answer?: (status: RemoteStatus) => unknown; onboarding?: Profile["settings"]["onboarding"]; moving?: boolean } = {}) {
  const profile = defaultProfile();
  profile.settings.onboarding = onboarding ?? { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test" };
  profile.settings.autoMode = false;
  if (moving) profile.settings.reducedMotion = false;
  if (layouts) profile.deviceLayouts = layouts;
  fakeDeck.reset({ profile });
  status = next;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    if (method === "remote.device.set") {
      const change = (args ?? {}) as Record<string, unknown>;
      return status = { ...status, devices: status.devices.map((d) => d.id === change.id ? { ...d, ...change } as RemoteDeviceInfo : d) };
    }
    return method === "remote.status" ? answer(status) : undefined;
  });
  const shown = await render(<App />);
  await settle();
  return shown;
}
const emitStatus = async (next: RemoteStatus) => {
  status = next;
  await act(async () => { for (const listener of [...remoteEvents.listeners]) listener(next); });
  await settle();
};
const asDialog = () => queryByRole("dialog", "Handy & Tablet");
const mainView = (shown: ParentNode) => shown.querySelector(".dashboard .phone-studio");
const grid = (shown: ParentNode) => shown.querySelector(".dashboard .grid-stack");
const dock = (shown: ParentNode) => [...shown.querySelectorAll(".deck-dock button")].map(nameOf);
const chosenDevice = (scope: ParentNode = document) => scope.querySelector('.st-device[aria-pressed="true"] strong')?.textContent;
const half = () => nameOf(document.querySelector('.st-halves [aria-checked="true"]')!);
const ownPages = () => fakeDeck.profile.deviceLayouts!.find((l) => l.mode === "custom")!.pages!;
const newPage = (scope?: ParentNode) => click(getByRole("button", "Neue Seite", scope));

beforeEach(() => { previews.live = 0; previews.most = 0; localStorage.clear(); });
afterEach(() => { cleanup(); remoteEvents.listeners.clear(); localStorage.clear(); });

describe("where the window shows", () => {
  it("takes the place of the dashboard when only phones and tablets are used", async () => {
    const shown = await renderApp(statusOf("devices"));
    await vi.waitFor(() => expect(mainView(shown)).not.toBeNull());
    expect(grid(shown)).toBeNull();
    expect(chosenDevice()).toBe("Testgerät");
    // No menu bar below it: pairing and the settings stand in its own top bar.
    expect(dock(shown)).toEqual([]);
    expect([queryByRole("button", "Gerät koppeln", shown), queryByRole("button", "EmberDeck-Einstellungen", shown)]).not.toContain(null);
    // "Handy & Tablet öffnen" opens no dialog over it.
    await act(async () => { openDeviceCenter(); });
    expect(asDialog()).toBeNull();
    // With a screen on the PC as well ("Beides"): the dashboard with the usual entries.
    await emitStatus(statusOf("both"));
    expect(mainView(shown)).toBeNull();
    expect(grid(shown)).not.toBeNull();
    expect(dock(shown)).toContain("Ansichten");
  });

  it("has none of the theme's particles over it; the dashboard keeps them", async () => {
    const shown = await renderApp(statusOf("devices"), { moving: true });
    await vi.waitFor(() => expect(mainView(shown)).not.toBeNull());
    expect(shown.querySelector(".particles")).toBeNull();
    await emitStatus(statusOf("both"));
    expect(shown.querySelector(".particles")).not.toBeNull();
  });

  it("is there from the first moment when that usage was heard before, and falls back to the dashboard without an answer", async () => {
    localStorage.setItem("emberdeck-remote-usage", "devices");
    let tell!: (value: unknown) => void;
    const shown = await renderApp(statusOf("devices"), { answer: () => new Promise((resolve) => { tell = resolve; }) });
    // Before the host answers: no dashboard (no widgets, no readers for them), and no device that is not known yet.
    expect([grid(shown), dock(shown), chosenDevice()]).toEqual([null, [], undefined]);
    expect(mainView(shown)).not.toBeNull();
    // No answer (an older host): the PC's dashboard as before.
    await act(async () => { tell(undefined); });
    await settle();
    expect(grid(shown)).not.toBeNull();
    expect(mainView(shown)).toBeNull();
  });

  it("opens as a dialog over the dashboard, and the pairing opens from anywhere", async () => {
    const shown = await renderApp(statusOf("panel"));
    expect(grid(shown)).not.toBeNull();
    await act(async () => { openDeviceCenter(); });
    await vi.waitFor(() => expect(asDialog()).not.toBeNull());
    await settle();
    expect(chosenDevice(asDialog()!)).toBe("Testgerät");
    // It looks as in the main view: no rule for what stands in a dialog (its buttons, its fields) reaches it.
    expect(asDialog()!.closest(".dialog")).toBeNull();
    // The dialog closes with its own button; the way to EmberDeck's settings is the dashboard's.
    expect(queryByRole("button", "EmberDeck-Einstellungen", asDialog()!)).toBeNull();
    await act(async () => { openPairing(); });
    await settle();
    await vi.waitFor(() => expect(queryByRole("dialog", "Gerät koppeln")).not.toBeNull());
  });

  it("stays away under the setup, which has the one preview", async () => {
    // Its own preview beside the one of the step "So sieht es aus" would take that one's data away.
    const shown = await renderApp(statusOf("devices"), { onboarding: { step: "devicelayout", usage: "devices", path: "custom" } });
    await vi.waitFor(() => expect(previews.live).toBe(1));
    expect(mainView(shown)).toBeNull();
    await act(async () => { openDeviceCenter(); openPairing(); });
    await settle();
    expect([asDialog(), queryByRole("dialog", "Gerät koppeln")]).toEqual([null, null]);
    expect(previews.most).toBe(1);
  });

  it("moves from the dialog to the main view with one preview", async () => {
    const shown = await renderApp(statusOf("both"));
    await act(async () => { openDeviceCenter(); });
    await settle();
    expect(asDialog()).not.toBeNull();
    expect(previews.live).toBe(1);
    await emitStatus(statusOf("devices"));
    expect(mainView(shown)).not.toBeNull();
    expect(asDialog()).toBeNull();
    expect([previews.live, previews.most]).toEqual([1, 1]);
  });

  it("opens nothing from the edge of the screen", async () => {
    // A swipe down from the top edge is the dashboard's way to the notifications.
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    const swipeDown = async (root: Element) => {
      const touch = (type: string, y: number) => Object.assign(new Event(type, { bubbles: true }),
        { touches: type === "touchend" ? [] : [{ clientX: 100, clientY: y }], changedTouches: [{ clientX: 100, clientY: y }] });
      await act(async () => { root.dispatchEvent(touch("touchstart", 20)); root.dispatchEvent(touch("touchend", 200)); });
      await settle();
    };
    const dialogs = () => allByRole("dialog").length;
    const studio = await renderApp(statusOf("devices"));
    await vi.waitFor(() => expect(mainView(studio)).not.toBeNull());
    const before = dialogs();
    await swipeDown(studio.querySelector(".dashboard")!);
    expect(dialogs()).toBe(before);
    cleanup();
    const dashboard = await renderApp(statusOf("panel"));
    const onDashboard = dialogs();
    await swipeDown(dashboard.querySelector(".dashboard")!);
    expect(dialogs()).toBe(onDashboard + 1);
  });
});

describe("the settings a link in it opens", () => {
  const settings = () => allByRole("dialog").find((dialog) => dialog !== asDialog() && !dialog.classList.contains("studio-popover")) ?? null;
  const place = (scope: ParentNode) => [chosenDevice(scope), half(), nameOf(scope.querySelector('.st-pages [aria-current="page"]')!)];
  const openStudio = async () => { await act(async () => { openDeviceCenter(); }); await vi.waitFor(() => expect(asDialog()).not.toBeNull()); await settle(); };
  const follow = async (tab: string) => { await act(async () => { openSettingsTab(tab); }); await settle(); await vi.waitFor(() => expect(settings()).not.toBeNull()); };
  const byButton = () => click(getByRole("button", "Schließen", settings()!));
  const byEscape = async () => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); }); await settle(); };

  it("lie over its dialog, which is there again as it was: device, page, half, a card's settings and the steps back", async () => {
    await renderApp(statusOf("both", [phone, tablet]));
    await openStudio();
    await click(getByRole("button", /^Demo-Tab/, asDialog()!));
    // The first one makes the pages the tablet's own.
    await newPage(asDialog()!);
    await newPage(asDialog()!);
    const before = place(asDialog()!), pages = ownPages().length;
    expect(before.slice(0, 2)).toEqual(["Demo-Tab", "Gestalten"]);
    for (const close of [byButton, byEscape]) {
      await follow("ha");
      expect([!!asDialog(), previews.live]).toEqual([true, 1]);
      await close();
      expect(settings()).toBeNull();
      expect(place(asDialog()!)).toEqual(before);
    }
    // Its history went on.
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
    expect(ownPages()).toHaveLength(pages - 1);
    // Its other half.
    await click(getByRole("radio", "Einstellungen", asDialog()!));
    await follow("integrations");
    await byEscape();
    expect([chosenDevice(asDialog()!), half()]).toEqual(["Demo-Tab", "Einstellungen"]);
    // Now it closes as always.
    await byEscape();
    expect([asDialog(), settings()]).toEqual([null, null]);
  });

  it("end on the dashboard when the person opened them there, and over the main view as before", async () => {
    const shown = await renderApp(statusOf("both"));
    await openStudio();
    await follow("weather");
    await byButton();
    await click(getByRole("button", "Schließen", asDialog()!));
    await click(getByRole("button", "Einstellungen", shown));
    expect(settings()).not.toBeNull();
    await byButton();
    expect([asDialog(), settings()]).toEqual([null, null]);
    // A widget on the dashboard leads there and back to it, too.
    await follow("weather");
    await byButton();
    expect([asDialog(), settings()]).toEqual([null, null]);
    await emitStatus(statusOf("devices"));
    await follow("ha");
    await byButton();
    expect([!!mainView(shown), asDialog(), settings()]).toEqual([true, null, null]);
  });

  it("keep one preview when the usage makes it the main view meanwhile", async () => {
    const shown = await renderApp(statusOf("both"));
    await openStudio();
    await follow("ha");
    await emitStatus(statusOf("devices"));
    expect([!!mainView(shown), asDialog(), previews.live, previews.most]).toEqual([true, null, 1, 1]);
    await byButton();
    expect([!!mainView(shown), asDialog(), settings()]).toEqual([true, null, null]);
  });

  it("stay the only window when the usage goes there and back while they are open", async () => {
    const shown = await renderApp(statusOf("both"));
    await openStudio();
    await follow("devices");
    await emitStatus(statusOf("devices"));
    await emitStatus(statusOf("both"));
    expect([!!grid(shown), !!settings(), asDialog(), previews.live]).toEqual([true, true, null, 0]);
    await byButton();
    expect([asDialog(), settings()]).toEqual([null, null]);
  });
});

describe("one undo history for two editors", () => {
  it("ends the PC's editor when it opens; Ctrl+Z then takes back one step of the device's pages", async () => {
    const shown = await renderApp(statusOf("both", [arranged]), { layouts: [ownLayout()] });
    await click(getByRole("button", "Einstellungen", shown));
    // With "Beides" it asks first; the PC's screen is the PC's editor.
    await click(getByRole("button", "Layout anpassen …"));
    await click(getByRole("button", "PC-Bildschirm", getByRole("dialog", "Was möchtest du anpassen?")));
    await settle();
    expect(getByRole("button", "Fertig", shown.querySelector(".deck-dock")!)).toBeTruthy();
    expect(fakeDeck.recorder).toBe("panel");
    // From the notification area: the PC's editor is over, this window records alone.
    await act(async () => { openDeviceCenter(); });
    await vi.waitFor(() => expect(asDialog()).not.toBeNull());
    await settle();
    expect(queryByRole("button", "Fertig", shown.querySelector(".deck-dock")!)).toBeNull();
    await vi.waitFor(() => expect(fakeDeck.recorder).toBe("device"));
    await newPage(asDialog()!);
    expect(ownPages()).toHaveLength(2);
    const undos = fakeDeck.actions.undo.mock.calls.length;
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
    expect(fakeDeck.actions.undo.mock.calls.length).toBe(undos + 1);
    expect(ownPages()).toHaveLength(1);
    // Closed, nothing records any more.
    await click(getByRole("button", "Schließen", asDialog()!));
    expect(asDialog()).toBeNull();
    expect(fakeDeck.recorder).toBeNull();
  });

  it("goes back a step wherever the focus is, except in a field with a text of its own", async () => {
    await renderApp(statusOf("devices", [arranged]), { layouts: [ownLayout()] });
    await vi.waitFor(() => expect(fakeDeck.recorder).toBe("device"));
    for (let i = 0; i < 3; i++) await newPage();
    const steps = [];
    for (const type of ["checkbox", "text", "color", "number", "search", "range"]) {
      const field = Object.assign(document.createElement("input"), { type });
      document.querySelector(".phone-studio")!.append(field);
      await act(async () => { field.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
      field.remove();
      steps.push([type, ownPages().length]);
    }
    expect(steps).toEqual([["checkbox", 3], ["text", 3], ["color", 2], ["number", 2], ["search", 2], ["range", 1]]);
  });
});

describe("\"Layout anpassen\" by the usage", () => {
  it("shows the phone ready to arrange, and copies nothing before the first change", async () => {
    const auto: DeviceLayout = { id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: [] };
    const shown = await renderApp(statusOf("devices", [{ ...phone, layoutId: "dl-auto" }]), { layouts: [auto] });
    const pcPages = JSON.stringify(fakeDeck.profile.layouts);
    await click(getByRole("radio", "Einstellungen", shown));
    expect([half(), fakeDeck.recorder]).toEqual(["Einstellungen", null]);
    await click(getByRole("button", "EmberDeck-Einstellungen", shown));
    // The button says what it does with this usage.
    expect(queryByRole("button", "Layout anpassen")).toBeNull();
    await click(getByRole("button", "Handy-Layout anpassen"));
    await vi.waitFor(() => expect([half(), fakeDeck.recorder]).toEqual(["Gestalten", "device"]));
    expect(document.querySelector(".app.is-editing")).toBeNull();
    expect(queryByRole("dialog", "Dein EmberDeck")).toBeNull();
    expect(fakeDeck.profile.deviceLayouts!.map((l) => l.mode)).toEqual(["auto"]);
    // The first change makes the pages the phone's own; the PC keeps its own.
    await newPage();
    expect(ownPages().length).toBeGreaterThan(1);
    expect(JSON.stringify(fakeDeck.profile.layouts)).toBe(pcPages);
  });

  it("gives a device without any layout its own with the first change", async () => {
    await renderApp(statusOf("devices"), { layouts: [] });
    expect(fakeDeck.profile.deviceLayouts).toEqual([]);
    await newPage();
    expect(fakeDeck.profile.deviceLayouts!.map((l) => l.mode)).toEqual(["custom"]);
    expect(status.devices[0].layoutId).toBe(fakeDeck.profile.deviceLayouts![0].id);
  });

  it("asks when there are the PC's screen and devices; nothing starts before the choice", async () => {
    const shown = await renderApp(statusOf("both", [phone, tablet]));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen …"));
    const ask = getByRole("dialog", "Was möchtest du anpassen?");
    expect(allByRole("button", ask).map(nameOf)).toEqual(expect.arrayContaining(["PC-Bildschirm", "Handy „Testgerät“", "Tablet „Demo-Tab“"]));
    expect(fakeDeck.recorder).toBeNull();
    expect(document.querySelector(".app.is-editing")).toBeNull();
    // The device asked for is the one shown, not the one seen last.
    await click(getByRole("button", "Tablet „Demo-Tab“", ask));
    await vi.waitFor(() => expect([chosenDevice(asDialog() ?? undefined), half(), fakeDeck.recorder]).toEqual(["Demo-Tab", "Gestalten", "device"]));
    expect(document.querySelector(".app.is-editing")).toBeNull();
  });

  it("starts the PC's editor for the PC's screen", async () => {
    const shown = await renderApp(statusOf("both"));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen …"));
    await click(getByRole("button", "PC-Bildschirm", getByRole("dialog", "Was möchtest du anpassen?")));
    expect(queryByRole("dialog", "Was möchtest du anpassen?")).toBeNull();
    expect(document.querySelector(".app.is-editing")).not.toBeNull();
    expect(fakeDeck.recorder).toBe("panel");
  });

  it("keeps the PC's editor for a PC without devices, under its old name", async () => {
    const shown = await renderApp(statusOf("panel"));
    await click(getByRole("button", "Einstellungen", shown));
    await click(getByRole("button", "Layout anpassen"));
    expect(document.querySelector(".app.is-editing")).not.toBeNull();
    expect(fakeDeck.recorder).toBe("panel");
  });

  it("says to pair first while there is no device, and opens the pairing", async () => {
    const shown = await renderApp(statusOf("devices", []), { layouts: [] });
    await click(getByRole("button", "EmberDeck-Einstellungen", shown));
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

  it("keeps the device shown when the one asked for is gone, also for later", async () => {
    const shown = await renderApp(statusOf("devices", [phone, tablet]));
    await click(getByRole("button", /^Demo-Tab/, shown));
    await click(getByRole("radio", "Einstellungen", shown));
    await act(async () => { openStudioAt({ half: "design", deviceId: "dev-gone-9999" }); });
    await settle();
    expect([chosenDevice(), half(), fakeDeck.recorder]).toEqual(["Demo-Tab", "Einstellungen", null]);
    // Paired again later, it is not opened by the old request.
    await emitStatus(statusOf("devices", [phone, tablet, { ...phone, id: "dev-gone-9999", name: "Wieder da" }]));
    await act(async () => { openDeviceCenter(); });
    await settle();
    expect([chosenDevice(), half(), fakeDeck.recorder]).toEqual(["Demo-Tab", "Einstellungen", null]);
  });
});

describe("the editor of an own widget over the window", () => {
  const layout = (id: string, form: "phone" | "tablet"): DeviceLayout => ({ id, name: id, form, mode: "custom", hidden: [], seenPanelWidgets: [], pages: [{ id: `${id}-1`, name: "Eigene", widgets: [{ ...newWidget("custom"), id: `${id}-own` }] }] });
  const editor = () => document.querySelector(".we-layer");
  it("closes when another device is chosen, so nothing goes to the wrong pages, and stays closed", async () => {
    const shown = await renderApp(statusOf("devices", [{ ...phone, layoutId: "dl-p" }, { ...tablet, layoutId: "dl-t" }]), { layouts: [layout("dl-p", "phone"), layout("dl-t", "tablet")] });
    await vi.waitFor(() => expect(mainView(shown)).not.toBeNull());
    await act(async () => { editWidget({ id: "dl-p-own", device: true }); });
    await vi.waitFor(() => expect(editor()).not.toBeNull());
    const choose = (name: string) => click([...document.querySelectorAll(".st-device")].find((b) => b.textContent!.includes(name))!);
    await choose("Demo-Tab");
    expect([chosenDevice(), editor()]).toEqual(["Demo-Tab", null]);
    await choose("Testgerät");
    await settle();
    expect([chosenDevice(), editor()]).toEqual(["Testgerät", null]);
  });
});
