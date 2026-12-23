// The automatic views on a phone or tablet: every card goes through the widget gate (OLED protection without the right
// "PC-Steuerung" a calm placeholder with the way to it,
// Discord read-only, the agents as status and counts, the calendar only with Home Assistant and Calendar), and no button
// on them sends a command a device may not use. The DeckContext hooks read a fake; invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { demoSnapshot } from "../../showcase/demo-data";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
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
function link(scopes: readonly Scope[]): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false,
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const show = (mode: Mode, scopes: readonly Scope[] = scopeNames, gamingHardware?: "bars" | "numbers" | "graph") => render(
  <RemoteLinkContext.Provider value={link(scopes)}><WidgetGateContext.Provider value={RemoteGate}><DeviceModePage mode={mode} gamingHardware={gamingHardware} /></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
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
afterEach(() => cleanup());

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
