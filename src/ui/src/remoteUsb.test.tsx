// Component tests (happy-dom, no host): Einstellungen → Handy & Tablet → "Per USB (Android)", the USB assistant (R37).
// The switch is the one click (with no adb the host loads Google's tools; the text says so), then the live checklist
// moves on: tool, phone on the cable, "zulassen", the EmberDeck app (installed by itself, opened and paired with one tap),
// done with the optional launch tier. The app is the only way: nothing opens a browser on the phone. Every adb, download
// and device state is said as it is (a device paired over the network: "Nur per USB-Kabel."); "adb-Ordner wählen" waits
// under "Erweitert". The host is a stand-in keeping one status (the contract in commands.ts); serial numbers, models and
// addresses are invented, nothing is downloaded.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const remoteEvents = vi.hoisted(() => ({ status: new Set<(status: unknown) => void>() }));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
vi.mock("./remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (fn: (status: unknown) => void) => { remoteEvents.status.add(fn); return () => { remoteEvents.status.delete(fn); }; },
  onRemoteOpen: () => () => undefined,
}));

import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { NO_DEVICE_HINT_MS } from "./dialogs/RemoteUsb";
import type { RemoteDeviceInfo, RemoteStatus, RemoteUsbStatus } from "./commands";
import type { Monitor } from "./types";

const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
const usbOf = (over: Partial<RemoteUsbStatus> = {}): RemoteUsbStatus =>
  ({ enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: false, ...over });
const status = (usb: Partial<RemoteUsbStatus> = {}, over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok",
  category: "private", isolated: false, startHidden: true, pairing: null, devices: [], interfaces: [], interfaceId: null,
  addressChangedAt: null, usb: usbOf(usb), ...over,
});
const phone = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-usb-0001", name: "Testmodell", form: "phone", tier: "control", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null, viewport: null,
  connected: true, secure: true, pairedAt: "2026-12-13T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", lastClient: "app 1.0.0 · WebView 124", ...over,
});

let current: RemoteStatus;
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
async function hostSends(next: RemoteStatus) {
  current = next;
  await act(async () => { for (const listener of remoteEvents.status) listener(next); });
  await settle();
}

beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors: [monitor] } });
  current = status({ enabled: false, listening: false, adb: "unknown", source: null });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
    if (method === "remote.status") return current;
    // Switched on with no adb: the host starts the download itself (the switch is the consent).
    if (method === "remote.usb") { current = status(a.enabled ? { adb: "missing", source: null, download: { state: "running", done: 0, total: 0, error: null } } : { enabled: false, listening: false }); return current; }
    if (method === "remote.adb.choose") { current = status({ adb: "ok", source: "chosen" }); return current; }
    if (method === "remote.adb.download") { current = status({ adb: "missing", source: null, download: { state: "running", done: 0, total: 0, error: null } }); return current; }
    if (method === "remote.adb.cancel") { current = status({ adb: "missing", source: null, download: null }); return current; }
    if (method === "remote.app.open") { current = { ...current, usb: { ...current.usb, opened: { serial: String(a.serial), ok: true, state: "opening" } } }; return { ok: true }; }
    if (method === "remote.device.set") { current = { ...current, devices: current.devices.map((d) => d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d) }; return current; }
    return undefined;
  });
});
afterEach(() => { cleanup(); remoteEvents.status.clear(); vi.useRealTimers(); });

/** Step 4 once the pairing with the opening's own secret arrived. */
const CONFIRMED = "Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und bestätige erst dann.";
const section = () => getByRole("heading", "Per USB (Android)").closest("section")!;
const line = () => section().querySelector<HTMLElement>('[role="status"]')!;
const steps = () => [...section().querySelectorAll<HTMLElement>(".usb-step")];
const states = () => steps().map((s) => s.dataset.state);
const step = (title: string) => steps().find((s) => s.querySelector("strong")?.textContent === title)!;
const open = () => render(<SettingsDialog mode="standard" initialTab="remote" onClose={vi.fn()} actions={null} />);

type CableApp = NonNullable<RemoteUsbStatus["devices"][number]["app"]>;
const cablePhone = (app?: CableApp) => ({ serial: "TESTSERIAL01", state: "device" as const, model: "Testmodell", reversed: true, ...(app === undefined ? {} : { app }) });
const withApp = (app: CableApp, over: Partial<RemoteStatus> = {}) =>
  status({ reverse: true, devices: [cablePhone(app)] }, { appAutoUpdate: true, ...over });
/** The app is there and the host saw this of the last opening. */
const withOpened = (state: NonNullable<NonNullable<RemoteUsbStatus["opened"]>["state"]>, code: string | null = null) =>
  status({ reverse: true, devices: [cablePhone({ state: "current", installed: 1, shipped: 1 })], opened: { serial: "TESTSERIAL01", ok: state !== "failed", state, code } });
const appStep = () => step("EmberDeck-App");

describe("USB assistant", () => {
  it("offers a saved orientation for the Android app paired directly in settings", async () => {
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] },
      { devices: [phone({ lastClient: "app 1.0.0 · WebView 124" })] });
    await open();
    const landscape = getByRole("radio", "Querformat", step("Fertig"));
    await click(landscape);
    expect(calls("remote.device.set")).toEqual([{ id: "dev-usb-0001", preferredOrientation: "landscape" }]);
    expect(landscape.getAttribute("aria-checked")).toBe("true");
  });

  it("the switch is the one click: it says it loads the tool from Google, with the licence", async () => {
    await open();
    const usb = getByRole("switch", "USB-Verbindung erlauben", section()) as HTMLInputElement;
    expect(usb.checked).toBe(false);
    expect(section().textContent).toContain("So kommt die EmberDeck-App aufs Handy. Fehlt das Android-Werkzeug, lädt EmberDeck es von Google (ca. 8\u00a0MB).");
    expect(section().textContent).toContain("Mit dem Laden gelten die Lizenzbedingungen von Google für die Android SDK Platform-Tools.");
    await click(getByRole("button", "Lizenzbedingungen", section()));
    expect(calls("shortcut.run")).toEqual([{ type: "url", target: "https://developer.android.com/studio/terms" }]);
    // Off: no checklist, nothing loads.
    expect(steps()).toHaveLength(0);
    expect(calls("remote.adb.download")).toEqual([]);
    await click(usb);
    expect(calls("remote.usb")).toEqual([{ enabled: true }]);
    // No second button to confirm: the download runs and can be cancelled.
    expect(calls("remote.adb.download")).toEqual([]);
    expect(getByRole("progressbar", "Android-Werkzeug wird geladen", section())).toBeTruthy();
    // Not "ready" while the tool is still loading or missing, although the listener runs.
    expect(line().textContent).toBe("Lädt das Android-Werkzeug …");
    await click(getByRole("button", "Abbrechen", section()));
    expect(calls("remote.adb.cancel")).toEqual([undefined]);
    expect(line().textContent).toBe("Eingeschaltet, aber das Android-Werkzeug fehlt noch.");
    expect(line().classList.contains("warn")).toBe(true);
    // Cancelled: the way to load it again.
    await click(getByRole("button", "Android-Werkzeug laden (von Google, ca. 8 MB)", section()));
    expect(calls("remote.adb.download")).toEqual([undefined]);
    await hostSends(status({ adb: "failed" }));
    expect(line().textContent).toBe("Eingeschaltet, aber das Android-Werkzeug ist nicht bereit.");
    await hostSends(status({ adb: "ok" }));
    expect(line().textContent).toBe("Bereit für ein Android-Gerät am USB-Kabel.");
  });

  it("“Programme starten” switched off returns to the level before, never quietly to more rights", async () => {
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] }, { devices: [phone({ tier: "view" })] });
    await open();
    const launch = () => getByRole("switch", "Programme und Shortcuts starten", step("Fertig")) as HTMLInputElement;
    await click(launch());
    expect(launch().checked).toBe(true);
    // On: the warning that the level acts over Wi-Fi too, unencrypted (R44).
    expect(step("Fertig").textContent).toContain("Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.");
    await click(launch());
    expect(launch().checked).toBe(false);
    expect(calls("remote.device.set")).toEqual([{ id: "dev-usb-0001", tier: "launch" }, { id: "dev-usb-0001", tier: "view" }]);
    // "Steuern" before: "Steuern" again.
    await hostSends({ ...current, devices: [phone({ tier: "control" })] });
    await click(launch());
    await click(launch());
    expect(calls("remote.device.set").slice(2)).toEqual([{ id: "dev-usb-0001", tier: "launch" }, { id: "dev-usb-0001", tier: "control" }]);
    // Changed elsewhere afterwards (device centre: "Nur ansehen", then "Programme starten"): off returns to "Nur ansehen",
    // never to the "Steuern" restored before.
    await hostSends({ ...current, devices: [phone({ tier: "view" })] });
    await hostSends({ ...current, devices: [phone({ tier: "launch" })] });
    await click(launch());
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-usb-0001", tier: "view" });
    // Switched on elsewhere (the level before is not known here): "Nur ansehen".
    await hostSends({ ...current, devices: [phone({ id: "dev-usb-0002", tier: "launch" })] });
    await click(launch());
    expect(calls("remote.device.set").at(-1)).toEqual({ id: "dev-usb-0002", tier: "view" });
  });

  it("ends the pairing window it opened when the assistant goes away before the phone is paired", async () => {
    const ready = () => withApp({ state: "current", installed: 1, shipped: 1 });
    current = ready();
    await open();
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.pair.cancel")).toEqual([]);
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}]);

    // Paired before leaving: nothing to end.
    fakeDeck.actions.run.mockClear();
    current = ready();
    await open();
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    await hostSends({ ...current, devices: [phone()] });
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([]);

    // Nothing opened (no phone): nothing to end either.
    fakeDeck.actions.run.mockClear();
    current = status({ adb: "ok" });
    await open();
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([]);
  });

  it("moves on: tool, cable, allow, the app, done with the launch tier; nothing ever opens a browser", async () => {
    current = status({ adb: "missing", source: null, download: { state: "running", done: 3_100_000, total: 8_188_601, error: null } });
    await open();
    expect(states()).toEqual(["active", "todo", "todo", "todo", "todo"]);
    // Numbers in the interface's language: a decimal comma in German.
    expect(step("Android-Werkzeug (adb)").textContent).toContain("Wird von Google geladen … 3,1 von 8,2 MB");
    expect(getByRole("progressbar", "Android-Werkzeug wird geladen").getAttribute("aria-valuenow")).toBe("38");
    expect(appStep().textContent).toContain("EmberDeck installiert die App auf dem Handy, öffnet und koppelt sie.");

    await hostSends(status({ adb: "ok", source: "emberdeck", download: { state: "done", done: 0, total: 0, error: null } }));
    expect(states()).toEqual(["done", "active", "todo", "todo", "todo"]);
    expect(step("Android-Werkzeug (adb)").textContent).toContain("Von Google geladen und geprüft.");
    // The vendor hints, without logos, and the data cable.
    expect(step("Handy per USB-Kabel verbinden").textContent).toContain("Datenkabel");
    expect([...step("Handy per USB-Kabel verbinden").querySelectorAll("summary")].map((s) => s.textContent)).toEqual(["Samsung", "Google Pixel", "Xiaomi / Redmi", "Andere"]);
    expect(step("Handy per USB-Kabel verbinden").querySelector("img, svg[data-logo]")).toBeNull();

    await hostSends(status({ adb: "ok", source: "emberdeck", devices: [{ serial: "TESTSERIAL01", state: "unauthorized" }] }));
    expect(states()).toEqual(["done", "done", "active", "todo", "todo"]);
    expect(step("Am Handy zulassen").querySelector(".usb-allow")?.textContent).toBe("Am Handy „USB\u2011Debugging zulassen“ tippen (am besten „Immer von diesem Computer zulassen“).");

    // Allowed, the phone not read yet: said so, no guess.
    await hostSends(status({ adb: "ok", source: "emberdeck", devices: [{ serial: "TESTSERIAL01", state: "device", model: "Testmodell" }] }));
    expect(states()).toEqual(["done", "done", "done", "active", "todo"]);
    expect(appStep().textContent).toContain("EmberDeck sieht nach, ob die App schon auf dem Handy ist …");
    // Installed, but EmberDeck's rule does not stand for it yet (finding A1-4): nothing to open.
    const app = { state: "current" as const, installed: 1, shipped: 1 };
    await hostSends(status({ adb: "ok", source: "emberdeck", devices: [{ serial: "TESTSERIAL01", state: "device", model: "Testmodell", app }] }));
    expect((getByRole("button", "Öffnen und koppeln", appStep()) as HTMLButtonElement).disabled).toBe(true);
    expect(appStep().textContent).toContain("Wartet auf die Weiterleitung zum Handy …");
    await hostSends(withApp(app));
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(appStep().textContent).toContain("Die App wird am Handy geöffnet …");
    // The pairing with this opening's secret arrived: compare the code before confirming.
    await hostSends(withOpened("confirmed"));
    expect(appStep().textContent).toContain(CONFIRMED);
    // Not allowed on the PC: said at once, and the same button starts over.
    await hostSends({ ...withOpened("confirmed"), pairingState: "declined" });
    expect(appStep().textContent).toContain("Nicht gekoppelt. Soll es doch sein, wähle noch einmal „Öffnen und koppeln“.");
    expect(appStep().textContent).not.toContain(CONFIRMED);
    expect((getByRole("button", "Öffnen und koppeln", appStep()) as HTMLButtonElement).disabled).toBe(false);
    await hostSends({ ...withOpened("confirmed"), pairingState: "asking" });
    expect(appStep().textContent).toContain(CONFIRMED);

    // Paired over the cable (a secure session): done, with the optional launch tier (off by default).
    await hostSends({ ...current, devices: [phone()] });
    expect(states()).toEqual(["done", "done", "done", "done", "done"]);
    expect(step("Fertig").textContent).toContain("„Testmodell“ ist per USB verbunden. Du kannst das Kabel abziehen: Die App läuft über dein WLAN weiter.");
    const launch = getByRole("switch", "Programme und Shortcuts starten", step("Fertig")) as HTMLInputElement;
    expect(launch.checked).toBe(false);
    expect(step("Fertig").textContent).not.toContain("Im WLAN ist die Verbindung unverschlüsselt.");
    await click(launch);
    expect(calls("remote.device.set")).toEqual([{ id: "dev-usb-0001", tier: "launch" }]);
    expect(calls("remote.usb.open")).toEqual([]);
  });

  it("says that the app needs the home network without the cable while that is not ready, or its address not there yet", async () => {
    const app = { state: "current" as const, installed: 1, shipped: 1 };
    current = withApp(app, { devices: [phone()], listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await open();
    expect(step("Fertig").textContent).toContain("Ohne Kabel läuft die App, sobald das Heimnetz bereit ist.");
    await hostSends(withApp(app, { devices: [phone({ appAddressOld: true })] }));
    expect(step("Fertig").textContent).not.toContain("Du kannst das Kabel abziehen");
    await hostSends(withApp(app, { devices: [phone()] }));
    expect(step("Fertig").textContent).toContain("Du kannst das Kabel abziehen");
  });

  it("says what came of opening the app: nothing arrived, refused with its reason, not opened", async () => {
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    // An opening of before this assistant says nothing about it.
    await hostSends(withOpened("noResponse"));
    expect(appStep().querySelector('[role="alert"]')).toBeNull();
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    for (const [state, words, code] of [
      ["loaded", "Die App ist am Handy geöffnet. Koppelt sie sich, fragt der PC gleich nach dem Vergleichscode", null],
      ["noResponse", "Vom Handy kam noch nichts an. Entsperre es und tippe noch einmal auf „Öffnen und koppeln“.", null],
      ["refused", "EmberDeck hat die App gerade abgewiesen (Grund: busy).", "busy"],
      ["failed", "Die App ließ sich nicht öffnen. Entsperre das Handy und versuche es noch einmal.", null],
    ] as const) {
      await hostSends(withOpened(state, code));
      expect(appStep().textContent, state).toContain(words);
      expect(!!appStep().querySelector('[role="alert"]'), state).toBe(state !== "loaded");
      // The way on stays: the same button.
      expect((getByRole("button", "Öffnen und koppeln", appStep()) as HTMLButtonElement).disabled).toBe(false);
    }
    // Never an address or a code to type into a browser.
    expect(appStep().textContent).not.toMatch(/127\.0\.0\.1|Browser/);
  });

  it("names a phone that is not found after 20 s, with the vendors' driver pages as links only", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    current = status({ adb: "ok" });
    await open();
    expect(section().textContent).not.toContain("Handy wird nicht erkannt?");
    await act(async () => { vi.advanceTimersByTime(NO_DEVICE_HINT_MS); });
    expect(step("Handy per USB-Kabel verbinden").textContent).toContain("Handy wird nicht erkannt? Datenkabel prüfen, USB\u2011Debugging an? Manche Hersteller brauchen einen USB-Treiber (z. B. Samsung).");
    vi.useRealTimers();
    await click(getByRole("button", "USB-Treiber von Samsung", section()));
    expect(calls("shortcut.run")).toEqual([{ type: "url", target: "https://developer.samsung.com/android-usb-driver" }]);
    // A phone comes: the hint goes.
    await hostSends(status({ adb: "ok", devices: [{ serial: "TESTSERIAL01", state: "unauthorized" }] }));
    expect(section().textContent).not.toContain("Handy wird nicht erkannt?");
  });

  it("says every tool and download state honestly, with the way where there is one", async () => {
    await open();
    for (const [adb, source, text] of [
      ["ok", "chosen", "Gefunden im gewählten Ordner."],
      ["ok", "androidSdk", "Gefunden im Android SDK."],
      ["ok", "installed", "Gefunden in einer Installation (winget, scoop oder Chocolatey)."],
      ["ok", "path", "Gefunden über PATH."],
      ["hashChanged", "chosen", "Die Dateien im gewählten adb-Ordner haben sich geändert."],
      ["versionMismatch", "path", "Ein adb in anderer Version läuft schon (zum Beispiel von Android Studio)."],
      ["failed", "path", "adb ließ sich nicht starten."],
      ["unknown", null, "Wird gesucht …"],
    ] as const) {
      await hostSends(status({ adb, source }));
      expect(step("Android-Werkzeug (adb)").textContent, adb + " " + source).toContain(text);
    }
    expect(queryByRole("button", "Werkzeug aktualisieren")).toBeNull();
    // EmberDeck's own copy in a version conflict: the same checked download again.
    await hostSends(status({ adb: "versionMismatch", source: "emberdeck" }));
    await click(getByRole("button", "Werkzeug aktualisieren", section()));
    expect(calls("remote.adb.download")).toEqual([undefined]);
    for (const [error, text] of [
      ["offline", "Keine Verbindung zu Google."], ["checksum", "Die Prüfsumme stimmt nicht"], ["size", "Die Größe stimmt nicht"],
      ["signature", "keine gültige Signatur von Google"], ["redirect", "fremde Adresse umgeleitet"], ["archive", "Das Archiv ist unvollständig"],
      ["whatever", "Das Android-Werkzeug ließ sich nicht laden."],
    ] as const) {
      await hostSends(status({ adb: "missing", source: null, download: { state: "failed", done: 0, total: 0, error } }));
      expect(step("Android-Werkzeug (adb)").querySelector('[role="alert"]')?.textContent, error).toContain(text);
    }
    await click(getByRole("button", "Erneut versuchen", section()));
    expect(calls("remote.adb.download")).toHaveLength(2);
  });

  it("lists every device state, a network device as cable only, and whether the forwarding holds", async () => {
    await open();
    await hostSends(status({ reverse: false, devices: [
      { serial: "TESTSERIAL01", state: "device", model: "Testmodell" }, { serial: "TESTSERIAL02", state: "unauthorized" },
      { serial: "TESTSERIAL03", state: "offline" }, { serial: "192.0.2.30:5555", state: "wireless" },
    ] }));
    const list = section().querySelector<HTMLElement>("ul")!;
    expect(list.getAttribute("aria-label")).toBe("Geräte am Kabel");
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "Testmodell · verbunden", "TESTSERIAL02 · Am Handy erlauben", "TESTSERIAL03 · offline", "192.0.2.30:5555 · Nur per USB-Kabel."]);
    expect(section().textContent).toContain("Keine Weiterleitung aktiv.");
    // Review FX3 M-1: a rule on every address of the phone is named at the device, not only in the help.
    await hostSends(status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", model: "Testmodell", reversed: true, wide: true }] }));
    expect(section().querySelector("ul li")?.textContent).toBe("Testmodell · verbunden · Weiterleitung auch im WLAN des Handys erreichbar (Es klappt nicht? erklärt es)");
    await hostSends(status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", model: "Testmodell", reversed: true }] }));
    expect(section().querySelector("ul li")?.textContent).toBe("Testmodell · verbunden");
    await hostSends(status({ listening: false, reason: "portInUse", devices: [] }));
    expect(section().textContent).not.toContain("Weiterleitung");
  });

  it("names why the cable listener does not run, from the shared status line", async () => {
    await open();
    for (const [reason, text] of [
      ["portInUse", "Eingeschaltet, aber noch nicht erreichbar: Port 47823 benutzt schon ein anderes Programm."],
      ["portReserved", "Eingeschaltet, aber noch nicht erreichbar: Windows hat Port 47823 reserviert."],
      ["notAvailable", "Eingeschaltet, aber noch nicht erreichbar: Der lokale Server ist nicht verfügbar."],
    ] as const) {
      await hostSends(status({ listening: false, reason }));
      expect(line().textContent, reason).toBe(text);
    }
    await hostSends(status({ listening: false, reason: null }));
    expect(line().textContent).toBe("Startet …");
    await hostSends(status({ listening: false }, { enabled: false, listening: false, address: null, reason: "off" }));
    expect(line().textContent).toBe("Pausiert, solange Handy & Tablet aus ist.");
  });

  it("keeps “adb-Ordner wählen” under “Erweitert” and the two warnings in view", async () => {
    current = status({ adb: "missing", source: null });
    await open();
    const advanced = [...section().querySelectorAll("details")].find((d) => d.querySelector("summary")?.textContent === "Erweitert: eigenes adb verwenden")!;
    expect(advanced.open).toBe(false);
    await click(getByRole("button", "adb-Ordner wählen", advanced));
    expect(calls("remote.adb.choose")).toEqual([undefined]);
    expect(step("Android-Werkzeug (adb)").textContent).toContain("Gefunden im gewählten Ordner.");
    const note = [...section().querySelectorAll('[role="note"]')].find((n) => n.textContent?.includes("USB\u2011Debugging nach Gebrauch abschalten; für ein App-Update kurz wieder einschalten."))!;
    expect(note.textContent).toContain("Manche Banking-Apps starten nicht, solange USB\u2011Debugging an ist.");
  });

  // ---- The step "EmberDeck-App" ----
  it("a phone without the app is offered it, never given it unasked; then “Öffnen und koppeln” starts it", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.install") { current = withApp({ state: "current", installed: 1, shipped: 1 }); return { ok: true }; }
      if (method === "remote.app.open") return { ok: true };
      return args === undefined ? undefined : undefined;
    });
    current = withApp({ state: "missing", installed: null, shipped: 1 });
    await open();
    // USB is on from the start: a phone that hangs on the cable just to charge gets nothing by opening the settings.
    expect(calls("remote.app.install")).toEqual([]);
    expect(appStep().textContent).toContain("Die EmberDeck-App ist noch nicht auf dem Handy.");
    await click(getByRole("button", "App installieren", appStep()));
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.usb.open")).toEqual([]);
    expect(steps().map((s) => s.querySelector("strong")?.textContent)).toEqual([
      "Android-Werkzeug (adb)", "Handy per USB-Kabel verbinden", "Am Handy zulassen", "EmberDeck-App", "Fertig"]);
    // The host names no version yet: no version text at all (never a version code dressed up as a version).
    expect(appStep().textContent).toContain("Die App ist installiert.");
    expect(appStep().textContent).not.toContain("Version");
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(appStep().textContent).toContain("Vergleichscode");
    // The app is paired and connected over the cable: done.
    await hostSends({ ...withApp({ state: "current", installed: 1, shipped: 1 }), devices: [phone({ lastClient: "app 1.0.0 · WebView 124" })] });
    expect(states().at(-1)).toBe("done");
    expect(step("Fertig").textContent).toContain("ist per USB verbunden.");
  });

  // ---- Several phones on the cable ----
  const second = (app: CableApp) => ({ ...cablePhone(app), serial: "TESTSERIAL02", model: "Testtablet" });
  const missing: CableApp = { state: "missing", installed: null, shipped: 1 }, there: CableApp = { state: "current", installed: 1, shipped: 1 };
  const both = (first: CableApp, other: CableApp, devices: RemoteDeviceInfo[] = [], usb: Partial<RemoteUsbStatus> = {}) =>
    status({ reverse: true, devices: [cablePhone(first), second(other)], ...usb }, { devices });
  const choice = () => allByRole("radio", getByRole("radiogroup", "Mehrere Geräte hängen am Kabel. Welches soll es sein?", appStep())).map((r) => `${r.getAttribute("aria-checked") === "true" ? "* " : ""}${r.textContent}`);
  const ways = () => allByRole("button", appStep()).map((b) => b.textContent);
  const paired = (serial: string) => ({ opened: { serial, ok: true, state: "confirmed" as const } });

  it("a paired phone and a new one on the cable: the step asks which one, and what follows is about that one only", async () => {
    const first = phone({ name: "Testmodell" });
    current = both(there, missing, [first]);
    await open();
    expect(appStep().dataset.state).toBe("active");
    expect(choice()).toEqual(["Testmodell", "Testtablet"]);
    expect(ways()).toEqual([]);
    // What is paired already stays at hand meanwhile.
    expect(step("Fertig").textContent).toContain("„Testmodell“ ist per USB verbunden.");
    await click(getByRole("radio", "Testtablet", appStep()));
    expect(choice()).toEqual(["Testmodell", "* Testtablet"]);
    expect(calls("remote.app.install")).toEqual([]);
    await click(getByRole("button", "App installieren", appStep()));
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
    await hostSends(both(there, there, [first]));
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL02" }]);
    // Closing now would end this window, though the other phone is paired.
    expect(appStep().dataset.state).toBe("active");
    await hostSends(both(there, there, [first, phone({ id: "dev-usb-0002", name: "Testtablet" })], paired("TESTSERIAL02")));
    expect(appStep().dataset.state).toBe("done");
    expect(ways()).toEqual([]);
    expect(step("Fertig").textContent).toContain("„Testtablet“ ist per USB verbunden.");
  });

  it("one of two new phones is set up: done for that one, and the other one can still be chosen", async () => {
    current = both(missing, missing);
    await open();
    await click(getByRole("radio", "Testmodell", appStep()));
    await hostSends(both(there, missing));
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    await hostSends(both(there, missing, [phone({ name: "Testmodell" })], paired("TESTSERIAL01")));
    expect(appStep().dataset.state).toBe("done");
    expect(appStep().textContent).toContain("Die App ist installiert.");
    expect(ways()).toEqual([]);
    await click(getByRole("radio", "Testtablet", appStep()));
    expect(appStep().dataset.state).toBe("active");
    expect(ways()).toEqual(["App installieren"]);
    expect(step("Fertig").textContent).toContain("„Testmodell“ ist per USB verbunden.");
    expect(calls("remote.app.install")).toEqual([]);
  });

  it("a new phone that has not allowed the PC yet counts as well; the ready one beside it is not taken for it", async () => {
    current = status({ reverse: true, devices: [cablePhone(missing), { serial: "TESTSERIAL02", state: "unauthorized" }] });
    await open();
    expect(choice()).toEqual(["Testmodell"]);
    expect(ways()).toEqual([]);
    expect(appStep().textContent).toContain("Am Handy „USB\u2011Debugging zulassen“ tippen");
    // Alone on the cable there is nothing to ask.
    await hostSends(status({ reverse: true, devices: [cablePhone(missing)] }));
    expect(ways()).toEqual(["App installieren"]);
  });

  it("the picked phone comes off before it is paired: the one left does not take its place by itself", async () => {
    current = both(missing, missing);
    await open();
    await click(getByRole("radio", "Testmodell", appStep()));
    expect(ways()).toEqual(["App installieren"]);
    await hostSends(status({ reverse: true, devices: [second(missing)] }));
    expect(ways()).toEqual([]);
    expect(getByRole("radiogroup", "Das Kabel ist ab. Stecke dein Handy wieder an, oder wähle ein anderes Gerät.", appStep())).toBeTruthy();
    // Also beside one that is paired: that one is not taken for it, and the step is not done.
    await hostSends(status({ reverse: true, devices: [second(there)] }, { devices: [phone({ id: "dev-usb-0002", name: "Testtablet" })] }));
    expect(ways()).toEqual([]);
    // Plugged in again it goes on with it.
    await hostSends(both(missing, missing));
    expect(choice()).toEqual(["* Testmodell", "Testtablet"]);
    expect(ways()).toEqual(["App installieren"]);
    expect(calls("remote.app.install")).toEqual([]);
  });

  it("the phone set up comes off, as told: the one left is simply the next", async () => {
    current = both(there, missing);
    await open();
    await click(getByRole("radio", "Testmodell", appStep()));
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    await hostSends(both(there, missing, [phone({ name: "Testmodell" })], paired("TESTSERIAL01")));
    expect(appStep().dataset.state).toBe("done");
    await hostSends(status({ reverse: true, devices: [second(missing)] }, { devices: [phone({ name: "Testmodell", secure: false })] }));
    expect(queryByRole("radiogroup", undefined, appStep())).toBeNull();
    expect(appStep().dataset.state).toBe("active");
    expect(ways()).toEqual(["App installieren"]);
  });

  it("closing the settings with a second phone's pairing under way ends that window", async () => {
    current = both(there, there, [phone({ name: "Testmodell" })]);
    await open();
    await click(getByRole("radio", "Testtablet", appStep()));
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toHaveLength(1);
  });

  it("says the version only where the host names it", async () => {
    current = withApp({ state: "current", installed: 1, shipped: 1, installedName: "1.0.0", shippedName: "1.0.0" } as never);
    await open();
    expect(appStep().textContent).toContain("Installiert (Version 1.0.0).");
  });

  it("usbStepOutdated: an older app is shown as installed with the newer one ready, and can be opened or updated; “Wird aktualisiert” is only for installing", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.install") return { ok: true };
      return undefined;
    });
    current = withApp({ state: "outdated", installed: 1, shipped: 2 });
    await open();
    expect(appStep().textContent).toContain("Eine neuere Version liegt bereit.");
    expect(appStep().textContent).not.toContain("Wird aktualisiert");
    expect(getByRole("button", "Öffnen und koppeln", appStep())).toBeTruthy();
    await click(getByRole("button", "App aktualisieren", appStep()));
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
    // The host is installing: that is when it says so (an update, as an app is there).
    await hostSends(withApp({ state: "installing", installed: 1, shipped: 2 }));
    expect(appStep().textContent).toContain("Wird aktualisiert …");
    await hostSends(withApp({ state: "installing", installed: null, shipped: 2 }));
    expect(appStep().textContent).toContain("Wird installiert … Manche Handys fragen dabei nach.");
  });

  it("closing the assistant after “Öffnen und koppeln” ends the pairing window it opened", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.open") return { ok: true };
      return undefined;
    });
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    expect(calls("remote.pair.cancel")).toEqual([]);
    cleanup();
    await settle();
    expect(calls("remote.pair.cancel")).toEqual([{}]);
  });

  it("a failed open says so and does not claim the app is open; a failed removal installs nothing", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.open") return { ok: false };
      if (method === "remote.app.remove") return { ok: false };
      return undefined;
    });
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    expect(appStep().querySelector('[role="alert"]')?.textContent).toContain("Die App ließ sich nicht öffnen.");
    expect(appStep().textContent).not.toContain("Die App ist am Handy geöffnet.");
    await hostSends(withApp({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-SIGNATURE" }));
    await click(getByRole("button", "Andere App entfernen und neu installieren", appStep()));
    await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
    await click(getByRole("button", "Entfernen und neu installieren"));
    expect(calls("remote.app.remove")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.app.install")).toEqual([]);
    expect(appStep().textContent).toContain("E-APP-INSTALL-FAILED");
  });

  it("a phone paired in the browser before keeps working and is offered the app, never given it unasked", async () => {
    const browser = phone({ name: "Demo-Browser", lastClient: null });
    current = withApp({ state: "missing", installed: null, shipped: 1 }, { devices: [browser] });
    await open();
    expect(calls("remote.app.install")).toEqual([]);
    expect(appStep().textContent).toContain("„Demo-Browser“ ist im Browser gekoppelt und läuft weiter. Mit der App hast du Vollbild, und der Bildschirm bleibt an.");
    expect(states()).toEqual(["done", "done", "done", "active", "todo"]);
    expect(calls("remote.device.remove")).toEqual([]);
    // Asked for: the app is installed, opened and paired as a device of its own; the browser's stays in the list.
    await click(getByRole("button", "App installieren", appStep()));
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
    await hostSends(withApp({ state: "current", installed: 1, shipped: 1 }, { devices: [browser] }));
    await click(getByRole("button", "Öffnen und koppeln", appStep()));
    await hostSends(withApp({ state: "current", installed: 1, shipped: 1 }, { devices: [browser, phone({ id: "dev-app-0002", name: "Testmodell" })] }));
    expect(states().at(-1)).toBe("done");
    expect(step("Fertig").textContent).toContain("„Testmodell“ ist per USB verbunden.");
  });

  it("usbStepShowsCodeAndRetry: a failed installation says its code in one sentence and offers the retry", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.install") return { ok: true };
      return undefined;
    });
    current = withApp({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-RESTRICTED" });
    await open();
    const problem = appStep().querySelector<HTMLElement>('[role="alert"]')!;
    expect(problem.textContent).toContain("E-APP-INSTALL-RESTRICTED");
    expect(problem.textContent).toContain("Das Handy erlaubt keine Installation per USB");
    expect(problem.textContent).toContain("Über USB installieren");
    expect(calls("remote.app.install")).toEqual([]);
    await click(getByRole("button", "App installieren", problem));
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
  });

  it("signatureConflictAsksBeforeRemoving: the other app is removed only after the question, and then the app is installed", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.remove" || method === "remote.app.install") return { ok: true };
      return undefined;
    });
    current = withApp({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-SIGNATURE" });
    await open();
    await click(getByRole("button", "Andere App entfernen und neu installieren", appStep()));
    // The question first; nothing is removed yet.
    expect(calls("remote.app.remove")).toEqual([]);
    expect(document.body.textContent).toContain("Andere EmberDeck-App vom Handy entfernen?");
    expect(document.body.textContent).toContain("Die Kopplung auf dem Handy geht dabei verloren.");
    await click(getByRole("button", "Abbrechen"));
    expect(calls("remote.app.remove")).toEqual([]);
    await click(getByRole("button", "Andere App entfernen und neu installieren", appStep()));
    // The confirming button is armed only after a moment (ConfirmActions).
    await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
    await click(getByRole("button", "Entfernen und neu installieren"));
    expect(calls("remote.app.remove")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
  });

  it("offers no browser way: a build without the app says so with its code, and what helps", async () => {
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    expect(section().textContent).not.toContain("Browser");
    await hostSends(withApp({ state: "unavailable", shipped: 0, code: "E-APP-MISSING" }));
    const problem = appStep().querySelector<HTMLElement>('[role="alert"]')!;
    expect(problem.textContent).toContain("E-APP-MISSING");
    expect(problem.textContent).toContain("EmberDeck am PC neu installieren");
    expect(problem.querySelector("button")).toBeNull();
    // A phone the app cannot run on: said plainly.
    await hostSends(withApp({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-ANDROID" }));
    expect(appStep().textContent).toContain("Die App braucht Android 10 oder neuer.");
    expect(section().textContent).not.toContain("Browser");
    expect(calls("remote.usb.open")).toEqual([]);
  });

  it("lets the automatic update be switched off", async () => {
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    const toggle = getByRole("switch", "App automatisch aktualisieren", section()) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    await click(toggle);
    expect(calls("remote.app.autoUpdate")).toEqual([{ on: false }]);
    // Also while the phone is away: a paired app is enough to choose it.
    await hostSends(status({}, { devices: [phone({ connected: false })] }));
    expect(getByRole("switch", "App automatisch aktualisieren", section())).toBeTruthy();
    await hostSends(status({}, { devices: [phone({ lastClient: null })] }));
    expect(queryByRole("switch", "App automatisch aktualisieren", section())).toBeNull();
  });

  it("lets pairing start over the cable alone (no Wi-Fi server)", async () => {
    current = status({}, { listening: false, address: null, reason: "publicProfile", category: "public" });
    await open();
    const pair = getByRole("button", "Gerät koppeln") as HTMLButtonElement;
    expect(pair.disabled).toBe(false);
    const line = (button: HTMLElement) => document.getElementById(button.getAttribute("aria-describedby")!)?.textContent;
    expect(line(pair)).toBe("Per QR-Code oder USB");
    await hostSends(status({ listening: false, reason: "portInUse" }, { listening: false, address: null, reason: "publicProfile", category: "public" }));
    const blocked = getByRole("button", "Gerät koppeln") as HTMLButtonElement;
    expect(blocked.disabled).toBe(true);
    expect(line(blocked)).not.toBe("Per QR-Code oder USB"); // why not
  });
});
