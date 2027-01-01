// The setup's ways for phones and tablets (happy-dom, no host): the usage step and its preselection, the network check,
// pairing with the QR code one step at a time, the device layout with its live preview (a stand-in here: happy-dom loads no frames), the
// keep-awake guide by device, finishing with the device's layout, and a re-run that is cancelled. DeckContext is the
// fake with a real profile; the host's answers and its "remote" event are invented (documentation addresses, "Testgerät").
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { PreviewFrameProps } from "../preview/PreviewFrame";
import type { Monitor, Profile, SetupStep, Usage } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remote = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", () => ({
  onRemoteStatus: (listener: (status: unknown) => void) => { remote.listeners.add(listener); return () => { remote.listeners.delete(listener); }; },
}));
vi.mock("../preview/PreviewFrame", () => ({
  PreviewFrame: (p: PreviewFrameProps) => <div className="preview-stub" data-layout={p.layoutId ?? ""} data-width={p.size.width} data-height={p.size.height}
    data-orientation={p.orientation} data-platform={p.size.look} data-scopes={p.scopes.join(",")} data-pages={p.profile?.layouts.standard.map((page) => page.name).join("|") ?? ""}
    data-tier={p.rights?.tier} data-controls={p.rights?.pcControl} data-layouts={p.profile?.deviceLayouts?.map((l) => l.id).join(",") ?? ""}
    data-form={p.profile?.deviceLayouts?.find((l) => l.id === p.layoutId)?.form} />,
}));

import { useProfile } from "../DeckContext";
import { openDeviceCenterEvent } from "../devices/openDeviceCenter";
import { useStudioWish, type StudioPlace } from "../devices/studio/openAt";
import { useSetupRerun } from "../shell/useTour";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, focus, getByRole, key, queryByRole, render, settle } from "../test/dom";
import { scopeNames } from "../remote/scopes";
import { Setup } from "./Setup";
import { firstRunProfile } from "./state";
import { soon } from "../test/soon";

const primary = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 2560, height: 1440, scale: 1 } as Monitor;
const panel = { id: "D2", deviceName: "\\\\.\\DISPLAY2", primary: false, x: 2560, y: 0, width: 1280, height: 720, scale: 1 } as Monitor;
const status = (over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.5", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: true, startHidden: true, pairing: null, devices: [], interfaces: [{ id: "eth0", name: "Ethernet", address: "192.0.2.5" }],
  interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
});
const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-1", name: "Testgerät", form: "phone", tier: "view", scopes: ["system", "media", "weather", "games", "homeAssistant", "agents"], haScripts: false, pcActions: false,
  layoutId: null, viewport: { w: 390, h: 844, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-13T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const pairing = () => ({ url: "http://192.0.2.5:47823/#p=AbCdEfGhIjKlMnOpQrStUv", code: "7KQ4-9MZ2-XW3D", expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() });

/** What the host answers; each test sets what it needs. */
let answers: Record<string, unknown>;
function setDeck(step: SetupStep, monitors: Monitor[], onboarding: Partial<NonNullable<Profile["settings"]["onboarding"]>> = {}) {
  const profile = firstRunProfile("de", {});
  profile.settings.onboarding = { step, path: "quick", ...onboarding };
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, monitors } });
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const onboarding = () => fakeDeck.profile.settings.onboarding;
const emit = async (next: RemoteStatus) => { await act(async () => { for (const listener of remote.listeners) listener(next); }); await settle(); };
const setup = (onCancelRerun = () => undefined as void) => <Setup onFinish={() => undefined} onCancelRerun={onCancelRerun} />;
const radio = (group: string, name: string | RegExp) => getByRole("radio", name, getByRole("radiogroup", group));
/** What the page asks for, at the lower right; what can wait stands before it. */
const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;
const later = () => document.querySelector<HTMLButtonElement>(".setup-later");
const onward = () => [...document.querySelectorAll(".setup-onward > button")].map((button) => button.textContent);
const back = () => document.querySelector<HTMLButtonElement>(".setup-back")!;
const title = () => document.querySelector(".setup-text h1")?.textContent;
const text = () => document.body.textContent ?? "";
/** Starts at the pairing, lets `paired` appear as the device paired in this run and goes on with "Weiter" to `target`. */
async function pairThen(target: SetupStep, paired: RemoteDeviceInfo, extra: Partial<NonNullable<Profile["settings"]["onboarding"]>>, monitors: Monitor[] = [primary], onCancelRerun?: () => void) {
  setDeck("pair", monitors, { remoteDevice: "iphone", ...extra });
  const usage = extra.usage ?? "devices";
  answers["remote.status"] = status({ usage });
  answers["remote.pair.start"] = status({ usage, pairing: pairing() });
  await render(setup(onCancelRerun));
  await emit(status({ usage, devices: [paired] }));
  for (let i = 0; i < 6 && onboarding()?.step !== target; i++) await click(next());
  expect(onboarding()?.step).toBe(target);
}
const headings = () => [...document.querySelectorAll(".keepawake-step h3")].map((h) => h.textContent);

beforeEach(() => {
  remote.listeners.clear();
  answers = { "remote.status": status({ usage: "panel" }), "settings.read": { autostartEnabled: false, autostartAvailable: true } };
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("usage step", () => {
  it("single monitor preselects devices", async () => {
    setDeck("usage", [primary]);
    await render(setup());
    expect(getByRole("heading", "Wie möchtest du EmberDeck nutzen?")).toBeTruthy();
    expect(radio("Wie möchtest du EmberDeck nutzen?", /^Handy & Tablet/).getAttribute("aria-checked")).toBe("true");
    expect(document.body.textContent).toContain("Du kannst das später jederzeit ändern (Einstellungen → Anzeige & Geräte).");
    // Every answer is a picture, a name and one line; the picture says nothing to a screen reader.
    const answers = [...getByRole("radiogroup", "Wie möchtest du EmberDeck nutzen?").querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(answers.map((a) => a.querySelector("strong")?.textContent)).toEqual(["Zweiter Bildschirm", "Handy & Tablet", "Beides"]);
    for (const a of answers) {
      expect(a.querySelector("small")?.textContent).toBeTruthy();
      expect(a.querySelector("svg.setup-art")?.getAttribute("aria-hidden")).toBe("true");
    }
    cleanup();
    setDeck("usage", [primary, panel]);
    await render(setup());
    expect(radio("Wie möchtest du EmberDeck nutzen?", /^Zweiter Bildschirm/).getAttribute("aria-checked")).toBe("true");
  });

  it("installer usage preselects", async () => {
    setDeck("usage", [primary], { usage: "both" });
    await render(setup());
    expect(radio("Wie möchtest du EmberDeck nutzen?", /^Beides/).getAttribute("aria-checked")).toBe("true");
  });

  it("applies the choice to the PC with Weiter, and stays when the PC refuses", async () => {
    setDeck("usage", [primary, panel]);
    answers["remote.usage"] = status({ usage: "both", enabled: false, listening: false, reason: "off" });
    answers["remote.configure"] = status({ usage: "both" });
    await render(setup());
    await click(radio("Wie möchtest du EmberDeck nutzen?", /^Beides/));
    expect(onboarding()?.usage).toBe("both");
    await click(next());
    expect(calls("remote.usage")).toEqual([{ usage: "both" }]);
    // Remote access goes on with it; an autostart without the panel then waits hidden in the notification area.
    expect(calls("remote.configure")).toEqual([{ enabled: true, startHidden: true }]);
    // Both: the known display step first, then the phone and tablet steps.
    expect(onboarding()?.step).toBe("display");

    cleanup();
    setDeck("usage", [primary], { usage: "devices" });
    answers["remote.usage"] = undefined;
    await render(setup());
    await click(next());
    expect(onboarding()?.step).toBe("usage");
  });

  it("devices quick path order", async () => {
    setDeck("usage", [primary], { usage: "devices" });
    answers["remote.usage"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    await render(setup());
    const seen: string[] = [];
    for (let i = 0; i < 7 && next(); i++) {
      seen.push(onboarding()!.step!);
      if (onboarding()?.step === "summary") break;
      await click(next());
    }
    // No kind chosen, also not when the pairing asks once more (onboarding/deviceStep.test.tsx goes through the other ways).
    expect(seen).toEqual(["usage", "device", "rights", "network", "pair", "devicelayout", "summary"]);
  });
});

describe("network step", () => {
  it("names what is missing and offers the fix for each", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "publicProfile", firewall: "missing", category: "public" });
    answers["remote.firewall"] = status({ listening: false, reason: "publicProfile", category: "public" });
    await render(setup());
    expect(getByRole("heading", "Dein PC ist noch nicht bereit")).toBeTruthy();
    expect(document.body.textContent).toContain("Netzwerk ist „Öffentlich“");
    expect(document.body.textContent).toContain("Firewall-Freigabe fehlt.");
    await click(getByRole("button", "In Windows auf Privat stellen"));
    expect(calls("system.open")).toEqual([{ name: "network" }]);
    await click(getByRole("button", "Freigeben"));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    expect(document.body.textContent).toContain("Firewall-Freigabe ist eingerichtet.");
    // Not ready yet: going on is possible, and the button says so.
    expect(next().textContent).toBe("Trotzdem weiter");
    await emit(status());
    expect(getByRole("heading", "Dein PC ist bereit")).toBeTruthy();
    expect(document.body.textContent).toContain("Handy und Tablet erreichen EmberDeck unter 192.0.2.5:47823.");
    expect(queryByRole("button", "Erneut prüfen")).toBeNull();
    expect(next().textContent).toBe("Weiter");
  });

  it("does not say the same twice while the firewall rule is the reason", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await render(setup());
    const lines = [...document.querySelectorAll(".network-line p")].map((p) => p.textContent);
    expect(lines).toEqual(["Netzwerk ist „Privat“.", "Firewall-Freigabe fehlt."]);
    expect(document.body.textContent).not.toContain("Startet nach der Freigabe.");
    // The shield sits beside its sentence (one line of its own, not a wrapping text node).
    expect(document.querySelector(".setup-note > svg:first-child + span")?.textContent).toContain("unverschlüsselt");
  });

  it("says plainly when no network was found", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "noAddress", category: "unknown", firewall: "ok" });
    await render(setup());
    expect(document.body.textContent).toContain("Kein WLAN/LAN gefunden.");
    expect(document.body.textContent).not.toContain("Wartet auf eine Netzwerkverbindung.");
  });

  it("says a reason that neither the network nor the firewall names", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "portInUse" });
    await render(setup());
    expect([...document.querySelectorAll(".network-line p")].map((p) => p.textContent)).toEqual(["Netzwerk ist „Privat“.", "Firewall-Freigabe ist eingerichtet.",
      "Port 47823 ist schon belegt. Unter Einstellungen → Handy & Tablet lässt sich ein anderer wählen."]);
    expect(onward()).toEqual(["Trotzdem weiter"]);
  });

  it("says it when the PC's status cannot be read, reads it again on demand and never holds the setup up", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = undefined;
    await render(setup());
    expect(getByRole("alert").textContent).toContain("Der Stand von Handy & Tablet ließ sich nicht lesen.");
    expect(onward()).toEqual(["Weiter"]);
    answers["remote.status"] = status();
    await click(getByRole("button", "Erneut lesen"));
    expect(queryByRole("alert")).toBeNull();
    expect(getByRole("heading", "Dein PC ist bereit")).toBeTruthy();
  });
});

describe("pair step", () => {
  it("pair step waits for device", async () => {
    setDeck("pair", [primary], { usage: "devices", remoteDevice: "iphone" });
    answers["remote.status"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    await render(setup());
    expect(calls("remote.pair.start")).toHaveLength(1);
    // Three things to do, one page after the other; the Home Screen comes before the code (the page on the device leads the
    // same way).
    expect(title()).toBe("Code scannen");
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(text()).toContain("http://192.0.2.5:47823");
    // The secret in the address's fragment is only in the QR code, never as text.
    expect(text()).not.toContain("AbCdEfGhIjKlMnOpQrStUv");
    expect(onward()).toEqual(["Später koppeln", "Weiter"]);
    await click(next());
    expect(title()).toBe("Zum Home-Bildschirm");
    expect([...document.querySelectorAll(".pairing-rows > li strong")].map((word) => word.textContent)).toEqual(["…", "Teilen", "…", "Teilen", "Mehr anzeigen", "Zum Home-Bildschirm", "Mehr anzeigen", "Als Web-App öffnen", "Hinzufügen", "EmberDeck"]);
    await click(next());
    expect(title()).toBe("QR-Code fotografieren");
    // The name of the button on the phone never breaks at its hyphen beside the large QR code.
    expect(document.querySelector(".setup-text .pairing-whole")?.textContent).toBe("„QR-Code");
    expect(text()).toContain("7KQ4-9MZ2-XW3D");
    expect(text()).toContain("Warte auf dein iPhone");
    // The device goes on now: nothing to press here, but the setup can go on without it.
    expect(onward()).toEqual(["Später koppeln", "Weiter"]);
    expect(next().getAttribute("aria-disabled")).toBe("true");
    await click(next());
    expect(title()).toBe("QR-Code fotografieren");
    expect(onboarding()?.step).toBe("pair");
    // One pairing for the whole way.
    expect(calls("remote.pair.start")).toHaveLength(1);

    await emit(status({ pairing: null, devices: [device()] }));
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("„Testgerät“ ist gekoppelt.");
    // What it really may do, not a promise: this one was let in with "Nur ansehen".
    expect(text()).toContain("Erkannt: Handy · Nur ansehen");
    expect(queryByRole("img", "QR-Code zum Koppeln")).toBeNull();
    expect(onward()).toEqual(["Weiteres Gerät koppeln", "Weiter"]);
    expect(onboarding()?.pairedDevice).toBe("dev-1");
    await click(next());
    expect(onboarding()?.step).toBe("devicelayout");
    expect(calls("remote.pair.cancel")).toHaveLength(0);
    // Back again it is still the paired one: no new code.
    await click(back());
    expect(title()).toBe("Verbunden");
    expect(calls("remote.pair.start")).toHaveLength(1);
  });

  it("says after the pairing what the device may do, as the rights say it", async () => {
    const everything: Partial<RemoteDeviceInfo> = { tier: "launch", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true, scopes: [...scopeNames] };
    for (const [rights, words] of [[everything, "Erkannt: Handy · Alles erlaubt"],
      [{ tier: "control" }, "Erkannt: Handy · Teilweise erlaubt"], [{}, "Erkannt: Handy · Nur ansehen"]] as [Partial<RemoteDeviceInfo>, string][]) {
      setDeck("pair", [primary], { usage: "devices", remoteDevice: "iphone" });
      answers["remote.status"] = status();
      answers["remote.pair.start"] = status({ pairing: pairing() });
      await render(setup());
      await emit(status({ devices: [device(rights)] }));
      expect(document.querySelector(".device-pair-done")?.textContent).toContain(words);
      expect(document.querySelector(".setup-text")?.textContent).toContain("Rechte änderst du jederzeit: Handy & Tablet → Gerät → Einstellungen → Rechte.");
      cleanup();
    }
  });

  it("says nothing of Android to an iPhone", async () => {
    setDeck("pair", [primary], { usage: "devices", remoteDevice: "iphone" });
    answers["remote.status"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    await render(setup());
    for (const page of ["Code scannen", "Zum Home-Bildschirm", "QR-Code fotografieren"]) {
      expect(title()).toBe(page);
      expect(text()).not.toContain("Android");
      await click(next());
    }
  });

  it("names the form of the device it found", async () => {
    setDeck("pair", [primary], { usage: "devices", remoteDevice: "ipad" });
    answers["remote.status"] = status({ devices: [device({ id: "old", name: "Altes Testgerät" })] });
    answers["remote.pair.start"] = status({ pairing: pairing(), devices: [device({ id: "old", name: "Altes Testgerät" })] });
    await render(setup());
    // A device paired before is not the one found now.
    expect(text()).not.toContain("ist gekoppelt");
    await emit(status({ devices: [device({ id: "old", name: "Altes Testgerät" }), device({ id: "dev-2", name: "Testgerät Tablet", form: "tablet" })] }));
    expect(text()).toContain("„Testgerät Tablet“ ist gekoppelt.");
    expect(text()).toContain("Erkannt: Tablet · Nur ansehen");
  });

  it("ends the open pairing when going on without a device", async () => {
    setDeck("pair", [primary], { usage: "devices", remoteDevice: "iphone" });
    answers["remote.status"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    answers["remote.pair.cancel"] = status();
    await render(setup());
    await click(later()!);
    expect(onboarding()?.step).toBe("devicelayout");
    await soon(() => expect(calls("remote.pair.cancel")).toHaveLength(1));
  });

  it("does not start a pairing while the PC is not reachable", async () => {
    setDeck("pair", [primary], { usage: "devices", remoteDevice: "iphone" });
    answers["remote.status"] = status({ listening: false, reason: "noFirewallRule", firewall: "missing" });
    await render(setup());
    expect(calls("remote.pair.start")).toHaveLength(0);
    // Not an empty surface and no "scan the code": the reason, and the way (here: the firewall rule itself).
    expect(title()).toBe("Dein PC ist noch nicht bereit");
    expect(text()).toContain("Die Windows-Firewall lässt noch keine Geräte zu EmberDeck.");
    expect(text()).not.toContain("Halte die Kamera");
    expect(onward()).toEqual(["Später koppeln", "Freigeben"]);
    answers["remote.firewall"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    await click(getByRole("button", "Freigeben"));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    // The PC is reachable now: the code appears, and beside it what to do with it.
    expect(title()).toBe("Code scannen");
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(text()).toContain("Halte die Kamera deines iPhones auf den Code und tippe auf den Link.");
  });

  it("any other reason leads back to the network check", async () => {
    setDeck("pair", [primary], { usage: "devices", remoteDevice: "iphone" });
    answers["remote.status"] = status({ listening: false, reason: "publicProfile", category: "public", firewall: "ok" });
    await render(setup());
    expect(text()).toContain("Dein PC ist im Heimnetz gerade nicht erreichbar.");
    expect(text()).toContain("Das Netzwerk ist in Windows „Öffentlich“.");
    // (Never the settings: they lie behind the setup.)
    expect(text()).not.toContain("Einstellungen");
    expect(onward()).toEqual(["Später koppeln", "Zur Netzwerkprüfung"]);
    await click(getByRole("button", "Zur Netzwerkprüfung"));
    expect(onboarding()?.step).toBe("network");
  });

  it("switches phones and tablets on right there when the PC has them off", async () => {
    setDeck("pair", [primary], { usage: "both", remoteDevice: "iphone" });
    answers["remote.status"] = status({ usage: "panel", enabled: false, listening: false, reason: "off", startHidden: false });
    answers["remote.usage"] = status({ usage: "both", enabled: false, listening: false, reason: "off", startHidden: false });
    answers["remote.configure"] = status({ usage: "both" });
    answers["remote.pair.start"] = status({ usage: "both", pairing: pairing() });
    await render(setup());
    expect(text()).toContain("„Handy & Tablet“ ist ausgeschaltet.");
    expect(onward()).toEqual(["Später koppeln", "Einschalten"]);
    await click(next());
    await settle();
    expect(calls("remote.usage")).toEqual([{ usage: "both" }]);
    expect(calls("remote.configure")).toEqual([{ enabled: true, startHidden: true }]);
    expect(title()).toBe("Code scannen");
  });
});

describe("device layout step", () => {
  it("uses the Android app viewport after USB pairing, keeps a preference when going back and saves it at the end only", async () => {
    setDeck("usb", [primary], { usage: "devices", remoteDevice: "android-phone" });
    const android = device({ name: "Arbeit", secure: true, lastClient: "app 1.1.0 · WebView 130", tier: "control", pcControl: true, viewport: { w: 915, h: 412, dpr: 2.625, platform: "android" } });
    const usb = status({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "emberdeck", devices: [], reverse: true } });
    answers["remote.status"] = usb;
    await render(setup());
    await emit(answers["remote.status"] = { ...usb, devices: [android] });
    await click(next());
    expect(onboarding()?.step).toBe("network");
    await click(next());
    const stub = () => document.querySelector<HTMLElement>(".preview-stub")!;
    expect(stub().dataset).toMatchObject({ orientation: "landscape", width: "412", height: "915", platform: "android" });
    expect(stub().dataset).toMatchObject({ tier: "control", controls: "true" });
    expect(document.querySelector(".setup-text p")?.textContent).toBe("Wähle, was Handy oder Tablet zeigen soll.");
    await click(radio("Ausrichtung", "Hochformat"));
    expect(calls("remote.device.set")).toEqual([]);
    expect(stub().dataset.orientation).toBe("portrait");
    await click(next());
    await click(back());
    expect(stub().dataset.orientation).toBe("portrait");
    expect(radio("Ausrichtung", "Hochformat").getAttribute("aria-checked")).toBe("true");
    expect(stub().dataset).toMatchObject({ tier: "control", controls: "true" });
    // Going on to the end applies it, together with the device's layout.
    while (onboarding()?.step !== "summary") await click(next());
    vi.useFakeTimers();
    try {
      await click(next());
      expect(calls("remote.device.set")).toEqual([]);
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    } finally { vi.useRealTimers(); }
    expect(calls("remote.device.set")).toEqual([{ id: android.id, layoutId: expect.any(String), preferredOrientation: "portrait" }]);
  });

  it("goes on with the device it paired after an interruption: orientation and layout reach it at the end", async () => {
    const android = device({ name: "Testgerät Android", secure: true, lastClient: "app 1.1.0 · WebView 130", viewport: { w: 412, h: 915, dpr: 2.625, platform: "android" } });
    const usb = status({ usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "emberdeck", devices: [], reverse: true } });
    setDeck("usb", [primary], { usage: "devices", remoteDevice: "android" });
    answers["remote.status"] = usb;
    await render(setup());
    await emit(answers["remote.status"] = { ...usb, devices: [android] });
    await click(next());
    await click(next());
    expect(onboarding()).toMatchObject({ step: "devicelayout", pairedDevice: android.id });
    // EmberDeck restarts in the middle; the phone is unplugged meanwhile.
    cleanup();
    remote.listeners.clear();
    answers["remote.status"] = { ...usb, devices: [{ ...android, connected: false, secure: false }] };
    await render(setup());
    await click(radio("Ausrichtung", "Querformat"));
    await click(radio("Was soll das Gerät zeigen?", /^Medien/));
    while (onboarding()?.step !== "summary") await click(next());
    expect(document.querySelector(".summary-step")!.textContent).toContain("Testgerät Android");
    vi.useFakeTimers();
    try {
      await click(next());
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    } finally { vi.useRealTimers(); }
    expect(calls("remote.device.set")).toEqual([{ id: android.id, layoutId: expect.any(String), preferredOrientation: "landscape" }]);
    // The setup's own memory ends with it.
    expect(onboarding()?.setup).toBe("done");
    expect(onboarding()?.pairedDevice).toBeUndefined();
  });

  it("goes on in 'Handy & Tablet' with the device just paired: at once after its own part, else when that opens", async () => {
    const places: StudioPlace[] = [];
    function Area() { useStudioWish((place) => { places.push(place); }); return null; }
    const opened = vi.fn();
    window.addEventListener(openDeviceCenterEvent, opened);
    try {
      for (const [path, paired] of [["quick", true], ["remote", true], ["quick", false]] as const) {
        cleanup();
        remote.listeners.clear();
        places.length = 0;
        opened.mockClear();
        setDeck("devicelayout", [primary], { usage: "both", path, ...(paired ? { pairedDevice: "dev-1" } : {}) });
        answers["remote.status"] = status({ usage: "both", devices: [device()] });
        await render(setup());
        for (let i = 0; i < 9 && onboarding()?.step !== "summary"; i++) await click(next());
        expect(onboarding()?.step).toBe("summary");
        vi.useFakeTimers();
        try {
          await click(next());
          await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        } finally { vi.useRealTimers(); }
        expect(opened, path).toHaveBeenCalledTimes(path === "remote" ? 1 : 0);
        await render(<Area />);
        expect(places, path).toEqual(paired ? [{ half: "design", deviceId: "dev-1" }] : []);
      }
    } finally { window.removeEventListener(openDeviceCenterEvent, opened); }
  });

  it("a device removed on the PC meanwhile is no device of the setup any more", async () => {
    setDeck("devicelayout", [primary], { usage: "devices", remoteDevice: "android", pairedDevice: "dev-gone" });
    answers["remote.status"] = status({ devices: [device({ name: "Älteres Gerät" })] });
    await render(setup());
    // Its preview is the example's, and turning it is no choice for a device.
    expect(document.querySelector(".devicelayout-name")?.textContent).toBe("Vorschau ohne Gerät");
    await click(radio("Ausrichtung", "Querformat"));
    expect(document.querySelector(".setup-text p")?.textContent).toBe("Wähle, was Handy oder Tablet zeigen soll.");
    while (onboarding()?.step !== "summary") await click(next());
    expect(document.querySelector(".summary-step")!.textContent).toContain("Kein neues Gerät gekoppelt");
    vi.useFakeTimers();
    try {
      await click(next());
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    } finally { vi.useRealTimers(); }
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("leaves the device as it was when the setup is cancelled after an orientation was chosen", async () => {
    const onCancel = vi.fn();
    await pairThen("devicelayout", device(), { usage: "devices", rerun: true }, [primary], onCancel);
    await click(radio("Ausrichtung", "Querformat"));
    expect(radio("Ausrichtung", "Querformat").getAttribute("aria-checked")).toBe("true");
    await click(getByRole("button", "Abbrechen"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("leads to 'Handy & Tablet' in one sentence, and offers every template once", async () => {
    setDeck("devicelayout", [primary], { usage: "devices" });
    answers["remote.status"] = status();
    await render(setup());
    expect(document.body.textContent).toContain("Später ziehst du unter „Handy & Tablet“ Widgets aus dem Regal auf die Seite. Hoch- und Querformat ordnen sich von selbst.");
    const answersShown = [...getByRole("radiogroup", "Was soll das Gerät zeigen?").querySelectorAll<HTMLElement>('[role="radio"]')];
    // The first answer shows the template the setup would take anyway ("Ausgewogen"), so that one is not there twice.
    expect(answersShown[0].querySelector("strong")?.textContent).toBe("Standardseiten");
    expect(answersShown.map((a) => a.querySelector("strong")?.textContent)).not.toContain("Ausgewogen");
    expect(new Set(answersShown.map((a) => a.querySelector("strong")?.textContent)).size).toBe(answersShown.length);
    // Every answer has a picture of its first page.
    expect(answersShown.every((a) => a.querySelector(".page-picture svg"))).toBe(true);
  });

  it("shows without a device what a new one may do", async () => {
    setDeck("devicelayout", [primary], { usage: "devices" });
    answers["remote.status"] = status();
    answers["remote.defaults"] = { tier: "control", scopes: ["system", "media"], haScripts: false, pcActions: true, pcControl: true, discordControl: false, agentApprovals: false, files: false };
    await render(setup());
    await settle();
    const stub = () => document.querySelector<HTMLElement>(".preview-stub")!;
    expect(stub().dataset).toMatchObject({ tier: "control", controls: "true", scopes: "system,media" });
    // A PC that does not answer: the preview's own example.
    cleanup();
    answers["remote.defaults"] = undefined;
    await render(setup());
    await settle();
    expect(stub().dataset.tier).toBeUndefined();
    expect(stub().dataset.scopes).toBe("system,media,weather,games,homeAssistant,agents");
  });

  it("shows the live preview at the device's size, like the PC dashboard or as a template", async () => {
    await pairThen("devicelayout", device({ viewport: { w: 393, h: 852, dpr: 3 } }), { usage: "devices" });
    const stub = () => document.querySelector<HTMLElement>(".preview-stub")!;
    expect(stub().dataset.width).toBe("393");
    expect(stub().dataset.orientation).toBe("portrait");
    expect(stub().dataset.scopes).toBe("system,media,weather,games,homeAssistant,agents");
    expect(stub().dataset).toMatchObject({ tier: "view", controls: "false" });
    // The layout it shows is the one the end of the setup creates for this device.
    expect(stub().dataset.layout).toBeTruthy();
    expect(stub().dataset.layouts).toContain(stub().dataset.layout!);
    const group = "Was soll das Gerät zeigen?";
    expect(radio(group, /^Standardseiten/).getAttribute("aria-checked")).toBe("true");
    expect(stub().dataset.pages).toBe("Ausgewogen");
    await click(radio(group, /^Medien/));
    expect(onboarding()?.devicePreset).toBe("media");
    expect(stub().dataset.pages).toBe("Medien");
    await click(radio("Ausrichtung", "Querformat"));
    expect(radio("Ausrichtung", "Querformat").getAttribute("aria-checked")).toBe("true");
    expect(stub().dataset.orientation).toBe("landscape");
    await click(radio(group, /^Standardseiten/));
    expect(onboarding()?.devicePreset).toBeUndefined();
  });

  it("is one choice with the dashboard step of both: the later one wins", async () => {
    setDeck("preset", [primary, panel], { usage: "both", path: "custom", devicePreset: "media" });
    answers["remote.status"] = status({ usage: "both" });
    await render(setup());
    expect(radio("Dashboard-Vorlagen", /Medien/).getAttribute("aria-checked")).toBe("true");
    await click(radio("Dashboard-Vorlagen", /Systemmonitor/));
    expect(onboarding()).toMatchObject({ preset: "monitor" });
    expect(onboarding()?.devicePreset).toBeUndefined();
  });

  it("previews a typical phone while no device is paired", async () => {
    setDeck("devicelayout", [primary], { usage: "devices" });
    answers["remote.status"] = status();
    await render(setup());
    const stub = document.querySelector<HTMLElement>(".preview-stub")!;
    expect(stub.dataset.width).toBe("390");
    expect(stub.dataset.layout).toBe("setup-preview");
    // Upright and turned at a fixed place, one Tab stop; the arrow keys choose too.
    expect(radio("Ausrichtung", "Hochformat").getAttribute("aria-checked")).toBe("true");
    await focus(radio("Ausrichtung", "Hochformat"));
    await key(document.activeElement!, "ArrowRight");
    expect(radio("Ausrichtung", "Querformat")).toBe(document.activeElement);
    expect(stub.dataset.orientation).toBe("landscape");
    expect(calls("remote.device.set")).toEqual([]);
  });

  it("previews the kind chosen while no device is paired, page and frame", async () => {
    for (const [remoteDevice, form, platform] of [["iphone", "phone", "ios"], ["ipad", "tablet", "ios"], ["android-phone", "phone", "android"], ["android-tablet", "tablet", "android"]] as const)
      for (const path of ["quick", "remote"] as const) {
        cleanup();
        // (The phone and tablet part alone makes a template a layout of its own.)
        setDeck("devicelayout", [primary], { usage: "devices", path, remoteDevice, ...(path === "remote" ? { devicePreset: "media" } : {}) });
        answers["remote.status"] = status();
        await render(setup());
        const { dataset } = document.querySelector<HTMLElement>(".preview-stub")!;
        expect(dataset, `${remoteDevice} ${path}`).toMatchObject({ layout: "setup-preview", form, platform });
        expect(Number(dataset.width) >= 600, remoteDevice).toBe(form === "tablet");
      }
  });

  it("is about the device that is there once it is paired, whatever was chosen", async () => {
    const tablet = device({ name: "Testgerät Tablet", form: "tablet", secure: true, lastClient: "app 1.1.0 · WebView 130", viewport: { w: 1280, h: 800, dpr: 2, platform: "android" } });
    await pairThen("devicelayout", tablet, { usage: "both", remoteDevice: "iphone" });
    expect(document.querySelector<HTMLElement>(".preview-stub")!.dataset).toMatchObject({ form: "tablet", platform: "android", width: "800", height: "1280", orientation: "landscape" });
    await click(next());
    // Its app keeps the screen on; the picture is the tablet's (an iPhone's is upright).
    expect(onboarding()?.step).toBe("keepawake");
    expect(headings()[0]).toBe("Die App hält den Bildschirm an");
    expect(text()).toContain("Die EmberDeck-App hält den Bildschirm selbst an.");
    const [, , width, height] = document.querySelector(".keepawake-step svg.setup-art")!.getAttribute("viewBox")!.split(" ").map(Number);
    expect(width).toBeGreaterThan(height);
    await click(next());
    // Every answer of the summary is the button that changes it.
    const rows = [...document.querySelectorAll(".summary-answers button")].map((row) => [row.querySelector("small")?.textContent, row.querySelector("strong")?.textContent]);
    expect(rows).toContainEqual(["Gerätetyp", "Android-Tablet · WLAN"]);
    expect(rows).toContainEqual(["Gerät", "Testgerät Tablet"]);
    // The answer and with it the way stay as they were, so "Zurück" leads through the steps already seen.
    expect(onboarding()?.remoteDevice).toBe("iphone");
    await click(back());
    await click(back());
    await click(back());
    expect(onboarding()?.step).toBe("pair");
  });

  it("gives a device paired before this run neither a layout nor its guide", async () => {
    // Resumed at the device layout: the PC knows an older device, none was paired in this run.
    setDeck("devicelayout", [primary], { usage: "devices" });
    answers["remote.status"] = status({ devices: [device({ name: "iPhone", viewport: { w: 430, h: 932, dpr: 3 } })] });
    await render(setup());
    const stub = document.querySelector<HTMLElement>(".preview-stub")!;
    expect(stub.dataset.width).toBe("390");
    expect(stub.dataset.layout).toBe("setup-preview");
    await click(next());
    expect(onboarding()?.step).toBe("summary");
    expect(document.body.textContent).toContain("Kein neues Gerät gekoppelt");
    vi.useFakeTimers();
    await click(getByRole("button", "Dashboard starten"));
    await act(async () => { vi.advanceTimersByTime(1500); });
    vi.useRealTimers();
    await settle();
    expect(fakeDeck.profile.settings.onboarding?.setup).toBe("done");
    expect(fakeDeck.profile.deviceLayouts ?? []).toEqual([]);
    expect(calls("remote.device.set")).toEqual([]);
  });
});

describe("keep-awake step", () => {
  /** The device paired in this run. `platform`: what the phone page reported; none for a pairing from before it did (and no
   * kind was chosen in the setup). */
  const guide = async (name: string, platform?: "ios" | "android") => {
    cleanup();
    setDeck("keepawake", [primary, panel], { usage: "both", pairedDevice: "dev-1" });
    answers["remote.status"] = status({ usage: "both", devices: [device({ name, ...(platform ? { viewport: { w: 390, h: 844, dpr: 3, platform } } : {}) })] });
    await render(setup());
    expect(text()).toContain(`Für „${name}“:`);
    return text();
  };

  it("keepawake shows ios steps for iPhone", async () => {
    const text = await guide("Testgerät", "ios");
    // The screen stays on through the auto-lock; Guided Access only holds the device on EmberDeck and needs it too.
    expect(headings().slice(0, 2)).toEqual(["Automatische Sperre: Nie", "Zusätzlich: Gerät auf EmberDeck festhalten"]);
    expect(text).toContain("Einstellungen → Anzeige & Helligkeit → Automatische Sperre → „Nie“.");
    expect(text).toContain("Im Stromsparmodus sperrt iOS nach 30 Sekunden, auch bei „Nie“.");
    expect(text).toContain("Geführter Zugriff einschalten");
    expect(text).toContain("In den Optionen des Geführten Zugriffs die automatische Sperre auf „Nie“ stellen, sonst geht der Bildschirm trotzdem aus.");
    expect(text).not.toContain("Aktiv lassen");
    expect(text).not.toContain("App fixieren");
  });

  it("shows the Android steps for an Android device and both when it did not say what it is, whatever its name", async () => {
    const android = await guide("Testgerät", "android");
    // The app keeps the screen on by itself; pinning only holds the device on it.
    expect(headings().slice(0, 2)).toEqual(["Die App hält den Bildschirm an", "Zusätzlich: Gerät auf EmberDeck festhalten"]);
    expect(android).toContain("App fixieren");
    expect(android).not.toContain("Entwickleroptionen");
    expect(android).not.toContain("Automatische Sperre: Nie");
    expect(android).not.toContain("Kurzbefehle");
    expect(android).toContain("Ist der PC länger als drei Minuten weg, darf sich das Gerät sperren.");
    expect(android).not.toContain("Geführter Zugriff");
    for (const name of ["Testgerät", "iPhone", "Pixel 8"]) {
      const unknown = await guide(name);
      expect(unknown, name).toContain("Automatische Sperre: Nie");
      expect(unknown, name).toContain("Die App hält den Bildschirm an");
    }
  });
});

describe("finishing", () => {
  it("creates the device's layout, assigns it and offers to start hidden with Windows", async () => {
    await pairThen("summary", device(), { usage: "devices", devicePreset: "media" });
    answers["remote.device.set"] = status();
    expect(document.querySelector('input[aria-label="Mit Windows starten (unsichtbar im Infobereich)"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Handy & Tablet");
    expect(document.body.textContent).toContain("Testgerät");
    vi.useFakeTimers();
    await click(getByRole("button", "Dashboard starten"));
    await act(async () => { vi.advanceTimersByTime(1500); });
    vi.useRealTimers();
    await settle();
    const p = fakeDeck.profile;
    expect(p.layouts.standard.map((page) => page.name)).toEqual(["Medien"]);
    expect(p.deviceLayouts).toHaveLength(1);
    expect(p.deviceLayouts![0]).toMatchObject({ name: "Testgerät", form: "phone", mode: "auto" });
    expect(calls("remote.device.set")).toEqual([{ id: "dev-1", layoutId: p.deviceLayouts![0].id }]);
    // The setup's own memory of the usage and the template is gone with it (the PC keeps the usage itself).
    expect(p.settings.onboarding).toMatchObject({ setup: "done", preset: "media" });
    expect(p.settings.onboarding?.usage).toBeUndefined();
    expect(p.settings.onboarding?.devicePreset).toBeUndefined();
  });

  it("keeps the panel's summary for the panel", async () => {
    setDeck("summary", [primary, panel], { usage: "panel" });
    await render(setup());
    expect(document.querySelector('input[aria-label="Mit Windows starten"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Zweiter Bildschirm");
  });
});

describe("Später einrichten", () => {
  const hint = "Handy & Tablet ist eingeschaltet – ein Gerät koppelst du unter Einstellungen → Handy & Tablet.";

  it("still switches on phones and tablets chosen in the installer and says where to pair", async () => {
    setDeck("welcome", [primary, panel], { usage: "devices" });
    answers["remote.status"] = status({ usage: "panel", enabled: false, listening: false, reason: "off" });
    answers["remote.usage"] = status({ usage: "devices", enabled: false, listening: false, reason: "off" });
    answers["remote.configure"] = status();
    await render(setup());
    await click(getByRole("button", "Später einrichten"));
    await soon(() => expect(fakeDeck.actions.toast).toHaveBeenCalledWith(hint));
    expect(calls("remote.usage")).toEqual([{ usage: "devices" }]);
    expect(calls("remote.configure")).toEqual([{ enabled: true, startHidden: true }]);
    expect(onboarding()?.setup).toBe("skipped");
    expect(onboarding()?.usage).toBeUndefined();
  });

  it("changes nothing on the PC for the panel or without a choice", async () => {
    for (const extra of [{ usage: "panel" as const }, {}]) {
      cleanup();
      setDeck("welcome", [primary], extra);
      await render(setup());
      await click(getByRole("button", "Später einrichten"));
      await settle();
      expect(calls("remote.usage")).toEqual([]);
      expect(calls("remote.configure")).toEqual([]);
      expect(fakeDeck.actions.toast).not.toHaveBeenCalledWith(hint);
    }
  });
});

describe("running the setup again", () => {
  let rerun: ReturnType<typeof useSetupRerun>;
  function Rerun() { rerun = useSetupRerun(useProfile(), () => undefined); return null; }

  it("rerun cancel restores backup", async () => {
    const profile = firstRunProfile("de", {});
    profile.settings.onboarding = { setup: "done" };
    fakeDeck.reset({ profile });
    const pc = { usage: "panel" as Usage, enabled: false };
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "profiles.create") return { id: "slot" };
      if (method === "remote.usage") pc.usage = (args as { usage: Usage }).usage;
      if (method === "remote.configure") pc.enabled = (args as { enabled: boolean }).enabled;
      if (method.startsWith("remote.")) return status({ usage: pc.usage, enabled: pc.enabled });
      return undefined;
    });
    await render(<Rerun />);
    const before = structuredClone(fakeDeck.profile.layouts);
    await act(async () => { await rerun.start(); });
    // The re-run starts with the usage the PC has now.
    expect(onboarding()).toMatchObject({ step: "welcome", rerun: true, usage: "panel" });
    // In the setup the usage was switched to phones and tablets with remote access on (applied with "Weiter").
    await act(async () => {
      await fakeDeck.actions.run("remote.usage", { usage: "devices" });
      await fakeDeck.actions.run("remote.configure", { enabled: true, startHidden: true });
      fakeDeck.actions.update((p: Profile) => { p.settings.onboarding = { ...p.settings.onboarding, usage: "devices" }; });
    });
    await act(async () => { await rerun.cancel(); });
    expect(fakeDeck.actions.replace).toHaveBeenCalled();
    expect(fakeDeck.profile.layouts).toEqual(before);
    expect(onboarding()?.rerun).toBeUndefined();
    expect(onboarding()?.usage).toBeUndefined();
    expect(calls("remote.usage").at(-1)).toEqual({ usage: "panel" });
    expect(calls("remote.configure").at(-1)).toEqual({ enabled: false });
    expect(pc).toEqual({ usage: "panel", enabled: false });
  });
});
