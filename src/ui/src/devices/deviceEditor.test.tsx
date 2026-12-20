// Component tests (happy-dom, no host) of editing a device layout right in the device centre's live preview: "Anpassen"
// makes the automatic layout the device's own, the preview then edits it (moving and resizing come from the phone page
// in the frame, checked here; adding, settings, pages and history are on the panel), "Wieder automatisch" keeps a
// backup first, new widgets of the PC are offered once, another layout's pages can be copied, and the panel's own pages
// never change. The host is the fake deck's `run` with invented statuses; the preview's host is replaced, so the test
// sends what the phone page would send (PreviewHostDeps.onEdit) and reads what the frame gets (PreviewConfig.edit).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import type { PreviewConfig, PreviewHostDeps } from "../preview/previewHost";
import type { PreviewEditEvent } from "../remote/previewEdit";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../remote/remoteApi", async (original) => ({ ...(await original<object>()), onRemoteStatus: () => () => undefined }));
const preview = vi.hoisted(() => ({ configs: [] as PreviewConfig[], deps: null as PreviewHostDeps | null }));
vi.mock("../preview/previewHost", async (original) => ({
  ...(await original<object>()),
  createPreviewHost: (deps: PreviewHostDeps, initial: PreviewConfig) => {
    preview.deps = deps;
    preview.configs.push(initial);
    return { configure: (config: PreviewConfig) => { preview.configs.push(config); }, dispose: () => undefined };
  },
}));

import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { phoneMinSize } from "../deviceLayouts";
import { defaultProfile, newWidget, widgetCatalog } from "../profile";
import type { DeviceLayout, Page, Profile, Widget } from "../types";
import { DeviceCenter } from "./DeviceCenter";

const defaultScopes: RemoteDeviceInfo["scopes"] = ["system", "media", "weather", "games", "homeAssistant", "agents"];
const device = (over: Partial<RemoteDeviceInfo> = {}): RemoteDeviceInfo => ({
  id: "dev-phone-0001", name: "Testgerät", form: "phone", tier: "view", scopes: defaultScopes, haScripts: false, pcActions: false, layoutId: null,
  viewport: { w: 393, h: 852, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-01T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z", ...over,
});
const statusOf = (devices: RemoteDeviceInfo[]): RemoteStatus => ({ appAutoUpdate: true,
  usage: "devices", enabled: true, listening: true, address: "192.0.2.20", port: 47823, reason: null, firewall: "ok", category: "private",
  isolated: false, startHidden: false, pairing: null, devices, interfaces: [], interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false },
});
const widget = (id: string, kind: Widget["kind"], x: number, y: number): Widget => ({ ...newWidget(kind, x, y), id, w: 4, h: 3 });
const ownPages = (): Page[] => [{ id: "own-1", name: "Eigene", widgets: [widget("own-clock", "clock", 0, 0), widget("own-timer", "timer", 4, 0)] }];
const auto = (over: Partial<DeviceLayout> = {}): DeviceLayout => ({ id: "dl-phone", name: "Handy", form: "phone", mode: "auto", hidden: [], ...over });
const custom = (over: Partial<DeviceLayout> = {}): DeviceLayout =>
  ({ id: "dl-custom", name: "Eigene Seiten", form: "phone", mode: "custom", hidden: [], pages: ownPages(), seenPanelWidgets: ["w-clock", "w-weather"], ...over });

/** Start: one page with "Uhr & Datum" and "Wetter"; a second view page so every PC view is there to compare. */
function profileWith(deviceLayouts: DeviceLayout[] = []): Profile {
  const profile = defaultProfile();
  profile.layouts.standard = [{ id: "page-start", name: "Start", widgets: [widget("w-clock", "clock", 0, 0), widget("w-weather", "weather", 4, 0)] }];
  profile.deviceLayouts = deviceLayouts;
  return profile;
}

let status: RemoteStatus;
let slots: { name: string; profile: Profile; auto?: boolean }[] = [];
const hostMode = { refuseSlot: false };
function host(initial: RemoteStatus) {
  status = initial;
  slots = [];
  hostMode.refuseSlot = false;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    if (method === "remote.status") return status;
    if (method === "remote.device.set") {
      status = { ...status, devices: status.devices.map((d) => d.id === a.id ? { ...d, ...a } as RemoteDeviceInfo : d) };
      return status;
    }
    if (method === "profiles.create") {
      if (hostMode.refuseSlot) return undefined;
      slots.push(structuredClone(a) as unknown as typeof slots[number]);
      return { active: "main", items: [] };
    }
    return undefined;
  });
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const layouts = () => fakeDeck.profile.deviceLayouts ?? [];
const layoutOf = (id: string) => layouts().find((l) => l.id === id)!;
const lastPreview = () => preview.configs[preview.configs.length - 1];
const editing = () => !!lastPreview().edit?.on;
/** What the phone page in the frame sends; true when the device centre took it. */
const fromFrame = async (event: PreviewEditEvent | Record<string, unknown>) => {
  let taken = false;
  await act(async () => { taken = preview.deps!.onEdit!(event as PreviewEditEvent); });
  await settle();
  return taken;
};
/** The device's own pages with the timer moved below the clock, as GridStack in the frame reports it. */
const timerMoved = (pages: Page[]) => pages.map((page) => ({ ...page, widgets: page.widgets.map((w) => w.id === "own-timer" ? { ...w, x: 0, y: 3 } : w) }));
const toolbar = (shown: HTMLElement) => getByRole("toolbar", "Layout bearbeiten", shown);
/** Adds a widget from the library: chosen in its list, then "Hinzufügen" (the library shows it with its sizes first). */
async function addFromLibrary(name: RegExp) {
  await click(getByRole("option", name, getByRole("dialog", "Dein Dashboard erweitern")));
  await click(getByRole("button", /^(Hinzufügen|Auf neuer Seite hinzufügen)/, getByRole("dialog")));
}

async function renderCenter(initial: RemoteStatus, profile = profileWith()) {
  fakeDeck.reset({ profile });
  host(initial);
  const shown = await render(<DeviceCenter />, { detached: true });
  await settle();
  return shown;
}
async function startEditing(shown: HTMLElement) {
  await click(getByRole("button", "In der Vorschau bearbeiten", shown));
  expect(editing()).toBe(true);
}

beforeEach(() => { preview.configs.length = 0; preview.deps = null; });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("editing a device layout in the preview", () => {
  it("editing device layout never changes layouts.standard", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    const panelBefore = structuredClone(fakeDeck.profile.layouts);
    expect(editing()).toBe(false);
    await startEditing(shown);
    // Moving in the frame.
    expect(await fromFrame({ t: "layout", layoutId: "dl-custom", pages: timerMoved(layoutOf("dl-custom").pages!) })).toBe(true);
    expect(layoutOf("dl-custom").pages![0].widgets[1]).toMatchObject({ id: "own-timer", x: 0, y: 3 });
    // Adding from the library: onto the device's page only.
    await click(getByRole("button", "Widget hinzufügen", toolbar(shown)));
    await addFromLibrary(/^Notizen/);
    expect(layoutOf("dl-custom").pages![0].widgets.map((w) => w.kind)).toEqual(["clock", "timer", "notes"]);
    // A widget's settings, opened by its gear in the frame: removing works on the device's page.
    expect(await fromFrame({ t: "configure", widgetId: "own-clock" })).toBe(true);
    await click(getByRole("button", "Entfernen", getByRole("dialog", "Uhr & Datum einstellen")));
    expect(layoutOf("dl-custom").pages![0].widgets.map((w) => w.id)).not.toContain("own-clock");
    // Pages.
    await click(getByRole("button", "Seite hinzufügen", toolbar(shown)));
    expect(layoutOf("dl-custom").pages).toHaveLength(2);
    expect(lastPreview().edit?.page?.index).toBe(1);
    await click(getByRole("button", "Seite löschen", toolbar(shown)));
    expect(layoutOf("dl-custom").pages).toHaveLength(1);
    // The panel's Start pages and every other PC view stay exactly as they were.
    expect(fakeDeck.profile.layouts).toEqual(panelBefore);
    await click(getByRole("button", "Fertig", toolbar(shown)));
    expect(editing()).toBe(false);
    expect(queryByRole("toolbar", "Layout bearbeiten", shown)).toBeNull();
  });

  it("customize copies with new ids", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([auto({ hidden: ["w-weather"] })]));
    expect(queryByRole("button", "In der Vorschau bearbeiten", shown)).toBeNull();
    await click(getByRole("button", "Anpassen", shown));
    const made = layoutOf("dl-phone");
    expect(made.mode).toBe("custom");
    // The arrangement shown (the hidden weather left out), with new page and widget ids; the PC's widgets were seen.
    expect(made.pages!.map((page) => page.widgets.map((w) => w.kind))).toEqual([["clock"]]);
    expect(made.pages![0].id).not.toBe("page-start");
    expect(made.pages![0].widgets[0].id).not.toBe("w-clock");
    expect(made.seenPanelWidgets).toEqual(["w-clock", "w-weather"]);
    // Right after it the preview is editable, and the side panel says so.
    expect(editing()).toBe(true);
    expect(getByRole("toolbar", "Layout bearbeiten", shown)).toBeTruthy();
    expect(fakeDeck.profile.layouts.standard[0].widgets.map((w) => w.id)).toEqual(["w-clock", "w-weather"]);
    expect(fakeDeck.recorder).toBe("device");
  });

  it("customizes a device without a layout into a new one it is given", async () => {
    const shown = await renderCenter(statusOf([device()]));
    await click(getByRole("button", "Anpassen", shown));
    await settle();
    const [made] = layouts();
    expect(made).toMatchObject({ name: "Testgerät", mode: "custom" });
    expect(made.pages![0].widgets.map((w) => w.kind)).toEqual(["clock", "weather"]);
    expect(calls("remote.device.set")).toEqual([{ id: "dev-phone-0001", layoutId: made.id }]);
    expect(editing()).toBe(true);
  });

  it("back to automatic keeps a backup slot", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    await startEditing(shown);
    await click(getByRole("button", "Wieder automatisch", shown));
    await settle();
    // First the backup: the whole profile with the own pages, as an automatic profile slot.
    expect(slots).toHaveLength(1);
    expect(slots[0].auto).toBe(true);
    expect(slots[0].name).toContain("Eigene Seiten");
    expect(slots[0].profile.deviceLayouts!.find((l) => l.id === "dl-custom")!.pages).toEqual(ownPages());
    // Then automatic again: no own pages, the editing ends.
    expect(layoutOf("dl-custom")).toMatchObject({ mode: "auto" });
    expect(layoutOf("dl-custom").pages).toBeUndefined();
    expect(editing()).toBe(false);
    // The message says where the pages are and takes it back.
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("„Eigene Seiten“ folgt wieder dem Start-Dashboard. Die eigenen Seiten liegen in einer automatischen Profil-Sicherung (die fünf neuesten bleiben).");
    await act(async () => { action!.run(); });
    expect(layoutOf("dl-custom")).toMatchObject({ mode: "custom", pages: ownPages() });
  });

  it("stays custom, and editing, when the backup cannot be saved; a double click makes one backup", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    await startEditing(shown);
    hostMode.refuseSlot = true;
    await click(getByRole("button", "Wieder automatisch", shown));
    await settle();
    expect(layoutOf("dl-custom")).toMatchObject({ mode: "custom", pages: ownPages() });
    expect(editing()).toBe(true);
    // Two clicks before the host answers: one backup, one change.
    hostMode.refuseSlot = false;
    let answer!: () => void;
    const run = fakeDeck.actions.run.getMockImplementation()!;
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => method === "profiles.create"
      ? new Promise((resolve) => { answer = () => resolve(run(method, args)); }) : run(method, args));
    const backToAuto = getByRole("button", "Wieder automatisch", shown);
    const asked = calls("profiles.create").length;
    await act(async () => { backToAuto.click(); backToAuto.click(); });
    expect(calls("profiles.create")).toHaveLength(asked + 1);
    expect((backToAuto as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { answer(); });
    await settle();
    expect(slots).toHaveLength(1);
    expect(layoutOf("dl-custom").mode).toBe("auto");
  });

  it("the device editor does not start while the panel's layout editor records", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    act(() => { fakeDeck.actions.setEditing(true); });
    await click(getByRole("button", "In der Vorschau bearbeiten", shown));
    expect(editing()).toBe(false);
    expect(queryByRole("toolbar", "Layout bearbeiten", shown)).toBeNull();
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Erst das Bearbeiten des PC-Layouts mit „Fertig“ beenden.");
    expect(fakeDeck.recorder).toBe("panel");
    // Once the panel's editor is done, it starts.
    act(() => { fakeDeck.actions.setEditing(false); });
    await startEditing(shown);
    expect(fakeDeck.recorder).toBe("device");
  });

  it("new panel widget offered once in custom", async () => {
    const profile = profileWith([custom()]);
    profile.layouts.standard[0].widgets.push(widget("w-notes", "notes", 8, 0));
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profile);
    const offer = getByRole("group", "Neu vom PC", shown);
    expect(offer.textContent).toContain("Notizen");
    await click(getByRole("button", "„Notizen“ hinzufügen", offer));
    const added = layoutOf("dl-custom").pages![0].widgets.at(-1)!;
    expect(added.kind).toBe("notes");
    expect(added.id).not.toBe("w-notes");
    expect(layoutOf("dl-custom").seenPanelWidgets).toEqual(["w-clock", "w-weather", "w-notes"]);
    expect(queryByRole("group", "Neu vom PC", shown)).toBeNull();
    // The next new one on the PC: offered once more; "ignorieren" remembers it and leaves the pages alone.
    await act(async () => fakeDeck.actions.update((p) => { p.layouts.standard[0].widgets.push(widget("w-timer", "timer", 0, 3)); }));
    await settle();
    const pages = structuredClone(layoutOf("dl-custom").pages);
    await click(getByRole("button", "„Timer“ ignorieren", getByRole("group", "Neu vom PC", shown)));
    expect(layoutOf("dl-custom").seenPanelWidgets).toContain("w-timer");
    expect(layoutOf("dl-custom").pages).toEqual(pages);
    expect(queryByRole("group", "Neu vom PC", shown)).toBeNull();
    // An automatic layout shows new widgets by itself: nothing to offer there.
    cleanup();
    const again = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), (() => { const p = profileWith([auto()]); p.layouts.standard[0].widgets.push(widget("w-notes", "notes", 8, 0)); return p; })());
    expect(queryByRole("group", "Neu vom PC", again)).toBeNull();
  });

  it("copy layout from other device", async () => {
    const other: DeviceLayout = { id: "dl-other", name: "Anderes Layout", form: "tablet", mode: "custom", hidden: [], seenPanelWidgets: ["w-clock"],
      pages: [{ id: "other-1", name: "Küche", widgets: [widget("other-weather", "weather", 0, 0)] }, { id: "other-2", name: "Musik", widgets: [widget("other-timer", "timer", 0, 0)] }] };
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom(), other]));
    await click(getByRole("button", "Layout übernehmen von …", shown));
    const list = getByRole("group", "Layout übernehmen von", shown);
    expect(allByRole("button", list).map(nameOf)).toEqual(["Anderes Layout, Angepasst"]);
    // The list goes: the focus goes back to its button (finding C1-9; watched, the centre renders outside the document).
    const focused = vi.spyOn(HTMLElement.prototype, "focus");
    await click(getByRole("button", /^Anderes Layout/, list));
    expect(focused.mock.contexts).toContain(getByRole("button", "Layout übernehmen von …", shown));
    focused.mockRestore();
    const copied = layoutOf("dl-custom");
    expect(copied.pages!.map((page) => page.name)).toEqual(["Küche", "Musik"]);
    expect(copied.pages!.map((page) => page.widgets.map((w) => w.kind))).toEqual([["weather"], ["timer"]]);
    expect(copied.pages!.flatMap((page) => [page.id, ...page.widgets.map((w) => w.id)])).not.toContain("other-1");
    expect(copied.pages!.flatMap((page) => page.widgets.map((w) => w.id))).not.toContain("other-weather");
    expect(layoutOf("dl-other")).toEqual(other);
    const [text, action] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    expect(text).toBe("Seiten von „Anderes Layout“ übernommen.");
    await act(async () => { action!.run(); });
    expect(layoutOf("dl-custom").pages).toEqual(ownPages());
    // Copied again, then changed (here: a page less): its "Rückgängig" no longer drops that change, and says so.
    await click(getByRole("button", "Layout übernehmen von …", shown));
    await click(getByRole("button", /^Anderes Layout/, getByRole("group", "Layout übernehmen von", shown)));
    const [, secondUndo] = fakeDeck.actions.toast.mock.calls.at(-1)!;
    await act(async () => fakeDeck.actions.update((p) => { const own = p.deviceLayouts!.find((l) => l.id === "dl-custom")!; own.pages = own.pages!.slice(0, 1); }));
    const changed = structuredClone(layoutOf("dl-custom"));
    await act(async () => { secondUndo!.run(); await Promise.resolve(); });
    expect(layoutOf("dl-custom")).toEqual(changed);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Seit dem Übernehmen wurde das Layout geändert. Damit nichts verloren geht, bleibt es so.");
    // From an automatic layout: what it shows, and this layout becomes custom.
    cleanup();
    const again = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profileWith([auto(), { ...other, mode: "auto", pages: undefined, seenPanelWidgets: undefined, hidden: ["w-clock"] }]));
    await click(getByRole("button", "Layout übernehmen von …", again));
    await click(getByRole("button", /^Anderes Layout/, getByRole("group", "Layout übernehmen von", again)));
    expect(layoutOf("dl-phone")).toMatchObject({ mode: "custom", seenPanelWidgets: ["w-clock", "w-weather"] });
    expect(layoutOf("dl-phone").pages!.map((page) => page.widgets.map((w) => w.kind))).toEqual([["weather"]]);
  });

  it("copied half cells take the fine raster also when the layout follows the PC's coarse one", async () => {
    // A setup template as a layout: half cells, the fine raster of its own. This layout has none and the PC uses 6.
    const template: DeviceLayout = { id: "dl-template", name: "Vorlage", form: "phone", mode: "custom", hidden: [], columns: 12,
      pages: [{ id: "tpl-1", name: "Eins", widgets: [{ ...widget("tpl-clock", "clock", 1, 0), w: 3 }] }] };
    const profile = profileWith([auto(), template]);
    profile.settings.columns = 6;
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-phone" })]), profile);
    await click(getByRole("button", "Layout übernehmen von …", shown));
    await click(getByRole("button", /^Vorlage/, getByRole("group", "Layout übernehmen von", shown)));
    expect(layoutOf("dl-phone")).toMatchObject({ mode: "custom", columns: 12 });
    expect(layoutOf("dl-phone").pages![0].widgets[0]).toMatchObject({ x: 1, w: 3 });
  });

  it("undo works in device editor", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    await startEditing(shown);
    expect(fakeDeck.recorder).toBe("device");
    await fromFrame({ t: "layout", layoutId: "dl-custom", pages: timerMoved(ownPages()) });
    expect(layoutOf("dl-custom").pages![0].widgets[1]).toMatchObject({ x: 0, y: 3 });
    await click(getByRole("button", "Rückgängig", toolbar(shown)));
    expect(layoutOf("dl-custom").pages).toEqual(ownPages());
    await click(getByRole("button", "Wiederholen", toolbar(shown)));
    expect(layoutOf("dl-custom").pages![0].widgets[1]).toMatchObject({ x: 0, y: 3 });
    // Ctrl+Z in the frame arrives as a history step.
    await fromFrame({ t: "history", step: "undo" });
    expect(layoutOf("dl-custom").pages).toEqual(ownPages());
    await fromFrame({ t: "history", step: "redo" });
    expect(layoutOf("dl-custom").pages![0].widgets[1]).toMatchObject({ x: 0, y: 3 });
    // And on the panel.
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
    expect(layoutOf("dl-custom").pages).toEqual(ownPages());
    // Exactly one step per Ctrl+Z.
    const undos = fakeDeck.actions.undo.mock.calls.length;
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); });
    expect(fakeDeck.actions.undo.mock.calls.length).toBe(undos + 1);
    // Leaving ends the history, as in the panel's editor.
    await click(getByRole("button", "Fertig", toolbar(shown)));
    expect(fakeDeck.actions.setEditing).toHaveBeenLastCalledWith(false, "device");
    expect(fakeDeck.recorder).toBeNull();
  });

  it("invalid change from frame is refused", async () => {
    // Another own layout with pages of its own, valid in themselves: the frame may not write them during this session.
    const second = custom({ id: "dl-second", name: "Zweites", pages: [{ id: "second-1", name: "Eins", widgets: [widget("second-clock", "clock", 0, 0)] }] });
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom(), auto(), second]));
    const before = structuredClone(fakeDeck.profile);
    // Not editing: nothing is taken.
    expect(await fromFrame({ t: "layout", layoutId: "dl-custom", pages: timerMoved(ownPages()) })).toBe(false);
    await startEditing(shown);
    const refused: Record<string, unknown>[] = [
      { t: "layout", layoutId: "dl-second", pages: [{ id: "second-1", name: "Eins", widgets: [{ ...widget("second-clock", "clock", 0, 0), x: 4 }] }] },
      { t: "layout", layoutId: "dl-phone", pages: ownPages() },
      { t: "layout", layoutId: "dl-custom", pages: "nope" },
      { t: "layout", layoutId: "dl-custom", pages: [{ ...ownPages()[0], widgets: [...ownPages()[0].widgets, widget("sneaked", "notes", 0, 3)] }] },
      { t: "layout", layoutId: "dl-custom", pages: [{ ...ownPages()[0], widgets: ownPages()[0].widgets.map((w) => w.id === "own-timer" ? { ...w, x: 10 } : w) }] },
      { t: "layout", layoutId: "dl-custom", pages: [{ ...ownPages()[0], widgets: ownPages()[0].widgets.map((w) => w.id === "own-timer" ? { ...w, x: 2 } : w) }] },
      { t: "layout", layoutId: "dl-custom", pages: [{ ...ownPages()[0], widgets: ownPages()[0].widgets.map((w) => ({ ...w, config: { title: "Fremd" } })) }] },
    ];
    for (const event of refused) expect(await fromFrame(event)).toBe(false);
    expect(fakeDeck.profile).toEqual(before);
    // A gear of a widget that is not there opens nothing; a page that is not there is not remembered.
    await fromFrame({ t: "configure", widgetId: "w-clock" });
    expect(queryByRole("dialog", /einstellen$/)).toBeNull();
    await fromFrame({ t: "page", index: 5 });
    await click(getByRole("button", "Widget hinzufügen", toolbar(shown)));
    await addFromLibrary(/^Notizen/);
    expect(layoutOf("dl-custom").pages![0].widgets.map((w) => w.kind)).toEqual(["clock", "timer", "notes"]);
  });

  /** An own phone layout with one card; `sized` is the frame's page with that card resized. */
  async function oneCard(kind: Widget["kind"], w: number, h: number) {
    const pages: Page[] = [{ id: "own-1", name: "Eigene", widgets: [{ ...newWidget(kind, 0, 0), id: `own-${kind}`, w, h }] }];
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom({ pages })]));
    await startEditing(shown);
    return { shown, sized: (nw: number, nh: number) => [{ ...pages[0], widgets: [{ ...pages[0].widgets[0], w: nw, h: nh }] }] };
  }

  it("discordCannotShrinkBelowPhoneMinimum", async () => {
    // Measured (deviceLayouts.ts phoneMinimums): Discord fits a phone turned in a browser at its catalogue minimum.
    const min = phoneMinSize("discord", "phone", false, false);
    const { sized } = await oneCard("discord", 6, 4);
    // One row lower than the smallest size: refused, the frame's grid goes back to the saved size.
    expect(await fromFrame({ t: "layout", layoutId: "dl-custom", pages: sized(6, min.h - 1) })).toBe(false);
    expect(layoutOf("dl-custom").pages![0].widgets[0]).toMatchObject({ w: 6, h: 4 });
    // Exactly the smallest size is taken.
    expect(await fromFrame({ t: "layout", layoutId: "dl-custom", pages: sized(min.w, min.h) })).toBe(true);
    expect(layoutOf("dl-custom").pages![0].widgets[0]).toMatchObject({ w: min.w, h: min.h });
  });

  it("a kind a phone shows larger stops at its phone minimum, and new cards get it", async () => {
    // The game library needs the whole height of a phone turned in a browser, far more than on a panel.
    const min = phoneMinSize("game", "phone", false, false);
    expect(min.h).toBeGreaterThan(widgetCatalog.game.minH);
    const { shown, sized } = await oneCard("game", 3, min.h);
    // Lower, but still the catalogue's minimum (fine on a panel): refused with the reason.
    expect(await fromFrame({ t: "layout", layoutId: "dl-custom", pages: sized(3, min.h - 1) })).toBe(false);
    expect(layoutOf("dl-custom").pages![0].widgets[0].h).toBe(min.h);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Kleiner passt „Spiele“ auf diesem Gerät nicht.");
    // Adding: a new card gets at least the smallest size a phone needs (the clock four rows instead of its three).
    await click(getByRole("button", "Widget hinzufügen", toolbar(shown)));
    await addFromLibrary(/^Uhr & Datum/);
    const added = layoutOf("dl-custom").pages!.flatMap((pg) => pg.widgets).find((w) => w.kind === "clock")!;
    const clockMin = phoneMinSize("clock", "phone", false, false);
    expect(clockMin.h).toBeGreaterThan(widgetCatalog.clock.h);
    expect(added.w >= clockMin.w && added.h >= clockMin.h).toBe(true);
  });

  it("delayed write after back-to-auto is dropped quietly", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    await startEditing(shown);
    await fromFrame({ t: "configure", widgetId: "own-clock" });
    // A change in the widget's settings waits a moment before it is written …
    await click(getByRole("switch", "Titelzeile ausblenden", getByRole("dialog", "Uhr & Datum einstellen")));
    expect(layoutOf("dl-custom").pages![0].widgets[0].config.hideTitle).toBeUndefined();
    // … and the layout goes back to automatic meanwhile (here from somewhere else): the dialog closes, its write is dropped.
    await act(async () => fakeDeck.actions.update((p) => { const own = p.deviceLayouts!.find((l) => l.id === "dl-custom")!; own.mode = "auto"; delete own.pages; }));
    await settle();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 450)); });
    expect(queryByRole("dialog", "Uhr & Datum einstellen")).toBeNull();
    expect(layoutOf("dl-custom").mode).toBe("auto");
    expect(layoutOf("dl-custom").pages).toBeUndefined();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Das Layout ist wieder automatisch. Die Änderung wurde nicht übernommen.");
    expect(editing()).toBe(false);
  });

  it("switching device resets the editing session", async () => {
    const second = device({ id: "dev-phone-0002", name: "Zweites Handy", layoutId: "dl-second", connected: false });
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" }), second]),
      profileWith([custom(), custom({ id: "dl-second", name: "Zweites", pages: [{ id: "second-1", name: "Eins", widgets: [widget("second-clock", "clock", 0, 0)] }, { id: "second-2", name: "Zwei", widgets: [] }] })]));
    await startEditing(shown);
    await fromFrame({ t: "page", index: 0 });
    // The device bar folds away while editing (lane FX6); "Geräte" in the tools opens it.
    await click(getByRole("button", "Geräte", toolbar(shown)));
    await click(getByRole("radio", /^Zweites Handy/, getByRole("radiogroup", "Geräte", shown)));
    expect(editing()).toBe(false);
    expect(queryByRole("toolbar", "Layout bearbeiten", shown)).toBeNull();
    expect(fakeDeck.actions.setEditing).toHaveBeenLastCalledWith(false, "device");
    expect(fakeDeck.recorder).toBeNull();
    // The first device's layout takes nothing from the frame any more.
    expect(await fromFrame({ t: "layout", layoutId: "dl-custom", pages: timerMoved(ownPages()) })).toBe(false);
    // The second device's session starts on its first page.
    await startEditing(shown);
    await fromFrame({ t: "page", index: 1 });
    await click(getByRole("button", "Widget hinzufügen", toolbar(shown)));
    await addFromLibrary(/^Timer/);
    expect(layoutOf("dl-second").pages![1].widgets.map((w) => w.kind)).toEqual(["timer"]);
    await click(getByRole("button", "Geräte", toolbar(shown)));
    await click(getByRole("radio", /^Testgerät/, getByRole("radiogroup", "Geräte", shown)));
    await startEditing(shown);
    await click(getByRole("button", "Widget hinzufügen", toolbar(shown)));
    await addFromLibrary(/^Notizen/);
    expect(layoutOf("dl-custom").pages![0].widgets.map((w) => w.kind)).toEqual(["clock", "timer", "notes"]);
  });

  it("undo after discard", async () => {
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom()]));
    await startEditing(shown);
    const discard = () => getByRole("button", /verwerfen$/, toolbar(shown)) as HTMLButtonElement;
    expect(discard().disabled).toBe(true);
    await fromFrame({ t: "layout", layoutId: "dl-custom", pages: timerMoved(ownPages()) });
    expect(discard().disabled).toBe(false);
    // Two taps, as in the panel's editor.
    await click(discard());
    expect(layoutOf("dl-custom").pages![0].widgets[1]).toMatchObject({ x: 0, y: 3 });
    await click(getByRole("button", "Alle Änderungen wirklich verwerfen", toolbar(shown)));
    expect(layoutOf("dl-custom").pages).toEqual(ownPages());
    expect(editing()).toBe(true);
    // Discarding is one step of the history: undo brings the change back.
    await click(getByRole("button", "Rückgängig", toolbar(shown)));
    expect(layoutOf("dl-custom").pages![0].widgets[1]).toMatchObject({ x: 0, y: 3 });
  });

  it("a delete armed on one page is not confirmed on another", async () => {
    const two = [...ownPages(), { id: "own-2", name: "Zwei", widgets: [widget("own-notes", "notes", 0, 0)] }];
    const shown = await renderCenter(statusOf([device({ layoutId: "dl-custom" })]), profileWith([custom({ pages: two })]));
    await startEditing(shown);
    await fromFrame({ t: "page", index: 1 });
    // A page with widgets: the first tap arms.
    await click(getByRole("button", "Seite löschen", toolbar(shown)));
    expect(getByRole("button", "Seite wirklich löschen", toolbar(shown))).toBeTruthy();
    // The page shown changes: disarmed, the next tap arms again and deletes nothing.
    await fromFrame({ t: "page", index: 0 });
    await click(getByRole("button", "Seite löschen", toolbar(shown)));
    expect(layoutOf("dl-custom").pages).toHaveLength(2);
    await click(getByRole("button", "Seite wirklich löschen", toolbar(shown)));
    expect(layoutOf("dl-custom").pages!.map((page) => page.id)).toEqual(["own-2"]);
  });
});
