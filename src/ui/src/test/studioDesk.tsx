// "Handy & Tablet" in component tests: its state (devices/studio/store.ts) on the real profile (deskHost.ts), with the part of
// the window a test is about. `room`, `deck`, `profile` and `messages` always are those of the last render. Devices, names
// and pages are invented.
import { act, useState, type ReactNode } from "react";
import { expect } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import { DeckProvider, useDeckActions, useDeckStatus, useProfile, useToastState, type DeckActions } from "../DeckContext";
import { StudioContext } from "../devices/studio/contract";
import { StudioRoomContext, useStudioRoom, type StudioProps, type StudioRoom } from "../devices/studio/store";
import type { PageSet } from "../devices/layout/types";
import { defaultProfile, newWidget, profileSchema } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import type { ToastItem } from "../toastQueue";
import type { DeviceLayout, Page, Profile, Widget } from "../types";
import { host, send } from "./deskHost";
import { render, settle } from "./dom";

/* ---------- what there is ---------- */
export const phone = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: ["system"], haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
export const second = (over: Partial<RemoteDeviceInfo> = {}) => phone({ id: "dev-phone-0002", name: "Zweites Handy", ...over });
export const tablet = (over: Partial<RemoteDeviceInfo> = {}) => phone({ id: "dev-tablet-0001", name: "Küchentablet", form: "tablet", viewport: { w: 820, h: 1180, dpr: 2 }, ...over });
export const statusOf = (devices: RemoteDeviceInfo[], over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
});
export const widget = (id: string, kind: Widget["kind"], x: number, y: number, w = 6, h = 3, portrait?: Widget["portrait"]): Widget =>
  ({ ...newWidget(kind, x, y), id, w, h, ...(portrait ? { portrait } : {}) });
export const ownPages = (): Page[] => [
  { id: "own-1", name: "Eigene", widgets: [widget("own-clock", "clock", 0, 0, 6, 3, { x: 0, y: 0, w: 6, h: 4 }), widget("own-timer", "timer", 6, 0, 6, 3, { x: 0, y: 4, w: 6, h: 4 })] },
  { id: "own-2", name: "Zwei", widgets: [widget("own-notes", "notes", 0, 0)] }];
export const own = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-own", name: "Eigene", form: "phone", mode: "custom", hidden: [], pages: ownPages(), seenPanelWidgets: ["w-clock", "w-weather"], ...over });
/** A PC whose Start page has the clock and the weather. */
export function pc(layouts: DeviceLayout[] = [], change?: (profile: Profile) => void): Profile {
  const profile = defaultProfile();
  Object.assign(profile.settings, { language: "de", schema: profileSchema });
  profile.layouts.standard = [{ id: "page-start", name: "Start", widgets: [widget("w-clock", "clock", 0, 0), widget("w-weather", "weather", 6, 0)] }];
  profile.deviceLayouts = layouts;
  change?.(profile);
  return profile;
}

/* ---------- the window ---------- */
export let room: StudioRoom, deck: DeckActions, profile: Profile, messages: readonly ToastItem[], give: (props: StudioProps) => void;
function Window({ show, ...first }: StudioProps & { show?: ReactNode }) {
  const [props, setProps] = useState<StudioProps>(first);
  give = setProps;
  room = useStudioRoom(props);
  return <StudioRoomContext.Provider value={room}><StudioContext.Provider value={room.studio}>{show}</StudioContext.Provider></StudioRoomContext.Provider>;
}
/** As in the app: the window comes once the PC's profile is there. */
function Desk(props: StudioProps & { show?: ReactNode }) {
  deck = useDeckActions();
  profile = useProfile();
  messages = useToastState().toasts;
  return useDeckStatus().ready ? <Window {...props} /> : null;
}
/** Something the person (or the PC) does, and what follows from it. */
export const now = async (what: () => unknown) => { await act(async () => { what(); }); await settle(); };
/** The window at a PC with these devices. `show`: the part of it the test looks at; `unread`: the PC cannot say which there are. */
export async function open(devices: RemoteDeviceInfo[], { from = pc(), over = {}, unread = false, ...props }: StudioProps & { show?: ReactNode; from?: Profile; over?: Partial<RemoteStatus>; unread?: boolean } = {}) {
  host.profile = from;
  host.snapshot = emptySnapshot;
  host.status = unread ? true : statusOf(devices, over);
  await render(<DeckProvider><Desk {...props} /></DeckProvider>);
  await settle();
}
/** The PC says something new about its devices. */
export const tell = (devices: RemoteDeviceInfo[], over: Partial<RemoteStatus> = {}) => now(() => { host.status = { ...host.status as RemoteStatus, devices, ...over }; send("remote", host.status); });
export const choose = (device: RemoteDeviceInfo) => now(() => room.choose({ kind: "device", id: device.id }));
/** The PC answers what it kept waiting (`host.mode` "later"). */
export const answer = (mode: "take" | "refuse" = "take") => now(() => { host.mode = mode; for (const go of host.later.splice(0)) go(); });
export const asked = (method: string) => host.calls.filter((call) => call.method === method).map((call) => call.args);
export const texts = () => messages.map((message) => message.text);
/** The button of the message shown. */
export const press = () => now(() => messages.at(-1)!.action!.run());

export const layoutOf = (id = "dl-own") => profile.deviceLayouts!.find((layout) => layout.id === id)!;
export const kinds = (pages: readonly Page[] = room.studio.set.pages) => pages.map((page) => page.widgets.map((w) => w.kind));
export const writes = (next: PageSet | null) => now(() => expect(room.apply(next)).toBe(true));
