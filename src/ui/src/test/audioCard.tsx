// Component tests of the audio cards on a phone or tablet (volume, mixer, audio devices): invented devices and apps, handles
// like the host's, in a card of any size on a page of any role. The test file mocks DeckContext itself (test/fakeDeck.ts).
import { act, type ReactNode } from "react";
import { vi } from "vitest";
import type { RemoteTierName } from "../commands";
import { newDeviceLayout } from "../deviceLayouts";
import { defaultProfile } from "../profile";
import { commandWay, refusedText } from "../remote/grants";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { normalizeSnapshot } from "../snapshotStore";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, WidgetKind } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import { queryByRole, render } from "./dom";
import { fakeDeck } from "./fakeDeck";
import { asRole } from "./roles";

type Audio = NonNullable<Snapshot["audio"]>;
export const OUT = "hOUTPUT000000000a", HEAD = "hHEADSET00000000c", SCREEN = "hMONITOR00000000d", MIC = "hMICROPHONE00000b";
const app = (id: string, name: string, volume: number, more: object = {}) => ({ id, name, title: name, deviceId: OUT, volume, mute: false, playing: true, heard: "now", ...more });
/** Three outputs and a microphone, four apps: a game, music, a call and a browser. */
export const testAudio = (): Audio => ({
  devices: [
    { id: OUT, name: "Lautsprecher (Testgerät)", flow: "Render", active: true, volume: 0.5, mute: false },
    { id: HEAD, name: "Kopfhörer (Demo Headset)", flow: "Render", active: false, volume: 0.3, mute: false },
    { id: SCREEN, name: "Monitor (Demo Display)", flow: "Render", active: false, volume: 0.7, mute: false },
    { id: MIC, name: "Mikrofon (Testgerät)", flow: "Capture", active: true, volume: 0.8, mute: false },
  ],
  levels: true,
  sessions: [app("hSESSIONSPIEL0001", "Testspiel", 1, { game: true }), app("hSESSIONMUSIK0002", "Spotify", 0.6), app("hSESSIONCHAT00003", "Discord", 0.9), app("hSESSIONWEB000004", "Firefox", 0.4)],
} as unknown as Audio);

/** What a device without "Bedienen" is told. */
export const controlHint = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → Bedienen freigeben.";
function onPage(tier: RemoteTierName, children: ReactNode) {
  const state = { role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
    scopes: ["system", "media"], secure: false, tier, name: "Testgerät", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
  const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
  return <RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={(method) => refusedText(state, commandWay(method, state))}>{children}</RefusalTextContext.Provider></RemoteLinkContext.Provider>;
}

export interface AudioCardOptions {
  role?: HostRole; form?: DeviceLayout["form"]; tier?: RemoteTierName; width?: number; height?: number; controlMode?: DeviceLayout["controlMode"]; audio?: Partial<Audio>;
  /** The card shows its title line. */
  titled?: boolean;
  /** Its width every time it is asked for, where that changes. */
  width1?: () => number;
}
export const onOpen = vi.fn();
/** The widget in a card with `width` × `height` px of room, on a page of `role` (a device with a layout of `form`). */
export async function showAudio(kind: WidgetKind, { role = "remote", form = "phone", tier = "control", width = 150, height = 150, controlMode, audio, titled, width1 }: AudioCardOptions = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot: normalizeSnapshot({ audio: { ...testAudio(), ...audio } } as unknown as Partial<Snapshot>) });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(width1 ?? (() => width));
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(titled ? 44 : 0);
  const content = <div className="app"><div className="grid-stack-item-content"><div className="widget-title-bar" /><div className="widget-body">
    <WidgetContent widget={{ id: `w-${kind}`, kind, x: 0, y: 0, w: 2, h: 2, config: {} }} onOpen={onOpen} /></div></div></div>;
  await render(role === "panel" ? content : onPage(tier, content));
}

export const cardStyle = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!.dataset.controlStyle;
const sent = (wanted: string) => fakeDeck.actions.run.mock.calls.filter(([method]) => method === wanted).map(([, args]) => args);
/** What went to the PC: volumes and mutes, and new default devices. */
export const sets = () => sent("audio.set"), defaults = () => sent("audio.default");
export const sheet = (name: string) => queryByRole("dialog", name);

/** What one command says for the only session of a program: its new volume, or a mute. */
export const appSet = (sessionId: string, change: number | { mute: boolean }) => ({ sessions: [{ deviceId: OUT, sessionId, ...(typeof change === "number" ? { volume: change } : {}) }], ...(typeof change === "number" ? {} : change) });

/** A finger on `el` (100 × 100 px, its corner at 0, 50) from one point over another to a third. */
export async function drag(el: HTMLElement, ...points: [number, number][]) {
  el.getBoundingClientRect = () => ({ left: 0, top: 50, width: 100, height: 100, right: 100, bottom: 150, x: 0, y: 50, toJSON: () => ({}) });
  const at = (type: string, [x, y]: [number, number]) => act(async () => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 4, isPrimary: true, pointerType: "touch", button: 0 }));
  });
  await at("pointerdown", points[0]);
  for (const point of points.slice(1)) await at("pointermove", point);
  await at("pointerup", points.at(-1)!);
}
/** A finger resting on `el` until its long press. */
export async function hold(el: HTMLElement) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await act(async () => { el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 50, clientY: 100, pointerId: 5, isPrimary: true, pointerType: "touch", button: 0 })); });
    await act(async () => { vi.advanceTimersByTime(600); });
  } finally { vi.useRealTimers(); }
}
