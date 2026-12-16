// Component tests (happy-dom, no host) of the device centre and the pairing dialog: the device bar, the live preview's
// size, rotation and identify, the settings per device, hiding widgets (the list and the tap in the preview), shared and
// own layouts without layouts left behind, a stable choice, the hints when the devices cannot connect, and the pairing
// (where the centre shows in the window: deviceCenterApp.test.tsx). The host is the fake deck's `run` answering with
// invented statuses; the "remote" event is delivered by hand. happy-dom loads no frame pages: the centre renders outside
// the document (the frames would otherwise be loaded), and the preview's host is replaced to record what it gets.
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
import { allByRole, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { defaultProfile, newWidget } from "../profile";
import { previewProfile } from "../preview/previewHost";
import type { DeviceLayout, Profile } from "../types";
import { DeviceCenter } from "./DeviceCenter";
import { PairDialog } from "./PairDialog";
import { openPairingEvent } from "./openDeviceCenter";

const defaultScopes: RemoteDeviceInfo["scopes"] = ["system", "media", "weather", "games", "homeAssistant", "agents"];
const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: defaultScopes, haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const tablet = (over: Partial<RemoteDeviceInfo> = {}) => device({ id: "dev-tablet-0001", name: "Küchentablet", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, connected: false, ...over });
const statusOf = (devices: RemoteDeviceInfo[], over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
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

/** The host: answers remote.status with `status`, applies remote.device.set to it (as the host does), removes devices
 * and records calls. `host.hold` keeps the answers to remote.device.set back until `release()`; `host.refuse` makes it
 * fail (run then answers undefined after its toast, as DeckActions does). */
let status: RemoteStatus;
const held: (() => void)[] = [];
const hostMode = { hold: false, refuse: false };
function host(initial: RemoteStatus) {
  status = initial;
  hostMode.hold = false; hostMode.refuse = false; held.length = 0;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "remote.status") return status;
    if (method === "remote.device.set") {
      if (hostMode.refuse) return undefined;
      // As the host: the grants of their own are stored off under "Nur ansehen" (RemoteController.SetDevice).
      const merged = (d: RemoteDeviceInfo) => {
        const next = { ...d, ...a } as RemoteDeviceInfo;
        return next.tier === "view" ? { ...next, haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false } : next;
      };
      const apply = () => { status = { ...status, devices: status.devices.map((d) => d.id === a.id ? merged(d) : d) }; return status; };
      if (hostMode.hold) return new Promise((resolve) => held.push(() => resolve(apply())));
      return apply();
    }
    if (method === "remote.device.remove") { status = { ...status, devices: status.devices.filter((d) => d.id !== a.id) }; return status; }
    if (method === "remote.device.identify") return true;
    // The card about the one-time raise is closed for good (the host clears it and sends the status).
    if (method === "remote.defaults") {
      if (a.noticeSeen === true) status = { ...status, grantsRaised: null };
      return { tier: "launch", scopes: [...allScopes], haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true };
    }
    return undefined;
  });
}
const allScopes: RemoteDeviceInfo["scopes"] = ["system", "media", "weather", "games", "homeAssistant", "agents", "calendar", "notes", "photos", "notifications",
  "discordVoice", "friends", "windows"];
const release = async () => { await act(async () => { for (const answer of held.splice(0)) answer(); }); await settle(); };
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const emitStatus = async (next: RemoteStatus) => {
  status = next;
  await act(async () => { for (const listener of [...remoteEvents.listeners]) listener(next); });
  await settle();
};
const frameOf = (scope: ParentNode) => scope.querySelector("iframe")!;
const frameSize = (scope: ParentNode) => `${frameOf(scope).style.width} × ${frameOf(scope).style.height}`;
const lastPreview = () => preview.configs[preview.configs.length - 1];
const layouts = () => fakeDeck.profile.deviceLayouts ?? [];
const checked = (name: string, scope: ParentNode) => (getByRole("switch", name, scope) as HTMLInputElement).checked;
/** A section of the side panel by its heading (the centre renders outside the document, so aria-labelledby is not read). */
const section = (scope: ParentNode, title: string) => {
  const found = [...scope.querySelectorAll<HTMLElement>("section.device-section")].find((s) => s.querySelector("h3")?.textContent === title);
  if (!found) throw new Error(`No section ${title}`);
  return found;
};

async function renderCenter(initial: RemoteStatus, profile = profileWith()) {
  fakeDeck.reset({ profile });
  host(initial);
  const shown = await render(<DeviceCenter />, { detached: true });
  await settle();
  return shown;
}
/** Taps a widget in the preview and hides it there. */
async function hideByTap(shown: HTMLElement, widgetId: string, name: string) {
  pick.id = widgetId;
  await click(shown.querySelector<HTMLElement>(".device-preview-pick")!);
  await click(getByRole("button", "Auf diesem Gerät ausblenden", getByRole("group", name, shown)));
}

beforeEach(() => { preview.configs.length = 0; remoteEvents.listeners.clear(); pick.id = null; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("device center", () => {
  it("bar lists devices and preview-only sizes", async () => {
    const shown = await renderCenter(statusOf([device({ scopes: ["system", "weather"] }), tablet()]));
    const devices = getByRole("radiogroup", "Geräte", shown);
    expect(allByRole("radio", devices).map(nameOf)).toEqual(["Testgerät, Handy, verbunden, Automatisch", "Küchentablet, Tablet, getrennt, Automatisch"]);
    // The connected device is chosen first; its settings are beside the preview, and the preview gets its data areas.
    expect(getByRole("radio", /^Testgerät/, shown).getAttribute("aria-checked")).toBe("true");
    expect(getByRole("heading", "Testgerät", shown)).toBeTruthy();
    expect(lastPreview().scopes).toEqual(["system", "weather"]);
    const sizes = getByRole("radiogroup", "Vorschau ohne Gerät", shown);
    expect(allByRole("radio", sizes).map(nameOf)).toEqual(["iPhone, 390 × 844", "Großes iPhone, 430 × 932", "Android, 412 × 915",
      "Kleines Android, 360 × 800", "iPad, 820 × 1180", "Großes iPad, 1032 × 1376", "Android-Tablet, 800 × 1280"]);
    // A typical size without a device: its real viewport, the Start dashboard automatically, the default data areas.
    await click(getByRole("radio", "iPad, 820 × 1180", sizes));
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
    // Another size for the same device, then back to the reported one.
    await click(getByRole("button", "Größe: wie Gerät", shown));
    await click(getByRole("radio", "Großes iPhone, 430 × 932", getByRole("radiogroup", "Größe", shown)));
    expect(frameSize(shown)).toBe("430px × 932px");
    await click(getByRole("button", "Größe: Großes iPhone", shown));
    await click(getByRole("radio", "wie Gerät, 393 × 852", getByRole("radiogroup", "Größe", shown)));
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
    // A device that is not connected cannot show its name; why is said to screen readers as well (finding C1-9).
    await click(getByRole("radio", /^Küchentablet/, shown));
    const identify = getByRole("button", "Identifizieren", shown) as HTMLButtonElement;
    expect(identify.disabled).toBe(true);
    expect(shown.querySelector(`[id="${identify.getAttribute("aria-describedby")}"]`)?.textContent).toBe("Nur wenn das Gerät verbunden ist.");
  });

  it("gives the focus back to the size button when a size is chosen or the list is closed", async () => {
    // Finding C1-9 (the centre renders outside the document here: the focus calls are watched instead).
    const focused = vi.spyOn(HTMLElement.prototype, "focus");
    const shown = await renderCenter(statusOf([device()]));
    const opener = getByRole("button", "Größe: wie Gerät", shown);
    await click(opener);
    focused.mockClear();
    await click(getByRole("radio", "Großes iPhone, 430 × 932", getByRole("radiogroup", "Größe", shown)));
    expect(focused.mock.contexts).toContain(getByRole("button", "Größe: Großes iPhone", shown));
    await click(getByRole("button", "Größe: Großes iPhone", shown));
    focused.mockClear();
    await key(getByRole("radiogroup", "Größe", shown), "Escape");
    expect(queryByRole("radiogroup", "Größe", shown)).toBeNull();
    expect(focused.mock.contexts).toContain(getByRole("button", "Größe: Großes iPhone", shown));
  });

  it("text size, orientation and standby go into the device's layout", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    await click(getByRole("button", "Textgröße erhöhen", shown));
    expect(layouts()[0].fontScale).toBe(1);
    await click(getByRole("radio", "Querformat", shown));
    expect(layouts()[0].orientation).toBe("landscape");
    await click(getByRole("switch", "Nacht abdunkeln", shown));
    await click(getByRole("radio", "Uhr", getByRole("radiogroup", "Bildschirmschoner", shown)));
    await click(getByRole("radio", "30 min", getByRole("radiogroup", "Bildschirmschoner nach", shown)));
    await click(getByRole("switch", "Pixelverschiebung", shown));
    // Night dimming is off by default: the switch turns it on.
    expect(layouts()[0].standby).toEqual({ dimNight: true, saver: "clock", saverMinutes: 30, shift: false });
    // Layout values never go to the host; the preview gets them with the profile.
    expect(calls("remote.device.set")).toEqual([]);
    expect(previewProfile(lastPreview().profile, lastPreview().layoutId).deviceLayouts![0]).toMatchObject({ fontScale: 1, orientation: "landscape" });
  });

  it("turns the preview to a fixed orientation chosen, also after it was turned by hand", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    const size = () => shown.querySelector(".device-preview-size")?.textContent;
    expect(size()).toBe("393 × 852");
    await click(getByRole("button", "Drehen", shown));
    expect(size()).toBe("852 × 393");
    await click(getByRole("radio", "Hochformat", shown));
    expect(size()).toBe("393 × 852");
    await click(getByRole("radio", "Querformat", shown));
    expect(size()).toBe("852 × 393");
    // Turned the other way by hand it stays so: the preview then shows the device's hint to turn it.
    await click(getByRole("button", "Drehen", shown));
    expect(size()).toBe("393 × 852");
  });

  it("renames and removes a device on the host", async () => {
    const shown = await renderCenter(statusOf([device(), tablet()]));
    const name = getByRole("textbox", "Name", shown);
    await type(name, "  Flurhandy ");
    await key(name, "Enter");
    await settle();
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", name: "Flurhandy" }]);
    expect(getByRole("heading", "Flurhandy", shown)).toBeTruthy();
    await click(getByRole("button", "Gerät entfernen", shown));
    const ask = getByRole("dialog", "„Flurhandy“ entfernen?");
    // The confirmation counts only after a moment (ConfirmActions).
    await new Promise((resolve) => setTimeout(resolve, 950));
    await click(getByRole("button", "Entfernen", ask));
    expect(calls("remote.device.remove")).toEqual([{ id: "dev-phone-0001" }]);
    // The next device takes its place.
    expect(getByRole("radio", /^Küchentablet/, shown).getAttribute("aria-checked")).toBe("true");
  });

  it("“PC-Aktionen” is a switch of its own under “Rechte” that brings “Bedienen” with it (R42, rights model)", async () => {
    const shown = await renderCenter(statusOf([device()]));
    const rights = section(shown, "Rechte");
    // Under "Nur ansehen" it is there (the way a phone names leads here) and never greyed out.
    const pcActions = () => getByRole("switch", "PC-Aktionen", rights) as HTMLInputElement;
    expect(pcActions().checked).toBe(false);
    expect(pcActions().disabled).toBe(false);
    expect(rights.textContent).toContain("Sperren, Bildschirme aus, Energie sparen, Ruhezustand, Abmelden, Neustart, Herunterfahren");
    await click(pcActions());
    // One change of the device entry, never the profile; "Bedienen" comes with it; the preview shows the PC actions as
    // the device will.
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", pcActions: true, tier: "control" }]);
    expect(calls("profile.save")).toEqual([]);
    expect(pcActions().checked).toBe(true);
    expect(checked("Bedienen", rights)).toBe(true);
    expect(lastPreview().rights).toEqual({ name: "Testgerät", tier: "control", haScripts: false, pcActions: true, pcControl: false, discordControl: false, agentApprovals: false });
    // On: the same Wi-Fi note as for "Programme und Shortcuts starten" (review M3).
    expect(rights.textContent).toContain("Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.");
    // "Bedienen" off is "Nur ansehen": every right of its own off (the host stores them off then, review I-2), and
    // "Bedienen" again does not bring it back.
    await click(getByRole("switch", "Bedienen", rights));
    expect(pcActions().checked).toBe(false);
    expect(rights.textContent).not.toContain("Im WLAN ist die Verbindung unverschlüsselt.");
    await click(getByRole("switch", "Bedienen", rights));
    expect(pcActions().checked).toBe(false);
  });

  it("rightsListAllowAllTurnsEverythingOn", async () => {
    const shown = await renderCenter(statusOf([device()]));
    const rights = section(shown, "Rechte");
    // One list of switches in the order of the rights model, the same words as the pairing dialog; none greyed out.
    expect(allByRole("switch", rights).map(nameOf)).toEqual(["Bedienen", "Home-Assistant-Skripte und Szenen", "Programme und Shortcuts starten",
      "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben"]);
    expect(allByRole("switch", rights).map((s) => [(s as HTMLInputElement).checked, (s as HTMLInputElement).disabled])).toEqual(Array(7).fill([false, false]));
    expect(getByRole("heading", "Was darf dieses Gerät?", rights)).toBeTruthy();
    // "KI-Freigaben" has its short note about Wi-Fi right below it.
    const hint = rights.querySelector<HTMLElement>(".rights-hint")!;
    expect(hint.textContent).toBe("Im WLAN gehen Befehle und Pfade der Anfragen unverschlüsselt übers Netz – nur im eigenen Heimnetz, am sichersten per USB-Kabel mit der EmberDeck-App.");
    expect(hint.previousElementSibling?.textContent).toContain("KI-Freigaben");
    await click(getByRole("button", "Alles erlauben", rights));
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true,
      discordControl: true, agentApprovals: true }]);
    expect(allByRole("switch", rights).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(allByRole("switch", section(shown, "Datenbereiche")).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(lastPreview().rights).toEqual({ name: "Testgerät", tier: "launch", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true });
    expect(shown.querySelector(".device-panel-head p")!.textContent).toContain("Alles erlaubt");
    // A right of its own ticked on "Nur ansehen" brings "Bedienen" with it.
    cleanup();
    const again = await renderCenter(statusOf([device()]));
    await click(getByRole("switch", "KI-Freigaben", section(again, "Rechte")));
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-phone-0001", agentApprovals: true, tier: "control" });
    expect(checked("Bedienen", section(again, "Rechte"))).toBe(true);
  });

  it("viewOnlyButtonTurnsEverythingOff", async () => {
    const everything = device({ tier: "launch", scopes: allScopes, haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true });
    const shown = await renderCenter(statusOf([everything]));
    const rights = section(shown, "Rechte");
    expect(allByRole("switch", rights).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    await click(getByRole("button", "Nur ansehen", rights));
    // Every right off in one change; what the device may see stays.
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", tier: "view", haScripts: false, pcActions: false, pcControl: false,
      discordControl: false, agentApprovals: false }]);
    expect(allByRole("switch", rights).some((s) => (s as HTMLInputElement).checked)).toBe(false);
    expect(allByRole("switch", section(shown, "Datenbereiche")).every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(shown.querySelector(".device-panel-head p")!.textContent).toContain("Nur ansehen");
    expect(lastPreview().rights?.tier).toBe("view");
  });

  it("migrationNoticeShowsOnce", async () => {
    const shown = await renderCenter(statusOf([device(), tablet()], { grantsRaised: 2 }));
    const card = () => shown.querySelector<HTMLElement>(".device-raised");
    expect(card()?.getAttribute("role")).toBe("note");
    expect(card()!.textContent).toContain("Handys und Tablets dürfen jetzt alles");
    expect(card()!.textContent).toContain("Mit diesem Update dürfen 2 gekoppelte Geräte alles.");
    expect(card()!.textContent).toContain("Standard für neue Geräte: Einstellungen → Handy & Tablet.");
    // "Zu den Rechten" goes to the section of the chosen device.
    const focused = vi.spyOn(HTMLElement.prototype, "focus");
    await click(getByRole("button", "Zu den Rechten", card()!));
    expect((focused.mock.contexts.at(-1) as HTMLElement | undefined)?.textContent).toBe("Rechte");
    // Closed: the host is told once, the card goes and does not come back – not with the next status, not on another
    // device, not in a new device centre.
    await click(getByRole("button", "Schließen", card()!));
    expect(calls("remote.defaults")).toEqual([{ noticeSeen: true }]);
    expect(card()).toBeNull();
    await emitStatus(statusOf([device(), tablet()]));
    await click(getByRole("radio", /^Küchentablet/, shown));
    expect(card()).toBeNull();
    cleanup();
    const later = await renderCenter(statusOf([device()]));
    expect(later.querySelector(".device-raised")).toBeNull();
    expect(calls("remote.defaults")).toEqual([]);
  });

  it("reaches “Rechte” and “Datenbereiche” from the top of the panel (R43)", async () => {
    const shown = await renderCenter(statusOf([device()]));
    const jump = shown.querySelector<HTMLElement>('nav[aria-label="Abschnitte"]')!;
    expect(allByRole("button", jump).map(nameOf)).toEqual(["Rechte", "Datenbereiche", "Layout", "Anzeige", "Standby"]);
    // Both are sections of their own, with their heading.
    expect(section(shown, "Rechte")).toBeTruthy();
    const scopes = section(shown, "Datenbereiche");
    expect(getByRole("switch", "Discord-Sprachkanal", scopes)).toBeTruthy();
    // Every data area works on the device since lane L8c (notifications too): no "no effect yet" note any more.
    expect(getByRole("switch", "Mitteilungen", scopes)).toBeTruthy();
    expect(scopes.textContent).not.toContain("Noch ohne Wirkung");
    // A tap takes the focus to the section's heading (the centre renders outside the document here: the call counts).
    const focused = vi.spyOn(HTMLElement.prototype, "focus");
    await click(getByRole("button", "Datenbereiche", jump));
    expect((focused.mock.contexts.at(-1) as HTMLElement | undefined)?.textContent).toBe("Datenbereiche");
  });

  it("says in the list of widgets why one is missing on the device (review M6)", async () => {
    const profile = profileWith();
    profile.layouts.standard[0].widgets.push({ ...newWidget("oled", 8, 0), id: "w-oled" }, { ...newWidget("notifications", 0, 4), h: 2, id: "w-notifications" });
    const shown = await renderCenter(statusOf([device()]), profile);
    const list = shown.querySelector<HTMLElement>(".device-hidden-list")!;
    // Every dashboard widget works on a device behind a right or data area (E10): OLED protection with the right
    // "PC-Steuerung" (lane L8a), notifications with their data area (lane L8c) – this device holds neither.
    expect(list.textContent).toContain("OLED-SchutzFür dieses Gerät nicht freigegeben");
    expect(list.textContent).toContain("MitteilungenFür dieses Gerät nicht freigegeben");
    expect(list.textContent).not.toContain("Auf dem PC verfügbar");
  });

  it("keeps the chosen device when another one connects, and the remove question stays with its device", async () => {
    const shown = await renderCenter(statusOf([device({ connected: false }), tablet({ connected: false })]));
    expect(getByRole("radio", /^Testgerät/, shown).getAttribute("aria-checked")).toBe("true");
    await click(getByRole("button", "Gerät entfernen", shown));
    // The tablet connects: neither the preview nor the settings nor the open question move to it.
    await emitStatus(statusOf([device({ connected: false }), tablet({ connected: true })]));
    expect(getByRole("radio", /^Testgerät/, shown).getAttribute("aria-checked")).toBe("true");
    expect(getByRole("heading", "Testgerät", shown)).toBeTruthy();
    const ask = getByRole("dialog", "„Testgerät“ entfernen?");
    await new Promise((resolve) => setTimeout(resolve, 950));
    await click(getByRole("button", "Entfernen", ask));
    expect(calls("remote.device.remove")).toEqual([{ id: "dev-phone-0001" }]);
  });

  it("moves from the size shown without devices to the first device paired, but keeps a size someone picked", async () => {
    const shown = await renderCenter(statusOf([]));
    expect(getByRole("radio", "iPhone, 390 × 844", shown).getAttribute("aria-checked")).toBe("true");
    await emitStatus(statusOf([device()]));
    expect(getByRole("radio", /^Testgerät/, shown).getAttribute("aria-checked")).toBe("true");
    expect(getByRole("heading", "Testgerät", shown)).toBeTruthy();
    // A size picked by hand stays when another device is paired.
    await click(getByRole("radio", "iPad, 820 × 1180", shown));
    await emitStatus(statusOf([device(), tablet()]));
    expect(getByRole("radio", "iPad, 820 × 1180", shown).getAttribute("aria-checked")).toBe("true");
  });

  it("an open remove question closes when another device is chosen", async () => {
    const shown = await renderCenter(statusOf([device(), tablet()]));
    await click(getByRole("button", "Gerät entfernen", shown));
    expect(queryByRole("dialog", "„Testgerät“ entfernen?")).not.toBeNull();
    await click(getByRole("radio", /^Küchentablet/, shown));
    expect(queryByRole("dialog", "„Testgerät“ entfernen?")).toBeNull();
    expect(calls("remote.device.remove")).toEqual([]);
  });
});

describe("hiding widgets per device", () => {
  it("hide toggle updates hidden list and preview", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    expect(lastPreview().layoutId).toBe("dl-phone");
    expect(shown.querySelector("summary")!.textContent).toBe("Ausgeblendet: keine Widgets");
    expect(checked("Wetter", shown)).toBe(true);
    await click(getByRole("switch", "Wetter", shown));
    // The layout in the profile (the host sends it to the connected device), the list and the preview follow at once.
    expect(layouts()[0].hidden).toEqual(["w-weather"]);
    expect(calls("remote.device.set")).toEqual([]);
    expect(checked("Wetter", shown)).toBe(false);
    expect(shown.querySelector("summary")!.textContent).toBe("Ausgeblendet: 1 Widget");
    expect(previewProfile(lastPreview().profile, lastPreview().layoutId).deviceLayouts![0].hidden).toEqual(["w-weather"]);
    // And back.
    await click(getByRole("switch", "Wetter", shown));
    expect(layouts()[0].hidden).toEqual([]);
    expect(previewProfile(lastPreview().profile, lastPreview().layoutId).deviceLayouts![0].hidden).toEqual([]);
  });

  it("a tap on a widget in the preview offers to hide it on this device", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout()]));
    const layer = shown.querySelector<HTMLElement>(".device-preview-pick")!;
    // Nothing under the tap: no menu.
    await click(layer);
    expect(queryByRole("group", "Wetter", shown)).toBeNull();
    await hideByTap(shown, "w-weather", "Wetter");
    expect(layouts()[0].hidden).toEqual(["w-weather"]);
    expect(queryByRole("group", "Wetter", shown)).toBeNull();
    // The message offers to take it back.
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("„Wetter“ ist auf „Testgerät“ ausgeblendet.");
    act(() => action!.run());
    expect(layouts()[0].hidden).toEqual([]);
  });

  it("undo after a tap on a device without a layout changes the layout made for it, no second one", async () => {
    const shown = await renderCenter(statusOf([device()]));
    await hideByTap(shown, "w-weather", "Wetter");
    await settle();
    expect(layouts()).toHaveLength(1);
    const [created] = layouts();
    expect(created.hidden).toEqual(["w-weather"]);
    const [, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    act(() => action!.run());
    await settle();
    expect(layouts()).toHaveLength(1);
    expect(layouts()[0]).toMatchObject({ id: created.id, hidden: [] });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: created.id }]);
  });

  it("the first change of a device without a layout creates its layout and assigns it", async () => {
    const shown = await renderCenter(statusOf([device()]));
    expect(lastPreview().layoutId).toBeNull();
    await click(getByRole("switch", "Wetter", shown));
    const [created] = layouts();
    expect(created).toMatchObject({ name: "Testgerät", form: "phone", mode: "auto", hidden: ["w-weather"] });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: created.id }]);
    await settle();
    expect(lastPreview().layoutId).toBe(created.id);
    // Device values go to the host, not into the profile.
    await click(getByRole("switch", "Bedienen", shown));
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-phone-0001", tier: "control" });
  });

  it("two changes before the host answers go into one new layout", async () => {
    const shown = await renderCenter(statusOf([device()]));
    hostMode.hold = true;
    await click(getByRole("switch", "Wetter", shown));
    await click(getByRole("button", "Textgröße erhöhen", shown));
    await hideByTap(shown, "w-clock", "Uhr & Datum");
    // The preview already shows the new layout while the assignment is on its way.
    expect(layouts()).toHaveLength(1);
    expect(lastPreview().layoutId).toBe(layouts()[0].id);
    await release();
    expect(layouts()).toHaveLength(1);
    expect(layouts()[0]).toMatchObject({ hidden: ["w-weather", "w-clock"], fontScale: 1 });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: layouts()[0].id }]);
    expect(status.devices[0].layoutId).toBe(layouts()[0].id);
  });

  it("a refused assignment leaves the profile as it was", async () => {
    const shown = await renderCenter(statusOf([device()]));
    hostMode.refuse = true;
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    expect(layouts()).toEqual([]);
    expect(lastPreview().layoutId).toBeNull();
    expect(checked("Wetter", shown)).toBe(true);
  });

  it("shared layout shows chip and offers own layout", async () => {
    const shared = layout({ id: "dl-shared", name: "Gemeinsam", hidden: ["w-clock"] });
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-shared" }), device({ id: "dev-phone-0002", name: "Zweites Handy", layoutId: "dl-shared" })]),
      profileWith([shared]));
    expect(shown.querySelector(".device-shared-chip")!.textContent).toBe("gilt für 2 Geräte");
    await click(getByRole("button", "Eigenes Layout für dieses Gerät", shown));
    const own = layouts().find((l) => l.id !== "dl-shared")!;
    // A copy of the shared layout, used by this device only; the other device keeps the shared one.
    expect(own).toMatchObject({ name: "Testgerät", form: "phone", mode: "auto", hidden: ["w-clock"] });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: own.id }]);
    await settle();
    expect(shown.querySelector(".device-shared-chip")).toBeNull();
    expect(status.devices.find((d) => d.id === "dev-phone-0002")!.layoutId).toBe("dl-shared");
    // Back to the shared layout: the copy this centre made for the device is used by no device and goes, with undo.
    await click(getByRole("radio", /^Gemeinsam/, getByRole("radiogroup", "Layout verwenden", shown)));
    await settle();
    expect(layouts().map((l) => l.id)).toEqual(["dl-shared"]);
    expect(status.devices[0].layoutId).toBe("dl-shared");
    expect(fakeDeck.actions.toast.mock.calls.at(-1)![0]).toBe("Layout „Testgerät“ entfernt.");
  });
});

describe("leaving and deleting layouts (ruling R31)", () => {
  const custom = layout({ id: "dl-custom", name: "Eigene Seiten", mode: "custom", hidden: [],
    pages: [{ id: "page-own", name: "Eigene", widgets: [{ ...newWidget("clock"), id: "w-own-clock" }] }] });
  const useLayout = (shown: HTMLElement, name: RegExp) => click(getByRole("radio", name, getByRole("radiogroup", "Layout verwenden", shown)));

  it("leaving a layout the centre did not make keeps it, also a custom one with its own pages", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom, layout()]));
    await useLayout(shown, /^Ohne eigenes Layout/);
    await settle();
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: null }]);
    expect(layouts().map((l) => l.id)).toEqual(["dl-custom", "dl-phone"]);
    expect(layouts()[0].pages![0].widgets.map((w) => w.id)).toEqual(["w-own-clock"]);
    expect(fakeDeck.actions.toast.mock.calls.map(([text]) => text)).not.toContain("Layout „Eigene Seiten“ entfernt.");
    expect(lastPreview().layoutId).toBeNull();
  });

  it("the layout the centre just made goes when its device leaves it, and undo brings layout and assignment back", async () => {
    const shown = await renderCenter(statusOf([device()]));
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    const [made] = layouts();
    await useLayout(shown, /^Ohne eigenes Layout/);
    await settle();
    expect(layouts()).toEqual([]);
    expect(status.devices[0].layoutId).toBeNull();
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("Layout „Testgerät“ entfernt.");
    expect(action!.label).toBe("Rückgängig");
    await act(async () => { action!.run(); });
    await settle();
    expect(layouts()).toEqual([made]);
    expect(status.devices[0].layoutId).toBe(made.id);
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-phone-0001", layoutId: made.id });
    expect(lastPreview().layoutId).toBe(made.id);
  });

  it("a layout made in this session and given its own pages stays when its device leaves it", async () => {
    // Finding C1-7: own pages are work the person did; only a still automatic layout made here goes by itself.
    const shown = await renderCenter(statusOf([device()]));
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    const [made] = layouts();
    await act(async () => { fakeDeck.actions.update((p) => { const own = p.deviceLayouts!.find((l) => l.id === made.id)!; own.mode = "custom"; own.pages = custom.pages; }); });
    await settle();
    fakeDeck.actions.toast.mockClear();
    await useLayout(shown, /^Ohne eigenes Layout/);
    await settle();
    expect(status.devices[0].layoutId).toBeNull();
    expect(layouts().map((l) => l.id)).toEqual([made.id]);
    expect(fakeDeck.actions.toast.mock.calls.map(([text]) => text)).not.toContain("Layout „Testgerät“ entfernt.");
  });

  it("at the limit of 8 every unused layout can be deleted, also those of the other form", async () => {
    // Finding C1-5: seven tablet layouts and a phone: from the phone's panel the way out did not exist.
    const tablets = Array.from({ length: 7 }, (_, i) => layout({ id: `dl-tablet-${i}`, name: `Tablet ${i + 1}`, form: "tablet" }));
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout(), ...tablets]));
    expect(layouts()).toHaveLength(8);
    expect(shown.textContent).toContain("Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes Layout lässt sich hier löschen.");
    const unused = shown.querySelector<HTMLElement>(".device-layout-unused")!;
    expect(unused.textContent).toContain("Ungenutzte Layouts für Tablets");
    await click(getByRole("button", "Layout „Tablet 3“ löschen", unused));
    const ask = getByRole("dialog", "Layout „Tablet 3“ löschen?");
    await new Promise((resolve) => setTimeout(resolve, 950));
    await click(getByRole("button", "Löschen", ask));
    expect(layouts()).toHaveLength(7);
    expect(layouts().some((l) => l.id === "dl-tablet-2")).toBe(false);
    // Below the limit the list goes again.
    await settle();
    expect(shown.querySelector(".device-layout-unused")).toBeNull();
  });

  it("A leaves the layout made for it while B uses it: the layout stays", async () => {
    const shown = await renderCenter(statusOf([device(), device({ id: "dev-phone-0002", name: "Zweites Handy", connected: false })]));
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    const [made] = layouts();
    // B takes the same layout.
    await click(getByRole("radio", /^Zweites Handy/, shown));
    await useLayout(shown, /^Testgerät/);
    await settle();
    expect(status.devices[1].layoutId).toBe(made.id);
    // A leaves it.
    await click(getByRole("radio", /^Testgerät/, getByRole("radiogroup", "Geräte", shown)));
    await useLayout(shown, /^Ohne eigenes Layout/);
    await settle();
    expect(status.devices[0].layoutId).toBeNull();
    expect(layouts().map((l) => l.id)).toEqual([made.id]);
  });

  it("deletes a layout no device uses after asking, with undo; a layout in use offers no delete", async () => {
    const old = layout({ id: "dl-old", name: "Altes Handy", hidden: ["w-clock"] });
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout(), old]));
    const list = getByRole("radiogroup", "Layout verwenden", shown);
    expect(queryByRole("button", "Layout „Handy“ löschen", list)).toBeNull();
    await click(getByRole("button", "Layout „Altes Handy“ löschen", list));
    const ask = getByRole("dialog", "Layout „Altes Handy“ löschen?");
    expect(layouts()).toHaveLength(2);
    await new Promise((resolve) => setTimeout(resolve, 950));
    await click(getByRole("button", "Löschen", ask));
    expect(layouts().map((l) => l.id)).toEqual(["dl-phone"]);
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("Layout „Altes Handy“ entfernt.");
    await act(async () => { action!.run(); });
    expect(layouts()).toEqual([layout(), old]);
    // Deleting assigns nothing, and undo assigns nothing either.
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("arrow keys on a delete button leave the chosen layout alone; on a radio they move it", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([layout(), layout({ id: "dl-old", name: "Altes Handy" })]));
    const list = getByRole("radiogroup", "Layout verwenden", shown);
    const remove = getByRole("button", "Layout „Altes Handy“ löschen", list);
    await focus(remove);
    await key(remove, "ArrowDown");
    await key(remove, "ArrowUp");
    await settle();
    expect(calls("remote.device.set")).toEqual([]);
    expect(getByRole("radio", /^Handy/, list).getAttribute("aria-checked")).toBe("true");
    // On a radio the same key chooses another layout. (The centre renders outside the document here, so the focus does
    // not count and the group starts from its first radio; which one it reaches is radioGroup.ts's own business.)
    const chosen = getByRole("radio", /^Handy/, list);
    await key(chosen, "ArrowDown");
    await settle();
    expect(calls("remote.device.set")).toHaveLength(1);
  });

  it("undo gives the layout back to its device only while the device has not moved on", async () => {
    const other = layout({ id: "dl-other", name: "Anderes Layout" });
    const shown = await renderCenter(statusOf([device()]), profileWith([other]));
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    const made = layouts().find((l) => l.id !== "dl-other")!;
    await useLayout(shown, /^Ohne eigenes Layout/);
    await settle();
    const [, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    // Meanwhile the device takes another layout: undo brings the layout back but leaves the device where it is.
    await useLayout(shown, /^Anderes Layout/);
    await settle();
    const before = calls("remote.device.set").length;
    await act(async () => { action!.run(); });
    await settle();
    expect(layouts().map((l) => l.id).sort()).toEqual(["dl-other", made.id].sort());
    expect(calls("remote.device.set")).toHaveLength(before);
    expect(status.devices[0].layoutId).toBe("dl-other");
  });

  it("undo refuses at the limit of 8 layouts", async () => {
    const tablets = Array.from({ length: 7 }, (_, i) => layout({ id: `dl-tablet-${i}`, name: `Tablet ${i + 1}`, form: "tablet" }));
    const shown = await renderCenter(statusOf([device(), device({ id: "dev-phone-0002", name: "Zweites Handy", connected: false })]), profileWith(tablets));
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    expect(layouts()).toHaveLength(8);
    await useLayout(shown, /^Ohne eigenes Layout/);
    await settle();
    expect(layouts()).toHaveLength(7);
    const [, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    // The second phone's first change takes the free place.
    await click(getByRole("radio", /^Zweites Handy/, shown));
    await click(getByRole("switch", "Wetter", shown));
    await settle();
    expect(layouts()).toHaveLength(8);
    await act(async () => { action!.run(); });
    expect(layouts()).toHaveLength(8);
    expect(fakeDeck.actions.toast.mock.calls.at(-1)![0]).toBe("Höchstens 8 Geräte-Layouts sind möglich. Ein ungenutztes Layout löschst du in der Gerätezentrale unter „Layout“.");
  });
});

describe("why the devices cannot connect", () => {
  it("names the reason of a stopped server with the way to the settings", async () => {
    const shown = await renderCenter(statusOf([device({ connected: false })], { listening: false, reason: "publicProfile", category: "public" }));
    const hint = getByRole("status", undefined, shown.querySelector(".device-hints")!);
    // The settings' wording (devices/statusLine.ts): switched on, not reachable, and why.
    expect(hint.textContent).toContain("Eingeschaltet, aber noch nicht erreichbar: Das Netzwerk ist in Windows „Öffentlich“.");
    const asked = vi.fn();
    window.addEventListener("emberdeck:open-settings", asked);
    await click(getByRole("button", "Handy & Tablet öffnen", hint));
    window.removeEventListener("emberdeck:open-settings", asked);
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toBe("remote");
    // Ready again: the line goes.
    await emitStatus(statusOf([device()]));
    expect(shown.querySelector(".device-hints")).toBeNull();
  });

  it("says that devices on the USB cable go on working while only the Wi-Fi does not reach the PC", async () => {
    // Finding C1-8.
    const usbOn: RemoteStatus["usb"] = { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: true };
    const shown = await renderCenter(statusOf([device({ connected: false })], { listening: false, reason: "publicProfile", category: "public", usb: usbOn }));
    const hint = getByRole("status", undefined, shown.querySelector(".device-hints")!);
    expect(hint.textContent).toContain("Eingeschaltet, aber noch nicht erreichbar: Das Netzwerk ist in Windows „Öffentlich“.");
    expect(hint.textContent).toContain("Per USB-Kabel verbundene Geräte funktionieren weiter.");
    // Without the cable listener: not said.
    await emitStatus(statusOf([device({ connected: false })], { listening: false, reason: "publicProfile", category: "public" }));
    expect(shown.querySelector(".device-hints")!.textContent).not.toContain("Per USB-Kabel");
  });

  it("keeps the hint after the PC's address changed until the next pairing", async () => {
    const shown = await renderCenter(statusOf([device({ connected: false })], { addressChangedAt: "2026-12-13T09:00:00Z" }));
    const hint = getByRole("note", undefined, shown.querySelector(".device-hints")!);
    expect(hint.textContent).toContain("Die Adresse des PCs hat sich geändert.");
    const asked = vi.fn();
    window.addEventListener(openPairingEvent, asked);
    await click(getByRole("button", "Gerät koppeln", hint));
    window.removeEventListener(openPairingEvent, asked);
    expect(asked).toHaveBeenCalledTimes(1);
    // The host clears it with the next pairing.
    await emitStatus(statusOf([device()]));
    expect(shown.querySelector(".device-hints")).toBeNull();
  });

  it("says that paused devices stay paired while EmberDeck shows on the second screen only", async () => {
    const shown = await renderCenter(statusOf([device({ connected: false })], { usage: "panel", listening: false, reason: "off" }));
    const hint = getByRole("status", undefined, shown.querySelector(".device-hints")!);
    expect(hint.textContent).toContain("Aus. EmberDeck zeigt nur auf dem zweiten Bildschirm. Gekoppelte Geräte sind pausiert und bleiben gekoppelt.");
  });
});

describe("pairing dialog", () => {
  const pairingAt = (now: number) => ({ url: "http://192.0.2.20:47823/#pair=TESTSECRET", code: "ABCD-EFGH-JKMN-PQRS",
    expires: new Date(now + 120_000).toISOString(), manualExpires: new Date(now + 600_000).toISOString() });
  /** The host answers remote.pair.start with a pairing (after `wait` until released, when given). */
  function pairingHost(initial: RemoteStatus, { hold = false, url }: { hold?: boolean; url?: string } = {}) {
    host(initial);
    const run = fakeDeck.actions.run.getMockImplementation()!;
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "remote.pair.start") {
        const answer = () => { status = { ...status, pairing: { ...pairingAt(Date.now()), ...(url ? { url } : {}) } }; return status; };
        return hold ? new Promise((resolve) => held.push(() => resolve(answer()))) : answer();
      }
      return run(method, args);
    });
  }

  it("pair dialog counts down and shows detected form", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
    fakeDeck.reset({ profile: profileWith() });
    pairingHost(statusOf([device()]));
    const onSetUp = vi.fn();
    await render(<PairDialog onClose={() => undefined} onSetUp={onSetUp} />);
    await settle();
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(getByRole("progressbar", "QR-Code gültig").getAttribute("aria-valuenow")).toBe("120");
    expect(document.body.textContent).toContain("Noch 120 s gültig");
    expect(document.body.textContent).toContain("ABCD-EFGH-JKMN-PQRS");
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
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

  it("\"Einrichten\" shows the new device in a centre that opens with it (dialog of Beides) and in an open one", async () => {
    // With "Beides" the centre is a dialog that mounts with the device asked for: it must win over the centre's own
    // first choice (the first connected device), from the first render on, never after the first device's preview.
    fakeDeck.reset({ profile: profileWith() });
    const paired = tablet({ id: "dev-tablet-0002", name: "Neues Tablet", connected: true });
    host(statusOf([device(), paired], { usage: "both" }));
    const shown = await render(<DeviceCenter prefer="dev-tablet-0002" openCount={1} />, { detached: true });
    await settle();
    expect(getByRole("radio", /^Neues Tablet/, shown).getAttribute("aria-checked")).toBe("true");
    expect(getByRole("radio", /^Testgerät/, shown).getAttribute("aria-checked")).toBe("false");
    expect(getByRole("heading", "Neues Tablet", shown)).toBeTruthy();
    // The preview never showed the first device (before the list is read it may show the typical size, no device).
    expect(lastPreview().rights?.name).toBe("Neues Tablet");
    expect(preview.configs.some((config) => config.rights?.name === "Testgerät")).toBe(false);
    // It stays chosen when the list changes later (another device connects) ...
    await emitStatus({ ...status, devices: [device(), paired, device({ id: "dev-phone-0003", name: "Drittes" })] });
    expect(getByRole("radio", /^Neues Tablet/, shown).getAttribute("aria-checked")).toBe("true");
    // ... and a later "Einrichten" in the open centre (usage "devices": it stays mounted) moves to that device.
    await render(<DeviceCenter prefer="dev-phone-0003" openCount={2} />, { detached: true });
    await settle();
    expect(getByRole("radio", /^Drittes/, shown).getAttribute("aria-checked")).toBe("true");
    // A device asked for that is not in the list yet: the centre's own choice stands in until it arrives.
    await render(<DeviceCenter prefer="dev-phone-0004" openCount={3} />, { detached: true });
    await settle();
    expect(getByRole("radio", /^Drittes/, shown).getAttribute("aria-checked")).toBe("true");
    await emitStatus({ ...status, devices: [...status.devices, device({ id: "dev-phone-0004", name: "Viertes" })] });
    expect(getByRole("radio", /^Viertes/, shown).getAttribute("aria-checked")).toBe("true");
  });

  it("closing before a device paired ends the pairing window; an expired QR code offers a new one", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
    fakeDeck.reset({ profile: profileWith() });
    pairingHost(statusOf([]));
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

  it("closing while the pairing is still starting ends it too, and so does leaving without closing", async () => {
    fakeDeck.reset({ profile: profileWith() });
    pairingHost(statusOf([]), { hold: true });
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(document.body.textContent).toContain("Die Kopplung wird gestartet …");
    await click(getByRole("button", "Schließen"));
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    // StrictMode's trial remount ended nothing; the dialog going away with its window does (once).
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}]);

    pairingHost(statusOf([]));
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}, {}]);
  });

  it("shows the address of an IPv6 pairing link with its brackets", async () => {
    fakeDeck.reset({ profile: profileWith() });
    pairingHost(statusOf([], { address: "fd00::20" }), { url: "http://[fd00::20]:47823/#pair=TESTSECRET" });
    await render(<PairDialog onClose={() => undefined} onSetUp={() => undefined} />);
    await settle();
    expect(document.querySelector(".device-pair-address")!.textContent).toBe("http://[fd00::20]:47823");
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
