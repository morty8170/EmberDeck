// Component tests (happy-dom, no host): the layout editor's parts work on the layout target they are given. Over a
// device target the editor session discards to the device's pages, the widget library adds to the device's page, the
// widget settings duplicate and remove there, and widget edits go through a target given to the widgets; the panel's
// Start pages stay as they are. DeckContext is a fake. Device layouts, pages and names are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { useDeckActions, useProfile } from "./DeckContext";
import { newDeviceLayout } from "./deviceLayouts";
import { WidgetLibrary, WidgetSettings } from "./dialogs";
import { useEditSession } from "./editSession";
import { useWidgetEdit } from "./featureHooks";
import type { Raster } from "./layoutEdit";
import { deviceTarget, LayoutTargetContext, type LayoutTarget } from "./layoutTarget";
import { defaultProfile, newWidget, validateProfile } from "./profile";
import { confirmArmMs } from "./twoStep";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render } from "./test/dom";
import type { DeviceLayout, Page, Profile } from "./types";

const raster: Raster = { portrait: false, columns: 12 };
const page = (id: string, widgetIds: string[]): Page => ({ id, name: id, widgets: widgetIds.map((w, i) => ({ ...newWidget("clock", 0, i * 3), id: w })) });
const custom = (id: string, pages: Page[]): DeviceLayout => ({ ...newDeviceLayout("phone", "Testgerät"), id, mode: "custom", pages });

/** Start pages as by default and a phone layout "c1" with two own pages. */
function profileWithDevice(): Profile {
  const p = defaultProfile();
  p.deviceLayouts = [custom("c1", [page("own-1", ["own-w1"]), page("own-2", [])])];
  return validateProfile(p);
}
const own = () => fakeDeck.profile.deviceLayouts![0].pages!;
/** The device target as a component builds it on every render (from the profile shown). */
function useDevice(): LayoutTarget {
  return deviceTarget(useProfile(), useDeckActions().update, "c1", raster, 8);
}

let standard: Page[];
beforeEach(() => {
  fakeDeck.reset({ profile: profileWithDevice() });
  standard = structuredClone(fakeDeck.profile.layouts.standard);
});
afterEach(cleanup);

describe("the layout editor over a device target", () => {
  it("discards to the device's pages of the session start, never touching the panel", async () => {
    let session: ReturnType<typeof useEditSession> | undefined;
    function Probe() { session = useEditSession(true, useDevice()); return null; }
    await render(<Probe />);
    const start = structuredClone(own());
    expect(session!.changed).toBe(false);
    await act(async () => deviceTarget(fakeDeck.profile, fakeDeck.actions.update, "c1", raster, 8).write((pages) => pages.slice(0, 1)));
    expect(session!.changed).toBe(true);
    await act(async () => session!.discard());
    expect(own()).toEqual(start);
    expect(session!.changed).toBe(false);
    expect(fakeDeck.profile.layouts.standard).toEqual(standard);
  });

  it("begins anew with another whole profile: “Verwerfen” never puts pages of the one before into it", async () => {
    let session: ReturnType<typeof useEditSession> | undefined;
    function Probe() { session = useEditSession(true, useDevice()); return null; }
    await render(<Probe />);
    await act(async () => deviceTarget(fakeDeck.profile, fakeDeck.actions.update, "c1", raster, 8).write((pages) => pages.slice(0, 1)));
    // A backup restored in the settings above the editor.
    const other = profileWithDevice();
    other.deviceLayouts![0].pages = [page("other-1", ["other-w1"])];
    await act(async () => { fakeDeck.actions.replace(other); });
    expect([session!.changed, fakeDeck.history.past]).toEqual([false, []]);
    await act(async () => session!.discard());
    expect(own().map((p) => p.id)).toEqual(["other-1"]);
  });

  it("the library adds to the device's page", async () => {
    function Library() { return <WidgetLibrary target={useDevice()} pageId="own-2" onClose={() => undefined} />; }
    await render(<Library />);
    await click(getByRole("option", /^Timer/));
    await click(getByRole("button", /^Hinzufügen/));
    expect(own()[1].widgets.map((w) => w.kind)).toEqual(["timer"]);
    expect(fakeDeck.profile.layouts.standard).toEqual(standard);
  });

  it("the widget settings duplicate and remove on the device's page", async () => {
    function Settings() {
      const target = useDevice();
      const widget = target.pages[0]?.widgets.find((w) => w.id === "own-w1");
      return widget ? <WidgetSettings target={target} pageId="own-1" widget={widget} onClose={() => undefined} /> : null;
    }
    await render(<Settings />);
    await click(getByRole("button", "Duplizieren"));
    expect(own()[0].widgets.map((w) => w.kind)).toEqual(["clock", "clock"]);
    cleanup();
    await render(<Settings />);
    await click(getByRole("button", "Entfernen"));
    await act(async () => { await new Promise((done) => setTimeout(done, confirmArmMs + 30)); });
    await click(getByRole("button", "Entfernen", getByRole("dialog", /^Widget „.*“ entfernen\?$/)));
    expect(own()[0].widgets.map((w) => w.id)).not.toContain("own-w1");
    expect(fakeDeck.profile.layouts.standard).toEqual(standard);
  });

  it("widget edits go through the layout target the widgets are given", async () => {
    const write = vi.fn<LayoutTarget["write"]>();
    const target: LayoutTarget = { pages: own(), write, raster, gap: 8, label: "Testgerät" };
    let edit: ReturnType<typeof useWidgetEdit> | undefined;
    function Widget() { edit = useWidgetEdit("own-w1"); return null; }
    await render(<LayoutTargetContext.Provider value={target}><Widget /></LayoutTargetContext.Provider>);
    await act(async () => edit!((config) => { config.title = "Neu"; }));
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
    const pages = own();
    const next = write.mock.calls[0][0](pages, fakeDeck.profile);
    expect(next[0].widgets[0].config.title).toBe("Neu");
    // The pages handed in stay as they are (a target may pass its live pages).
    expect(pages[0].widgets[0].config.title).toBeUndefined();
  });

  it("widget edits without a target still reach the widget wherever it is", async () => {
    let edit: ReturnType<typeof useWidgetEdit> | undefined;
    function Widget() { edit = useWidgetEdit("own-w1"); return null; }
    await render(<Widget />);
    await act(async () => edit!((config) => { config.title = "Neu"; }));
    expect(own()[0].widgets[0].config.title).toBe("Neu");
    expect(fakeDeck.profile.layouts.standard).toEqual(standard);
  });
});
