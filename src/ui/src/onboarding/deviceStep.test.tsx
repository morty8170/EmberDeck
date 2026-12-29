// The setup's step "Welches Gerät?" and the way each kind takes (happy-dom, no host): an Android device gets the app over
// the cable, then the home network check for the time without it (or "Ich nutze nur das Kabel"), never a QR code; iPhone and
// iPad over the Wi-Fi only. The radio group with one Tab stop and the arrow keys, the same devices and words as "Gerät
// koppeln", the focus on each new step's heading, the pairing one step at a time with a way back and a way past it, the
// device it pairs, setups an earlier version left half way, the chosen kind in the later steps and the summary, and "Es
// klappt nicht?" opening the troubleshooting above the setup (a stand-in here). The host's answers and its "remote" event
// are invented (documentation addresses, "Testgerät").
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { Monitor, Profile, SavedSetupStep } from "../types";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
const remote = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("../remote/remoteApi", () => ({
  onRemoteStatus: (listener: (status: unknown) => void) => { remote.listeners.add(listener); return () => { remote.listeners.delete(listener); }; },
}));
vi.mock("../preview/PreviewFrame", () => ({ PreviewFrame: (p: { size: { width: number } }) => <div className="preview-stub" data-width={p.size.width} /> }));
// The troubleshooting (Agent 3.2's dialog): a stand-in that shows what it was given.
vi.mock("../dialogs/RemoteTroubleshoot", () => ({
  RemoteTroubleshoot: (p: { onClose: () => void; device?: string; via?: string; symptom?: string; backdropClassName?: string; onShowUsb?: () => void }) =>
    <div role="dialog" aria-label="Fehlerhilfe" data-device={p.device ?? ""} data-via={p.via ?? ""} data-symptom={p.symptom ?? ""} data-backdrop={p.backdropClassName ?? ""}>
      {p.onShowUsb && <button onClick={() => { p.onClose(); p.onShowUsb!(); }}>Über das Kabel</button>}
      <button onClick={p.onClose}>Schließen</button></div>,
}));

import { KindStep } from "../devices/pair/KindStep";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, focus, getByRole, key, queryByRole, render, settle } from "../test/dom";
import { Setup } from "./Setup";
import { firstRunProfile } from "./state";
import { soon } from "../test/soon";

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
/** The app on an Android phone on the cable, as the host lists it. */
const appDevice = (over: Partial<RemoteDeviceInfo> = {}) => device({ name: "Testgerät Android", lastClient: "app 1.1.0 · WebView 130", ...over });
const cable = (over: Partial<RemoteStatus["usb"]> = {}): RemoteStatus["usb"] => ({ enabled: true, listening: true, reason: null, adb: "ok", source: "emberdeck", devices: [], reverse: true, ...over });
type Phone = RemoteStatus["usb"]["devices"][number];
/** A phone on the cable, with the app on it unless the test says otherwise. */
const phone = (over: Partial<Phone> = {}): Phone => ({ serial: "TESTSERIAL01", state: "device", model: "Testmodell", reversed: true, app: { state: "current", installed: 1, shipped: 1 }, ...over });
const pairing = () => ({ url: "http://192.0.2.5:47823/#p=AbCdEfGhIjKlMnOpQrStUv", code: "7KQ4-9MZ2-XW3D", expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() });
/** The home network is not ready: the firewall rule is missing. */
const blocked = (over: Partial<RemoteStatus> = {}) => status({ listening: false, address: null, reason: "noFirewallRule", firewall: "missing", ...over });

let answers: Record<string, unknown>;
function setDeck(step: SavedSetupStep, onboarding: Partial<NonNullable<Profile["settings"]["onboarding"]>> = {}) {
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
/** What the page asks for, at the lower right; what can wait stands before it. */
const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;
const later = () => document.querySelector<HTMLButtonElement>(".setup-later");
const onward = () => [...document.querySelectorAll(".setup-onward > button")].map((button) => button.textContent);
const back = () => document.querySelector<HTMLButtonElement>(".setup-back");
const title = () => document.querySelector(".setup-text h1")?.textContent;
const text = () => document.body.textContent ?? "";
/** Walks on without a device until the summary and lists the steps on the way. */
async function walk(): Promise<SavedSetupStep[]> {
  const seen: SavedSetupStep[] = [];
  for (let i = 0; i < 10; i++) {
    seen.push(onboarding()!.step!);
    if (onboarding()?.step === "summary") break;
    await click(later() ?? next());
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
    expect(radios.map((r) => r.querySelector("strong")?.textContent)).toEqual(["iPhone", "iPad", "Android-Handy", "Android-Tablet"]);
    // Nothing chosen yet: the first is the one Tab stop, and who does not know yet is not stuck.
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1]);
    expect(getByRole("note").textContent).toBe("Noch nicht sicher? Geh einfach weiter, EmberDeck fragt beim Koppeln noch einmal.");
    await click(radio("Welches Gerät?", /^iPhone/));
    expect(onboarding()?.remoteDevice).toBe("iphone");
    await focus(radio("Welches Gerät?", /^iPhone/));
    await key(document.activeElement!, "ArrowDown");
    expect(onboarding()?.remoteDevice).toBe("ipad");
    expect(radio("Welches Gerät?", /^iPad/)).toBe(document.activeElement);
    expect(radio("Welches Gerät?", /^iPad/).getAttribute("aria-checked")).toBe("true");
    expect(radio("Welches Gerät?", /^iPad/).tabIndex).toBe(0);
    // The note under the answers is about the one above it.
    expect(getByRole("note").textContent).toBe("Das Gerät muss im selben Heimnetz sein wie dieser PC.");
    await key(document.activeElement!, "End");
    expect(onboarding()?.remoteDevice).toBe("android-tablet");
    expect(getByRole("note").textContent).toBe("Leg das USB-Kabel bereit. Gerade keins da? Die App kannst du auch später einrichten.");
    await key(document.activeElement!, "Home");
    expect(onboarding()?.remoteDevice).toBe("iphone");
  });

  it("asks for the same devices, in the same words, as pairing one later does", async () => {
    const words = (scope: ParentNode, answer: string) => [...scope.querySelectorAll(answer)].map((e) => [e.querySelector("strong")?.textContent, e.querySelector("small")?.textContent]);
    setDeck("device");
    await render(setup());
    const here = words(getByRole("radiogroup", "Welches Gerät?"), '[role="radio"]');
    // Every answer has a picture; it says nothing to a screen reader.
    for (const answer of allByRole("radio")) expect(answer.querySelector("svg.setup-art")?.getAttribute("aria-hidden")).toBe("true");
    cleanup();
    await render(<KindStep last={null} onChoose={() => undefined} phone={null} onPlugged={() => undefined} unread={false} onRead={() => undefined} />);
    expect(here).toHaveLength(4);
    expect(here).toEqual(words(document, "button.pairing-kind"));
  });

  it("keeps an Android device chosen before the setup told phones and tablets apart", async () => {
    setDeck("device", { remoteDevice: "android" });
    await render(setup());
    expect(radio("Welches Gerät?", /^Android-Handy/).getAttribute("aria-checked")).toBe("true");
    expect(onboarding()?.remoteDevice).toBe("android");
  });

  it("iPhone and iPad: only the Wi-Fi", async () => {
    setDeck("device", { remoteDevice: "iphone" });
    await render(setup());
    // Usage, device, rights, network, pairing, device layout, summary: no cable.
    expect(document.querySelector(".setup-step-count")?.textContent).toBe("Schritt 2 von 7");
    await click(next());
    // "Was darf das Gerät?" (onboarding/rightsStep.test.tsx; the host's rights are not answered here and the step goes on).
    expect(onboarding()?.step).toBe("rights");
    await click(next());
    expect(onboarding()?.step).toBe("network");
    expect(getByRole("heading", "Netzwerk prüfen")).toBe(document.activeElement);
  });

  it("Android goes straight to the app over the cable: no question how to connect", async () => {
    for (const kind of ["android-phone", "android-tablet"] as const) {
      setDeck("device", { remoteDevice: kind });
      await render(setup());
      await click(next());
      expect(onboarding()?.step).toBe("rights");
      await click(next());
      expect(onboarding()?.step).toBe("usb");
      expect(getByRole("heading", "USB\u2011Debugging einschalten")).toBe(document.activeElement);
      expect(text()).toContain("Das Kabel brauchst du nur zum Einrichten und für App-Updates.");
      // Without a cable at hand nothing is stuck, and it says where to go on later.
      expect(onward()).toEqual(["App später einrichten", "Weiter"]);
      expect(text()).toContain("Später geht es auch: „Handy & Tablet“ → „Gerät koppeln“.");
      cleanup();
    }
  });
});

describe("the way of each choice", () => {
  it("Android: the app over the cable, then the home network; never a QR code or a browser", async () => {
    for (const [kind, name] of [["android-phone", "Android-Handy"], ["android-tablet", "Android-Tablet"], ["android", "Android-Gerät"]] as const) {
      setDeck("device", { remoteDevice: kind });
      await render(setup());
      expect(await walk()).toEqual(["device", "rights", "usb", "network", "devicelayout", "summary"]);
      expect(calls("remote.pair.start")).toEqual([]);
      expect(calls("remote.app.open")).toEqual([]);
      expect(text()).toContain(`${name} · USB-Kabel und WLAN`);
      cleanup();
    }
  });

  it("goes on with the app where an earlier version left the setup, and from there on normally", async () => {
    for (const [step, remoteVia] of [["connect", undefined], ["network", "wlan"], ["pair", "both"], ["network", undefined]] as const) {
      setDeck(step, { remoteDevice: "android", remoteVia });
      await render(setup());
      expect(getByRole("heading", "USB\u2011Debugging einschalten"), `${step} ${remoteVia}`).toBeTruthy();
      expect(onboarding()?.step).toBe("usb");
      // Forward is the network check of today: the mapping happens once, when the setup opens.
      await click(later()!);
      expect(onboarding()?.step).toBe("network");
      expect(getByRole("heading", "Danach ohne Kabel")).toBeTruthy();
      cleanup();
    }
    // iPhone and iPad go on where they were.
    setDeck("pair", { remoteDevice: "iphone" });
    await render(setup());
    expect(getByRole("heading", "Code scannen")).toBeTruthy();
  });

  it("a phone set up before the setup was interrupted is not asked for again", async () => {
    setDeck("network", { remoteDevice: "android" });
    // Its app would be installed anew if the page behind took the phone on the cable.
    answers["remote.status"] = status({ devices: [appDevice({ connected: false })], usb: cable({ devices: [phone({ app: { state: "missing", installed: null, shipped: 1 } })] }) });
    await render(setup());
    expect(getByRole("heading", "Schon gekoppelt")).toBe(document.activeElement);
    expect(text()).toContain("„Testgerät Android“ ist schon mit diesem PC gekoppelt.");
    expect(onward()).toEqual(["Weiteres Gerät koppeln", "Weiter"]);
    expect(calls("remote.app.install")).toEqual([]);
    await click(next());
    expect(text()).toContain("„Testgerät Android“ ist bereit. Du kannst das Kabel abziehen.");
    // Another one goes its own way: the one on the cable has USB debugging on, only the app is missing there. The heading is
    // where the reader goes on.
    await click(back()!);
    expect(calls("remote.app.install")).toEqual([]);
    await click(later()!);
    expect(getByRole("heading", "App installieren")).toBe(document.activeElement);
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
  });

  it("the home network after the app: what is missing with its fix, and the way out for the cable alone", async () => {
    setDeck("network", { remoteDevice: "iphone" });
    answers["remote.status"] = blocked({ usb: cable() });
    await render(setup());
    // An iPhone has no cable way: neither the words nor the way out.
    expect(text()).not.toContain("USB");
    expect(onward()).toEqual(["Trotzdem weiter"]);
    cleanup();

    setDeck("usb", { remoteDevice: "android-phone" });
    answers["remote.status"] = blocked({ usb: cable() });
    await render(setup());
    await click(later()!);
    expect(onboarding()?.step).toBe("network");
    expect(text()).toContain("Android per USB-Kabel funktioniert auch ohne sie.");
    // Both ways out stand in the row at the bottom, equally wide and both quiet: what the page asks for is the fix above.
    expect(onward()).toEqual(["Ich nutze nur das Kabel", "Trotzdem weiter"]);
    expect([...document.querySelectorAll(".setup-onward.even-row > button.primary-button")]).toEqual([]);
    expect(getByRole("button", "Freigeben").className).toContain("primary-button");
    await click(getByRole("button", "Ich nutze nur das Kabel"));
    expect(onboarding()).toMatchObject({ step: "devicelayout", remoteVia: "usb" });
    await click(next());
    expect(text()).toContain("Android-Handy · USB-Kabel");
    expect(text()).not.toContain("USB-Kabel und WLAN");
  });

  it("says when the app still needs the cable for the Wi-Fi address, and when it can go", async () => {
    setDeck("usb", { remoteDevice: "android-phone" });
    answers["remote.status"] = blocked({ usb: cable() });
    answers["remote.firewall"] = status({ devices: [appDevice({ connected: false, appAddressOld: true })], usb: cable() });
    await render(setup());
    await emit(blocked({ devices: [appDevice()], usb: cable() }));
    await click(next());
    // Allowed after the phone was unplugged: it does not have the address yet.
    await click(getByRole("button", "Freigeben"));
    expect(text()).toContain("„Testgerät Android“ kennt die WLAN-Adresse noch nicht: Steck das Gerät noch einmal an und öffne die App.");
    // Plugged in, the host gives it by itself.
    await emit(status({ devices: [appDevice()], usb: cable() }));
    expect(text()).toContain("„Testgerät Android“ ist bereit. Du kannst das Kabel abziehen.");
    expect(onward()).toEqual(["Weiter"]);
  });

  it("a cable choice made before counts no more for an iPhone", async () => {
    setDeck("device", { remoteDevice: "ipad", remoteVia: "usb" });
    await render(setup());
    expect(await walk()).toEqual(["device", "rights", "network", "pair", "devicelayout", "summary"]);
  });

  it("Android setup respects default-on USB without downloading tools or toggling the switch", async () => {
    setDeck("usb", { remoteDevice: "android-phone" });
    answers["remote.status"] = status({ usb: cable({ adb: "missing", source: null, reverse: false }) });
    await render(setup());
    await click(next());
    // The PC needs Google's tool: said with its size and its terms, loaded only on the person's word.
    expect(title()).toBe("PC vorbereiten");
    expect(text()).toContain("Einmal braucht dein PC dafür ein kleines Werkzeug von Google (ca. 8\u00a0MB).");
    expect(getByRole("button", "Lizenzbedingungen von Google")).toBeTruthy();
    expect(onward()).toEqual(["App später einrichten", "Jetzt laden"]);
    expect(calls("remote.usb")).toEqual([]);
    expect(calls("remote.adb.download")).toEqual([]);
    await click(next());
    expect(calls("remote.adb.download")).toEqual([undefined]);
  });

  it("cable: step by step to the paired phone, then its layout; the summary names kind, way and device", async () => {
    setDeck("rights", { remoteDevice: "android-phone" });
    answers["remote.usb"] = status({ usb: cable({ adb: "missing", source: null, reverse: false }) });
    await render(setup());
    await click(next());
    expect(onboarding()?.step).toBe("usb");
    await click(next());
    // USB is off: allowing it is the person's consent, and what comes with it is said before.
    expect(title()).toBe("PC vorbereiten");
    expect(text()).toContain("Fehlt das Werkzeug dafür, lädt EmberDeck es gleich mit (ca. 8\u00a0MB, von Google).");
    expect(onward()).toEqual(["App später einrichten", "Erlauben"]);
    expect(calls("remote.usb")).toEqual([]);
    await click(next());
    expect(calls("remote.usb")).toEqual([{ enabled: true }]);
    expect(next().textContent).toBe("Jetzt laden");
    expect(calls("remote.adb.download")).toEqual([]);
    // The phone pairs over the cable: it is the device of this run.
    answers["remote.status"] = status({ devices: [appDevice()], usb: cable() });
    await emit(answers["remote.status"] as RemoteStatus);
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("„Testgerät Android“ ist gekoppelt.");
    expect(text()).toContain("Du kannst das Kabel abziehen und USB\u2011Debugging ausschalten.");
    expect(onward()).toEqual(["Weiteres Gerät koppeln", "Weiter"]);
    expect(onboarding()?.pairedDevice).toBe("dev-1");
    await click(next());
    expect(onboarding()?.step).toBe("network");
    await click(next());
    expect(onboarding()?.step).toBe("devicelayout");
    // No viewport reported: a typical Android phone (not an iPhone) from the chosen kind.
    expect(document.querySelector<HTMLElement>(".preview-stub")?.dataset.width).not.toBe("390");
    // The enlarge button is a toggle: one name, and only aria-pressed says whether it is on.
    const enlarge = getByRole("button", "Vorschau vergrößern");
    expect([enlarge.getAttribute("aria-pressed"), enlarge.title]).toEqual(["false", "Vorschau vergrößern"]);
    await click(enlarge);
    expect(getByRole("button", "Vorschau vergrößern")).toBe(enlarge);
    expect([enlarge.getAttribute("aria-pressed"), enlarge.title]).toEqual(["true", "Vorschau vergrößern"]);
    await click(next());
    expect(onboarding()?.step).toBe("summary");
    const summary = document.querySelector(".summary-step")!.textContent ?? "";
    expect(summary).toContain("Gerätetyp");
    expect(summary).toContain("Android-Handy · USB-Kabel und WLAN");
    expect(summary).toContain("Testgerät Android");
  });

  it("goes on by itself as the phone comes, and shows only what is due", async () => {
    setDeck("usb", { remoteDevice: "android-phone" });
    answers["remote.status"] = status({ usb: cable() });
    answers["remote.app.open"] = { ok: true };
    await render(setup());
    expect(title()).toBe("USB\u2011Debugging einschalten");
    // One help, the setup's own, beside the text and not in the row at the bottom.
    expect([...document.querySelectorAll("button")].filter((b) => b.textContent?.startsWith("Es klappt nicht?"))).toHaveLength(1);
    expect(document.querySelector(".setup-help .trouble-open")).not.toBeNull();
    // Plugged in: the phone asks whether this PC may use it.
    await emit(status({ usb: cable({ devices: [phone({ state: "unauthorized", app: null })] }) }));
    expect(title()).toBe("Am Handy erlauben");
    // Nothing to press meanwhile: the button rests, keeps its place and says what it waits for; going on without stays possible.
    expect(onward()).toEqual(["App später einrichten", "Weiter"]);
    expect(next().getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(next().getAttribute("aria-describedby")!)?.textContent).toBe("Dein Handy fragt gerade nach USB\u2011Debugging. Tippe dort auf „Zulassen“.");
    await click(next());
    expect(title()).toBe("Am Handy erlauben");
    // Allowed, and the app is there: it is opened by the person, never by itself.
    await emit(status({ usb: cable({ devices: [phone()] }) }));
    expect(title()).toBe("App öffnen");
    expect(onward()).toEqual(["App später einrichten", "Öffnen und koppeln"]);
    expect(text()).not.toContain("Das Kabel brauchst du nur");
    expect(calls("remote.app.open")).toEqual([]);
    answers["remote.status"] = status({ pairingState: "asking", usb: cable({ devices: [phone()], opened: { serial: "TESTSERIAL01", ok: true, state: "confirmed" } }) });
    await click(next());
    expect(calls("remote.app.open")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(title()).toBe("Zahlen vergleichen");
    // Without a device yet the setup can still go on, and one step back is the cable, not another page of the setup.
    await click(back()!);
    expect(title()).toBe("Kabel anstecken");
    expect(onboarding()?.step).toBe("usb");
  });

  it("who has not said which device it is, says it at the pairing: an Android phone on the cable gets the app once", async () => {
    setDeck("pair");
    answers["remote.status"] = status({ usb: cable({ devices: [phone({ app: { state: "missing", installed: null, shipped: 1 } })] }) });
    answers["remote.app.install"] = { ok: true };
    await render(setup());
    expect(title()).toBe("Gerät koppeln");
    expect(document.querySelector(".setup-text p")?.textContent).toBe("Welches Gerät möchtest du nutzen?");
    // The answer is in the tiles; at the bottom is only the way past it.
    expect(onward()).toEqual(["Später koppeln"]);
    expect(queryByRole("button", "Es klappt nicht?")).toBeNull();
    await click(getByRole("button", /^Android-Handy/));
    // The setup knows it from here on: an Android device's own step.
    expect(onboarding()).toMatchObject({ step: "usb", remoteDevice: "android-phone" });
    expect(calls("remote.app.install")).toEqual([{ serial: "TESTSERIAL01" }]);
    expect(calls("remote.pair.start")).toEqual([]);
    expect(await walk()).toEqual(["usb", "network", "devicelayout", "summary"]);
    expect(text()).toContain("Android-Handy · USB-Kabel und WLAN");
  });

  it("another device after all: back to the question ends the open window, and the setup follows", async () => {
    setDeck("pair");
    answers["remote.pair.cancel"] = status();
    await render(setup());
    await click(getByRole("button", /^iPhone/));
    expect(onboarding()).toMatchObject({ step: "pair", remoteDevice: "iphone" });
    expect(title()).toBe("Code scannen");
    expect(calls("remote.pair.start")).toHaveLength(1);
    expect(text()).not.toContain("Android");
    await click(back()!);
    expect(title()).toBe("Gerät koppeln");
    await soon(() => expect(calls("remote.pair.cancel")).toHaveLength(1));
    await click(getByRole("button", /^Android-Tablet/));
    expect(onboarding()).toMatchObject({ step: "usb", remoteDevice: "android-tablet" });
    expect(title()).toBe("USB\u2011Debugging einschalten");
    expect(calls("remote.pair.start")).toHaveLength(1);
  });

  /** As the PC lists them: a page in the browser names its platform, never an app. */
  const iphone = device({ id: "dev-iphone", name: "Testgerät iPhone", secure: false, viewport: { w: 393, h: 852, dpr: 3, platform: "ios" } });
  const ipad = device({ id: "dev-ipad", name: "Testgerät iPad", form: "tablet", secure: false, viewport: { w: 820, h: 1180, dpr: 2, platform: "ios" } });

  it("an iPhone is paired, then the answer is an Android phone: that one gets its own way, and no cable is named before", async () => {
    setDeck("pair", { remoteDevice: "iphone", pairedDevice: "dev-iphone" });
    answers["remote.status"] = status({ devices: [iphone], usb: cable() });
    await render(setup());
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("„Testgerät iPhone“ ist gekoppelt.");
    expect(text()).not.toContain("Kabel");
    // Back to the question, another answer, and on.
    for (let i = 0; i < 6 && onboarding()?.step !== "device"; i++) await click(back()!);
    await click(radio("Welches Gerät?", /^Android-Handy/));
    for (let i = 0; i < 6 && onboarding()?.step !== "usb"; i++) await click(next());
    expect(title()).toBe("USB\u2011Debugging einschalten");
    expect(text()).not.toContain("Testgerät iPhone");
    expect(text()).not.toContain("Kabel abziehen");
    // The iPhone stays the device of this run until the phone is paired, then it is the phone.
    expect(onboarding()?.pairedDevice).toBe("dev-iphone");
    answers["remote.status"] = status({ devices: [iphone, appDevice()], usb: cable({ devices: [phone()] }) });
    await emit(answers["remote.status"] as RemoteStatus);
    expect(title()).toBe("Verbunden");
    expect(text()).toContain("„Testgerät Android“ ist gekoppelt.");
    expect(text()).toContain("Du kannst das Kabel abziehen und USB\u2011Debugging ausschalten.");
    expect(onboarding()?.pairedDevice).toBe("dev-1");
    // Gone on and back: this phone is paired, nothing starts again.
    await click(next());
    await click(back()!);
    expect(text()).toContain("„Testgerät Android“ ist gekoppelt.");
  });

  it("another device right after the pairing: it is asked for, and going back leads to the one that is paired", async () => {
    setDeck("pair", { remoteDevice: "iphone" });
    await render(setup());
    answers["remote.pair.start"] = status({ devices: [iphone], pairing: pairing() });
    await emit(status({ devices: [iphone] }));
    expect(title()).toBe("Verbunden");
    expect(onward()).toEqual(["Weiteres Gerät koppeln", "Weiter"]);
    expect(calls("remote.pair.start")).toHaveLength(1);
    await click(later()!);
    // It may be any device: the question, read from its heading on. No window opens before the answer.
    expect(getByRole("heading", "Gerät koppeln")).toBe(document.activeElement);
    expect(onward()).toEqual(["Später koppeln"]);
    expect(calls("remote.pair.start")).toHaveLength(1);
    await click(back()!);
    expect(getByRole("heading", "Verbunden")).toBe(document.activeElement);
    expect(text()).toContain("„Testgerät iPhone“ ist gekoppelt.");
    expect(onboarding()?.step).toBe("pair");
    await click(later()!);
    await click(getByRole("button", /^iPad/));
    expect(title()).toBe("Code scannen");
    expect(calls("remote.pair.start")).toHaveLength(2);
    expect(onboarding()).toMatchObject({ step: "pair", remoteDevice: "ipad", pairedDevice: "dev-iphone" });
    answers["remote.status"] = status({ devices: [iphone, ipad] });
    await emit(answers["remote.status"] as RemoteStatus);
    expect(text()).toContain("„Testgerät iPad“ ist gekoppelt.");
    expect(onboarding()?.pairedDevice).toBe("dev-ipad");
    // Its own page is done: back is the page before, on is the next one.
    await click(back()!);
    expect(onboarding()?.step).toBe("network");
    await click(next());
    expect(text()).toContain("„Testgerät iPad“ ist gekoppelt.");
    await click(next());
    expect(onboarding()?.step).toBe("devicelayout");
  });

  it("another device of the other kind after the pairing: the setup follows, and the paired one is not taken twice", async () => {
    setDeck("usb", { remoteDevice: "android-phone" });
    answers["remote.status"] = status({ usb: cable() });
    await render(setup());
    const now = { devices: [appDevice()], usb: cable({ devices: [phone()] }) };
    answers["remote.pair.start"] = status({ ...now, pairing: pairing() });
    answers["remote.pair.cancel"] = status(now);
    await emit(status(now));
    expect(title()).toBe("Verbunden");
    await click(later()!);
    await click(getByRole("button", /^iPhone/));
    expect(onboarding()).toMatchObject({ step: "pair", remoteDevice: "iphone", pairedDevice: "dev-1" });
    expect(title()).toBe("Code scannen");
    await click(back()!);
    // The phone still on the cable is the one paired just now: another one has to be plugged in for that.
    await click(getByRole("button", /^Android-Tablet/));
    expect(onboarding()).toMatchObject({ step: "usb", remoteDevice: "android-tablet" });
    expect(title()).toBe("Schon gekoppelt");
    expect([calls("remote.app.install"), calls("remote.app.open")]).toEqual([[], []]);
  });

  it("goes back through the way, then out of it to the page before", async () => {
    setDeck("pair", { remoteDevice: "ipad" });
    await render(setup());
    await click(next());
    expect(title()).toBe("Zum Home-Bildschirm");
    await click(back()!);
    expect(title()).toBe("Code scannen");
    expect(onboarding()?.step).toBe("pair");
    await click(back()!);
    expect(onboarding()?.step).toBe("network");
    cleanup();
    setDeck("usb", { remoteDevice: "android-tablet" });
    await render(setup());
    await click(back()!);
    expect(onboarding()?.step).toBe("rights");
  });

  it("the chosen kind wins over the name in the keep-awake guide", async () => {
    for (const kind of ["android", "android-tablet"] as const) {
      setDeck("keepawake", { path: "custom", remoteDevice: kind });
      await render(setup());
      const headings = [...document.querySelectorAll(".keepawake-step h3")].map((h) => h.textContent);
      // The app keeps the screen on: nothing to set, and no web page that could not.
      expect(headings.slice(0, 2)).toEqual(["Die App hält den Bildschirm an", "Zusätzlich: Gerät auf EmberDeck festhalten"]);
      expect(text()).toContain("Die EmberDeck-App hält den Bildschirm selbst an.");
      expect(text()).not.toContain("Automatische Sperre: Nie");
      expect(text()).not.toContain("darf eine Webseite den Bildschirm nicht selbst wach halten");
      cleanup();
    }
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
    answers["remote.status"] = blocked();
    await render(setup());
    await click(getByRole("button", "Es klappt nicht?"));
    await soon(() => expect(queryByRole("dialog", "Fehlerhilfe")).not.toBeNull());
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
    for (const [step, kind, about] of [["pair", "iphone", { device: "iphone", via: "wlan" }], ["pair", "ipad", { device: "ipad", via: "wlan" }],
      ["usb", "android-phone", { device: "android", via: "usb" }], ["usb", "android-tablet", { device: "android", via: "usb" }]] as const) {
      setDeck(step, { remoteDevice: kind });
      await render(setup());
      await click(getByRole("button", "Es klappt nicht?"));
      await soon(() => expect(queryByRole("dialog", "Fehlerhilfe")).not.toBeNull());
      expect(getByRole("dialog", "Fehlerhilfe").dataset, kind).toMatchObject({ ...about, backdrop: "setup-backdrop" });
      cleanup();
    }
  });

  it("its way over the cable is the app's step of the setup", async () => {
    setDeck("network");
    answers["remote.status"] = blocked();
    await render(setup());
    await click(getByRole("button", "Es klappt nicht?"));
    await soon(() => expect(queryByRole("dialog", "Fehlerhilfe")).not.toBeNull());
    await click(getByRole("button", "Über das Kabel"));
    expect(onboarding()).toMatchObject({ step: "usb", remoteDevice: "android" });
    expect(title()).toBe("USB\u2011Debugging einschalten");
    expect(queryByRole("dialog", "Fehlerhilfe")).toBeNull();
  });
});
