// Component tests (happy-dom, no host): Einstellungen → Handy & Tablet → "Per USB (Android)". Every adb and device state
// is said as it is (a device paired over the network: "Nur per USB-Kabel."), the switch sends remote.usb, "adb-Ordner
// wählen" sends remote.adb.choose, and the steps and hints are there. The host is a stand-in keeping one status (the
// contract in commands.ts); serial numbers and addresses are invented.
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
import { cleanup, click, getByRole, render } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { SettingsDialog } from "./dialogs";
import type { RemoteStatus, RemoteUsbStatus } from "./commands";
import type { Monitor } from "./types";

const monitor: Monitor = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 1280, height: 720 };
const usbOf = (over: Partial<RemoteUsbStatus> = {}): RemoteUsbStatus =>
  ({ enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: false, ...over });
const status = (usb: Partial<RemoteUsbStatus> = {}, over: Partial<RemoteStatus> = {}): RemoteStatus => ({
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok",
  category: "private", isolated: false, startHidden: true, pairing: null, devices: [], interfaces: [], interfaceId: null,
  addressChangedAt: null, usb: usbOf(usb), ...over,
});

let current: RemoteStatus;
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
async function hostSends(next: RemoteStatus) {
  current = next;
  await act(async () => { for (const listener of remoteEvents.status) listener(next); });
}

beforeEach(() => {
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width: 1280, height: 720 });
  fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors: [monitor] } });
  current = status({ enabled: false, listening: false, adb: "unknown", source: null });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "settings.read") return { autostartAvailable: true, autostartEnabled: false };
    if (method === "remote.status") return current;
    if (method === "remote.usb") { current = status(a.enabled ? { enabled: true, devices: [{ serial: "TESTSERIAL01", state: "device" }], reverse: true } : { enabled: false, listening: false }); return current; }
    if (method === "remote.adb.choose") { current = status({ adb: "ok", source: "chosen" }); return current; }
    return undefined;
  });
});
afterEach(() => { cleanup(); remoteEvents.status.clear(); });

const section = () => getByRole("heading", "Per USB (Android)").closest("section")!;
const line = () => section().querySelector<HTMLElement>('[role="status"]')!;
const open = () => render(<SettingsDialog mode="standard" initialTab="remote" onClose={vi.fn()} actions={null} />);

describe("Per USB (Android)", () => {
  it("switch sends remote.usb and shows what the host answers", async () => {
    await open();
    const usb = getByRole("switch", "USB-Verbindung erlauben", section()) as HTMLInputElement;
    expect(usb.checked).toBe(false);
    expect(line().textContent).toBe("Aus.");
    await click(usb);
    expect(calls("remote.usb")).toEqual([{ enabled: true }]);
    expect((getByRole("switch", "USB-Verbindung erlauben", section()) as HTMLInputElement).checked).toBe(true);
    expect(line().textContent).toBe("Bereit für ein Android-Gerät am USB-Kabel.");
    expect(section().textContent).toContain("TESTSERIAL01 · verbunden");
    expect(section().textContent).toContain("Weiterleitung aktiv.");
    await click(getByRole("switch", "USB-Verbindung erlauben", section()));
    expect(calls("remote.usb")).toEqual([{ enabled: true }, { enabled: false }]);
    expect(line().textContent).toBe("Aus.");
  });

  it("says every adb state honestly, with the way where there is one", async () => {
    await open();
    const texts: [RemoteUsbStatus["adb"], string][] = [
      ["ok", "adb gefunden."],
      ["missing", "adb fehlt. Googles „platform-tools“ von developer.android.com/tools/releases/platform-tools entpacken und den Ordner wählen. EmberDeck lädt nichts herunter."],
      ["hashChanged", "Die Dateien im gewählten adb-Ordner haben sich geändert."],
      ["versionMismatch", "Ein adb in anderer Version läuft schon (zum Beispiel von Android Studio)."],
      ["failed", "adb ließ sich nicht starten."],
      ["unknown", "adb noch nicht geprüft."],
    ];
    for (const [adb, text] of texts) {
      await hostSends(status({ adb }));
      expect(section().textContent, adb).toContain(text);
    }
    // Missing adb: a text naming Google's tools, never a download link or button of EmberDeck.
    await hostSends(status({ adb: "missing" }));
    expect(section().querySelector("a")).toBeNull();
    expect([...section().querySelectorAll("button")].map((b) => b.textContent)).toEqual(["adb-Ordner wählen"]);
  });

  it("lists every device state, a network device as cable only, and whether the forwarding holds", async () => {
    await open();
    await hostSends(status({ reverse: false, devices: [
      { serial: "TESTSERIAL01", state: "device" }, { serial: "TESTSERIAL02", state: "unauthorized" },
      { serial: "TESTSERIAL03", state: "offline" }, { serial: "192.0.2.30:5555", state: "wireless" },
    ] }));
    const list = section().querySelector<HTMLElement>("ul")!;
    expect(list.getAttribute("aria-label")).toBe("Geräte am Kabel");
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "TESTSERIAL01 · verbunden", "TESTSERIAL02 · Am Handy erlauben", "TESTSERIAL03 · offline", "192.0.2.30:5555 · Nur per USB-Kabel."]);
    expect(section().textContent).toContain("Keine Weiterleitung aktiv.");
    // Nothing is invented while the listener does not run: no forwarding line at all.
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
    // Switched on, but "Handy & Tablet" is off: paused, not "ready".
    await hostSends(status({ listening: false }, { enabled: false, listening: false, address: null, reason: "off" }));
    expect(line().textContent).toBe("Pausiert, solange Handy & Tablet aus ist.");
  });

  it("“adb-Ordner wählen” asks the host for its folder dialog", async () => {
    current = status({ adb: "missing", source: null });
    await open();
    await click(getByRole("button", "adb-Ordner wählen", section()));
    expect(calls("remote.adb.choose")).toEqual([undefined]);
    expect(section().textContent).toContain("adb gefunden.");
  });

  it("lets pairing start over the cable alone (no Wi-Fi server)", async () => {
    current = status({}, { listening: false, address: null, reason: "publicProfile", category: "public" });
    await open();
    const pair = getByRole("button", "Gerät koppeln") as HTMLButtonElement;
    expect(pair.disabled).toBe(false);
    expect(pair.hasAttribute("aria-describedby")).toBe(false);
    // Neither server: blocked with the reason, as before.
    await hostSends(status({ listening: false, reason: "portInUse" }, { listening: false, address: null, reason: "publicProfile", category: "public" }));
    expect((getByRole("button", "Gerät koppeln") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the steps open as the person left them while a device comes", async () => {
    current = status({ reverse: false });
    await open();
    expect(section().querySelector("details")!.open).toBe(true);
    await hostSends(status({ reverse: true, devices: [{ serial: "TESTSERIAL01", state: "device" }] }));
    expect(section().querySelector("details")!.open).toBe(true);
  });

  it("shows the steps with the address on the phone and the two warnings", async () => {
    await open();
    const steps = [...section().querySelectorAll("ol li")].map((li) => li.textContent);
    expect(steps).toHaveLength(4);
    expect(steps[0]).toContain("Entwickleroptionen");
    expect(steps[1]).toContain("„USB-Debugging“");
    expect(steps[2]).toContain("„Immer zulassen“");
    expect(steps[2]).toContain("Datenkabel");
    expect(steps[3]).toBe("Am Handy http://localhost:47823 öffnen, auf den Startbildschirm legen und auf der localhost-Seite mit dem kurzen Code koppeln, nicht per QR.");
    const note = section().querySelector('[role="note"]')!;
    expect(note.textContent).toContain("USB-Debugging nach Gebrauch abschalten.");
    expect(note.textContent).toContain("Manche Banking-Apps starten nicht, solange USB-Debugging an ist.");
  });
});
