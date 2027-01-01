// Component tests (happy-dom, no host) of "Es klappt nicht?" (RemoteTroubleshoot.tsx): the questions, the live checks
// of remote.diagnose, the steps with their buttons, the way to "Problem melden", the entries (settings, USB part, pairing
// dialog, device centre hints) and English. Invented status, documentation addresses only.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteStatus } from "../commands";
import type { RemoteDiagnosticCheck, RemoteDiagnosticsView } from "../remote/diagnostics";
import { REMOTE_REFUSAL_CODES } from "../remote/diagnostics";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remote = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>(), diagnose: [] as unknown[], answer: null as unknown }));
vi.mock("../remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remote.listeners.add(listener); return () => { remote.listeners.delete(listener); }; },
  diagnoseRemote: (run?: boolean) => { remote.diagnose.push(run); return Promise.resolve(remote.answer); },
}));

import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle } from "../test/dom";
import { setLanguage } from "../i18n";
import { openPairingEvent } from "../devices/openDeviceCenter";
import { CenterHints } from "../devices/CenterHints";
import { RemoteTroubleshoot } from "./RemoteTroubleshoot";
import { RemoteSettings } from "./RemoteSettings";
import { RemoteUsb } from "./RemoteUsb";

const counts = Object.fromEntries(REMOTE_REFUSAL_CODES.map((c) => [c, 0])) as RemoteDiagnosticsView["refusals"]["counts"];
const diag = (over: Partial<RemoteDiagnosticsView> = {}): RemoteDiagnosticsView =>
  ({ checks: [], running: false, lastRun: null, refusals: { counts, total: 0, last: null, documentServed: { loopback: null, lan: null } }, phone: [], ...over });
const base = (over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices: [], interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
  diagnostics: diag(), ...over,
});
const check = (id: RemoteDiagnosticCheck["id"], state: RemoteDiagnosticCheck["state"], code: RemoteDiagnosticCheck["code"], params: Record<string, string> | null = null): RemoteDiagnosticCheck => ({ id, state, code, params });

let status: RemoteStatus;
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const emit = async (next: RemoteStatus) => {
  status = next;
  await act(async () => { for (const listener of [...remote.listeners]) listener(next); });
  await settle();
};

beforeEach(() => {
  fakeDeck.reset();
  remote.diagnose = [];
  status = base();
  remote.answer = base({ diagnostics: diag({ running: true, checks: [] }) });
  fakeDeck.actions.run.mockImplementation(async (method: string) => {
    if (method === "remote.status") return status;
    if (method === "remote.firewall") { status = { ...status, firewall: "ok" }; return status; }
    return undefined;
  });
});
afterEach(() => { cleanup(); setLanguage("de"); });

const dialog = () => getByRole("dialog", /Es klappt nicht\?|Not working\?/);

/** The run of the checks: running with two results, then finished. */
async function finishChecks(checks: RemoteDiagnosticCheck[]) {
  await emit(base({ diagnostics: diag({ running: true, checks: [check("network-profile", "ok", "ok"), check("firewall-rule", "running", "not-run")] }) }));
  const rows = [...getByRole("list", "Prüfungen", dialog()).querySelectorAll("li")];
  expect(rows.length).toBe(10);
  expect(rows[0].textContent).toContain("Netzwerkprofil");
  expect(rows[0].textContent).toContain("in Ordnung");
  expect(rows[1].textContent).toContain("prüft …");
  await emit(base({ firewall: checks.some((c) => c.code === "rule-missing") ? "missing" : "ok", diagnostics: diag({ running: false, lastRun: new Date().toISOString(), checks }) }));
}

describe("Es klappt nicht?: the questions", () => {
  it("asks device, connection and what the phone shows, as radio groups; starts only once that is chosen", async () => {
    await render(<RemoteTroubleshoot onClose={() => undefined} />);
    expect(allByRole("radiogroup", dialog()).map(nameOf)).toEqual(["Welches Gerät?", "Wie ist das Gerät verbunden?", "Was siehst du am Handy?"]);
    expect(allByRole("radio", getByRole("radiogroup", "Was siehst du am Handy?")).map((r) => r.querySelector("strong")!.textContent)).toEqual([
      "Zugriff verweigert", "Schwarzer oder leerer Bildschirm", "Seite lädt nicht / Zeitüberschreitung", "Fehlermeldung mit Code",
      "Die EmberDeck-App (Android)", "Kopplung läuft ab oder wird abgelehnt", "Handy wird am PC nicht erkannt (Kabel)", "PC antwortet nicht",
    ]);
    const startButton = getByRole("button", /Prüfungen starten/);
    expect(startButton.hasAttribute("disabled")).toBe(true);
    // Keyboard: one Tab stop per group, arrows choose.
    const devices = getByRole("radiogroup", "Welches Gerät?");
    await click(getByRole("radio", "Android", devices));
    expect(allByRole("radio", devices).map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    await focus(getByRole("radio", "Android", devices));
    await key(devices, "ArrowDown");
    await settle();
    expect(getByRole("radio", "iPhone", devices).getAttribute("aria-checked")).toBe("true");
    // iPhone: Wi-Fi (chosen) or the remote access's VPN, never the cable; no cable symptom.
    const ways = getByRole("radiogroup", "Wie ist das Gerät verbunden?");
    expect(allByRole("radio", ways).map(nameOf)).toEqual(["WLAN", "Unterwegs (VPN)"]);
    expect(getByRole("radio", "WLAN", ways).getAttribute("aria-checked")).toBe("true");
    expect(dialog().textContent).toContain("iPhone und iPad verbinden sich per WLAN oder unterwegs per VPN, nicht per Kabel.");
    expect(allByRole("radio", getByRole("radiogroup", "Was siehst du am Handy?")).map(nameOf).join("|")).not.toContain("Kabel");
    await click(getByRole("radio", "Android", devices));
    await click(getByRole("radio", "WLAN"));
    // A code: chosen from the phone's codes and the server's refusal codes first.
    await click(getByRole("radio", /^Fehlermeldung mit Code/));
    expect(startButton.hasAttribute("disabled")).toBe(true);
    const select = dialog().querySelector("select")!;
    expect([...select.querySelectorAll("option")].map((o) => o.value)).toEqual(expect.arrayContaining(["E-BOOT-ERROR", "E-INIT-TIMEOUT", "fetch-site", "host-mismatch"]));
    await act(async () => { select.value = "E-BROWSER-OLD"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(getByRole("button", /Prüfungen starten/).hasAttribute("disabled")).toBe(false);
  });
});

describe("Es klappt nicht?: checks and steps", () => {
  it("runs the diagnosis, shows the checks live and then the steps with what EmberDeck can do itself", async () => {
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" />);
    await click(getByRole("radio", "WLAN"));
    await click(getByRole("radio", /^Seite lädt nicht/));
    await click(getByRole("button", /Prüfungen starten/));
    expect(remote.diagnose).toEqual([true]);
    expect(dialog().textContent).toContain("EmberDeck prüft …");
    await finishChecks([check("network-profile", "ok", "ok"), check("firewall-rule", "fail", "rule-missing"), check("phone-reached", "warn", "not-reached")]);
    const steps = [...getByRole("list", "Schritte").querySelectorAll("li")];
    expect(steps.map((s) => s.querySelector("strong")!.textContent)).toEqual([
      "Firewall-Freigabe fehlt", "Vom Handy kommt nichts am PC an", "Netzwerk prüfen", "Auf Android die EmberDeck-App nutzen",
    ]);
    expect(steps[2].textContent).toContain("Bitte prüfen");
    // The checks' result folds away, but names what it holds: never a bare heading.
    expect(dialog().querySelector(".trouble-details > summary")!.textContent).toBe("Ergebnis der Prüfungen10 Prüfungen · 2 mit Befund");
    // The firewall rule: the existing command, then the checks run again.
    await click(getByRole("button", "Firewall freigeben", steps[0]));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Firewall-Freigabe angelegt.");
    expect(remote.diagnose).toEqual([true, true]);
  });

  it("troubleshootOffersAppSymptom: “Die EmberDeck-App (Android)” on Android only, with its codes and the way EmberDeck can do itself", async () => {
    // Not for iPhone and iPad (no app there).
    await render(<RemoteTroubleshoot onClose={() => undefined} device="iphone" />);
    expect(queryByRole("radio", /^Die EmberDeck-App/)).toBeNull();
    cleanup();
    status = base({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", reverse: true,
      devices: [{ serial: "TESTSERIAL01", state: "device", reversed: true, app: { state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-SIGNATURE" } }] } });
    remote.answer = { ...status, diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) };
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" />);
    await click(getByRole("radio", /^Die EmberDeck-App \(Android\)/));
    // The code of the app may be named; the cable is the way (no question about it).
    expect(allByRole("radiogroup", dialog()).map(nameOf)).toEqual(["Was siehst du am Handy?"]);
    const offered = [...dialog().querySelectorAll("select option")].map((o) => o.textContent);
    expect(offered).toEqual(expect.arrayContaining(["E-APP-UNREACHABLE", "E-APP-CABLE-PROOF", "E-APP-HTTP"]));
    expect(offered).not.toContain("E-APP-NO-PC");
    await click(getByRole("button", /Prüfungen starten/));
    await emit({ ...status, diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) });
    const steps = [...getByRole("list", "Schritte").querySelectorAll("li")];
    const step = steps.find((s) => s.textContent?.includes("Eine andere EmberDeck-App ist installiert"))!;
    expect(step).toBeTruthy();
    // Removing asks first: the pairing on the phone goes with the app.
    await click(getByRole("button", "Andere App entfernen und neu installieren", step));
    expect(calls("remote.app.remove")).toEqual([]);
    expect(document.body.textContent).toContain("Die Kopplung auf dem Handy geht dabei verloren.");
  });

  const twoPhones = (second: unknown, first: unknown = { state: "current", installed: 1, shipped: 1 }) => base({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", reverse: true,
    devices: [{ serial: "TESTSERIAL01", state: "device", model: "Demo-Eins", reversed: true, app: first }, { serial: "TESTSERIAL02", state: "device", model: "Demo-Zwei", reversed: true, app: second }] } } as never);
  const finished = () => ({ ...status, diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) });
  const confirmAfterWait = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 900)); }); await click(getByRole("button", "Entfernen und neu installieren")); };

  it("troubleshootActsOnTheRightPhone: the signature conflict of the second phone removes and installs on that phone, named in the question", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => {
      if (method === "remote.status") return status;
      if (method === "remote.app.remove" || method === "remote.app.install") return { ok: true };
      return undefined;
    });
    status = twoPhones({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-SIGNATURE" });
    remote.answer = finished();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" />);
    await click(getByRole("radio", /^Die EmberDeck-App \(Android\)/));
    await click(getByRole("button", /Prüfungen starten/));
    await emit(finished());
    const step = [...getByRole("list", "Schritte").querySelectorAll("li")].find((s) => s.textContent?.includes("Eine andere EmberDeck-App ist installiert"))!;
    await click(getByRole("button", "Andere App entfernen und neu installieren", step));
    expect(document.body.textContent).toContain("Andere EmberDeck-App von „Demo-Zwei“ entfernen?");
    await confirmAfterWait();
    expect(calls("remote.app.remove")).toEqual([{ serial: "TESTSERIAL02" }]);
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
    // One message for the install, not a second one for the same thing.
    expect(fakeDeck.actions.toast.mock.calls.filter(([text]) => /App installiert|nicht installieren/.test(String(text)))).toHaveLength(1);
  });

  it("troubleshootActsOnTheRightPhone: a code read off the phone with two on the cable asks which phone", async () => {
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "remote.status" ? status : method === "remote.app.install" ? { ok: true } : undefined));
    status = twoPhones({ state: "current", installed: 1, shipped: 1 });
    remote.answer = finished();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" />);
    await click(getByRole("radio", /^Die EmberDeck-App \(Android\)/));
    await act(async () => { const select = dialog().querySelector("select")!; select.value = "E-APP-INSTALL-RESTRICTED"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await click(getByRole("button", /Prüfungen starten/));
    await emit(finished());
    const step = [...getByRole("list", "Schritte").querySelectorAll("li")].find((s) => s.textContent?.includes("Das Handy erlaubt keine Installation per USB"))!;
    await click(getByRole("button", "App installieren", step));
    expect(calls("remote.app.install")).toEqual([]);
    const choice = getByRole("group", "Handy für die App wählen");
    await click(getByRole("button", "Demo-Zwei", choice));
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
  });

  it("an iPhone or iPad session never gets an app step, and the app's phone code is forgotten when the symptom changes", async () => {
    status = twoPhones({ state: "failed", installed: null, shipped: 1, code: "E-APP-INSTALL-SIGNATURE" });
    remote.answer = finished();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="iphone" via="wlan" symptom="timeout" />);
    await emit(finished());
    expect(dialog().textContent).not.toContain("EmberDeck-App");
    cleanup();
    status = base();
    remote.answer = finished();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" />);
    await click(getByRole("radio", /^Fehlermeldung mit Code/));
    await act(async () => { const select = dialog().querySelector("select")!; select.value = "E-APP-WEBVIEW-OLD"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await click(getByRole("radio", /^Die EmberDeck-App \(Android\)/));
    expect((dialog().querySelector("select") as HTMLSelectElement).value).toBe("");
  });

  it("no APK in this build with E-APP-MISSING: the step says the app file is missing", async () => {
    status = base({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", reverse: true,
      devices: [{ serial: "TESTSERIAL01", state: "device", model: "Demo-Eins", reversed: true, app: { state: "unavailable", installed: null, shipped: 0, code: "E-APP-MISSING" } }] } } as never);
    remote.answer = finished();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" />);
    await click(getByRole("radio", /^Die EmberDeck-App \(Android\)/));
    await click(getByRole("button", /Prüfungen starten/));
    await emit(finished());
    expect(getByRole("list", "Schritte").textContent).toContain("Die App-Datei fehlt");
  });

  it("shows the PC's own address to type with the short code on an iPhone; an Android page paired before gets the address alone", async () => {
    remote.answer = base({ diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) });
    await render(<RemoteTroubleshoot onClose={() => undefined} device="iphone" via="wlan" symptom="refused" />);
    // Symptom and way known: the checks start at once.
    expect(remote.diagnose).toEqual([true]);
    await settle();
    const show = getByRole("button", "Adresse zum Abtippen anzeigen");
    expect(show.getAttribute("aria-expanded")).toBe("false");
    await click(show);
    expect(show.getAttribute("aria-expanded")).toBe("true");
    expect(dialog().textContent).toContain("http://192.0.2.20:47823");
    expect(dialog().textContent).toContain("Für einen kurzen Code „Kopplung neu starten“ wählen.");
    cleanup();
    status = base({ diagnostics: diag({ running: false, lastRun: new Date().toISOString(), checks: [check("phone-reached", "warn", "page-refused", { refusal: "host-mismatch" })] }) });
    remote.answer = status;
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="wlan" symptom="refused" />);
    await settle();
    await click(getByRole("button", "Adresse zum Abtippen anzeigen"));
    expect(dialog().textContent).toContain("http://192.0.2.20:47823");
    // No new pairing in the browser: neither the short code nor the way to one.
    expect(dialog().textContent).not.toMatch(/kurzen Code/);
    expect(getByRole("list", "Schritte").textContent).toContain("Auf Android die EmberDeck-App nutzen");
  });

  it("starts the pairing again and leads to “Problem melden”", async () => {
    remote.answer = base({ diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) });
    const onClose = vi.fn();
    await render(<RemoteTroubleshoot onClose={onClose} device="iphone" symptom="pairing" />);
    const paired = vi.fn();
    window.addEventListener(openPairingEvent, paired);
    await click(getByRole("button", "Kopplung neu starten"));
    window.removeEventListener(openPairingEvent, paired);
    expect(paired).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    const asked = vi.fn();
    window.addEventListener("emberdeck:open-settings", asked);
    await click(getByRole("button", "Problem melden"));
    window.removeEventListener("emberdeck:open-settings", asked);
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toBe("report");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("never leads to where it was opened: the cable from the settings, the pairing dialog and the setup", async () => {
    const usbOn = { usb: { enabled: true, listening: true, reason: null, adb: "ok" as const, source: "path" as const, devices: [], reverse: false } };
    status = base(usbOn);
    remote.answer = base({ ...usbOn, diagnostics: diag({ running: false, lastRun: new Date().toISOString(), checks: [check("phone-reached", "warn", "not-reached")] }) });
    const asked = vi.fn();
    window.addEventListener("emberdeck:open-settings", asked);
    // In the settings: straight to the USB assistant there, no "Einstellungen öffnen".
    const onClose = vi.fn();
    await render(<RemoteTroubleshoot onClose={onClose} device="android" via="wlan" symptom="timeout" place="settings" />);
    await settle();
    expect(queryByRole("button", "Einstellungen öffnen")).toBeNull();
    await click(getByRole("button", "USB-Assistent öffnen"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
    cleanup();
    // The pairing dialog (or the setup) has its own cable way.
    const showUsb = vi.fn();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="wlan" symptom="timeout" place="pairdialog" onShowUsb={showUsb} />);
    await settle();
    await click(getByRole("button", "USB-Assistent öffnen"));
    expect(showUsb).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
    cleanup();
    // Elsewhere (the device centre): the settings open at the assistant.
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="wlan" symptom="timeout" />);
    await settle();
    await click(getByRole("button", "USB-Assistent öffnen"));
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toBe("remote");
    window.removeEventListener("emberdeck:open-settings", asked);
    cleanup();
    // A step that leads into the settings: "Zur Einstellung" there, nothing in the setup (the settings lie behind it).
    status = base({ enabled: false, listening: false, reason: "disabled" as RemoteStatus["reason"], diagnostics: undefined });
    remote.answer = status;
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="wlan" symptom="timeout" place="settings" />);
    await settle();
    expect(getByRole("list", "Schritte").textContent).toContain("Handy & Tablet einschalten");
    expect(getByRole("button", "Zur Einstellung")).toBeTruthy();
    cleanup();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="wlan" symptom="timeout" place="setup" />);
    await settle();
    expect(queryByRole("button", /Zur Einstellung|Einstellungen öffnen/)).toBeNull();
  });

  it("never switches the cable on itself: its steps lead to the USB assistant, whose switch says what loads from Google (R37)", async () => {
    // No adb on this PC: switching the cable on would start Google's download, which only the assistant's switch (with
    // the size and the licence) may do.
    const usbOff = { usb: { enabled: false, listening: false, reason: null, adb: "missing" as const, source: null, devices: [], reverse: false } };
    // Its app is there already: the cable is the way around the Wi-Fi.
    const known = { ...usbOff, devices: [{ id: "dev-app-0001", name: "Testgerät", form: "phone" as const, tier: "view" as const, scopes: [], haScripts: false, pcActions: false, layoutId: null,
      viewport: null, connected: false, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-01T10:00:00Z", lastClient: "app 1.0.0 · WebView 124" }] };
    status = base(known);
    remote.answer = base({ ...known, diagnostics: diag({ running: false, lastRun: new Date().toISOString(), checks: [check("phone-reached", "warn", "not-reached")] }) });
    const asked = vi.fn();
    window.addEventListener("emberdeck:open-settings", asked);
    // Over Wi-Fi: "Auf das USB-Kabel wechseln".
    const onClose = vi.fn();
    await render(<RemoteTroubleshoot onClose={onClose} device="android" via="wlan" symptom="timeout" />);
    await settle();
    const switchStep = [...getByRole("list", "Schritte").querySelectorAll("li")].find((li) => li.textContent?.includes("Auf das USB-Kabel wechseln"))!;
    expect(switchStep.textContent).toContain("Im USB-Assistenten „USB-Verbindung erlauben“ einschalten.");
    expect(queryByRole("button", "USB-Verbindung einschalten")).toBeNull();
    await click(getByRole("button", "USB-Assistent öffnen", switchStep));
    expect(calls("remote.usb")).toEqual([]);
    expect(calls("remote.adb.download")).toEqual([]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toBe("remote");
    cleanup();
    // Over the cable with the cable off ("USB-Verbindung ist aus"), even with adb found: still only the way there.
    status = base({ usb: { ...usbOff.usb, adb: "ok", source: "path" } });
    remote.answer = { ...status, diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) };
    const showUsb = vi.fn();
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="usb" symptom="usb-not-found" place="pairdialog" onShowUsb={showUsb} />);
    await settle();
    const offStep = [...getByRole("list", "Schritte").querySelectorAll("li")][0];
    expect(offStep.textContent).toContain("USB-Verbindung ist aus");
    expect(offStep.textContent).toContain("der Schalter nennt Größe und Lizenzbedingungen");
    await click(getByRole("button", "USB-Assistent öffnen", offStep));
    expect(showUsb).toHaveBeenCalledTimes(1);
    expect(calls("remote.usb")).toEqual([]);
    window.removeEventListener("emberdeck:open-settings", asked);
  });

  it("keeps the start of the checks in a footer below the scrolling question", async () => {
    await render(<RemoteTroubleshoot onClose={() => undefined} />);
    const footer = dialog().querySelector(".trouble-footer")!;
    expect(getByRole("button", /Prüfungen starten/, footer as HTMLElement)).toBeTruthy();
    expect(getByRole("button", "Problem melden", footer as HTMLElement)).toBeTruthy();
  });

  it("a host without the diagnosis: the steps from the status alone, nothing guessed as checked", async () => {
    status = base({ diagnostics: undefined, listening: false, reason: "publicProfile", category: "public" });
    remote.answer = status;
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="wlan" symptom="timeout" />);
    await settle();
    expect(getByRole("list", "Schritte").textContent).toContain("Netzwerk in Windows auf „Privat“ stellen");
    await click(getByRole("button", "Netzwerk in Windows öffnen"));
    expect(calls("system.open")).toEqual([{ name: "network" }]);
    expect(queryByRole("group", "Ergebnis der Prüfungen")).toBeNull();
  });

  it("speaks English", async () => {
    setLanguage("en");
    remote.answer = base({ diagnostics: diag({ running: false, lastRun: new Date().toISOString() }) });
    await render(<RemoteTroubleshoot onClose={() => undefined} device="android" via="usb" symptom="usb-not-found" />);
    expect(nameOf(dialog())).toBe("Not working?");
    expect(getByRole("list", "Steps").textContent).toContain("USB connection is off");
    expect(getByRole("button", "Open the USB assistant")).toBeTruthy();
    expect(getByRole("button", "Report a problem")).toBeTruthy();
  });
});

describe("Es klappt nicht?: entries", () => {
  it("Einstellungen → Handy & Tablet and its USB part open the help (loaded when first opened)", async () => {
    status = base({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: false } });
    await render(<RemoteSettings />);
    const buttons = allByRole("button").filter((b) => b.textContent === "Es klappt nicht?");
    expect(buttons.map(nameOf)).toEqual(["Es klappt nicht?", "Es klappt nicht? Hilfe für das USB-Kabel"]);
    await click(buttons[1]);
    await settle();
    // From the USB part: Android over the cable is known, only what the phone shows is asked.
    expect(allByRole("radiogroup", dialog()).map(nameOf)).toEqual(["Was siehst du am Handy?"]);
    await click(getByRole("radio", /^Seite lädt nicht/, dialog()));
    await click(getByRole("button", /Prüfungen starten/, dialog()));
    expect(remote.diagnose).toEqual([true]);
    expect(getByRole("list", "Prüfungen", dialog()).textContent).toContain("Handy am Kabel");
  });

  it("the USB assistant alone (as in the pairing dialog) has its entry while the cable is allowed", async () => {
    await render(<RemoteUsb status={base({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: false } })} take={() => undefined} />);
    expect(getByRole("button", "Es klappt nicht? Hilfe für das USB-Kabel")).toBeTruthy();
    cleanup();
    await render(<RemoteUsb status={base()} take={() => undefined} />);
    expect(queryByRole("button", /Es klappt nicht/)).toBeNull();
  });

  it("the device centre offers it beside a stopped server and after a recent refusal", async () => {
    await render(<CenterHints status={base({ listening: false, reason: "noFirewallRule", firewall: "missing" })} />);
    expect(getByRole("button", "Es klappt nicht?", getByRole("status"))).toBeTruthy();
    cleanup();
    const refused = base({ diagnostics: diag({ refusals: { counts, total: 1, last: { code: "fetch-site", routeClass: "doc", listener: "lan", at: new Date().toISOString() }, documentServed: { loopback: null, lan: null } } }) });
    await render(<CenterHints status={refused} />);
    expect(getByRole("note").textContent).toContain("Ein Gerät kam zuletzt nicht durch.");
    await click(getByRole("button", "Es klappt nicht?", getByRole("note")));
    await settle();
    expect(getByRole("radiogroup", "Was siehst du am Handy?")).toBeTruthy();
    cleanup();
    await render(<CenterHints status={base()} />);
    expect(queryByRole("button", /Es klappt nicht/)).toBeNull();
  });
});
