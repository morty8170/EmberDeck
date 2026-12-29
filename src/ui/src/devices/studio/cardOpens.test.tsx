// How a card's settings open the very first time, while a part of them is still being loaded (happy-dom, no host): "Aussehen" opens by itself
// only for a kind that has nothing of its own to set, and what is there already waits for the part instead of being pushed away by it.
// A file of its own: a part that was loaded once is there at once for the rest of the file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const doors = vi.hoisted(() => { const open: Record<string, () => void> = {}; return { open, closed: (name: string) => new Promise<void>((resolve) => { open[name] = resolve; }) }; });
vi.mock("../../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
vi.mock("./Still", async (original) => ({ ...(await original<object>()), StillWidget: () => null }));
vi.mock("../../capture/CaptureCardSettings", async (original) => { await doors.closed("capture"); return original<object>(); });
vi.mock("../../dialogs/SensorOptions", async (original) => { await doors.closed("sensors"); return original<object>(); });
vi.mock("../../dialogs/HomeEntities", async (original) => { await doors.closed("homecontrols"); return original<object>(); });
vi.mock("../../phone/PhoneSettings", async (original) => { await doors.closed("phone"); return original<object>(); });

import { WidgetSettings } from "../../dialogs/WidgetSettings";
import { defaultProfile, newWidget, widgetCatalog } from "../../profile";
import { neverOnDevices } from "../../remote/remoteSupport";
import { cssRules } from "../../test/cssRules";
import { cleanup, render, settle } from "../../test/dom";
import { fakeDeck } from "../../test/fakeDeck";
import type { DeviceLayout, WidgetKind } from "../../types";
import { addWidget, newPage } from "../layout/model";
import { usualSide } from "../layout/types";
import { StudioContext } from "./contract";
import { ShelfColumn } from "./Shelf";
import { StudioRoomContext, useStudioRoom, type StudioRoom } from "./store";

const now = new Date().toISOString();
const status = { appAutoUpdate: true, usage: "both", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private", isolated: false, startHidden: false, pairing: null,
  devices: [{ id: "dev-phone-0001", name: "Testhandy", form: "phone", tier: "launch", scopes: [], haScripts: true, pcActions: true, layoutId: "own-phone", viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: now, lastSeen: now }],
  interfaces: [], interfaceId: null, addressChangedAt: null, usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false } };

let room: StudioRoom;
function Window() {
  room = useStudioRoom({});
  return <StudioRoomContext.Provider value={room}><StudioContext.Provider value={room.studio}><div className="app"><ShelfColumn /></div></StudioContext.Provider></StudioRoomContext.Provider>;
}
/** Beside a phone that has one card of this kind; the parts of its settings are not waited for. */
async function beside(kind: WidgetKind) {
  cleanup();
  const { set, id } = addWidget({ form: "phone", pages: [newPage(0, false)] }, 0, { kind, config: newWidget(kind).config }, usualSide("phone"))!;
  const profile = defaultProfile();
  profile.deviceLayouts = [{ id: "own-phone", name: "Testhandy", form: "phone", mode: "custom", hidden: [], pages: set.pages, seenPanelWidgets: [] } as unknown as DeviceLayout];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "remote.status" ? structuredClone(status) : undefined);
  await render(<Window />);
  await settle();
  await act(async () => { room.studio.configure(id); });
}
/** The same kind in the PC's dialog; it is there once its parts are. */
function onPc(kind: WidgetKind) {
  cleanup();
  const profile = defaultProfile(), widget = { ...newWidget(kind, 0, 0), id: "pc-card" };
  profile.layouts.standard = [{ id: "p1", name: "Start", widgets: [widget] }];
  fakeDeck.reset({ profile });
  return render(<WidgetSettings mode="standard" pageId="p1" widget={widget} onClose={() => undefined} />);
}
const own = () => document.querySelector(".card-config-own, .u-primary")!;
const looks = () => [...document.querySelectorAll<HTMLDetailsElement>(".u-config details")].find((e) => e.querySelector("summary strong")?.textContent === "Aussehen")!;
/** A part is on its way: the stylesheet then hides everything beside and below it. */
const waits = () => !!document.querySelector(".u-config .own-late");

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const late = ["sensors", "capture", "homecontrols", "phone"] as const;
describe("settings that open for the first time", () => {
  it.each(late)("wait for a part that is still being loaded: %s", async (kind) => {
    const there = neverOnDevices.has(kind) ? onPc(kind) : null;
    if (!there) await beside(kind);
    await vi.waitFor(() => { if (!doors.open[kind]) throw new Error("nothing asked for it"); });
    // Nothing of its own is there yet, and still the card does not count as one without: its place is kept, the rest is not seen.
    const before = [own().childNodes.length > 0, looks().open, waits()];
    doors.open[kind]();
    await there;
    await settle();
    expect(before).toEqual([true, false, true]);
    expect([looks().open, waits()]).toEqual([false, false]);
    expect(own().textContent!.length).toBeGreaterThan(5);
  });

  it("show nothing that the part would push away: the rest of the settings and the line below them", () => {
    const rules = ["../../dialogs/widgetLibrary.css", "shelf.css"].flatMap((file) => cssRules(readFileSync(join(__dirname, file), "utf8"))).filter((rule) => rule.selector.includes(".own-late"));
    expect(rules.map(({ selector, declarations }) => [selector, declarations.map(({ prop, value }) => `${prop}: ${value}`)])).toEqual([
      [".u-config:has(.own-late) > :last-child", ["visibility: hidden"]], [".card-config:has(.own-late) ~ .card-only-pc", ["visibility: hidden"]]]);
  });

  /** The kinds with nothing but what every card has. */
  const bare: readonly WidgetKind[] = ["game", "weather", "discord", "notifications", "audiodevices", "network", "calendar", "windows", "volume", "micmute", "dnd", "hdr"];
  it("have “Aussehen” open for these kinds alone, the first time as later", async () => {
    const found: Record<string, boolean[]> = {}, wanted: Record<string, boolean[]> = {};
    for (const kind of (Object.keys(widgetCatalog) as WidgetKind[]).filter((k) => !neverOnDevices.has(k))) {
      wanted[kind] = [bare.includes(kind), bare.includes(kind)];
      found[kind] = [];
      for (let time = 0; time < 2; time++) { await beside(kind); await settle(); found[kind].push(looks().open); }
    }
    expect(found).toEqual(wanted);
  });
});
