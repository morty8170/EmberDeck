// The automatic views on a phone or tablet: every card goes through the widget gate (OLED protection without the right
// "PC-Steuerung" a calm placeholder with the way to it,
// Discord read-only, the agents as status and counts, the calendar only with Home Assistant and Calendar), and no button
// on them sends a command a device may not use. The Discord view has the full mixer beside the call. The DeckContext hooks
// read a fake; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { demoSnapshot } from "../../showcase/demo-data";
import { setLanguage } from "../i18n";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { appSet, MIC, OUT, sets, sheet, testAudio } from "../test/audioCard";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render } from "../test/dom";
import type { RemoteTierName } from "../commands";
import { setTransport } from "../transport";
import type { HostRequest } from "../transportTypes";
import type { Mode, Snapshot } from "../types";
import { clearRefused, WidgetGateContext } from "../widgetContext";
import { DeviceModePage, deviceViewCards } from "./DeviceViews";
import type { LinkState, RemoteLink } from "./remoteLink";
import { remoteKinds } from "./remoteSupport";
import { RemoteGate } from "./RemoteWidgets";
import { scopeNames, type Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

const sent: HostRequest[] = [];
function link(scopes: readonly Scope[], tier?: RemoteTierName): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, tier, secure: false,
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const show = (mode: Mode, scopes: readonly Scope[] = scopeNames, gamingHardware?: "bars" | "numbers" | "graph", tier?: RemoteTierName) => render(
  <RemoteLinkContext.Provider value={link(scopes, tier)}><WidgetGateContext.Provider value={RemoteGate}><DeviceModePage mode={mode} gamingHardware={gamingHardware} /></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
/** Every command a live widget kind may send on a device (remoteSupport.ts). */
const allowed = new Set(remoteKinds().flatMap(([, entry]) => (entry.support === "live" ? entry.commands : [])));
// The showcase's invented state (music playing, audio devices and apps, sensors), cut down like a device's.
const snapshot = { ...emptySnapshot, ...demoSnapshot(false), codex: { status: "Bereit", sessions: [], sessionCount: 2, activeCount: 1, waitingCount: 0 },
  discord: { ready: true, voice: { id: "c1", name: "Testkanal", voice_states: [] } } } as unknown as Snapshot;

beforeEach(() => {
  sent.length = 0;
  fakeDeck.reset({ snapshot });
  clearRefused();
  setTransport({ kind: "socket", send: (m) => { sent.push(m); }, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe("automatic views on a device", () => {
  it("starts Gaming with the PC history graph and honors a per-layout override", async () => {
    // The hardware card; the network card beside it has cells of the same kind.
    const hardware = () => document.querySelector('.device-view [data-widget-kind="sensors"]')!;
    await show("gaming");
    expect(hardware().querySelectorAll(".graphs .sensor-row")).toHaveLength(3);
    expect(document.querySelectorAll('.device-view [data-widget-kind="network"] .sensor-row')).toHaveLength(3);
    cleanup();
    await show("gaming", scopeNames, "bars");
    expect(hardware().querySelectorAll(".sensor-list .meter")).toHaveLength(3);
    cleanup();
    await show("gaming", scopeNames, "numbers");
    expect(hardware().querySelector(".sensor-list .meter, .sensor-list.graphs")).toBeNull();
    expect(hardware().querySelectorAll(".sensor-list .sensor-row")).toHaveLength(3);
  });
  it("sends every card through the gate", async () => {
    await show("gaming");
    expect(document.querySelectorAll(".device-view-card")).toHaveLength(deviceViewCards.gaming.length);
    // OLED protection needs the right "PC-Steuerung" (lane L8a), which this device does not hold: the way to it.
    expect(document.querySelector('[data-widget-kind="oled"] .remote-placeholder')?.getAttribute("data-kind")).toBe("not-shared");
    cleanup();
    await show("discord");
    expect(document.querySelector('[data-widget-kind="discord"] .remote-discord')?.textContent).toContain("Testkanal");
    cleanup();
    await show("development");
    expect(document.querySelectorAll(".remote-agent")).toHaveLength(2);
    cleanup();
    // The calendar needs Home Assistant and Calendar.
    await show("standby", ["system", "media", "weather", "homeAssistant"]);
    expect(document.querySelector('[data-widget-kind="calendar"] .remote-placeholder')?.getAttribute("data-kind")).toBe("not-shared");
    expect(document.querySelector('[data-widget-kind="oled"] .remote-placeholder')).not.toBeNull();
  });

  it("offers no PC-only action and puts up no message on any view", async () => {
    let clicked = 0;
    for (const mode of ["gaming", "media", "development", "discord", "standby"] as const) {
      await show(mode);
      for (const button of [...document.querySelectorAll<HTMLButtonElement>(".device-view button")]) { clicked++; await act(async () => { button.click(); }); }
      cleanup();
    }
    // Not an empty check: the views have controls (media, volume, microphone …) and they were all pressed.
    expect(clicked).toBeGreaterThan(3);
    const used = [...fakeDeck.actions.run.mock.calls.map(([method]) => method as string), ...sent.map((m) => m.method)];
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((method) => method !== "init" && !allowed.has(method as never))).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

describe("the mixer of the Discord view on a device", () => {
  // User report: beside the call stood only the overall volume; Discord, the music and the game could not be set there.
  const audio = testAudio();
  const during = (sessions = audio.sessions) => fakeDeck.reset({ snapshot: { ...snapshot, audio: { ...audio, sessions } } as unknown as Snapshot });
  const mixer = () => document.querySelector<HTMLElement>('.device-view-discord [data-widget-kind="mixer"]')!;
  const sliders = (scope: ParentNode) => allByRole("slider", scope).map(nameOf);
  /** The room of the card, as measured in a browser (happy-dom lays nothing out). */
  const room = (width: number, height: number) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  };

  it.each([
    ["de", ["Ausgabe, Testgerät", "Testspiel Lautstärke", "Discord Lautstärke", "Firefox Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"], "Discord stummschalten"],
    ["en", ["Output, Testgerät", "Testspiel volume", "Discord volume", "Firefox volume", "Spotify volume", "Microphone volume"], "Mute Discord"],
  ] as const)("has the overall volume, every running app and the microphone, each with its own mute (%s)", async (language, names, mute) => {
    setLanguage(language);
    during();
    room(351, 287);
    await show("discord");
    expect(sliders(mixer())).toEqual(names);
    expect(allByRole("button", mixer()).filter((b) => b.hasAttribute("aria-pressed"))).toHaveLength(names.length);
    expect(queryByRole("button", mute, mixer())).not.toBeNull();
    // The call keeps its own card.
    expect(document.querySelectorAll(".device-view-discord .device-view-card")).toHaveLength(2);
    expect(document.querySelector('[data-widget-kind="discord"] .remote-discord')?.textContent).toContain("Testkanal");
  });

  it("sets and mutes one app alone, the overall volume and the microphone", async () => {
    during();
    await show("discord");
    await key(getByRole("slider", "Discord Lautstärke", mixer()), "ArrowRight");
    await click(getByRole("button", "Spotify stummschalten", mixer()));
    await key(getByRole("slider", "Ausgabe, Testgerät", mixer()), "ArrowDown");
    await click(getByRole("button", "Mikro stummschalten", mixer()));
    expect(sets()).toEqual([
      appSet("hSESSIONCHAT00003", 0.91),
      appSet("hSESSIONMUSIK0002", { mute: true }),
      { deviceId: OUT, volume: 0.49 },
      { deviceId: MIC, mute: true },
    ]);
  });

  it("opens every channel with one tap where a small screen has no room for all", async () => {
    const more = Array.from({ length: 8 }, (_, i) => ({ ...audio.sessions[0], id: `hSESSIONMEHR0000${i}`, name: `Demo-App ${i + 1}`, title: `Demo-App ${i + 1}`, game: false }));
    during([...audio.sessions, ...more]);
    // A small phone held sideways in a browser.
    room(302, 218);
    await show("discord");
    const shown = sliders(mixer()).length;
    expect(shown).toBeGreaterThan(6);
    expect(shown).toBeLessThan(14);
    await click(getByRole("button", `${14 - shown} weitere anzeigen`, mixer()));
    const open = sheet("Dein Audiomixer")!;
    expect(sliders(open)).toHaveLength(14);
    await click(getByRole("button", "Demo-App 8 stummschalten", open));
    expect(sets()).toEqual([appSet("hSESSIONMEHR00007", { mute: true })]);
  });

  it("shows the programs chosen on the device's own mixer card", async () => {
    const profile = defaultProfile();
    profile.layouts.standard[0].widgets = [{ ...newWidget("mixer", 0, 0), id: "own", config: { mixerHidden: ["Discord"] } }];
    fakeDeck.reset({ profile, snapshot: { ...snapshot, audio } as unknown as Snapshot });
    room(351, 287);
    await show("discord");
    expect(sliders(mixer())).toEqual(["Ausgabe, Testgerät", "Testspiel Lautstärke", "Firefox Lautstärke", "Spotify Lautstärke", "Mikrofon-Lautstärke"]);
  });

  it("only shows the levels with “Nur ansehen”: a touch says so and sends nothing", async () => {
    during();
    await show("discord", scopeNames, undefined, "view");
    const discord = getByRole("slider", "Discord Lautstärke", mixer());
    expect(discord.getAttribute("aria-valuenow")).toBe("90");
    expect(mixer().querySelectorAll(".mix-channel[data-readonly]")).toHaveLength(6);
    await key(discord, "ArrowDown");
    await click(getByRole("button", "Spotify stummschalten", mixer()));
    await click(getByRole("button", "Ausgabe stummschalten", mixer()));
    expect(sets()).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Für dieses Gerät nicht freigegeben.");
    expect(discord.getAttribute("aria-valuenow")).toBe("90");
  });

  it("follows its own data area: without “Media” a calm placeholder, the call stays", async () => {
    during();
    await show("discord", scopeNames.filter((scope) => scope !== "media"));
    expect(mixer().querySelector(".remote-placeholder")?.getAttribute("data-kind")).toBe("not-shared");
    expect(sliders(mixer())).toEqual([]);
    expect(document.querySelector('[data-widget-kind="discord"] .remote-discord')?.textContent).toContain("Testkanal");
  });
});
