// The setup's ways for phones and tablets (happy-dom, no host): the usage step and its preselection, the network check,
// pairing with the QR code, the device layout with its live preview (a stand-in here: happy-dom loads no frames), the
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
    data-orientation={p.orientation} data-scopes={p.scopes.join(",")} data-pages={p.profile?.layouts.standard.map((page) => page.name).join("|") ?? ""}
    data-layouts={p.profile?.deviceLayouts?.map((l) => l.id).join(",") ?? ""} />,
}));

import { useProfile } from "../DeckContext";
import { useSetupRerun } from "../shell/useTour";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { Setup } from "./Setup";
import { firstRunProfile } from "./state";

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
const setup = () => <Setup onFinish={() => undefined} onCancelRerun={() => undefined} />;
const radio = (group: string, name: string | RegExp) => getByRole("radio", name, getByRole("radiogroup", group));
const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;
/** Starts at the pairing, lets `paired` appear as the device paired in this run and goes on with "Weiter" to `target`. */
async function pairThen(target: SetupStep, paired: RemoteDeviceInfo, extra: Partial<NonNullable<Profile["settings"]["onboarding"]>>, monitors: Monitor[] = [primary]) {
  setDeck("pair", monitors, extra);
  const usage = extra.usage ?? "devices";
  answers["remote.status"] = status({ usage });
  answers["remote.pair.start"] = status({ usage, pairing: pairing() });
  await render(setup());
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
    // No kind chosen: the Wi-Fi's way (onboarding/deviceStep.test.tsx goes through the other ways).
    expect(seen).toEqual(["usage", "device", "rights", "network", "pair", "devicelayout", "summary"]);
  });
});

describe("network step", () => {
  it("names what is missing and offers the fix for each", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "publicProfile", firewall: "missing", category: "public" });
    answers["remote.firewall"] = status({ listening: false, reason: "publicProfile", category: "public" });
    await render(setup());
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
    expect(document.body.textContent).toContain("Bereit: Handy und Tablet erreichen EmberDeck unter 192.0.2.5:47823.");
    expect(next().textContent).toBe("Weiter");
  });

  it("does not say the same twice while the firewall rule is the reason", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await render(setup());
    const lines = [...document.querySelectorAll(".network-line p")].map((p) => p.textContent);
    expect(lines).toEqual(["Netzwerk ist „Privat“.", "Firewall-Freigabe fehlt.", "Startet nach der Freigabe."]);
    expect(document.body.textContent).not.toContain("Wartet auf die Firewall-Freigabe.");
    // The shield sits beside its sentence (one line of its own, not a wrapping text node).
    expect(document.querySelector(".setup-note.one-line > span")?.textContent).toContain("unverschlüsselt");
  });

  it("says plainly when no network was found", async () => {
    setDeck("network", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "noAddress", category: "unknown", firewall: "ok" });
    await render(setup());
    expect(document.body.textContent).toContain("Kein WLAN/LAN gefunden.");
  });
});

describe("pair step", () => {
  it("pair step waits for device", async () => {
    setDeck("pair", [primary], { usage: "devices" });
    answers["remote.status"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    await render(setup());
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(document.body.textContent).toContain("7KQ4-9MZ2-XW3D");
    expect(document.body.textContent).toContain("http://192.0.2.5:47823");
    // The secret in the address's fragment is only in the QR code, never as text.
    expect(document.body.textContent).not.toContain("AbCdEfGhIjKlMnOpQrStUv");
    expect(getByRole("status").textContent).toContain("Warte auf das Gerät");
    expect(next().textContent).toBe("Später koppeln");
    expect(onboarding()?.step).toBe("pair");

    await emit(status({ pairing: null, devices: [device()] }));
    expect(document.body.textContent).toContain("„Testgerät“ ist gekoppelt (Handy).");
    expect(queryByRole("img", "QR-Code zum Koppeln")).toBeNull();
    expect(next().textContent).toBe("Weiter");
    await click(next());
    expect(onboarding()?.step).toBe("devicelayout");
    expect(calls("remote.pair.cancel")).toHaveLength(0);
  });

  it("names the form of the device it found", async () => {
    setDeck("pair", [primary], { usage: "devices" });
    answers["remote.status"] = status({ devices: [device({ id: "old", name: "Altes Testgerät" })] });
    answers["remote.pair.start"] = status({ pairing: pairing(), devices: [device({ id: "old", name: "Altes Testgerät" })] });
    await render(setup());
    // A device paired before is not the one found now.
    expect(document.body.textContent).not.toContain("ist gekoppelt");
    await emit(status({ devices: [device({ id: "old", name: "Altes Testgerät" }), device({ id: "dev-2", name: "Testgerät Tablet", form: "tablet" })] }));
    expect(document.body.textContent).toContain("„Testgerät Tablet“ ist gekoppelt (Tablet).");
  });

  it("ends the open pairing when going on without a device", async () => {
    setDeck("pair", [primary], { usage: "devices" });
    answers["remote.status"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    answers["remote.pair.cancel"] = status();
    await render(setup());
    await click(next());
    expect(calls("remote.pair.cancel")).toHaveLength(1);
    expect(onboarding()?.step).toBe("devicelayout");
  });

  it("does not start a pairing while the PC is not reachable", async () => {
    setDeck("pair", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, reason: "noFirewallRule", firewall: "missing" });
    await render(setup());
    expect(calls("remote.pair.start")).toHaveLength(0);
    // Not an empty surface and no "scan the code": the reason, and the way (here: the firewall rule itself).
    const card = document.querySelector<HTMLElement>(".pair-blocked")!;
    expect(card.textContent).toContain("Koppeln ist noch nicht möglich");
    expect(card.textContent).toContain("Die Firewall-Freigabe fehlt.");
    expect(document.body.textContent).not.toContain("scanne den Code");
    expect(document.body.textContent).toContain("Verbinde ein Handy oder Tablet im selben WLAN mit diesem PC.");
    expect(next().textContent).toBe("Später koppeln");
    answers["remote.firewall"] = status();
    answers["remote.pair.start"] = status({ pairing: pairing() });
    await click(getByRole("button", "Freigeben", card));
    expect(calls("remote.firewall")).toEqual([{ action: "add" }]);
    // The PC is reachable now: the code appears and the lead says what to do with it.
    expect(document.querySelector(".pair-blocked")).toBeNull();
    expect(getByRole("img", "QR-Code zum Koppeln")).toBeTruthy();
    expect(document.body.textContent).toContain("scanne den Code");
  });

  it("any other reason leads back to the network check", async () => {
    setDeck("pair", [primary], { usage: "devices" });
    answers["remote.status"] = status({ listening: false, reason: "publicProfile", category: "public", firewall: "ok" });
    await render(setup());
    const card = document.querySelector<HTMLElement>(".pair-blocked")!;
    expect(card.textContent).toContain("Wartet auf ein privates Netzwerk.");
    expect(queryByRole("button", "Freigeben", card)).toBeNull();
    await click(getByRole("button", "Zur Netzwerkprüfung", card));
    expect(onboarding()?.step).toBe("network");
  });
});

describe("device layout step", () => {
  it("shows the live preview at the device's size, like the PC dashboard or as a template", async () => {
    await pairThen("devicelayout", device({ viewport: { w: 393, h: 852, dpr: 3 } }), { usage: "devices" });
    const stub = () => document.querySelector<HTMLElement>(".preview-stub")!;
    expect(stub().dataset.width).toBe("393");
    expect(stub().dataset.orientation).toBe("portrait");
    expect(stub().dataset.scopes).toBe("system,media,weather,games,homeAssistant,agents");
    // The layout it shows is the one the end of the setup creates for this device.
    expect(stub().dataset.layout).toBeTruthy();
    expect(stub().dataset.layouts).toContain(stub().dataset.layout!);
    const group = "Was soll das Gerät zeigen?";
    expect(radio(group, /^Wie mein PC-Dashboard \(automatisch\)/).getAttribute("aria-checked")).toBe("true");
    expect(stub().dataset.pages).toBe("Ausgewogen");
    await click(radio(group, /^Medien/));
    expect(onboarding()?.devicePreset).toBe("media");
    expect(stub().dataset.pages).toBe("Medien");
    await click(getByRole("button", "Drehen"));
    expect(stub().dataset.orientation).toBe("landscape");
    await click(radio(group, /^Wie mein PC-Dashboard/));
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
  const guide = async (name: string, form: "phone" | "tablet" = "phone") => {
    cleanup();
    await pairThen("keepawake", device({ name, form }), { usage: "both" }, [primary, panel]);
    return document.body.textContent ?? "";
  };

  it("keepawake shows ios steps for iPhone", async () => {
    const text = await guide("iPhone");
    // The screen stays on through the auto-lock; Guided Access only holds the device on EmberDeck and needs it too.
    expect(headings().slice(0, 2)).toEqual(["Automatische Sperre: Nie", "Zusätzlich: Gerät auf EmberDeck festhalten"]);
    expect(text).toContain("Einstellungen → Anzeige & Helligkeit → Automatische Sperre → „Nie“.");
    expect(text).toContain("Geführter Zugriff einschalten");
    expect(text).toContain("In den Optionen des Geführten Zugriffs die automatische Sperre auf „Nie“ stellen, sonst geht der Bildschirm trotzdem aus.");
    expect(text).not.toContain("Aktiv lassen");
    expect(text).not.toContain("App fixieren");
  });

  it("shows the Android steps for an Android device and both when the name says neither", async () => {
    const android = await guide("Pixel 8");
    expect(headings().slice(0, 2)).toEqual(["Aktiv lassen (beim Laden)", "Zusätzlich: Gerät auf EmberDeck festhalten"]);
    expect(android).toContain("„Bildschirm-Timeout“");
    expect(android).toContain("App fixieren");
    expect(android).toContain("Damit der Bildschirm an bleibt, braucht es weiterhin „Aktiv lassen“ oder einen langen Bildschirm-Timeout.");
    expect(android).not.toContain("Automatische Sperre: Nie");
    expect(android).not.toContain("Geführter Zugriff");
    const unknown = await guide("Testgerät", "tablet");
    expect(unknown).toContain("Automatische Sperre: Nie");
    expect(unknown).toContain("Aktiv lassen (beim Laden)");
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
    await vi.waitFor(() => expect(fakeDeck.actions.toast).toHaveBeenCalledWith(hint));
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
