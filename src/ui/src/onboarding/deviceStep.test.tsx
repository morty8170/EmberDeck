// The setup's steps "Welches Gerät?" and "Wie verbinden?" (happy-dom, no host): the way each choice takes (Wi-Fi, USB
// cable, both; iPhone and iPad over the Wi-Fi only), the radio groups with one Tab stop and the arrow keys, the focus on
// each new step's heading, the USB assistant embedded in the setup and the device it pairs, the chosen kind in the
// later steps and the summary, and "Es klappt nicht?" opening the troubleshooting above the setup (a stand-in here).
// The host's answers and its "remote" event are invented (documentation addresses, "Testgerät").
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { Monitor, Profile, SetupStep } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remote = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", () => ({
  onRemoteStatus: (listener: (status: unknown) => void) => { remote.listeners.add(listener); return () => { remote.listeners.delete(listener); }; },
}));
vi.mock("../preview/PreviewFrame", () => ({ PreviewFrame: (p: { size: { width: number } }) => <div className="preview-stub" data-width={p.size.width} /> }));
// The troubleshooting (Agent 3.2's dialog): a stand-in that shows what it was given.
vi.mock("../dialogs/RemoteTroubleshoot", () => ({
  RemoteTroubleshoot: (p: { onClose: () => void; device?: string; via?: string; backdropClassName?: string }) =>
    <div role="dialog" aria-label="Fehlerhilfe" data-device={p.device ?? ""} data-via={p.via ?? ""} data-backdrop={p.backdropClassName ?? ""}>
      <button onClick={p.onClose}>Schließen</button></div>,
}));

import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, focus, getByRole, key, queryByRole, render, settle } from "../test/dom";
import { Setup } from "./Setup";
import { firstRunProfile } from "./state";

const primary = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 2560, height: 1440, scale: 1 } as Monitor;
const status = (over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.5", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: true, startHidden: true, pairing: null, devices: [], interfaces: [{ id: "eth0", name: "Ethernet", address: "192.0.2.5" }],
  interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
});
const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-1", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false,
  layoutId: null, viewport: null, connected: true, secure: true, pairedAt: "2026-12-13T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const pairing = () => ({ url: "http://192.0.2.5:47823/#p=AbCdEfGhIjKlMnOpQrStUv", code: "7KQ4-9MZ2-XW3D", expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() });

let answers: Record<string, unknown>;
function setDeck(step: SetupStep, onboarding: Partial<NonNullable<Profile["settings"]["onboarding"]>> = {}) {
  const profile = firstRunProfile("de", {});
  profile.settings.onboarding = { step, path: "quick", usage: "devices", ...onboarding };
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, monitors: [primary] } });
  fakeDeck.actions.run.mockImplementation(async (method: string) => answers[method]);
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const onboarding = () => fakeDeck.profile.settings.onboarding;
const emit = async (next: RemoteStatus) => { await act(async () => { for (const listener of remote.listeners) listener(next); }); await settle(); };
const setup = () => <Setup onFinish={() => undefined} onCancelRerun={() => undefined} />;
const radio = (group: string, name: string | RegExp) => getByRole("radio", name, getByRole("radiogroup", group));
const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;
const text = () => document.body.textContent ?? "";
/** Walks with "Weiter" until the summary and lists the steps on the way. */
async function walk(): Promise<SetupStep[]> {
  const seen: SetupStep[] = [];
  for (let i = 0; i < 10; i++) {
    seen.push(onboarding()!.step!);
    if (onboarding()?.step === "summary") break;
    await click(next());
  }
  return seen;
}

beforeEach(() => {
  remote.listeners.clear();
  answers = { "remote.status": status(), "remote.pair.start": status({ pairing: pairing() }), "settings.read": { autostartEnabled: false, autostartAvailable: true } };
});
afterEach(() => { cleanup(); });

describe("Welches Gerät?", () => {
  it("is a radio group with one Tab stop; the arrow keys choose", async () => {
    setDeck("device");
    await render(setup());
    expect(getByRole("heading", "Welches Gerät?")).toBe(document.activeElement);
    const group = getByRole("radiogroup", "Welches Gerät?");
    const radios = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios.map((r) => r.querySelector("strong")?.textContent)).toEqual(["Android-Handy oder -Tablet", "iPhone", "iPad"]);
    // "-Tablet" never breaks away from its hyphen; the text (the radio's name) stays the same.
    expect(radios[0].querySelector("strong .keep-together")?.textContent).toBe("-Tablet");
    // Nothing chosen yet: the first is the one Tab stop.
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(text()).toContain("Ohne Auswahl geht es mit dem WLAN weiter.");
    await click(radio("Welches Gerät?", /^iPhone/));
    expect(onboarding()?.remoteDevice).toBe("iphone");
    await focus(radio("Welches Gerät?", /^iPhone/));
    await key(document.activeElement!, "ArrowDown");
    expect(onboarding()?.remoteDevice).toBe("ipad");
    expect(radio("Welches Gerät?", /^iPad/)).toBe(document.activeElement);
    expect(radio("Welches Gerät?", /^iPad/).getAttribute("aria-checked")).toBe("true");
    expect(radio("Welches Gerät?", /^iPad/).tabIndex).toBe(0);
    expect(text()).toContain("Mit iPadOS.");
    await key(document.activeElement!, "Home");
    expect(onboarding()?.remoteDevice).toBe("android");
  });

  it("iPhone and iPad: only the Wi-Fi, with the reason", async () => {
    setDeck("device", { remoteDevice: "iphone" });
    await render(setup());
    expect(text()).toContain("Apple erlaubt Webseiten wie dieser keine Verbindung über das USB-Kabel");
    // Usage, device, rights, network, pairing, device layout, summary: no "Wie verbinden?", no cable.
    expect(document.querySelector(".setup-step-count")?.textContent).toBe("Schritt 2 von 7");
    await click(next());
    // "Was darf das Gerät?" (onboarding/rightsStep.test.tsx; the host's rights are not answered here and the step goes on).
    expect(onboarding()?.step).toBe("rights");
    await click(next());
    expect(onboarding()?.step).toBe("network");
    expect(getByRole("heading", "Netzwerk prüfen")).toBe(document.activeElement);
  });

  it("Android asks how to connect, the Wi-Fi recommended and preselected", async () => {
    setDeck("device", { remoteDevice: "android" });
    await render(setup());
    expect(text()).not.toContain("Apple erlaubt");
    await click(next());
    expect(onboarding()?.step).toBe("rights");
    await click(next());
    expect(onboarding()?.step).toBe("connect");
    expect(getByRole("heading", "Wie verbinden?")).toBe(document.activeElement);
    const group = getByRole("radiogroup", "Wie verbinden?");
    expect([...group.querySelectorAll('[role="radio"]')].map((r) => r.querySelector("strong")?.textContent)).toEqual(["WLANEmpfohlen", "USB-Kabel", "Beides"]);
    expect(radio("Wie verbinden?", /^WLAN/).getAttribute("aria-checked")).toBe("true");
    expect(text()).toContain("Gäste-Netz");
    expect(text()).toContain("Braucht USB-Debugging am Handy.");
    expect(text()).toContain("Empfohlen ist das WLAN");
    await focus(radio("Wie verbinden?", /^WLAN/));
    await key(document.activeElement!, "ArrowRight");
    expect(onboarding()?.remoteVia).toBe("usb");
  });
});

describe("the way of each choice", () => {
  it("Wi-Fi: network check and QR code", async () => {
    setDeck("device", { remoteDevice: "android", remoteVia: "wlan" });
    await render(setup());
    expect(await walk()).toEqual(["device", "rights", "connect", "network", "pair", "devicelayout", "summary"]);
  });

  it("both: the Wi-Fi's way plus the cable", async () => {
    setDeck("device", { remoteDevice: "android", remoteVia: "both" });
    await render(setup());
    expect(await walk()).toEqual(["device", "rights", "connect", "network", "pair", "usb", "devicelayout", "summary"]);
  });

  it("a cable choice made before counts no more for an iPhone", async () => {
    setDeck("device", { remoteDevice: "ipad", remoteVia: "usb" });
    await render(setup());
    expect(await walk()).toEqual(["device", "rights", "network", "pair", "devicelayout", "summary"]);
  });

  it("cable: the USB assistant pairs, then the device's layout; the summary names kind, way and device", async () => {
    setDeck("connect", { remoteDevice: "android", remoteVia: "usb" });
    answers["remote.usb"] = status({ usb: { enabled: true, listening: true, reason: null, adb: "missing", source: null, devices: [], reverse: false } });
    await render(setup());
    await click(next());
    expect(onboarding()?.step).toBe("usb");
    expect(getByRole("heading", "Per USB-Kabel verbinden")).toBe(document.activeElement);
    // The assistant of the settings: switching on is the person's consent, adb is loaded only after that.
    const allow = document.querySelector<HTMLInputElement>('input[aria-label="USB-Verbindung erlauben"]')!;
    expect(allow).not.toBeNull();
    expect(text()).toContain("lädt EmberDeck es von Google (ca. 8 MB)");
    expect(calls("remote.adb.download")).toEqual([]);
    expect(next().textContent).toBe("Später koppeln");
    await click(allow);
    expect(calls("remote.usb")).toEqual([{ enabled: true }]);
    expect(getByRole("button", "Android-Werkzeug laden (von Google, ca. 8 MB)")).toBeTruthy();
    expect(calls("remote.adb.download")).toEqual([]);
    // The phone pairs over the cable: it is the device of this run.
    await emit(status({ devices: [device({ name: "Testgerät Android" })], usb: { enabled: true, listening: true, reason: null, adb: "ok", source: "emberdeck", devices: [], reverse: true } }));
    expect(next().textContent).toBe("Weiter");
    await click(next());
    expect(onboarding()?.step).toBe("devicelayout");
    // No viewport reported: a typical Android phone (not an iPhone) from the chosen kind.
    expect(document.querySelector<HTMLElement>(".preview-stub")?.dataset.width).not.toBe("390");
    await click(next());
    expect(onboarding()?.step).toBe("summary");
    const summary = document.querySelector(".summary-step")!.textContent ?? "";
    expect(summary).toContain("Gerätetyp");
    expect(summary).toContain("Android · USB-Kabel");
    expect(summary).toContain("Testgerät Android");
  });

  it("the chosen kind wins over the name in the keep-awake guide", async () => {
    setDeck("keepawake", { path: "custom", remoteDevice: "android" });
    await render(setup());
    const headings = [...document.querySelectorAll(".keepawake-step h3")].map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual(["Aktiv lassen (beim Laden)", "Zusätzlich: Gerät auf EmberDeck festhalten"]);
    expect(text()).not.toContain("Automatische Sperre: Nie");
  });

  it("the setup's memory of the kind ends with it", async () => {
    setDeck("device", { remoteDevice: "android", remoteVia: "usb" });
    await render(setup());
    await click(getByRole("button", "Später einrichten"));
    await settle();
    expect(onboarding()?.remoteDevice).toBeUndefined();
    expect(onboarding()?.remoteVia).toBeUndefined();
  });
});

describe("Es klappt nicht?", () => {
  it("opens the troubleshooting above the setup on a step that does not get on", async () => {
    setDeck("network", { remoteDevice: "iphone" });
    answers["remote.status"] = status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing" });
    await render(setup());
    await click(getByRole("button", "Es klappt nicht?"));
    await vi.waitFor(() => expect(queryByRole("dialog", "Fehlerhilfe")).not.toBeNull());
    const dialog = getByRole("dialog", "Fehlerhilfe");
    expect(dialog.dataset).toMatchObject({ device: "iphone", via: "wlan", backdrop: "setup-backdrop" });
    await click(getByRole("button", "Schließen", dialog));
    expect(queryByRole("dialog", "Fehlerhilfe")).toBeNull();
    // Once the PC is reachable the network step gets on: no button.
    await emit(status());
    expect(queryByRole("button", "Es klappt nicht?")).toBeNull();
  });

  it("is there while pairing and on the cable, not on the choices", async () => {
    setDeck("device", { remoteDevice: "android", remoteVia: "both" });
    await render(setup());
    expect(queryByRole("button", "Es klappt nicht?")).toBeNull();
    await click(next());
    expect(queryByRole("button", "Es klappt nicht?")).toBeNull();
    cleanup();
    setDeck("pair", { remoteDevice: "android", remoteVia: "both" });
    await render(setup());
    expect(getByRole("button", "Es klappt nicht?")).toBeTruthy();
    cleanup();
    setDeck("usb", { remoteDevice: "android", remoteVia: "usb" });
    await render(setup());
    await click(getByRole("button", "Es klappt nicht?"));
    await vi.waitFor(() => expect(queryByRole("dialog", "Fehlerhilfe")).not.toBeNull());
    expect(getByRole("dialog", "Fehlerhilfe").dataset).toMatchObject({ device: "android", via: "usb" });
  });
});
