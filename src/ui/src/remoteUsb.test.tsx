// Component tests (happy-dom, no host): Einstellungen → Handy & Tablet → "Per USB (Android)", the USB assistant (R37).
// The switch is the one click (with no adb the host loads Google's tools; the text says so), then the live checklist
// moves on by itself: tool, phone on the cable, "zulassen", the page opened on the phone (remote.usb.open, once), done
// with the optional launch tier. Every adb, download and device state is said as it is (a device paired over the
// network: "Nur per USB-Kabel."); "adb-Ordner wählen" waits under "Erweitert". The host is a stand-in keeping one status
// (the contract in commands.ts); serial numbers, models and addresses are invented, nothing is downloaded.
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
import { cleanup, click, getByRole, queryByRole, render, settle } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { NO_DEVICE_HINT_MS, RECONNECT_GRACE_MS } from "./dialogs/RemoteUsb";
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
  connected: true, secure: true, pairedAt: "2026-12-13T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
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
    if (method === "remote.usb.open") { current = { ...current, usb: { ...current.usb, opened: { serial: String(a.serial), ok: true, state: "confirmed" } } }; return current; }
    if (method === "remote.device.set") { current = { ...current, devices: current.devices.map((d) => d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d) }; return current; }
    return undefined;
  });
});
afterEach(() => { cleanup(); remoteEvents.status.clear(); vi.useRealTimers(); });

/** Step 4 once the pairing with the opening's own secret arrived (the app that took the link may not be the browser). */
const CONFIRMED = "Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und bestätige erst dann.";
const section = () => getByRole("heading", "Per USB (Android)").closest("section")!;
const line = () => section().querySelector<HTMLElement>('[role="status"]')!;
const steps = () => [...section().querySelectorAll<HTMLElement>(".usb-step")];
const states = () => steps().map((s) => s.dataset.state);
const step = (title: string) => steps().find((s) => s.querySelector("strong")?.textContent === title)!;
const open = () => render(<SettingsDialog mode="standard" initialTab="remote" onClose={vi.fn()} actions={null} />);

describe("USB assistant", () => {
  it("the switch is the one click: it says it loads the tool from Google, with the licence", async () => {
    await open();
    const usb = getByRole("switch", "USB-Verbindung erlauben", section()) as HTMLInputElement;
    expect(usb.checked).toBe(false);
    expect(section().textContent).toContain("Fehlt das Android-Werkzeug, lädt EmberDeck es von Google (ca. 8 MB).");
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
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] });
    await open();
    expect(calls("remote.usb.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.pair.cancel")).toEqual([]);
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}]);

    // Paired before leaving: nothing to end.
    fakeDeck.actions.run.mockClear();
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL02", state: "device", reversed: true }] });
    await open();
    expect(calls("remote.usb.open")).toEqual([{ serial: "TESTSERIAL02" }]);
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

  it("moves on by itself: tool, cable, allow, opened on the phone (once), done with the launch tier", async () => {
    current = status({ adb: "missing", source: null, download: { state: "running", done: 3_100_000, total: 8_188_601, error: null } });
    await open();
    expect(states()).toEqual(["active", "todo", "todo", "todo", "todo"]);
    // Numbers in the interface's language: a decimal comma in German.
    expect(step("Android-Werkzeug (adb)").textContent).toContain("Wird von Google geladen … 3,1 von 8,2 MB");
    expect(getByRole("progressbar", "Android-Werkzeug wird geladen").getAttribute("aria-valuenow")).toBe("38");

    await hostSends(status({ adb: "ok", source: "emberdeck", download: { state: "done", done: 0, total: 0, error: null } }));
    expect(states()).toEqual(["done", "active", "todo", "todo", "todo"]);
    expect(step("Android-Werkzeug (adb)").textContent).toContain("Von Google geladen und geprüft.");
    // The vendor hints, without logos, and the data cable.
    expect(step("Handy per USB-Kabel verbinden").textContent).toContain("Datenkabel");
    expect([...step("Handy per USB-Kabel verbinden").querySelectorAll("summary")].map((s) => s.textContent)).toEqual(["Samsung", "Google Pixel", "Xiaomi / Redmi", "Andere"]);
    expect(step("Handy per USB-Kabel verbinden").querySelector("img, svg[data-logo]")).toBeNull();

    await hostSends(status({ adb: "ok", source: "emberdeck", devices: [{ serial: "TESTSERIAL01", state: "unauthorized" }] }));
    expect(states()).toEqual(["done", "done", "active", "todo", "todo"]);
    expect(step("Am Handy zulassen").querySelector(".usb-allow")?.textContent).toBe("Am Handy „USB-Debugging zulassen“ tippen (am besten „Immer von diesem Computer zulassen“).");
    expect(calls("remote.usb.open")).toEqual([]);

    // Ready, but EmberDeck's rule does not stand for it yet (finding A1-4): nothing opens, no button to try.
    await hostSends(status({ adb: "ok", source: "emberdeck", reverse: false, devices: [{ serial: "TESTSERIAL01", state: "device", model: "Testmodell" }] }));
    expect(calls("remote.usb.open")).toEqual([]);
    expect(queryByRole("button", "Erneut am Handy öffnen")).toBeNull();
    expect(step("Seite am Handy öffnen und koppeln").textContent).toContain("Wartet auf die Weiterleitung zum Handy …");

    // Ready and forwarded: EmberDeck opens the page on the phone by itself, once.
    await hostSends(status({ adb: "ok", source: "emberdeck", reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", model: "Testmodell", reversed: true }] }));
    expect(calls("remote.usb.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(states()).toEqual(["done", "done", "done", "active", "todo"]);
    // The pairing with this opening's secret arrived: compare the code before confirming (another app may hold the link).
    expect(step("Seite am Handy öffnen und koppeln").textContent).toContain(CONFIRMED);
    await hostSends({ ...current });
    expect(calls("remote.usb.open")).toHaveLength(1);

    // Paired over the cable (a secure session): done, with the optional launch tier (off by default).
    await hostSends({ ...current, devices: [phone()] });
    expect(states()).toEqual(["done", "done", "done", "done", "done"]);
    expect(step("Fertig").textContent).toContain("„Testmodell“ ist per USB verbunden. Tipp: die Seite am Handy auf den Startbildschirm legen.");
    const launch = getByRole("switch", "Programme und Shortcuts starten", step("Fertig")) as HTMLInputElement;
    expect(launch.checked).toBe(false);
    expect(step("Fertig").textContent).not.toContain("Im WLAN ist die Verbindung unverschlüsselt.");
    await click(launch);
    expect(calls("remote.device.set")).toEqual([{ id: "dev-usb-0001", tier: "launch" }]);
  });

  it("when the phone does not open the page it shows the address and the short code, never the QR", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "remote.usb.open") {
        current = { ...current, pairing: { url: "http://127.0.0.1:47823/#pair=AAAAAAAAAAAAAAAAAAAAAA", code: "ABCD-EFGH-JKMN-PQRS", expires: "2026-12-13T10:02:00Z", manualExpires: "2026-12-13T10:10:00Z" },
          usb: { ...current.usb, opened: { serial: String((args as { serial: string }).serial), ok: false, state: "failed" } } };
        return current;
      }
      return method === "remote.status" ? current : method === "settings.read" ? { autostartAvailable: true, autostartEnabled: false } : undefined;
    });
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] });
    await open();
    const box = step("Seite am Handy öffnen und koppeln");
    expect(box.textContent).toContain("Das Handy hat die Seite nicht geöffnet. Am Handy http://127.0.0.1:47823 eintippen und auf dieser Seite mit dem kurzen Code koppeln, nicht per QR.");
    expect(box.querySelector(".device-pair-code")?.textContent).toBe("ABCD-EFGH-JKMN-PQRS");
    expect(box.querySelector("svg.pairing-qr, canvas")).toBeNull();
    await click(getByRole("button", "Erneut am Handy öffnen", box));
    expect(calls("remote.usb.open")).toHaveLength(2);
  });

  it("says “geöffnet” only once the page reached the PC, else the refusal or that nothing arrived, with the next steps", async () => {
    const pairing = { url: "http://127.0.0.1:47823/#pair=AAAAAAAAAAAAAAAAAAAAAA", code: "ABCD-EFGH-JKMN-PQRS", expires: "2026-12-13T10:02:00Z", manualExpires: "2026-12-13T10:10:00Z" };
    const ready = { reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device" as const, reversed: true }] };
    const opened = (state: NonNullable<RemoteUsbStatus["opened"]>["state"], code: string | null = null) =>
      status({ ...ready, opened: { serial: "TESTSERIAL01", ok: true, state, code } }, { pairing });
    // "am start" ended with 0: the host waits for the browser's request – no "geöffnet", no button to open again yet.
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "remote.usb.open") { current = opened("opening"); return current; }
      return method === "remote.status" ? current : method === "settings.read" ? { autostartAvailable: true, autostartEnabled: false } : undefined;
    });
    current = status(ready, { pairing });
    await open();
    const box = () => step("Seite am Handy öffnen und koppeln");
    expect(box().textContent).toContain("Die Seite ist am Handy aufgerufen. Warte, bis sie den PC erreicht …");
    expect(box().textContent).not.toContain(CONFIRMED);
    expect(queryByRole("button", "Erneut am Handy öffnen")).toBeNull();

    // The server refused the page: the code, one sentence why, and the address to type with the short code on request.
    await hostSends(opened("refused", "fetch-site"));
    const alert = box().querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert.textContent).toContain("EmberDeck hat die Seite am Handy abgewiesen (Grund: fetch-site).");
    expect(alert.textContent).toContain("Der Browser hat die Seite als Aufruf aus einer anderen App gemeldet.");
    expect(alert.querySelector(".device-pair-address")).toBeNull();
    await click(getByRole("button", "Adresse zum Abtippen anzeigen", alert));
    // Large and readable, the phone's own 127.0.0.1 without the one-time secret, and the short code (not the QR).
    expect(box().querySelector(".device-pair-address")?.textContent).toBe("http://127.0.0.1:47823");
    expect(box().textContent).not.toContain("#pair=");
    expect(box().querySelector(".device-pair-code")?.textContent).toBe("ABCD-EFGH-JKMN-PQRS");
    expect(box().querySelector("svg.pairing-qr, canvas")).toBeNull();
    expect(queryByRole("button", "Adresse zum Abtippen anzeigen")).toBeNull();
    // An unknown code still gets a way.
    await hostSends(opened("refused", "something-new"));
    expect(box().textContent).toContain("Tippe die Adresse von Hand ein und kopple mit dem kurzen Code.");

    // Nothing arrived within the window: said plainly, with both next steps as buttons (touch size from the button classes).
    await hostSends(opened("noResponse"));
    expect(box().textContent).toContain("Vom Handy ist nichts am PC angekommen.");
    expect(box().textContent).toContain("EmberDeck prüft die USB-Weiterleitung neu.");
    const again = getByRole("button", "Erneut am Handy öffnen", box());
    expect(again.className).toContain("secondary-button");
    // Opening again forgets the shown address until it is asked for again.
    await click(again);
    expect(calls("remote.usb.open")).toHaveLength(2);
    await hostSends(opened("noResponse"));
    expect(box().querySelector(".device-pair-address")).toBeNull();
    expect(getByRole("button", "Adresse zum Abtippen anzeigen", box()).className).toContain("secondary-button");

    // The pairing with this opening's secret arrived: now it says so, with the comparison code to check first.
    await hostSends(opened("confirmed"));
    expect(box().textContent).toContain(CONFIRMED);
    expect(box().querySelector('[role="alert"]')).toBeNull();

    // A window that has ended: the way to a new short code.
    await hostSends({ ...opened("noResponse"), pairing: null });
    await click(getByRole("button", "Adresse zum Abtippen anzeigen", box()));
    expect(box().textContent).toContain("Für einen neuen kurzen Code „Erneut am Handy öffnen“ wählen.");
  });

  it("calls a page that merely reached the PC “erreicht”, and keeps the address in view with several phones on the cable", async () => {
    const pairing = { url: "http://127.0.0.1:47823/#pair=AAAAAAAAAAAAAAAAAAAAAA", code: "ABCD-EFGH-JKMN-PQRS", expires: "2026-12-13T10:02:00Z", manualExpires: "2026-12-13T10:10:00Z" };
    const one = [{ serial: "TESTSERIAL01", state: "device" as const, reversed: true }];
    const two = [...one, { serial: "TESTSERIAL02", state: "device" as const, reversed: true }];
    const loaded = (devices: typeof one) => status({ reverse: true, devices, opened: { serial: "TESTSERIAL01", ok: true, state: "loaded" } }, { pairing });
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "remote.usb.open") { current = loaded(one); return current; }
      return method === "remote.status" ? current : method === "settings.read" ? { autostartAvailable: true, autostartEnabled: false } : undefined;
    });
    current = status({ reverse: true, devices: one }, { pairing });
    await open();
    const box = () => step("Seite am Handy öffnen und koppeln");
    expect(box().textContent).toContain("Eine Seite hat den PC über das Kabel erreicht.");
    expect(box().textContent).not.toContain(CONFIRMED);
    expect(box().querySelector(".device-pair-address")).toBeNull();
    expect(getByRole("button", "Erneut am Handy öffnen", box())).toBeTruthy();
    // A second phone forwarded: the page may be the other one's – address and short code stay in view.
    await hostSends(loaded(two));
    expect(box().textContent).toContain("Mehrere Geräte hängen am Kabel.");
    expect(box().querySelector(".device-pair-address")?.textContent).toBe("http://127.0.0.1:47823");
    expect(box().querySelector(".device-pair-code")?.textContent).toBe("ABCD-EFGH-JKMN-PQRS");
    // "Nichts angekommen" is only for now: a late page still continues by itself.
    await hostSends(status({ reverse: true, devices: one, opened: { serial: "TESTSERIAL01", ok: true, state: "noResponse" } }, { pairing }));
    expect(box().textContent).toContain("Kommt die Seite am Handy noch (etwa nach der Wahl des Browsers), geht es hier von selbst weiter.");
  });

  it("drops the old result once the paired phone disconnects; plugged in again it waits for the page instead of pairing anew", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] });
    await open();
    expect(calls("remote.usb.open")).toHaveLength(1);
    const box = () => step("Seite am Handy öffnen und koppeln");
    await hostSends({ ...current, devices: [phone()] });
    expect(states().at(-1)).toBe("done");
    // Disconnected (on the PC or the phone): not the old result, but the way to connect again.
    await hostSends({ ...current, devices: [phone({ connected: false })] });
    expect(box().textContent).not.toContain(CONFIRMED);
    expect(box().textContent).toContain("Das Handy ist nicht mehr verbunden.");
    expect(getByRole("button", "Erneut am Handy öffnen", box())).toBeTruthy();
    expect(calls("remote.usb.open")).toHaveLength(1);
    const away = { ...current, usb: usbOf({ reverse: false, devices: [] }) };
    const back = { ...current, usb: usbOf({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] }) };
    // Unplugged and plugged in again: its page on the phone signs in again by itself. A new pairing page now would pair
    // the phone a second time (a second device entry, the new key replacing the page's), so the assistant waits.
    await hostSends(away);
    await hostSends(back);
    expect(calls("remote.usb.open")).toHaveLength(1);
    expect(box().textContent).toContain("Das Handy ist wieder am Kabel. Wartet kurz, ob sich die Seite am Handy von selbst wieder verbindet …");
    expect(box().textContent).not.toContain(CONFIRMED);
    expect(box().textContent).not.toContain("Das Handy ist nicht mehr verbunden.");
    expect(getByRole("button", "Erneut am Handy öffnen", box())).toBeTruthy();
    // The page comes back within the wait: nothing opens, then or later.
    await act(async () => { vi.advanceTimersByTime(RECONNECT_GRACE_MS - 1000); });
    await hostSends({ ...back, devices: [phone()] });
    expect(states().at(-1)).toBe("done");
    await act(async () => { vi.advanceTimersByTime(RECONNECT_GRACE_MS * 2); });
    await settle();
    expect(calls("remote.usb.open")).toHaveLength(1);

    // Again, and this time the page does not come back (closed on the phone): after the wait the page is opened anew, once.
    await hostSends({ ...back, devices: [phone({ connected: false })] });
    await hostSends({ ...away, devices: [phone({ connected: false })] });
    await hostSends({ ...back, devices: [phone({ connected: false })] });
    await act(async () => { vi.advanceTimersByTime(RECONNECT_GRACE_MS - 1000); });
    expect(calls("remote.usb.open")).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(1000); });
    await settle();
    expect(calls("remote.usb.open")).toEqual([{ serial: "TESTSERIAL01" }, { serial: "TESTSERIAL01" }]);
    expect(box().textContent).not.toContain("Wartet kurz");
    expect(box().textContent).toContain(CONFIRMED);
    await act(async () => { vi.advanceTimersByTime(RECONNECT_GRACE_MS * 2); });
    await settle();
    expect(calls("remote.usb.open")).toHaveLength(2);
  });

  it("opens by hand at once while it waits for the page, and not again after the wait", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const cable = { reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device" as const, reversed: true }] };
    current = status(cable, { devices: [phone()] });
    await open();
    // Connected over the cable already: nothing to open.
    expect(calls("remote.usb.open")).toEqual([]);
    await hostSends(status({ reverse: false, devices: [] }, { devices: [phone({ connected: false })] }));
    await hostSends(status(cable, { devices: [phone({ connected: false })] }));
    expect(calls("remote.usb.open")).toEqual([]);
    await click(getByRole("button", "Erneut am Handy öffnen", step("Seite am Handy öffnen und koppeln")));
    expect(calls("remote.usb.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    await act(async () => { vi.advanceTimersByTime(RECONNECT_GRACE_MS * 2); });
    await settle();
    expect(calls("remote.usb.open")).toHaveLength(1);
  });

  it("opens nothing by itself when the page of a phone connected before the assistant opened goes away on the cable", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const cable = { reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device" as const, reversed: true }] };
    current = status(cable, { devices: [phone()] });
    await open();
    // The page closed (or the phone asleep), the cable still in: it is paired, a new pairing page would add it again.
    await hostSends(status(cable, { devices: [phone({ connected: false })] }));
    await act(async () => { vi.advanceTimersByTime(RECONNECT_GRACE_MS * 2); });
    await settle();
    expect(calls("remote.usb.open")).toEqual([]);
    const box = step("Seite am Handy öffnen und koppeln");
    expect(box.textContent).toContain("Das Handy ist nicht mehr verbunden.");
    expect(getByRole("button", "Erneut am Handy öffnen", box)).toBeTruthy();
  });

  it("opens again at once for a phone that never connected here (plugged in again before it paired)", async () => {
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] });
    await open();
    expect(calls("remote.usb.open")).toHaveLength(1);
    await hostSends({ ...current, usb: usbOf({ reverse: false, devices: [] }) });
    await hostSends({ ...current, usb: usbOf({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] }) });
    expect(calls("remote.usb.open")).toHaveLength(2);
    expect(step("Seite am Handy öffnen und koppeln").textContent).not.toContain("Wartet kurz");
  });

  it("never stays on “Öffnet …” when opening fails", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      // The bridge says the call failed (run shows the error and resolves without a status).
      if (method === "remote.usb.open") return undefined;
      return method === "remote.status" ? current : method === "settings.read" ? { autostartAvailable: true, autostartEnabled: false } : undefined;
    });
    current = status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true }] });
    await open();
    await settle();
    const box = step("Seite am Handy öffnen und koppeln");
    expect(box.textContent).not.toContain("Öffnet die Seite am Handy …");
    expect(getByRole("button", "Erneut am Handy öffnen", box)).toBeTruthy();
  });

  it("names a phone that is not found after 20 s, with the vendors' driver pages as links only", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    current = status({ adb: "ok" });
    await open();
    expect(section().textContent).not.toContain("Handy wird nicht erkannt?");
    await act(async () => { vi.advanceTimersByTime(NO_DEVICE_HINT_MS); });
    expect(step("Handy per USB-Kabel verbinden").textContent).toContain("Handy wird nicht erkannt? Datenkabel prüfen, USB-Debugging an? Manche Hersteller brauchen einen USB-Treiber (z. B. Samsung).");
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
    const note = [...section().querySelectorAll('[role="note"]')].find((n) => n.textContent?.includes("USB-Debugging nach Gebrauch abschalten."))!;
    expect(note.textContent).toContain("Manche Banking-Apps starten nicht, solange USB-Debugging an ist.");
  });

  // ---- The step "EmberDeck-App" (the Android app is the default way over the cable) ----
  const cablePhone = (app?: RemoteUsbStatus["devices"][number]["app"]) => ({ serial: "TESTSERIAL01", state: "device" as const, reversed: true, ...(app === undefined ? {} : { app }) });
  const withApp = (app: NonNullable<RemoteUsbStatus["devices"][number]["app"]>, over: Partial<RemoteStatus> = {}) =>
    status({ reverse: true, devices: [cablePhone(app)] }, { appAutoUpdate: true, ...over });
  const appStep = () => step("EmberDeck-App");

  it("usbStepInstallsAppByDefault: a phone without the app gets it, then “Öffnen und koppeln” starts it; the browser page is not opened by itself", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.install") { current = withApp({ state: "current", installed: 1, shipped: 1 }); return { ok: true }; }
      if (method === "remote.app.open") return { ok: true };
      return args === undefined ? undefined : undefined;
    });
    current = withApp({ state: "missing", installed: null, shipped: 1 });
    await open();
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
    // The app is paired and connected over the cable: done, and no home-screen tip (that is for the browser page).
    await hostSends({ ...withApp({ state: "current", installed: 1, shipped: 1 }), devices: [phone({ lastClient: "app 1.0.0 · WebView 124" })] });
    expect(states().at(-1)).toBe("done");
    expect(step("Fertig").textContent).toContain("ist per USB verbunden.");
    expect(step("Fertig").textContent).not.toContain("Startbildschirm");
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
    expect(appStep().textContent).toContain("Wird installiert …");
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
    expect(appStep().textContent).toContain("Die App ließ sich nicht öffnen.");
    expect(appStep().textContent).not.toContain("Die App ist am Handy geöffnet.");
    await hostSends(withApp({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-SIGNATURE" }));
    await click(getByRole("button", "Andere App entfernen und neu installieren", appStep()));
    await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
    await click(getByRole("button", "Entfernen und neu installieren"));
    expect(calls("remote.app.remove")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.app.install")).toEqual([]);
    expect(appStep().textContent).toContain("E-APP-INSTALL-FAILED");
  });

  it("a phone paired in the browser: no installed text for an app it has not, and the home-screen tip stays", async () => {
    current = withApp({ state: "missing", installed: null, shipped: 1 }, { devices: [phone({ lastClient: null })] });
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
      if (method === "remote.status") return current;
      if (method === "remote.app.install") return { ok: false, code: "E-APP-INSTALL-RESTRICTED" };
      return undefined;
    });
    await open();
    expect(appStep().textContent).not.toContain("Installiert");
    expect(step("Fertig").textContent).toContain("Tipp: die Seite am Handy auf den Startbildschirm legen.");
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

  it("browserWayStillAvailable: “Stattdessen im Browser öffnen” gives the earlier step and opens the page there; no app info keeps it as before", async () => {
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    await click(getByRole("button", "Stattdessen im Browser öffnen", appStep()));
    expect(states()).toHaveLength(5);
    expect(step("Seite am Handy öffnen und koppeln")).toBeTruthy();
    expect(calls("remote.usb.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(getByRole("button", "Stattdessen die EmberDeck-App verwenden", step("Seite am Handy öffnen und koppeln"))).toBeTruthy();
    // A host without app state (or a build without the APK): the browser way is the only one.
    await hostSends(status({ reverse: true, devices: [cablePhone({ state: "unavailable", shipped: 0 })] }));
    expect(queryByRole("button", "Stattdessen die EmberDeck-App verwenden")).toBeNull();
  });

  it("lets the automatic update be switched off", async () => {
    current = withApp({ state: "current", installed: 1, shipped: 1 });
    await open();
    const toggle = getByRole("switch", "App automatisch aktualisieren", section()) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    await click(toggle);
    expect(calls("remote.app.autoUpdate")).toEqual([{ on: false }]);
  });

  it("lets pairing start over the cable alone (no Wi-Fi server)", async () => {
    current = status({}, { listening: false, address: null, reason: "publicProfile", category: "public" });
    await open();
    const pair = getByRole("button", "Gerät koppeln") as HTMLButtonElement;
    expect(pair.disabled).toBe(false);
    expect(pair.hasAttribute("aria-describedby")).toBe(false);
    await hostSends(status({ listening: false, reason: "portInUse" }, { listening: false, address: null, reason: "publicProfile", category: "public" }));
    expect((getByRole("button", "Gerät koppeln") as HTMLButtonElement).disabled).toBe(true);
  });
});
