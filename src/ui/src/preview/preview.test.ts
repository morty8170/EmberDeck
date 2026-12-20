// The live preview in the device center: the real phone page (remote.html#preview) in a frame of the panel, fed by the
// panel window. Parent (previewHost) and child (previewTransport) only accept each other's messages, the child gets
// read commands only (as a device that may only look), and the preview never writes the panel's local storage, which it
// shares as a page of the same origin. Windows are fakes; fixtures are invented.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../bridge", () => ({ call: vi.fn(async () => { throw new Error("no host in tests"); }) }));
vi.mock("../DeckContext", () => ({ useDeckActions: () => ({}), useProfile: () => ({}) }));

import { createPreviewHost, defaultPreviewScopes, PREVIEW_ORIGIN, previewProfile, previewReads, previewSnapshot, type PreviewConfig } from "./previewHost";
import { createPreviewTransport } from "../remote/previewTransport";
import { deviceSizes, fitScale, fromDevice, oriented } from "./deviceSizes";
import { createSnapshotStore, emptySnapshot } from "../snapshotStore";
import { defaultProfile } from "../profile";
import type { DeviceLayout, Snapshot } from "../types";

type Listener = (event: { data: unknown; origin: string; source: unknown }) => void;
/** A window with its message listeners and what was posted to it. */
function fakeWindow(origin = PREVIEW_ORIGIN) {
  const listeners = new Set<Listener>();
  const win = {
    posted: [] as { data: unknown; origin: string }[],
    location: { origin },
    parent: undefined as unknown,
    addEventListener: (type: string, fn: Listener) => { if (type === "message") listeners.add(fn); },
    removeEventListener: (type: string, fn: Listener) => { if (type === "message") listeners.delete(fn); },
    postMessage(data: unknown, targetOrigin: string) { win.posted.push({ data, origin: targetOrigin }); },
    deliver(data: unknown, from: unknown, fromOrigin = PREVIEW_ORIGIN) { for (const fn of [...listeners]) fn({ data, origin: fromOrigin, source: from }); },
    listeners,
  };
  win.parent = win;
  return win;
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const phone: DeviceLayout = { id: "dl-phone", name: "Handy", form: "phone", mode: "auto", hidden: [] };
const tablet: DeviceLayout = { id: "dl-tablet", name: "Tablet", form: "tablet", mode: "auto", hidden: [] };
const snapshot = (): Snapshot => ({
  ...emptySnapshot,
  time: "09:00",
  sensors: [{ id: "cpu/load", name: "CPU", group: "CPU", kind: "Load", unit: "%", value: 12 }],
  monitors: [{ id: "m1" } as unknown as Snapshot["monitors"][number]],
  oledActive: true,
  dashboardDeviceName: "Testmonitor",
  activity: { foreground: "example", idleSeconds: 3, processes: [] },
  media: { title: "Testlied" } as unknown as Snapshot["media"],
  haStatus: "Verbunden",
  security: {} as Snapshot["security"],
  update: {} as Snapshot["update"],
  haCheck: ["x"],
});

function setUp(options: { scopes?: PreviewConfig["scopes"]; rights?: PreviewConfig["rights"]; call?: (method: string, args: unknown) => Promise<unknown> } = {}) {
  const panel = fakeWindow();
  const frame = fakeWindow();
  frame.parent = panel;
  const store = createSnapshotStore(snapshot());
  const call = vi.fn(options.call ?? (async () => "ok"));
  const spectrum = new Set<(bands: number[]) => void>();
  const profile = defaultProfile();
  profile.deviceLayouts = [phone, tablet];
  const config: PreviewConfig = { profile, layoutId: "dl-phone", scopes: options.scopes ?? defaultPreviewScopes, version: "0.28.0", app: null,
    ...(options.rights ? { rights: options.rights } : {}) };
  const host = createPreviewHost({
    target: () => frame as unknown as Window,
    events: panel as unknown as Window,
    store,
    call,
    onSpectrum: (fn) => { spectrum.add(fn); return () => spectrum.delete(fn); },
  }, config);
  /** A request from the frame, as the panel window receives it. */
  const ask = async (method: string, args: unknown = {}, id = "r-" + method) => { panel.deliver({ id, method, args }, frame); await flush(); };
  const replies = () => frame.posted.map((p) => p.data as { id?: string; result?: unknown; error?: string; event?: string; data?: unknown; t?: string });
  return { panel, frame, store, call, host, ask, replies, spectrum, config };
}

describe("preview frame between panel and phone page", () => {
  it("preview ignores foreign origin and source", async () => {
    const { panel, frame, call, replies } = setUp();
    const other = fakeWindow();
    for (const [source, origin] of [[other, PREVIEW_ORIGIN], [null, PREVIEW_ORIGIN], [panel, PREVIEW_ORIGIN], [frame, "https://evil.example"],
      [frame, "null"], [frame, "https://emberdeck.local.evil.example"], [frame, "http://emberdeck.local"]] as const) {
      panel.deliver({ id: "x", method: "games.library", args: {} }, source, origin);
      panel.deliver({ id: "y", method: "init", args: {} }, source, origin);
    }
    await flush();
    expect(call).not.toHaveBeenCalled();
    expect(replies()).toEqual([]);

    // The child side: only its parent of its own origin is heard; a page that is not in a frame hears nobody.
    const child = fakeWindow();
    const parent = fakeWindow();
    child.parent = parent;
    const transport = createPreviewTransport(child as unknown as Window);
    const heard: unknown[] = [];
    transport.onMessage((data) => heard.push(data));
    child.deliver({ event: "a" }, other);
    child.deliver({ event: "b" }, parent, "https://evil.example");
    child.deliver({ event: "c" }, child);
    child.deliver({ event: "d" }, parent);
    expect(heard).toEqual([{ event: "d" }]);
    expect(transport.kind).toBe("preview");
    expect(transport.ready()).toBe(true);
    transport.send({ id: "1", method: "init", args: {} });
    expect(parent.posted).toEqual([{ data: { id: "1", method: "init", args: {} }, origin: PREVIEW_ORIGIN }]);

    const alone = fakeWindow();
    const lonely = createPreviewTransport(alone as unknown as Window);
    const nothing: unknown[] = [];
    lonely.onMessage((data) => nothing.push(data));
    alone.deliver({ event: "self" }, alone);
    lonely.send({ id: "2", method: "init", args: {} });
    expect(nothing).toEqual([]);
    expect(alone.posted).toEqual([]);
    expect(lonely.ready()).toBe(false);
    const states: string[] = [];
    lonely.onState((s) => states.push(s));
    transport.onState((s) => states.push(s));
    expect(states).toEqual(["closed", "open"]);
  });

  it("preview answers only read allowlist", async () => {
    const { panel, frame, call, ask, replies, host, store } = setUp({ call: async (method) => method === "games.library" ? [{ id: "g1" }] : true });
    // init: the panel's own profile with only the chosen device layout, the state cut like the device's.
    await ask("init");
    const init = replies()[0];
    expect(frame.posted[0].origin).toBe(PREVIEW_ORIGIN);
    expect(init.id).toBe("r-init");
    const result = init.result as { profile: { deviceLayouts: DeviceLayout[] }; snapshot: Partial<Snapshot>; layoutId: string; requests: unknown[]; notifications: unknown[]; version: string };
    expect(result.layoutId).toBe("dl-phone");
    expect(result.profile.deviceLayouts.map((l) => l.id)).toEqual(["dl-phone"]);
    expect(result.version).toBe("0.28.0");
    expect(result.requests).toEqual([]);
    expect(result.notifications).toEqual([]);
    expect(result.snapshot.time).toBe("09:00");
    expect(result.snapshot.sensors).toHaveLength(1);
    expect(result.snapshot.media).toEqual({ title: "Testlied" });
    for (const key of ["activity", "security", "update", "monitors", "oledActive", "dashboardDeviceName", "haCheck"]) expect(result.snapshot).not.toHaveProperty(key);
    expect(call).not.toHaveBeenCalled();

    // Read commands go to the host through the panel; the leases with the preview's own holder.
    await ask("games.library");
    await ask("demand.set", { topic: "sensors", enabled: true });
    await ask("ha.watch", { entities: ["light.test"] });
    await ask("audio.spectrum", { enabled: true });
    await ask("network.ping", { enabled: true });
    expect(call).toHaveBeenCalledWith("games.library", {});
    expect(call).toHaveBeenCalledWith("demand.set", { topic: "sensors", enabled: true, holder: "preview" });
    expect(call).toHaveBeenCalledWith("ha.watch", { entities: ["light.test"], holder: "preview" });
    expect(call).toHaveBeenCalledWith("audio.spectrum", { enabled: true, holder: "preview" });
    expect(call).toHaveBeenCalledWith("network.ping", { enabled: true, holder: "preview" });
    expect(replies().find((r) => r.id === "r-games.library")).toEqual({ id: "r-games.library", result: [{ id: "g1" }] });

    // Everything else: refused by the panel, never sent to the host.
    call.mockClear();
    for (const method of ["profile.save", "shortcut.run", "notification.add", "media.control", "settings.read", "power.action", "ha.toggle", "hotkeys.set", "ui.error", "nope"]) await ask(method);
    expect(call).not.toHaveBeenCalled();
    for (const method of ["profile.save", "shortcut.run", "notification.add", "nope"])
      expect(replies().find((r) => r.id === "r-" + method)).toEqual({ id: "r-" + method, error: "In der Vorschau nicht verfügbar." });
    // Garbage gets no answer.
    const before = replies().length;
    for (const data of [null, "init", 42, { method: "init" }, { id: 1, method: "init" }, { id: "z" }]) panel.deliver(data, frame);
    await flush();
    expect(replies().length).toBe(before);
    // A failed host command answers with its text.
    call.mockImplementationOnce(async () => { throw new Error("Kaputt"); });
    await ask("weather.read", {}, "r-fail");
    expect(replies().find((r) => r.id === "r-fail")).toEqual({ id: "r-fail", error: "Kaputt" });

    // Live data: only changed keys of the cut state, never a PC-only key.
    frame.posted.length = 0;
    store.set({ ...store.get(), time: "09:01", activity: { foreground: "other", idleSeconds: 1, processes: [] } });
    expect(replies()).toEqual([{ event: "delta", data: { time: "09:01" } }]);
    frame.posted.length = 0;
    store.set({ ...store.get(), activity: { foreground: "third", idleSeconds: 2, processes: [] } });
    expect(replies()).toEqual([]);
    const { media: _media, ...withoutMedia } = store.get();
    void _media;
    store.set(withoutMedia as Snapshot);
    expect(replies()).toEqual([{ event: "delta", data: { media: null } }]);

    // Closing the preview gives back its leases (and only its own).
    call.mockClear();
    host.dispose();
    await flush();
    expect(call).toHaveBeenCalledWith("demand.set", { topic: "sensors", enabled: false, holder: "preview" });
    expect(call).toHaveBeenCalledWith("audio.spectrum", { enabled: false, holder: "preview" });
    expect(call).toHaveBeenCalledWith("network.ping", { enabled: false, holder: "preview" });
    expect(call).toHaveBeenCalledWith("ha.watch", { entities: [], holder: "preview" });
    expect(call).toHaveBeenCalledTimes(4);
    frame.posted.length = 0;
    store.set({ ...store.get(), time: "09:02" });
    expect(replies()).toEqual([]);
  });

  it("lists pictures only with the device's photos area", async () => {
    const off = setUp();
    await off.ask("photos.list", { id: "album" });
    expect(off.call).not.toHaveBeenCalled();
    expect(off.replies()).toEqual([{ id: "r-photos.list", error: "Für dieses Gerät nicht freigegeben." }]);
    off.host.dispose();
    const on = setUp({ scopes: [...defaultPreviewScopes, "photos"] });
    await on.ask("photos.list", { id: "album" });
    expect(on.call).toHaveBeenCalledWith("photos.list", { id: "album" });
    expect(on.replies()).toEqual([{ id: "r-photos.list", result: "ok" }]);
    on.host.dispose();
  });

  it("reads the calendars like the device: with both Home Assistant and the calendar area", async () => {
    // Finding C1-2: the calendar showed an error in the preview that the device does not have.
    const off = setUp();
    await off.ask("ha.events", { days: 7 });
    expect(off.call).not.toHaveBeenCalled();
    expect(off.replies()).toEqual([{ id: "r-ha.events", error: "Für dieses Gerät nicht freigegeben." }]);
    off.host.dispose();
    const calendarOnly = setUp({ scopes: ["calendar"] });
    await calendarOnly.ask("ha.events", { days: 7 });
    expect(calendarOnly.call).not.toHaveBeenCalled();
    calendarOnly.host.dispose();
    const on = setUp({ scopes: [...defaultPreviewScopes, "calendar"] });
    await on.ask("ha.events", { days: 7 });
    expect(on.call).toHaveBeenCalledWith("ha.events", { days: 7 });
    expect(on.replies()).toEqual([{ id: "r-ha.events", result: "ok" }]);
    on.host.dispose();
  });

  it("follows the chosen layout, scopes and spectrum", async () => {
    const { ask, replies, host, frame, config, spectrum } = setUp({ scopes: ["system"] });
    await ask("init");
    const first = replies()[0].result as { snapshot: Partial<Snapshot> };
    expect(first.snapshot).not.toHaveProperty("media");
    expect(first.snapshot).not.toHaveProperty("haStatus");
    expect(first.snapshot.sensors).toHaveLength(1);
    // The page learns the device's data areas right after init (it shows "nicht freigegeben" for the others).
    expect(replies()[1]).toEqual({ t: "scopes", scopes: ["system"] });
    // The spectrum only goes to the frame while it asked for it (and may see media).
    for (const fn of spectrum) fn([0.5]);
    await ask("audio.spectrum", { enabled: true });
    frame.posted.length = 0;
    for (const fn of spectrum) fn([0.5]);
    expect(replies()).toEqual([]);
    // Another layout and more scopes: the new profile and a full state.
    frame.posted.length = 0;
    host.configure({ ...config, layoutId: "dl-tablet", scopes: ["system", "media"] });
    const [profileEvent, snapshotEvent, scopesFrame] = replies();
    expect(scopesFrame).toEqual({ t: "scopes", scopes: ["system", "media"] });
    expect(profileEvent.event).toBe("profile");
    // Same shape as the host's device event (RemoteSession): the profile and the id of its layout.
    expect((profileEvent.data as { profile: { deviceLayouts: DeviceLayout[] }; layout: string }).profile.deviceLayouts.map((l) => l.id)).toEqual(["dl-tablet"]);
    expect((profileEvent.data as { layout: string }).layout).toBe("dl-tablet");
    expect(snapshotEvent.event).toBe("snapshot");
    expect((snapshotEvent.data as Partial<Snapshot>).media).toEqual({ title: "Testlied" });
    frame.posted.length = 0;
    for (const fn of spectrum) fn([0.25]);
    expect(replies()).toEqual([{ event: "spectrum", data: [0.25] }]);
    host.dispose();
  });

  it("tells the page the paired device's tier with every change, never a secure link (review U3, I3; R44)", async () => {
    // A "Nur ansehen" device shows volumes read-only with a lock; its preview has to show the same. The tier comes in
    // the device's rights (one field, one source); launch tiles follow the tier alone since ruling R44.
    const rights = { name: "Testgerät", tier: "view", haScripts: false, pcActions: false } as const;
    const { ask, replies, host, config, frame } = setUp({ scopes: ["system"], rights });
    await ask("init");
    // The rights of their own of E10 go with it (ruling R15), off unless the device holds them.
    const none = { pcControl: false, discordControl: false, agentApprovals: false };
    expect(replies()[1]).toEqual({ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "view", haScripts: false, pcActions: false, ...none });
    frame.posted.length = 0;
    host.configure({ ...config, rights: { ...rights, tier: "control" } });
    expect(replies()).toEqual([{ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "control", haScripts: false, pcActions: false, ...none }]);
    frame.posted.length = 0;
    host.configure({ ...config, rights: { ...rights, tier: "launch" } });
    expect(replies()).toEqual([{ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "launch", haScripts: false, pcActions: false, ...none }]);
    // Without a paired device (the setup's preview): no tier, the page acts and the preview refuses commands itself.
    frame.posted.length = 0;
    host.configure({ ...config, rights: undefined });
    expect(replies()).toEqual([{ t: "scopes", scopes: ["system"] }]);
    host.dispose();
  });

  it("edits only while the device centre edits, and hears the page's edits only from the frame", async () => {
    const { panel, frame, ask, replies, host, config } = setUp();
    const heard: unknown[] = [];
    // A second host over the same windows would answer twice; this one is made with the editing callback.
    host.dispose();
    let accept = true;
    const editing = createPreviewHost({
      target: () => frame as unknown as Window, events: panel as unknown as Window, store: createSnapshotStore(snapshot()), call: vi.fn(async () => "ok"),
      onSpectrum: () => () => undefined, onEdit: (event) => { heard.push(event); return accept; },
    }, config);
    const move = { t: "layout", layoutId: "dl-phone", pages: [] };
    // Not editing: the page gets no edit frame, and what it sends is not passed on.
    await ask("init");
    expect(replies().some((r) => (r as { t?: string }).t === "edit")).toBe(false);
    panel.deliver(move, frame);
    expect(heard).toEqual([]);
    // Editing on, then a page to show.
    frame.posted.length = 0;
    editing.configure({ ...config, edit: { on: true, page: null } });
    expect(replies()).toEqual([{ t: "edit", on: true }]);
    editing.configure({ ...config, edit: { on: true, page: { index: 2, seq: 1 } } });
    expect(replies().at(-1)).toEqual({ t: "edit", on: true, page: 2 });
    // The same request again changes nothing; a new one is sent again.
    frame.posted.length = 0;
    editing.configure({ ...config, edit: { on: true, page: { index: 2, seq: 1 } } });
    expect(replies()).toEqual([]);
    editing.configure({ ...config, edit: { on: true, page: { index: 2, seq: 2 } } });
    expect(replies()).toEqual([{ t: "edit", on: true, page: 2 }]);
    // From the frame of this origin only, in the known shapes only.
    const other = fakeWindow();
    for (const [source, origin] of [[other, PREVIEW_ORIGIN], [panel, PREVIEW_ORIGIN], [frame, "https://evil.example"]] as const) panel.deliver(move, source, origin);
    for (const data of [{ t: "layout", layoutId: 1, pages: [] }, { t: "configure" }, { t: "page", index: "2" }, { t: "page", index: 1.5 }, { t: "history", step: "all" }, { t: "edit", on: false }, { t: "nope" }])
      panel.deliver(data, frame);
    expect(heard).toEqual([]);
    panel.deliver(move, frame);
    panel.deliver({ t: "configure", widgetId: "w1" }, frame);
    panel.deliver({ t: "page", index: 1 }, frame);
    panel.deliver({ t: "history", step: "redo" }, frame);
    expect(heard).toEqual([move, { t: "configure", widgetId: "w1" }, { t: "page", index: 1 }, { t: "history", step: "redo" }]);
    // A refused arrangement: the frame gets the profile again, so its grid goes back to what is saved.
    frame.posted.length = 0;
    accept = false;
    panel.deliver(move, frame);
    expect(replies()).toHaveLength(1);
    expect(replies()[0].event).toBe("profile");
    // The page starting again while editing is told at once.
    frame.posted.length = 0;
    await ask("init", {}, "r-init-2");
    expect(replies().map((r) => (r as { t?: string }).t ?? r.id)).toEqual(["r-init-2", "scopes", "edit"]);
    // Editing off.
    frame.posted.length = 0;
    editing.configure({ ...config, edit: { on: false, page: null } });
    expect(replies()).toEqual([{ t: "edit", on: false }]);
    heard.length = 0;
    panel.deliver(move, frame);
    expect(heard).toEqual([]);
    editing.dispose();
  });

  it("tells the page the safe area of the drawn frame before the first answer, and again when it changes", async () => {
    const { ask, replies, host, frame, config } = setUp();
    host.configure({ ...config, insets: { top: 59, right: 0, bottom: 34, left: 0 } });
    expect(replies()).toEqual([]);
    await ask("init");
    // First the safe area, so the dashboard's first frame already keeps clear of the cut-out and the bar.
    expect(replies()[0]).toEqual({ t: "insets", insets: { top: 59, right: 0, bottom: 34, left: 0 } });
    expect(replies()[1].id).toBe("r-init");
    expect(frame.posted.every((p) => p.origin === PREVIEW_ORIGIN)).toBe(true);
    frame.posted.length = 0;
    // Turned: the new safe area, nothing else; the same one again: nothing.
    host.configure({ ...config, insets: { top: 0, right: 59, bottom: 21, left: 59 } });
    expect(replies()).toEqual([{ t: "insets", insets: { top: 0, right: 59, bottom: 21, left: 59 } }]);
    frame.posted.length = 0;
    host.configure({ ...config, insets: { top: 0, right: 59, bottom: 21, left: 59 } });
    expect(replies()).toEqual([]);
    // No frame drawn any more: no safe area.
    host.configure({ ...config, insets: undefined });
    expect(replies()).toEqual([{ t: "insets", insets: { top: 0, right: 0, bottom: 0, left: 0 } }]);
    host.dispose();
  });

  it("leaves out the drive labels and the connection's name, like the device's projection (ruling R46)", () => {
    const panel = { ...snapshot(), storage: { drives: [{ letter: "D:\\", label: "Steuerunterlagen", format: "NTFS", total: 100, free: 40, media: "ssd", model: "Demo SSD 1TB", ready: true }], at: 1 },
      network: { connected: true, name: "WLAN Familie Muster", wireless: true, pingInternet: 18 } } as unknown as Snapshot;
    const cut = previewSnapshot(panel, ["system"]);
    expect(cut.storage?.drives[0]).toMatchObject({ letter: "D:\\", label: "", model: "Demo SSD 1TB" });
    expect(cut.network).toEqual({ connected: true, wireless: true, pingInternet: 18 });
    // The same values give the same objects (the preview sends only what changed).
    const again = previewSnapshot(panel, ["system"]);
    expect(again.storage).toBe(cut.storage);
    expect(again.network).toBe(cut.network);
  });

  it("leaves out the battery devices' names, like the device's projection (ruling R46, extended at the integration)", () => {
    const panel = { ...snapshot(), batteries: {
      devices: [{ id: "bt-1", name: "Kopfhörer von Max Muster", type: "headset", connection: "bluetooth", level: 80, charging: false, connected: true, source: "Bluetooth" }],
      unsupported: [{ name: "Controller von Erika Muster", reason: "Eigenes Protokoll des Herstellers." }], at: 1 } } as unknown as Snapshot;
    const cut = previewSnapshot(panel, ["system"]);
    expect(cut.batteries?.devices).toEqual([{ id: "bt-1", name: "", type: "headset", connection: "bluetooth", level: 80, charging: false, connected: true, source: "Bluetooth" }]);
    expect(cut.batteries?.unsupported).toEqual([{ name: "", reason: "Eigenes Protokoll des Herstellers." }]);
    expect(JSON.stringify(cut)).not.toContain("Muster");
    expect(previewSnapshot(panel, ["system"]).batteries).toBe(cut.batteries);
    // The panel itself keeps the names.
    expect(panel.batteries?.devices[0].name).toBe("Kopfhörer von Max Muster");
  });

  it("knows the read allowlist and cuts the state and profile like a device's", () => {
    expect([...previewReads].sort()).toEqual(["audio.spectrum", "demand.set", "display.list", "feeds.read", "games.cover", "games.library", "github.details", "github.repos",
      "github.stars", "ha.events", "ha.watch", "hardware.history", "markets.quotes", "media.apps", "network.ping", "notifications.list", "photos.list", "speedtest.history",
      "spotify.read", "steam.friends", "timer.read", "weather.read", "windows.list"]);
    expect(Object.keys(previewSnapshot(snapshot(), [])).sort()).toEqual(["time"]);
    // The hardware detail views' top programs need both areas, as on the device (RemoteProjection.Processes).
    const withPrograms = { ...snapshot(), processes: { at: 1, cpu: [], memory: [], gpu: [], warming: false } };
    expect(previewSnapshot(withPrograms, ["windows"]).processes).toBeUndefined();
    expect(previewSnapshot(withPrograms, ["system"]).processes).toBeUndefined();
    expect(previewSnapshot(withPrograms, ["system", "windows"]).processes).toEqual(withPrograms.processes);
    const profile = defaultProfile();
    profile.deviceLayouts = [phone, tablet];
    expect(previewProfile(profile, null).deviceLayouts).toEqual([]);
    expect(previewProfile(profile, "missing").deviceLayouts).toEqual([]);
    expect(previewProfile(profile, "dl-tablet").deviceLayouts).toEqual([tablet]);
    expect(profile.deviceLayouts).toEqual([phone, tablet]);
  });

  it("has the device sizes in portrait and fits them into the space", () => {
    expect(deviceSizes.iphone).toEqual({ width: 390, height: 844, form: "phone", look: "ios" });
    expect(deviceSizes["iphone-max"]).toEqual({ width: 430, height: 932, form: "phone", look: "ios" });
    expect(deviceSizes.android).toEqual({ width: 412, height: 915, form: "phone", look: "android" });
    expect(deviceSizes["android-small"]).toEqual({ width: 360, height: 800, form: "phone", look: "android" });
    expect(deviceSizes.ipad).toEqual({ width: 820, height: 1180, form: "tablet", look: "ios" });
    expect(deviceSizes["ipad-pro"]).toEqual({ width: 1032, height: 1376, form: "tablet", look: "ios" });
    expect(deviceSizes["android-tablet"]).toEqual({ width: 800, height: 1280, form: "tablet", look: "android" });
    expect(oriented(deviceSizes.iphone, "landscape")).toEqual({ width: 844, height: 390, form: "phone", look: "ios" });
    expect(oriented(deviceSizes.iphone, "portrait")).toEqual(deviceSizes.iphone);
    // "Größe: wie Gerät": the reported viewport, always in portrait; nonsense gives nothing.
    expect(fromDevice({ w: 844, h: 390, dpr: 3 })).toEqual({ width: 390, height: 844, form: "phone" });
    expect(fromDevice({ w: 744, h: 1133, dpr: 2 })).toEqual({ width: 744, height: 1133, form: "tablet" });
    for (const bad of [null, undefined, { w: 0, h: 800 }, { w: 390, h: Number.NaN }, { w: 50, h: 80 }, { w: 390, h: 90_000 }, { w: "390", h: 844 }])
      expect(fromDevice(bad as never)).toBeNull();
    expect(fitScale(390, 844, 390, 844)).toBe(1);
    expect(fitScale(390, 844, 1000, 422)).toBe(0.5);
    expect(fitScale(390, 844, 195, 2000)).toBe(0.5);
    expect(fitScale(390, 844, 4000, 4000)).toBe(1);
    expect(fitScale(390, 844, 0, 0)).toBe(0);
  });
});

/** Local storage in memory (Node has none). */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  constructor(entries: [string, string][] = []) { for (const [k, v] of entries) this.data.set(k, v); }
  get length() { return this.data.size; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
  dump() { return [...this.data.entries()]; }
}

describe("local storage in the preview", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preview never writes local storage", async () => {
    // Fresh modules: the switch is per page and never turns back on.
    vi.resetModules();
    const { localWritesAllowed } = await import("../localWrites");
    const { createPreviewTransport } = await import("../remote/previewTransport");
    const { loadTimer, saveTimer, timerKey } = await import("../timerAlarm");
    const { chooseFullGlass, measureGlassQuality } = await import("../glass");
    const { pruneWidgetStorage } = await import("../widgetStorage");
    const { claimMarketAlert } = await import("../featureConfig");
    const today = new Date().toISOString().slice(0, 10);
    const storage = new MemoryStorage([
      [timerKey("t1"), JSON.stringify({ duration: 60, end: 1000, remaining: 60, dndSet: false })],
      ["emberdeck-note-gone", "x"],
      [`market-crypto-bitcoin-above-2020-01-01`, "1"],
      ["emberdeck-glass", "auto-simple"],
    ]);
    vi.stubGlobal("localStorage", storage);
    const frame = fakeWindow();
    frame.parent = fakeWindow();
    (frame as unknown as { localStorage: Storage }).localStorage = storage;
    expect(localWritesAllowed()).toBe(true);
    createPreviewTransport(frame as unknown as Window);
    expect(localWritesAllowed()).toBe(false);
    const before = storage.dump();

    // Timers: the panel's copy is read as it is and never written by the preview (the host keeps and rings them).
    expect(loadTimer("t1").end).toBe(1000);
    saveTimer("t1", { duration: 60, end: null, remaining: 60, dndSet: false });
    // Glass: no automatic choice from the preview's frame rate, no stored choice.
    const frames = vi.fn();
    vi.stubGlobal("requestAnimationFrame", frames);
    await measureGlassQuality(async () => undefined);
    expect(frames).not.toHaveBeenCalled();
    chooseFullGlass();
    // Widget state of other layouts is never pruned, and the host is not even asked.
    const askHost = vi.fn(async () => ["gone"]);
    expect(await pruneWidgetStorage(defaultProfile(), storage, today, askHost)).toEqual([]);
    expect(askHost).not.toHaveBeenCalled();
    // Price alerts: never marked or sent from the preview.
    expect(claimMarketAlert(`market-crypto-bitcoin-above-${today}`)).toBe(false);
    // Safety net for code without its own check: the storage of this page ignores writes.
    storage.setItem("emberdeck-anything", "1");
    storage.removeItem(timerKey("t1"));
    storage.clear();
    expect(storage.dump()).toEqual(before);
    expect(storage.getItem("emberdeck-glass")).toBe("auto-simple");
  });
});
