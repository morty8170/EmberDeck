// Component tests (happy-dom, no host) of the pairing dialog: first the question which device it is, then one step after the
// other – an iPhone or iPad with the QR code and the short code over the home network, an Android device with the EmberDeck
// app over the USB cable – and at the end the name and what the new device starts with. The host is the fake deck's `run`
// answering with invented statuses; the "remote" event is delivered by hand. Invented devices and addresses.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteAppState, RemoteDeviceInfo, RemoteStatus, RemoteUsageName, RemoteUsbStatus } from "../commands";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remoteEvents = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remoteEvents.listeners.add(listener); return () => { remoteEvents.listeners.delete(listener); }; },
}));

import { fakeDeck } from "../test/fakeDeck";
import { setLanguage } from "../i18n";
import { allByRole, blur, cleanup, click, focus, getByRole, key, nameOf, queryByRole, render, settle, type } from "../test/dom";
import { defaultProfile, newWidget } from "../profile";
import type { DeviceLayout, Profile } from "../types";
import { NO_DEVICE_HINT_MS } from "../dialogs/usbAssistant";
import { PairDialog } from "./PairDialog";
import type { Kind } from "./pair/kinds";
import { PairPane } from "./pair/PairPane";
import { usePairing } from "./pair/usePairing";
import { useRemoteStatus } from "./useRemoteStatus";

const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system", "media", "weather", "games", "homeAssistant", "agents"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const newTablet = (over: Partial<RemoteDeviceInfo> = {}) => device({ id: "dev-tablet-0002", name: "Neues Tablet", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, tier: "control", ...over });
const usbOf = (over: Partial<RemoteUsbStatus> = {}): RemoteUsbStatus => ({ enabled: true, listening: true, reason: null, adb: "ok", source: "path", devices: [], reverse: true, ...over });
const statusOf = (devices: RemoteDeviceInfo[] = [], over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null, usb: usbOf(), ...over,
});
const appOf = (state: RemoteAppState["state"], over: Partial<RemoteAppState> = {}): RemoteAppState => ({ state, installed: state === "missing" ? null : 1, shipped: 1, code: null, ...over });
type Cable = RemoteUsbStatus["devices"][number];
const phone = (over: Partial<Cable> = {}): Cable => ({ serial: "TESTSERIAL01", state: "device", model: "Demo-Pixel", reversed: true, app: appOf("current"), ...over });

/** The host: one status, changed by the pairing commands as the real one does. `host.hold` keeps the answers to
 * remote.pair.start back until `release()`; `usageAlone`: one that leaves the access off when the usage changes. */
let status: RemoteStatus;
const held: (() => void)[] = [];
function host(initial: RemoteStatus, { hold = false, usageAlone = false, url = "http://192.0.2.20:47823/#pair=TESTSECRET", answers = {} }: { hold?: boolean; usageAlone?: boolean; url?: string; answers?: Record<string, unknown> } = {}) {
  status = initial;
  held.length = 0;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method in answers) return answers[method];
    if (method === "remote.status") return status;
    if (method === "remote.pair.start") {
      const answer = () => {
        status = { ...status, pairingState: null, pairingStep: null, pairing: { url, code: "ABCD-EFGH-JKMN-PQRS", expires: new Date(Date.now() + 600_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() } };
        return status;
      };
      return hold ? new Promise((resolve) => held.push(() => resolve(answer()))) : answer();
    }
    if (method === "remote.pair.cancel") { status = { ...status, pairing: null, pairingState: null }; return status; }
    // From the second screen alone to phones and tablets the PC switches the access on with the usage; its server starts then.
    if (method === "remote.usage") {
      const enabled = status.enabled || (status.usage === "panel" && !usageAlone);
      status = { ...status, usage: a.usage as RemoteUsageName, enabled, reason: enabled ? null : "off" };
      return status;
    }
    if (method === "remote.configure") { status = { ...status, ...a, reason: a.enabled ? null : "off" }; return status; }
    if (method === "remote.device.set") { status = { ...status, devices: status.devices.map((d) => (d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d)) }; return status; }
    if (method === "remote.app.install" || method === "remote.app.remove" || method === "remote.app.open") return { ok: true, code: null };
    return undefined;
  });
}
const release = async () => { await act(async () => { for (const answer of held.splice(0)) answer(); }); await settle(); };
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const emit = async (over: Partial<RemoteStatus>) => {
  status = { ...status, ...over };
  await act(async () => { for (const listener of [...remoteEvents.listeners]) listener(status); });
  await settle();
};
const wait = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); await settle(); };

const onClose = vi.fn(), onSetUp = vi.fn();
const open = async () => { await render(<PairDialog onClose={onClose} onSetUp={onSetUp} />); await settle(); };
const question = "Welches Gerät möchtest du nutzen?";
const choose = (kind: string) => click(getByRole("button", new RegExp(`^${kind}`), getByRole("group", question)));
const press = (name: string) => click(getByRole("button", name));
const text = () => document.body.textContent ?? "";
/** The title of the step, and the main button with whether it can be used. */
const title = () => nameOf(getByRole("dialog"));
const main = () => document.querySelector<HTMLButtonElement>(".pairing-nav .primary-button")!;
const rests = () => main().getAttribute("aria-disabled") === "true";
/** On the cable's way, past the words about USB debugging. */
const toCable = async (kind = "Android-Handy") => { await open(); await choose(kind); if (title() === "USB\u2011Debugging einschalten") await press("Weiter"); };

beforeEach(() => {
  fakeDeck.reset();
  onClose.mockReset(); onSetUp.mockReset();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2026-12-13T12:00:00Z"));
});
afterEach(async () => { cleanup(); await act(async () => { await Promise.resolve(); }); vi.useRealTimers(); setLanguage("de"); });

describe("pairing dialog: which device is it?", () => {
  it("asks for the device first, and nothing starts before it is chosen", async () => {
    host(statusOf());
    await open();
    expect(title()).toBe("Gerät koppeln");
    expect(allByRole("button", getByRole("group", question)).map((tile) => tile.querySelector("strong")!.textContent)).toEqual(["iPhone", "iPad", "Android-Handy", "Android-Tablet"]);
    expect(calls("remote.pair.start")).toEqual([]);
    await press("Schließen");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls("remote.pair.cancel")).toEqual([]);
  });

  it("offers a phone on the cable first, right at what is missing there, not one whose app is connected", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await open();
    await click(getByRole("button", /^Demo-Pixel hängt am Kabel/));
    // USB debugging is on already: straight to the app, without a window for a QR code.
    expect(title()).toBe("App öffnen");
    expect(getByRole("button", "Öffnen und koppeln")).toBeTruthy();
    expect(calls("remote.pair.start")).toEqual([]);
    cleanup();
    host(statusOf([device({ secure: true, lastClient: "app 1.0.0 · WebView 124" })], { usb: usbOf({ devices: [phone()] }) }));
    await open();
    expect(queryByRole("button", /hängt am Kabel/)).toBeNull();
    cleanup();
    // One more phone than connected apps: one of them is new.
    host(statusOf([device({ secure: true, lastClient: "app 1.0.0 · WebView 124" })], { usb: usbOf({ devices: [phone({ model: null }), phone({ serial: "TESTSERIAL02", state: "unauthorized", model: null, app: null })] }) }));
    await open();
    expect(getByRole("button", /^Ein Gerät hängt am Kabel/)).toBeTruthy();
  });

  it("going back to the question ends the QR code's window once and returns to the tile; Android opens none", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(text()).not.toContain("127.0.0.1");
    await focus(getByRole("button", "Zurück"));
    await press("Zurück");
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    expect(document.activeElement).toBe(getByRole("button", /^iPhone/));
    await choose("Android-Handy");
    expect(queryByRole("img", "QR-Code zum Koppeln")).toBeNull();
    expect(calls("remote.pair.start")).toHaveLength(1);
    await press("Zurück");
    // And the other way again: a new window for the QR code.
    await choose("iPad");
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(calls("remote.pair.cancel")).toHaveLength(1);
  });

  it("says when the state could not be read, and reads it again", async () => {
    host(statusOf(), { answers: { "remote.status": undefined } });
    await open();
    expect(getByRole("alert").textContent).toContain("Der Stand von Handy & Tablet ließ sich nicht lesen.");
    await choose("iPhone");
    expect(title()).toBe("Dein PC ist noch nicht bereit");
    host(statusOf());
    await press("Erneut lesen");
    expect(title()).toBe("Code scannen");
  });
});

describe("pairing dialog: iPhone and iPad", () => {
  it("shows the QR code to scan and once more to photograph, with the short code beside it, and leads into the new device", async () => {
    host(statusOf([device()]));
    await open();
    await choose("iPad");
    expect(title()).toBe("Code scannen");
    expect(text()).toContain("iPad, Schritt 1 von 4");
    expect(text()).toContain("Halte die Kamera deines iPads auf den Code und tippe auf den Link.");
    expect(text()).toContain("PC und iPad brauchen dasselbe WLAN.");
    expect(text()).toContain("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen");
    expect(document.querySelector(".device-pair-address")!.textContent).toBe("http://192.0.2.20:47823");
    // Too narrow for one line, the address breaks before its port, never inside it.
    expect(document.querySelector(".device-pair-address wbr")!.nextSibling!.textContent).toBe(":47823");
    // No clock runs down: both codes hold for ten minutes, and the page says until when.
    const until = new Date(Date.now() + 600_000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    expect(text()).toContain(`Der Code gilt bis ${until}.`);
    await wait(125_000);
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(queryByRole("progressbar")).toBeNull();
    // This one is scanned with the Camera app, not photographed.
    expect([document.querySelector(".pairing-qr-box[data-photo]"), text().includes("Dieses Feld fotografieren")]).toEqual([null, false]);
    await press("Weiter");
    expect(title()).toBe("Zum Home-Bildschirm");
    // The iPad's own way, with the switch that keeps it an app.
    expect(text()).toContain("Tippe oben auf Teilen.");
    expect(text()).toContain("Lass Als Web-App öffnen an und tippe auf Hinzufügen.");
    await press("Weiter");
    expect(title()).toBe("QR-Code fotografieren");
    // What belongs on the photo is framed and says so; the short code is not part of it.
    const framed = document.querySelector(".pairing-qr-box[data-photo]")!;
    expect(framed.contains(getByRole("img", "QR-Code zum Koppeln"))).toBe(true);
    expect(framed.querySelector("strong")!.textContent).toBe("Dieses Feld fotografieren");
    expect(framed.contains(document.querySelector(".device-pair-code"))).toBe(false);
    expect(text()).toContain("Tippe in EmberDeck auf deinem iPad auf „QR-Code fotografieren“.");
    expect(document.querySelector(".device-pair-code")!.textContent).toBe("ABCD-EFGH-JKMN-PQRS");
    expect(text()).toContain("Dort lässt du das Gerät zu.");
    expect(rests()).toBe(true);
    // The host admitted a new device: the dialog names it, the form it found and what it may do.
    await emit({ pairing: null, devices: [device(), newTablet()] });
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("„Neues Tablet“ ist gekoppelt.");
    expect(text()).toContain("Erkannt: Tablet · Teilweise erlaubt");
    expect(queryByRole("button", "Zurück")).toBeNull();
    await press("Jetzt gestalten");
    expect(onSetUp).toHaveBeenCalledWith("dev-tablet-0002");
    expect(onSetUp).toHaveBeenCalledTimes(1);
    expect(calls("remote.pair.cancel")).toEqual([]);
  });

  it("an expired QR code offers a new one; closing before a device paired ends the window", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    await wait(601_000);
    expect(text()).toContain("Der QR-Code ist abgelaufen.");
    expect(queryByRole("img", "QR-Code zum Koppeln")).toBeNull();
    await press("Neuen Code zeigen");
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    await press("Schließen");
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closing while the window is still opening ends it too, and so does leaving without closing", async () => {
    host(statusOf(), { hold: true });
    await open();
    await choose("iPhone");
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(text()).toContain("Der Code kommt …");
    await press("Schließen");
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    // StrictMode's trial remount ended nothing; the dialog going away with its window does (once).
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}]);

    host(statusOf());
    await open();
    await choose("iPhone");
    expect(calls("remote.pair.cancel")).toEqual([{}]);
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}, {}]);
  });

  it("goes on by itself as far as the phone says it is, never back, and leaves a person who went back where they are", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    await emit({ pairingStep: "home" });
    expect(title()).toBe("Zum Home-Bildschirm");
    expect(text()).toContain("Tippe unten auf … und dann auf Teilen.");
    await press("Zurück");
    await emit({});
    expect(title()).toBe("Code scannen");
    await emit({ pairingStep: "code" });
    expect(title()).toBe("QR-Code fotografieren");
    await press("Zurück"); await press("Zurück");
    await emit({});
    expect(title()).toBe("Code scannen");
    // The same window throughout; the phone's word is no pairing.
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(queryByRole("heading", "Verbunden")).toBeNull();
    cleanup();
    // Skipped a page: from the first to the last at once, and an earlier word changes nothing.
    host(statusOf());
    await open();
    await choose("iPhone");
    await emit({ pairingStep: "code" });
    await emit({ pairingStep: "home" });
    expect(title()).toBe("QR-Code fotografieren");
  });

  it("an answer that comes after going back shows no old window", async () => {
    host(statusOf(), { hold: true });
    await open();
    await choose("iPhone");
    await press("Zurück");
    await release();
    expect(title()).toBe("Gerät koppeln");
    expect(calls("remote.pair.cancel")).toHaveLength(1);
  });

  it("going back and on inside the way keeps the same window", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    await press("Weiter"); await press("Weiter"); await press("Zurück"); await press("Zurück");
    expect(title()).toBe("Code scannen");
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(calls("remote.pair.cancel")).toEqual([]);
  });

  it("the short code is over: it says so, and the main button gets a new one", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    await press("Weiter"); await press("Weiter");
    await wait(600_000);
    await emit({ pairing: null });
    expect(text()).toContain("Der Code ist abgelaufen.");
    expect(document.querySelector(".device-pair-code")).toBeNull();
    expect(getByRole("alert").textContent).toContain("Der Code ist abgelaufen.");
    // The step is about a photo, and so is its picture.
    expect(title()).toBe("QR-Code fotografieren");
    expect(document.querySelector(".pair-scene")!.getAttribute("data-scene")).toBe("photo");
    await press("Neuen Code zeigen");
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(document.querySelector(".device-pair-code")!.textContent).toBe("ABCD-EFGH-JKMN-PQRS");
  });

  it("the short code is over: the help is about the pairing, it asks for no error code", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    await press("Weiter"); await press("Weiter");
    await wait(600_000);
    await emit({ pairing: null });
    await press("Es klappt nicht?");
    const help = getByRole("dialog", "Es klappt nicht?");
    // What is wrong is known: the checks start at once, and nothing asks for a code the device does not show.
    expect(queryByRole("radiogroup", "Was siehst du am Handy?", help)).toBeNull();
    expect(help.textContent).not.toContain("Erst den Code wählen.");
    expect(getByRole("heading", /^(EmberDeck prüft …|Was du tun kannst)$/, help)).toBeTruthy();
  });

  it("a device used the code: on to the number, also from an earlier step; the window counts as used up, not as cancelled", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    await emit({ pairing: null, pairingState: "asking" });
    expect(title()).toBe("Zahlen vergleichen");
    expect(text()).toContain("Steht im Fenster am PC dieselbe Zahl wie auf deinem iPhone?");
    expect(text()).toContain("Ist die Zahl anders, brich ab.");
    expect(rests()).toBe(true);
    // The number itself is only on the two screens.
    expect(document.querySelector(".pairing-body")!.textContent).not.toMatch(/\d/);
    // The question is nowhere to be seen: a new code.
    await press("Neuen Code zeigen");
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(title()).toBe("QR-Code fotografieren");
    await press("Schließen");
    expect(calls("remote.pair.cancel")).toHaveLength(1);
  });

  it("declined on the PC, or nobody answered: it says so at once, and a new code starts over", async () => {
    host(statusOf());
    await open();
    await choose("iPad");
    await emit({ pairing: null, pairingState: "asking" });
    await emit({ pairingState: "declined" });
    expect(title()).toBe("Nicht gekoppelt");
    expect(getByRole("alert").textContent).toContain("Dein iPad wurde am PC nicht zugelassen.");
    expect(text()).toContain("Es wurde nichts gespeichert.");
    expect(text()).not.toContain("Warte auf deine Antwort");
    // Going back shows no code that works no longer.
    await press("Zurück"); await press("Zurück");
    expect(text()).toContain("Der Code wurde schon benutzt.");
    await press("Weiter"); await press("Weiter");
    await press("Neuen Code zeigen");
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(title()).toBe("QR-Code fotografieren");
    expect(document.querySelector(".device-pair-code")).toBeTruthy();
    await emit({ pairing: null, pairingState: "asking" });
    await emit({ pairingState: "ended" });
    expect(title()).toBe("Nicht gekoppelt");
    expect(getByRole("alert").textContent).toContain("Das Koppeln wurde unterbrochen.");
    expect(calls("remote.pair.cancel")).toEqual([]);
  });

  it("an answer from before is not about this pairing, and a window that went without a device is over", async () => {
    host(statusOf([], { pairingState: "declined" }), { hold: true });
    await open();
    await choose("iPhone");
    expect(text()).toContain("Der Code kommt …");
    expect(queryByRole("alert")).toBeNull();
    await release();
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    // Ended by the host (too many wrong codes): no question to look for.
    await emit({ pairing: null });
    expect(title()).toBe("Code scannen");
    expect(text()).toContain("Der QR-Code ist abgelaufen.");
    await press("Weiter"); await press("Weiter");
    expect(text()).toContain("Der Code ist abgelaufen.");
    expect(getByRole("button", "Neuen Code zeigen")).toBeTruthy();
  });

  it("nothing is asked for again while a window is open: the host says what happens", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    const before = calls("remote.status").length;
    await wait(60_000);
    expect(calls("remote.status").length).toBe(before);
  });

  it("the host opened no window (locked after wrong codes): it can be tried again", async () => {
    host(statusOf(), { answers: { "remote.pair.start": undefined } });
    await open();
    await choose("iPhone");
    expect(text()).toContain("Das hat nicht geklappt.");
    host(statusOf());
    await press("Neuen Code zeigen");
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
  });

  it("waits while the PC's side is just starting, without calling it a problem", async () => {
    host(statusOf([], { listening: false, reason: null }));
    await open();
    await choose("iPhone");
    expect(title()).toBe("Dein PC ist noch nicht bereit");
    expect(text()).toContain("Der Zugang startet gerade.");
    expect(queryByRole("alert")).toBeNull();
    expect(rests()).toBe(true);
    await emit({ listening: true });
    expect(title()).toBe("Code scannen");
    expect(calls("remote.pair.start")).toHaveLength(1);
  });

  it("shows the address of an IPv6 pairing link with its brackets", async () => {
    host(statusOf([], { address: "fd00::20" }), { url: "http://[fd00::20]:47823/#pair=TESTSECRET" });
    await open();
    await choose("iPhone");
    expect(document.querySelector(".device-pair-address")!.textContent).toBe("http://[fd00::20]:47823");
  });

  it("does not ask for the firewall while the port is taken: allowing it would not help", async () => {
    host(statusOf([], { listening: false, address: null, reason: "portInUse", firewall: "missing", portHolder: { emberDeck: true, name: null } }));
    await open();
    await choose("iPhone");
    expect(text()).toContain("Port 47823 benutzt gerade ein anderes EmberDeck auf diesem PC. Mehr dazu steht in den Einstellungen unter „Handy & Tablet“.");
    expect(queryByRole("button", "Freigeben")).toBeNull();
    expect(getByRole("button", "Einstellungen öffnen")).toBeTruthy();
  });

  it("says why pairing cannot start while the server does not listen, with the way out, and starts once it does", async () => {
    host(statusOf([], { listening: false, reason: "noFirewallRule", firewall: "missing" }));
    const settings = vi.fn();
    window.addEventListener("emberdeck:open-settings", settings);
    try {
      await open();
      await choose("iPhone");
      expect(calls("remote.pair.start")).toEqual([]);
      expect(getByRole("alert").textContent).toContain("Die Windows-Firewall lässt noch keine Geräte zu EmberDeck.");
      await press("Freigeben");
      expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
      await emit({ listening: true, reason: null, firewall: "ok" });
      expect(title()).toBe("Code scannen");
      expect(calls("remote.pair.start")).toHaveLength(1);
      // No network any more: the way to the settings closes the dialog.
      await emit({ listening: false, address: null, reason: "noAddress", pairing: null });
      expect(text()).toContain("Kein WLAN oder LAN gefunden. Mehr dazu steht in den Einstellungen unter „Handy & Tablet“.");
      await press("Einstellungen öffnen");
      expect((settings.mock.calls[0][0] as CustomEvent).detail).toBe("remote");
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener("emberdeck:open-settings", settings); }
  });
});

describe("pairing dialog: Android", () => {
  it("has no QR code, no address and no window of its own: the app comes over the cable, whatever the brand", async () => {
    host(statusOf());
    await open();
    await choose("Android-Tablet");
    expect(title()).toBe("USB\u2011Debugging einschalten");
    expect(queryByRole("img", "QR-Code zum Koppeln")).toBeNull();
    // A line never begins with an arrow: the space before it does not break.
    const steps = () => [...document.querySelectorAll(".pairing-rows > li > span:last-child")].map((step) => step.textContent!.replaceAll("\u00a0→", " →"));
    expect(document.querySelector(".pairing-rows")!.textContent).not.toContain(" →");
    const brands = getByRole("radiogroup", "Von welcher Marke ist dein Tablet?");
    expect(allByRole("radio", brands).map(nameOf)).toEqual(["Samsung", "Google Pixel", "Xiaomi / Redmi", "Andere"]);
    expect(steps()).toEqual(["Öffne Einstellungen → Telefoninfo → Softwareinformationen.Auf Tablets steht dort „Tablet“ statt „Telefon“.", "Tippe siebenmal auf Buildnummer.",
      "Öffne Einstellungen → Entwickleroptionen und schalte USB\u2011Debugging ein."]);
    await click(getByRole("radio", "Xiaomi / Redmi", brands));
    expect(steps()[1]).toBe("Tippe siebenmal auf OS-Version (älter: MIUI-Version).");
    await press("Weiter");
    expect(title()).toBe("Kabel anstecken");
    expect(text()).toContain("Verbinde dein Tablet per USB-Kabel mit dem PC.");
    expect(text()).toContain("Das Kabel brauchst du nur zum Einrichten und für App-Updates. Ein reines Ladekabel reicht nicht.");
    expect(rests()).toBe(true);
    expect(calls("remote.pair.start")).toEqual([]);
    expect(text()).not.toMatch(/127\.0\.0\.1|192\.0\.2\.20|http:/);
  });

  it("pairs over the cable alone, without the home network", async () => {
    host(statusOf([], { listening: false, address: null, reason: "publicProfile", category: "public" }));
    await open();
    await choose("iPhone");
    expect(title()).toBe("Dein PC ist noch nicht bereit");
    expect(text()).toContain("Dein PC ist im Heimnetz gerade nicht erreichbar.");
    expect(calls("remote.pair.start")).toEqual([]);
    await press("Zurück");
    await choose("Android-Handy");
    await press("Weiter");
    expect(title()).toBe("Kabel anstecken");
    await emit({ usb: usbOf({ devices: [phone()] }) });
    expect(getByRole("button", "Öffnen und koppeln")).toBeTruthy();
  });

  it("goes on by itself: plugged in, allowed, app installed, opened, compared, paired", async () => {
    host(statusOf());
    await toCable();
    await emit({ usb: usbOf({ devices: [phone({ state: "unauthorized", model: null, app: null, reversed: false })] }) });
    expect(title()).toBe("Am Handy erlauben");
    expect(text()).toContain("Tippe dort auf „Zulassen“.");
    await emit({ usb: usbOf({ devices: [phone({ app: null })] }) });
    expect(title()).toBe("App installieren");
    expect(text()).toContain("EmberDeck sucht die App auf deinem Handy.");
    // The app is put on by itself, once.
    await emit({ usb: usbOf({ devices: [phone({ app: appOf("missing") })] }) });
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
    await emit({ usb: usbOf({ devices: [phone({ app: appOf("installing") })] }) });
    expect(text()).toContain("EmberDeck installiert die App auf deinem Handy.");
    await emit({ usb: usbOf({ devices: [phone({ reversed: false })] }) });
    // Installed, but the way over the cable is not ready yet: nothing to press.
    expect(title()).toBe("App öffnen");
    expect(rests()).toBe(true);
    await emit({ usb: usbOf({ devices: [phone()] }) });
    await press("Öffnen und koppeln");
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(text()).toContain("Die App öffnet sich auf deinem Handy.");
    expect(rests()).toBe(true);
    await emit({ usb: usbOf({ devices: [phone()], opened: { serial: "TESTSERIAL01", ok: true, state: "confirmed" } }) });
    expect(title()).toBe("Zahlen vergleichen");
    await emit({ devices: [device({ name: "Demo-Pixel", secure: true, lastClient: "app 1.0.0 · WebView 124" })] });
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("Du kannst das Kabel abziehen und USB\u2011Debugging ausschalten.");
    expect(calls("remote.app.install")).toHaveLength(1);
    expect(calls("remote.pair.start")).toEqual([]);
    await press("Schließen");
    // Paired: nothing left to end.
    expect(calls("remote.pair.cancel")).toEqual([]);
  });

  it("declined on the PC: the app can be opened again, with a window of its own", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await toCable();
    await press("Öffnen und koppeln");
    const confirmed = usbOf({ devices: [phone()], opened: { serial: "TESTSERIAL01", ok: true, state: "confirmed" } });
    await emit({ usb: confirmed, pairingState: "asking" });
    expect(title()).toBe("Zahlen vergleichen");
    await emit({ pairingState: "declined" });
    expect(title()).toBe("Nicht gekoppelt");
    expect(getByRole("alert").textContent).toContain("Dein Handy wurde am PC nicht zugelassen.");
    await press("Erneut versuchen");
    expect(calls("remote.app.open")).toHaveLength(2);
    await emit({ usb: { ...confirmed, opened: { serial: "TESTSERIAL01", ok: true, state: "opening" } }, pairingState: null });
    expect(title()).toBe("App öffnen");
    expect(text()).toContain("Die App öffnet sich auf deinem Handy.");
  });

  it("closing ends the window the app was opened with", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await toCable();
    await press("Öffnen und koppeln");
    await press("Schließen");
    expect(calls("remote.pair.cancel")).toEqual([{}]);
  });

  it("a cable that slips for a moment changes nothing; longer, it says so and goes on once it is back", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone({ app: appOf("installing") })] }) }));
    await toCable();
    expect(title()).toBe("App installieren");
    await emit({ usb: usbOf() });
    await wait(1_000);
    expect(title()).toBe("App installieren");
    await emit({ usb: usbOf({ devices: [phone({ app: appOf("installing") })] }) });
    await wait(5_000);
    expect(title()).toBe("App installieren");
    await emit({ usb: usbOf() });
    await wait(2_000);
    expect(title()).toBe("Kabel anstecken");
    expect(text()).toContain("Das Kabel ist ab. Stecke dein Handy wieder an.");
    await emit({ usb: usbOf({ devices: [phone()] }) });
    expect(title()).toBe("App öffnen");
  });

  it("says after a while what helps when no phone is recognised, and that Wi-Fi alone is not enough", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone({ serial: "TESTSERIAL03", state: "wireless", model: null, app: null })] }) }));
    await toCable();
    expect(text()).toContain("Über das WLAN allein geht es beim ersten Mal nicht.");
    expect(text()).not.toContain("Dein Handy wird nicht erkannt?");
    await wait(NO_DEVICE_HINT_MS);
    expect(text()).toContain("Dein Handy wird nicht erkannt? Oft hilft ein anderes Kabel.");
    expect(getByRole("button", "USB-Treiber von Samsung")).toBeTruthy();
    await emit({ usb: usbOf({ devices: [phone({ state: "offline", app: null })] }) });
    expect(text()).toContain("Dein Handy antwortet nicht. Zieh das Kabel ab und stecke es wieder an.");
  });

  it("the PC's tool: nothing is allowed or loaded unasked, with Google's terms before", async () => {
    host(statusOf([], { usb: usbOf({ enabled: false, listening: false, adb: "unknown", source: null }) }));
    await toCable();
    expect(title()).toBe("PC vorbereiten");
    expect(text()).toContain("Erlaube EmberDeck, das Kabel zu benutzen.");
    expect(getByRole("button", "Lizenzbedingungen von Google")).toBeTruthy();
    expect(calls("remote.usb")).toEqual([]);
    await press("Erlauben");
    expect(calls("remote.usb")).toEqual([{ enabled: true }]);
    await emit({ usb: usbOf({ adb: "missing", source: null }) });
    expect(text()).toContain("Einmal braucht dein PC dafür ein kleines Werkzeug von Google (ca. 8\u00a0MB).");
    expect(getByRole("button", "Lizenzbedingungen von Google")).toBeTruthy();
    expect(calls("remote.adb.download")).toHaveLength(0);
    await press("Eigenes adb verwenden");
    expect(calls("remote.adb.choose")).toHaveLength(1);
    await press("Jetzt laden");
    expect(calls("remote.adb.download")).toHaveLength(1);
    await emit({ usb: usbOf({ adb: "missing", source: null, download: { state: "running", done: 3_100_000, total: 7_900_000, error: null } }) });
    expect(text()).toContain("3,1 von 7,9 MB");
    expect(getByRole("progressbar", "Android-Werkzeug wird geladen").getAttribute("aria-valuenow")).toBe("39");
    await press("Abbrechen");
    expect(calls("remote.adb.cancel")).toHaveLength(1);
    await emit({ usb: usbOf({ adb: "missing", source: null, download: { state: "failed", done: 0, total: 0, error: "signature" } }) });
    expect(getByRole("alert").textContent).toContain("adb.exe trägt keine gültige Signatur von Google. Nichts wurde installiert.");
    await press("Erneut versuchen");
    expect(calls("remote.adb.download")).toHaveLength(2);
    // Ready: on to the cable by itself; the step stays part of the way, so going back shows it done.
    await emit({ usb: usbOf({ source: "emberdeck" }) });
    expect(title()).toBe("Kabel anstecken");
    await press("Zurück");
    expect(text()).toContain("Dein PC ist bereit.");
    expect(text()).toContain("Von Google geladen und geprüft.");
    await press("Weiter");
    expect(title()).toBe("Kabel anstecken");
  });

  it("the person's own adb: a changed folder is chosen anew, another adb on the PC is named", async () => {
    host(statusOf([], { usb: usbOf({ adb: "hashChanged", source: "chosen" }) }));
    await toCable();
    expect(text()).toContain("Die Dateien in deinem adb-Ordner haben sich geändert.");
    // Nothing is loaded over the folder the person chose.
    expect(queryByRole("button", "Stattdessen von Google laden")).toBeNull();
    await press("Ordner wählen");
    expect(calls("remote.adb.choose")).toHaveLength(1);
    await emit({ usb: usbOf({ adb: "versionMismatch", source: "path" }) });
    expect(text()).toContain("Auf dem PC läuft schon ein anderes adb.");
    await press("Stattdessen von Google laden");
    expect(calls("remote.adb.download")).toHaveLength(1);
  });

  it("the tool going away while the app is on its way leads back to it", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await toCable();
    expect(title()).toBe("App öffnen");
    await emit({ usb: usbOf({ enabled: false, listening: false, adb: "unknown" }) });
    expect(title()).toBe("PC vorbereiten");
  });

  it("several phones on the cable: the app goes on the one picked", async () => {
    host(statusOf());
    await toCable();
    await emit({ usb: usbOf({ devices: [phone({ app: appOf("missing") }), phone({ serial: "TESTSERIAL02", model: "Demo-Tablet", app: appOf("missing") })] }) });
    expect(text()).toContain("Mehrere Geräte hängen am Kabel. Welches soll es sein?");
    expect(calls("remote.app.install")).toEqual([]);
    await click(getByRole("radio", "Demo-Tablet", getByRole("radiogroup", "Gerät am Kabel")));
    await press("Weiter");
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
  });

  const second = (over: Partial<Cable> = {}) => phone({ serial: "TESTSERIAL02", model: "Demo-Tablet", ...over });
  const missing = { app: appOf("missing") }, installing = { app: appOf("installing") }, asking = { state: "unauthorized", model: null, app: null, reversed: false } as const;
  const which = "Mehrere Geräte hängen am Kabel. Welches soll es sein?";
  const listed = () => allByRole("radio", getByRole("radiogroup", "Gerät am Kabel")).map((radio) => `${radio.getAttribute("aria-checked") === "true" ? "* " : ""}${radio.textContent}`);

  it("two phones on the cable from the start: nothing goes on either of them before the person said which one", async () => {
    // The tile, a kind, and a kind with a phone beside it that has not allowed the PC yet (a new one never has).
    for (const [way, devices, names] of [
      [/^Ein Gerät hängt am Kabel/, [phone(missing), second(missing)], ["Demo-Pixel", "Demo-Tablet"]],
      [/^Android-Tablet/, [phone(missing), second(missing)], ["Demo-Pixel", "Demo-Tablet"]],
      [/^Android-Handy/, [phone(missing), second(asking)], ["Demo-Pixel"]],
    ] as const) {
      host(statusOf([], { usb: usbOf({ devices: [...devices] }) }));
      fakeDeck.actions.run.mockClear();
      await open();
      // No tile names one of the two as the one to go on with.
      expect(queryByRole("button", /^Demo-.+ hängt am Kabel/)).toBeNull();
      await click(getByRole("button", way));
      expect(title()).toBe("Kabel anstecken");
      expect(text()).toContain(which);
      expect(listed()).toEqual([...names]);
      expect(text().includes("fragt gerade nach USB\u2011Debugging. Tippe dort auf „Zulassen“.")).toBe(names.length === 1);
      expect(rests()).toBe(true);
      await press("Weiter");
      await wait(60_000);
      expect(title()).toBe("Kabel anstecken");
      // It is allowed there: one more to choose from, and still nobody has chosen.
      await emit({ usb: usbOf({ devices: [phone(missing), second(missing)] }) });
      expect(listed()).toEqual(["Demo-Pixel", "Demo-Tablet"]);
      expect(calls("remote.app.install")).toEqual([]);
      await click(getByRole("radio", "Demo-Tablet"));
      expect(listed()).toEqual(["Demo-Pixel", "* Demo-Tablet"]);
      expect(calls("remote.app.install")).toEqual([]);
      await press("Weiter");
      expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
      cleanup();
    }
  });

  it("the chosen phone comes off while another one stays: the app never goes on that one by itself", async () => {
    const both = usbOf({ devices: [phone(missing), second(installing)] }), left = usbOf({ devices: [phone(missing)] });
    const off = "Das Kabel ist ab. Stecke dein Handy wieder an, oder wähle ein anderes Gerät.";
    host(statusOf());
    await toCable();
    await emit({ usb: both });
    await click(getByRole("radio", "Demo-Tablet"));
    await press("Weiter");
    expect(title()).toBe("App installieren");
    await emit({ usb: left });
    await wait(2_000);
    expect(title()).toBe("Kabel anstecken");
    expect(text()).toContain(off);
    expect(listed()).toEqual(["Demo-Pixel"]);
    expect(rests()).toBe(true);
    await wait(60_000);
    expect(calls("remote.app.install")).toEqual([]);
    // Plugged in again it goes on with the same one ...
    await emit({ usb: both });
    expect(title()).toBe("App installieren");
    await emit({ usb: left });
    await wait(2_000);
    expect(text()).toContain(off);
    // ... or with the other one, once the person says so.
    await click(getByRole("radio", "Demo-Pixel"));
    expect(calls("remote.app.install")).toEqual([]);
    await press("Weiter");
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
  });

  it("another phone plugged in meanwhile changes nothing, wherever the PC lists it", async () => {
    host(statusOf([], { usb: usbOf({ devices: [second()] }) }));
    await toCable();
    expect(title()).toBe("App öffnen");
    await emit({ usb: usbOf({ devices: [phone(missing), second()] }) });
    await wait(5_000);
    expect(title()).toBe("App öffnen");
    await press("Öffnen und koppeln");
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL02" }]);
    expect(calls("remote.app.install")).toEqual([]);
  });

  it("going back to the cable another phone can take its place: plugging it in there says so", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await toCable();
    await press("Zurück");
    expect(text()).toContain("Dein Handy ist verbunden.");
    await emit({ usb: usbOf() });
    expect(text()).toContain("Verbinde dein Handy per USB-Kabel mit dem PC.");
    await emit({ usb: usbOf({ devices: [second(missing)] }) });
    expect(title()).toBe("App installieren");
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
  });

  it("a new phone beside one that is paired already: it asks which one, and pairs only that", async () => {
    const pixel = device({ id: "dev-app-0001", name: "Demo-Pixel", secure: true, lastClient: "app 1.0.0 · WebView 124" });
    host(statusOf([pixel], { usb: usbOf({ devices: [phone()] }) }));
    await toCable();
    expect(text()).toContain("„Demo-Pixel“ ist schon mit diesem PC gekoppelt.");
    await emit({ usb: usbOf({ devices: [phone(), second(asking)] }) });
    expect(text()).toContain(which);
    expect(text()).toContain("Dein Handy fragt gerade nach USB\u2011Debugging. Tippe dort auf „Zulassen“.");
    await emit({ usb: usbOf({ devices: [phone(), second(missing)] }) });
    expect(listed()).toEqual(["Demo-Pixel", "Demo-Tablet"]);
    expect(calls("remote.app.install")).toEqual([]);
    await click(getByRole("radio", "Demo-Tablet"));
    await press("Weiter");
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
  });

  it("the paired phone still hangs on the cable, a new one beside it from the start: the same question, whichever the PC lists first", async () => {
    const pixel = device({ id: "dev-app-0001", name: "Demo-Pixel", secure: true, lastClient: "app 1.0.0 · WebView 124" });
    for (const devices of [[phone(), second(missing)], [second(missing), phone()]]) {
      host(statusOf([pixel], { usb: usbOf({ devices }) }));
      fakeDeck.actions.run.mockClear();
      await toCable();
      expect(title()).toBe("Kabel anstecken");
      expect(text()).toContain(which);
      expect(rests()).toBe(true);
      await wait(60_000);
      expect([calls("remote.app.install"), calls("remote.app.open")]).toEqual([[], []]);
      await click(getByRole("radio", "Demo-Tablet"));
      await press("Weiter");
      expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL02" }]);
      expect(calls("remote.app.open")).toEqual([]);
      cleanup();
    }
  });

  it("two phones of the same model are told apart by their serial numbers", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone(), phone({ serial: "TESTSERIAL02" }), phone({ serial: "TESTSERIAL03", model: "Demo-Tablet" })] }) }));
    await toCable();
    expect(listed()).toEqual(["Demo-PixelTESTSERIAL01", "Demo-PixelTESTSERIAL02", "Demo-Tablet"]);
  });

  it("a foreign app is replaced only after the question", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone({ app: appOf("failed", { code: "E-APP-INSTALL-SIGNATURE" }) })] }) }));
    await toCable();
    // The help's title, as a sentence here.
    expect(getByRole("alert").textContent).toContain("Eine andere EmberDeck-App ist installiert.");
    expect(text()).toContain("E-APP-INSTALL-SIGNATURE");
    await press("App ersetzen");
    expect(calls("remote.app.remove")).toEqual([]);
    await wait(500);
    await press("Entfernen und neu installieren");
    expect(calls("remote.app.remove")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
  });

  it("a phone whose app is paired already is not paired again, one of the browser is offered the app", async () => {
    const pixel = device({ id: "dev-app-0001", name: "Demo-Pixel", secure: true, connected: false, lastClient: "app 1.0.0 · WebView 124" });
    host(statusOf([pixel]));
    await toCable();
    await emit({ devices: [{ ...pixel, connected: true }], usb: usbOf({ devices: [phone()] }) });
    expect(text()).toContain("„Demo-Pixel“ ist schon mit diesem PC gekoppelt.");
    await press("Jetzt gestalten");
    expect(onSetUp).toHaveBeenCalledWith("dev-app-0001");
    cleanup();
    host(statusOf([{ ...pixel, lastClient: null }]));
    fakeDeck.actions.run.mockClear();
    await toCable();
    await emit({ devices: [{ ...pixel, lastClient: null, connected: true }], usb: usbOf({ devices: [phone({ app: appOf("missing") })] }) });
    expect(text()).toContain("„Demo-Pixel“ läuft im Browser weiter.");
    expect(calls("remote.app.install")).toEqual([]);
    await press("App installieren");
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
  });

  it("says what came of opening the app, with the way to try again", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await toCable();
    await press("Öffnen und koppeln");
    for (const [state, what, help] of [["noResponse", "Von deinem Handy kam noch nichts an.", "Entsperre dein Handy und versuche es noch einmal."],
      ["refused", "EmberDeck hat die App abgewiesen.", "Warte kurz und versuche es noch einmal."],
      ["failed", "Die App ließ sich nicht öffnen.", "Entsperre dein Handy und versuche es noch einmal."]] as const) {
      await emit({ usb: usbOf({ devices: [phone()], opened: { serial: "TESTSERIAL01", ok: state !== "failed", state, code: state === "refused" ? "E-REFUSED-HOST" : null } }) });
      expect(getByRole("alert").textContent).toContain(what);
      expect(text()).toContain(help);
      expect(text().includes("E-REFUSED-HOST")).toBe(state === "refused");
    }
    await press("Erneut versuchen");
    expect(calls("remote.app.open")).toHaveLength(2);
  });
});

describe("pairing dialog: switched off on this PC", () => {
  /** What the PC says while EmberDeck shows on the second screen only. For the cable it names no reason then, it just does
   * not look for a phone. */
  const offOf = (over: Partial<RemoteStatus> = {}) => statusOf([], { usage: "panel", enabled: false, listening: false, address: null, reason: "off",
    usb: usbOf({ listening: false, reverse: false, adb: "unknown", source: null }), ...over });
  /** Everything asked of the PC that changes something there. */
  const changes = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method !== "remote.status");
  const off = "„Handy & Tablet“ ist ausgeschaltet.", stays = "Dein Dashboard am PC bleibt, wie es ist.", failed = "„Handy & Tablet“ ließ sich nicht einschalten.";

  it("second screen only: on right there, the PC keeps its dashboard, and the pairing goes on by itself", async () => {
    host(offOf());
    await open();
    await choose("iPhone");
    expect(title()).toBe("Dein PC ist noch nicht bereit");
    expect(getByRole("alert").textContent).toContain(off);
    expect(text()).toContain(stays);
    expect(text()).not.toContain("Einstellungen");
    // Nothing is switched on unasked, however long the step stands there.
    await wait(60_000);
    expect(changes()).toEqual([]);
    await focus(main());
    await press("Einschalten");
    // "Both", never phones and tablets alone; the PC switched the access on with it.
    expect(changes()).toEqual([["remote.usage", { usage: "both" }]]);
    expect(text()).toContain("Der Zugang startet gerade.");
    expect(document.activeElement).toBe(main());
    await emit({ reason: "noFirewallRule", firewall: "missing" });
    expect(text()).toContain("Die Windows-Firewall lässt noch keine Geräte zu EmberDeck.");
    await emit({ listening: true, address: "192.0.2.20", reason: null, firewall: "ok" });
    expect(title()).toBe("Code scannen");
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(changes().map(([method]) => method)).toEqual(["remote.usage", "remote.pair.start"]);
  });

  it("Android: the PC's step comes before the cable, whether its tool is known or not, and goes on to the cable", async () => {
    for (const usb of [offOf().usb, usbOf({ listening: false, reverse: false })]) {
      host(offOf({ usb }));
      fakeDeck.actions.run.mockClear();
      await toCable();
      expect(title()).toBe("PC vorbereiten");
      expect(text()).toContain(off);
      expect(text()).toContain(stays);
      expect(changes()).toEqual([]);
      await press("Einschalten");
      expect(changes()).toEqual([["remote.usage", { usage: "both" }]]);
      expect(text()).toContain("EmberDeck sieht nach, was auf dem PC noch fehlt.");
      await emit({ usb: usbOf() });
      expect(title()).toBe("Kabel anstecken");
      cleanup();
    }
  });

  it.each([["both", true], ["devices", false]] as const)("only the access is off (%s): it alone is switched on, the usage stays", async (usage, dashboard) => {
    host(offOf({ usage }));
    await open();
    await choose("iPad");
    expect(text()).toContain(off);
    // With phones and tablets alone the PC shows no dashboard that could stay.
    expect(text().includes(stays)).toBe(dashboard);
    expect(changes()).toEqual([]);
    await press("Einschalten");
    expect(changes()).toEqual([["remote.configure", { enabled: true }]]);
    await emit({ listening: true, address: "192.0.2.20" });
    expect(title()).toBe("Code scannen");
  });

  it("a PC that leaves the access off with the usage gets it switched on as well", async () => {
    host(offOf(), { usageAlone: true });
    await open();
    await choose("iPhone");
    await press("Einschalten");
    expect(changes()).toEqual([["remote.usage", { usage: "both" }], ["remote.configure", { enabled: true }]]);
    expect(text()).toContain("Der Zugang startet gerade.");
  });

  it("one click counts once: the button rests until the PC has answered", async () => {
    let answer!: (status: RemoteStatus) => void;
    host(offOf(), { answers: { "remote.usage": new Promise<RemoteStatus>((resolve) => { answer = resolve; }) } });
    await open();
    await choose("iPhone");
    await press("Einschalten");
    expect(rests()).toBe(true);
    await press("Einschalten");
    expect(changes()).toHaveLength(1);
    await act(async () => { answer(status = statusOf([], { usage: "both" })); });
    await settle();
    expect(title()).toBe("Code scannen");
  });

  it("switching on fails: it stays on the screen, with a new try and the way to the settings", async () => {
    const settings = vi.fn();
    window.addEventListener("emberdeck:open-settings", settings);
    try {
      host(offOf(), { answers: { "remote.usage": undefined } });
      await open();
      await choose("iPhone");
      await press("Einschalten");
      expect(getByRole("alert").textContent).toContain(failed);
      await wait(60_000);
      expect(text()).toContain(failed);
      // Nothing half done behind it.
      expect(changes()).toEqual([["remote.usage", { usage: "both" }]]);
      // The PC answers, but it is still off: the same.
      host(offOf(), { answers: { "remote.usage": offOf() } });
      await press("Erneut versuchen");
      expect(getByRole("alert").textContent).toContain(failed);
      host(offOf());
      await press("Erneut versuchen");
      expect(text()).toContain("Der Zugang startet gerade.");
      // Off again later: that is news of its own, the failure is over.
      await emit({ enabled: false, reason: "off" });
      expect(getByRole("alert").textContent).toContain(off);
      expect(text()).not.toContain(failed);
      host(offOf({ usage: "both" }), { answers: { "remote.configure": undefined } });
      await press("Einschalten");
      expect(text()).toContain(failed);
      await press("Einstellungen öffnen");
      expect((settings.mock.calls[0][0] as CustomEvent).detail).toBe("remote");
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener("emberdeck:open-settings", settings); }
  });

  it("says it in English as well", async () => {
    setLanguage("en");
    host(offOf(), { answers: { "remote.usage": undefined } });
    await open();
    await click(getByRole("button", /^iPhone/));
    expect(title()).toBe("Your PC is not ready yet");
    expect(text()).toContain("“Phone & tablet” is switched off.");
    expect(text()).toContain("Your dashboard on the PC stays as it is.");
    await press("Switch on");
    expect(text()).toContain("“Phone & tablet” could not be switched on.");
    expect(getByRole("button", "Try again")).toBeTruthy();
    expect(getByRole("button", "Open settings")).toBeTruthy();
  });
});

describe("pairing dialog: paired", () => {
  const layout = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-phone", name: "Handy", form: "phone", mode: "custom", hidden: [], seenPanelWidgets: [],
    pages: [{ id: "own-1", name: "Meine Seite", widgets: [{ ...newWidget("media"), id: "own-media" }] }], ...over });
  const profileWith = (deviceLayouts: DeviceLayout[]): Profile => {
    const profile = defaultProfile();
    profile.layouts.standard = [{ id: "page-start", name: "Start", widgets: [{ ...newWidget("clock"), id: "w-clock" }] }];
    profile.deviceLayouts = deviceLayouts;
    return profile;
  };
  /** An iPhone was paired just now. */
  const pair = async (others: RemoteDeviceInfo[], over: Partial<RemoteDeviceInfo> = {}, statusOver: Partial<RemoteStatus> = {}) => {
    host(statusOf(others, statusOver));
    await open();
    await choose("iPhone");
    await emit({ pairing: null, devices: [...others, device({ id: "dev-new", name: "iPhone", ...over })] });
  };
  const layouts = () => fakeDeck.profile.deviceLayouts ?? [];
  const choices = () => allByRole("radio", getByRole("radiogroup", "Womit soll es anfangen?")).map(nameOf);

  it("takes its name, and the pages of another device as a copy – once, then on into the new device", async () => {
    fakeDeck.reset({ profile: profileWith([layout(), layout({ id: "dl-auto", name: "Automatisch", mode: "auto", pages: undefined })]) });
    await pair([device({ name: "Mein Handy", layoutId: "dl-phone" }), device({ id: "dev-2", name: "Flur", layoutId: "dl-auto" })], {}, { usage: "both" });
    const field = getByRole("textbox", "Name");
    await type(field, "Sofa-Handy");
    await blur(field);
    await act(async () => { field.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-new", name: "Sofa-Handy" }]);
    // Only devices with pages of their own are worth taking over; at first it shows what the PC shows.
    expect(choices()).toEqual(["Wie am PC", "Wie Mein Handy"]);
    expect(getByRole("radio", "Wie am PC").getAttribute("aria-checked")).toBe("true");
    await click(getByRole("radio", "Wie Mein Handy"));
    expect(layouts()).toHaveLength(2);
    await press("Jetzt gestalten");
    await settle();
    expect(layouts()).toHaveLength(3);
    const copy = layouts()[2];
    expect(copy).toMatchObject({ mode: "custom", form: "phone" });
    expect(copy.pages!.map((page) => page.name)).toEqual(["Meine Seite"]);
    expect(copy.pages![0].id).not.toBe("own-1");
    expect(calls("remote.device.set").at(-1)).toMatchObject({ id: "dev-new", layoutId: copy.id });
    expect(onSetUp).toHaveBeenCalledWith("dev-new");
    // Closing afterwards copies nothing again.
    cleanup();
    expect(layouts()).toHaveLength(3);
  });

  it("a name typed but not confirmed is kept when the dialog closes, and sent once", async () => {
    await pair([]);
    const field = () => getByRole("textbox", "Name");
    await type(field(), "  Sofa-iPhone ");
    await key(field(), "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    expect(calls("remote.device.set")).toEqual([{ id: "dev-new", name: "Sofa-iPhone" }]);
    // Confirmed, and closed before the PC has answered: not a second time.
    fakeDeck.actions.run.mockClear();
    await pair([]);
    host(status, { answers: { "remote.device.set": new Promise(() => undefined) } });
    await type(field(), "Küche");
    await key(field(), "Enter");
    cleanup();
    expect(calls("remote.device.set")).toEqual([{ id: "dev-new", name: "Küche" }]);
    // Nothing typed, or nothing left of it: the name it had.
    fakeDeck.actions.run.mockClear();
    for (const typed of [null, "   ", "iPhone"]) {
      await pair([]);
      if (typed !== null) await type(field(), typed);
      cleanup();
    }
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("closing the dialog keeps the choice too", async () => {
    fakeDeck.reset({ profile: profileWith([layout()]) });
    await pair([device({ name: "Mein Handy", layoutId: "dl-phone" })]);
    // Without a second screen nobody has pages of the PC in front of them: other words.
    expect(choices()).toEqual(["Standardseiten", "Wie Mein Handy"]);
    await click(getByRole("radio", "Wie Mein Handy"));
    await press("Schließen");
    expect(layouts()).toHaveLength(2);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSetUp).not.toHaveBeenCalled();
  });

  it("keeps a device's name in one piece in the choice; only a very long one may break at its hyphens", async () => {
    fakeDeck.reset({ profile: profileWith([layout(), layout({ id: "dl-long", name: "Lang", pages: [{ id: "own-2", name: "Fenster", widgets: [{ ...newWidget("clock"), id: "own-clock" }] }] })]) });
    await pair([device({ name: "Küchen-Tablet", layoutId: "dl-phone" }), device({ id: "dev-2", name: "Wohnzimmer-Tablet-am-Fenster", layoutId: "dl-long" })]);
    expect(choices()).toEqual(["Standardseiten", "Wie Küchen-Tablet", "Wie Wohnzimmer-Tablet-am-Fenster"]);
    expect([...document.querySelectorAll(".pairing-start .pairing-whole")].map((part) => part.textContent)).toEqual(["Küchen-Tablet"]);
  });

  it("names the device as precisely as it says itself, never by a guess", async () => {
    for (const [over, name] of [[{ viewport: { w: 393, h: 852, dpr: 3, platform: "ios" } }, "iPhone"], [{ form: "tablet", viewport: { w: 820, h: 1180, dpr: 2, platform: "ios" } }, "iPad"],
      [{ viewport: { w: 412, h: 915, dpr: 3, platform: "android" } }, "Android-Handy"], [{ form: "tablet", viewport: { w: 800, h: 1280, dpr: 2, platform: "android" } }, "Android-Tablet"],
      [{ form: "tablet" }, "Tablet"], [{ name: "iPhone" }, "Handy"]] as [Partial<RemoteDeviceInfo>, string][]) {
      await pair([device()], over);
      expect(text()).toContain(`Erkannt: ${name} · `);
      cleanup();
    }
  });

  it("asks nothing without another device's pages, and says what the device shows", async () => {
    await pair([device()], {}, { usage: "both" });
    expect(queryByRole("radiogroup", "Womit soll es anfangen?")).toBeNull();
    expect(text()).toContain("Es zeigt zuerst dasselbe wie dein PC.");
    await press("Jetzt gestalten");
    expect(layouts()).toEqual([]);
    expect(onSetUp).toHaveBeenCalledWith("dev-new");
  });

  it("keeps the layout the person gave it in the Windows dialog", async () => {
    fakeDeck.reset({ profile: profileWith([layout()]) });
    await pair([device({ name: "Mein Handy", layoutId: "dl-phone" })], { layoutId: "dl-phone" });
    expect(queryByRole("radiogroup", "Womit soll es anfangen?")).toBeNull();
    expect(text()).toContain("Es startet mit den Seiten aus „Handy“.");
    await press("Jetzt gestalten");
    expect(layouts()).toHaveLength(1);
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("a device paired while the question is on the screen is shown as well", async () => {
    host(statusOf());
    await open();
    await emit({ devices: [device({ name: "Demo-Pixel", secure: true, lastClient: "app 1.0.0 · WebView 124" })] });
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("„Demo-Pixel“ ist gekoppelt.");
    expect(text()).toContain("Du kannst das Kabel abziehen und USB\u2011Debugging ausschalten.");
    // The app says what it runs on: named as precisely as the tile it would have been chosen with.
    expect(text()).toContain("Erkannt: Android-Handy · ");
  });
});

describe("pairing dialog: keyboard and screen reader", () => {
  it("the focus stays on the button while the steps go on, and goes to the step when its tile is gone", async () => {
    host(statusOf());
    await open();
    const tile = getByRole("button", /^iPhone/);
    await act(async () => { tile.focus(); });
    await click(tile);
    expect(document.activeElement).toBe(getByRole("group", "Code scannen"));
    await act(async () => { main().focus(); });
    await press("Weiter");
    expect(document.activeElement).toBe(main());
    await press("Weiter");
    // The button rests now: still there and focused, with the sentence of the step as its reason.
    expect(document.activeElement).toBe(main());
    expect(rests()).toBe(true);
    expect(document.getElementById(main().getAttribute("aria-describedby")!)!.textContent).toBe("Tippe in EmberDeck auf deinem iPhone auf „QR-Code fotografieren“.");
    await click(main());
    expect(title()).toBe("QR-Code fotografieren");
  });

  it("says each step once, without its seconds", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    const said = () => getByRole("status", undefined, document.querySelector(".pairing")!).textContent;
    expect(said()).toBe("iPhone, Schritt 1 von 4: Code scannen. Halte die Kamera deines iPhones auf den Code und tippe auf den Link.");
    const first = said();
    await wait(3_000);
    expect(said()).toBe(first);
    await press("Weiter");
    expect(said()).toContain("iPhone, Schritt 2 von 4: Zum Home-Bildschirm.");
  });

  it("a problem comes with an alert of its own, each one new, and the quiet place stays", async () => {
    host(statusOf());
    await open();
    await choose("iPhone");
    const quiet = getByRole("status", undefined, document.querySelector(".pairing")!);
    await emit({ pairing: null, pairingState: "declined" });
    const alert = getByRole("alert");
    expect(alert.textContent).toBe("iPhone, Schritt 3 von 4: Nicht gekoppelt. Dein iPhone wurde am PC nicht zugelassen.");
    expect(document.contains(quiet)).toBe(true);
    expect(quiet.textContent).toBe("");
    // Another problem right after it is a new one for the screen reader too.
    await emit({ listening: false, address: null, reason: "noAddress" });
    expect(getByRole("alert")).not.toBe(alert);
    expect(getByRole("alert").textContent).toContain("Dein PC ist noch nicht bereit.");
    await emit({ listening: true, reason: null });
    expect(queryByRole("alert")).toBeNull();
    expect(quiet.textContent).toContain("iPhone, Schritt");
  });

  it("the brands and the first pages are chosen with the arrow keys", async () => {
    host(statusOf());
    await open();
    await choose("Android-Handy");
    const samsung = getByRole("radio", "Samsung");
    await act(async () => { samsung.focus(); });
    await key(samsung, "ArrowRight");
    expect(getByRole("radio", "Google Pixel").getAttribute("aria-checked")).toBe("true");
  });

  it("every step has the way to the help, with the device already in it", async () => {
    host(statusOf());
    await open();
    await choose("Android-Handy");
    expect(getByRole("button", "Es klappt nicht?")).toBeTruthy();
    await press("Weiter");
    await press("Es klappt nicht?");
    expect(getByRole("dialog", "Es klappt nicht?")).toBeTruthy();
  });

  it("is English from the first step on", async () => {
    setLanguage("en");
    host(statusOf());
    await open();
    expect(title()).toBe("Pair a device");
    await click(getByRole("button", /^iPhone/, getByRole("group", "Which device do you want to use?")));
    expect(title()).toBe("Scan the code");
    expect(text()).toContain("Point your iPhone's camera at the code and tap the link.");
    expect(text()).toContain("iPhone, step 1 of 4");
    await click(getByRole("button", "Back"));
    await click(getByRole("button", /^Android tablet/));
    expect(title()).toBe("Turn on USB debugging");
    expect(text()).toContain("What brand is your tablet?");
  });
});

describe("the steps in a frame that asks for the device itself (the first setup)", () => {
  const onForward = vi.fn(), onOut = vi.fn(), onNetwork = vi.fn();
  /** Title, sentence and buttons are the frame's own; its status hook reads once and has no "read again". */
  function Frame({ kind, pairedId }: { kind: Kind; pairedId?: string }) {
    const { status: now, take } = useRemoteStatus();
    const view = usePairing({ remote: { status: now, take }, kind, pairedId, onSetUp: onForward, repair: { label: "Zur Netzwerkprüfung", run: onNetwork }, finish: "Weiter" });
    return <div className="setup" data-paired={view.paired?.id}>
      <h1>{view.title}</h1><p id={view.leadId}>{view.lead}</p>
      <PairPane view={view} sentence={false} buttons={false} />
      <footer><button onClick={view.back ?? onOut}>Zurück</button>
        <button className="primary-button" aria-disabled={view.next?.ready === false || undefined} aria-describedby={view.leadId} onClick={() => { if (view.next?.ready !== false) view.next?.run(); }}>{view.next?.label}</button></footer>
      {view.question}
    </div>;
  }
  const show = async (kind: Kind, pairedId?: string) => { await render(<Frame kind={kind} pairedId={pairedId} />); await settle(); };
  const heading = () => nameOf(getByRole("heading"));
  beforeEach(() => { onForward.mockReset(); onOut.mockReset(); onNetwork.mockReset(); });

  it("starts with the device chosen there; only going back from the first step leaves the steps", async () => {
    host(statusOf());
    await show("iphone");
    expect(heading()).toBe("Code scannen");
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(queryByRole("group", question)).toBeNull();
    await press("Weiter");
    expect(heading()).toBe("Zum Home-Bildschirm");
    await press("Zurück");
    expect(heading()).toBe("Code scannen");
    expect(onOut).not.toHaveBeenCalled();
    await press("Zurück");
    expect(onOut).toHaveBeenCalledTimes(1);
    // Leaving the steps ends the window, once.
    expect(calls("remote.pair.cancel")).toEqual([]);
    cleanup();
    await act(async () => { await Promise.resolve(); });
    expect(calls("remote.pair.cancel")).toEqual([{}]);
  });

  it("Android begins with USB debugging, or right at what is missing on the cable", async () => {
    host(statusOf());
    await show("android");
    expect(heading()).toBe("USB\u2011Debugging einschalten");
    // Not known yet whether it is a phone or a tablet: both words are named.
    expect(text()).toContain("Von welcher Marke ist dein Gerät?");
    expect(text()).toContain("Auf Tablets steht dort „Tablet“ statt „Telefon“.");
    expect(calls("remote.pair.start")).toEqual([]);
    await press("Weiter");
    expect(heading()).toBe("Kabel anstecken");
    await press("Zurück");
    expect(heading()).toBe("USB\u2011Debugging einschalten");
    cleanup();
    host(statusOf([], { usb: usbOf({ devices: [phone()] }) }));
    await show("android");
    expect(heading()).toBe("App öffnen");
  });

  it("nothing stands there twice: one row of buttons, one sentence, tied to the resting button", async () => {
    host(statusOf());
    await show("android-phone");
    await press("Weiter");
    expect(allByRole("button").map(nameOf)).toEqual(["Zurück", "Weiter"]);
    expect(document.querySelector(".pairing-foot, .pairing-lead")).toBeNull();
    const button = getByRole("button", "Weiter");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-describedby")!)!.textContent).toBe("Verbinde dein Handy per USB-Kabel mit dem PC.");
  });

  it("ends with the name; what the device starts with is the frame's own question", async () => {
    const profile = defaultProfile();
    profile.deviceLayouts = [{ id: "dl-phone", name: "Handy", form: "phone", mode: "custom", hidden: [], pages: [{ id: "own-1", name: "Meine Seite", widgets: [] }] }];
    fakeDeck.reset({ profile });
    const before = device({ name: "Mein Handy", layoutId: "dl-phone" });
    host(statusOf([before]));
    await show("ipad");
    await emit({ pairing: null, devices: [before, newTablet()] });
    expect(document.querySelector<HTMLElement>(".setup")!.dataset.paired).toBe("dev-tablet-0002");
    expect(heading()).toBe("Verbunden");
    expect(getByRole("textbox", "Name")).toBeTruthy();
    expect(queryByRole("radiogroup", "Womit soll es anfangen?")).toBeNull();
    expect(text()).not.toContain("Es zeigt zuerst");
    await press("Weiter");
    expect(onForward).toHaveBeenCalledWith("dev-tablet-0002");
    // Gone back to later: the device is there already, nothing starts again.
    cleanup();
    fakeDeck.actions.run.mockClear();
    await show("ipad", "dev-tablet-0002");
    expect(heading()).toBe("Verbunden");
    expect(calls("remote.pair.start")).toEqual([]);
  });

  it("a device that came without a cable hears nothing about one, whatever was chosen since", async () => {
    host(statusOf([newTablet()]));
    await show("android", "dev-tablet-0002");
    expect(heading()).toBe("Verbunden");
    expect(text()).not.toContain("Kabel");
  });

  it("the way out is the frame's own step, and no sentence sends into the settings behind it", async () => {
    host(statusOf([], { listening: false, reason: "publicProfile", category: "public" }));
    await show("iphone");
    expect(heading()).toBe("Dein PC ist noch nicht bereit");
    expect(text()).not.toContain("Einstellungen");
    await press("Zur Netzwerkprüfung");
    expect(onNetwork).toHaveBeenCalledTimes(1);
  });

  it("ends the window when the device turns out to be an Android one", async () => {
    host(statusOf());
    await show("iphone");
    expect(calls("remote.pair.start")).toHaveLength(1);
    await show("android");
    expect(heading()).toBe("USB\u2011Debugging einschalten");
    expect(calls("remote.pair.cancel")).toEqual([{}]);
  });

  it("the question about a foreign app lies above the setup", async () => {
    host(statusOf([], { usb: usbOf({ devices: [phone({ app: appOf("failed", { code: "E-APP-INSTALL-SIGNATURE" }) })] }) }));
    await show("android");
    await press("App ersetzen");
    expect(getByRole("dialog", "Andere EmberDeck-App vom Handy entfernen?").closest(".dialog-backdrop")!.classList.contains("setup-backdrop")).toBe(true);
  });
});
