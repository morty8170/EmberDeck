// The device editor stops a resize at the size a widget fits on the phone (deviceLayouts.ts deviceMinSize). GridStack
// reads a card's gs-min-w/-h only once, when the card is added, and the grid exists before the editor turns on – so the
// minimum has to reach GridStack's own nodes when editing starts (review fix 3). Invented widgets.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import type { GridItemHTMLElement } from "gridstack";
import { deviceMinSize, newDeviceLayout } from "../deviceLayouts";
import { WidgetGrid } from "../Grid";
import { unitOf } from "../gridUnit";
import { defaultProfile, minSize } from "../profile";
import { cleanup, render } from "../test/dom";
import { setTransport } from "../transport";
import type { Page } from "../types";

// A game library as tall as a phone turned (its phone minimum there is the whole height) and a clock beside it.
const page: Page = { id: "p1", name: "Start", widgets: [
  { id: "w-game", kind: "game", x: 0, y: 0, w: 6, h: 6, config: {} },
  { id: "w-clock", kind: "clock", x: 6, y: 0, w: 4, h: 4, config: {} },
] };
const grid = (editing: boolean) => render(<WidgetGrid page={page} editing={editing} gap={12} columns={12} orientation="landscape"
  onLayout={() => undefined} onConfigure={() => undefined} onOpenWidget={() => undefined} />);
const node = (id: string) => document.querySelector<GridItemHTMLElement>(`.grid-stack-item[gs-id="${id}"]`)!.gridstackNode!;

const size = (width: number, height: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
};
beforeEach(() => {
  // A phone turned (the page's own form follows its size, deviceLayouts.ts deviceMinSize).
  size(915, 412);
  fakeDeck.reset();
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, "preview");
});
afterEach(() => { cleanup(); size(1024, 768); });

describe("the device editor's resize", () => {
  it("phoneMinimumReachesGridStackWhenEditingStarts", async () => {
    const unit = unitOf(page);
    await grid(false);
    // Outside the editor the widget's own minimum (nothing can be resized there anyway).
    expect(node("w-game").minH).toBe(minSize("game", unit).h);
    await grid(true);
    for (const widget of page.widgets) {
      const min = deviceMinSize(widget.kind, unit, false, { w: widget.w, h: widget.h }, "phone");
      expect([node(widget.id).minW, node(widget.id).minH]).toEqual([min.w, min.h]);
    }
    // The game library may not get lower than the whole height of a phone turned.
    expect(node("w-game").minH).toBe(6);
    expect(node("w-game").minH).toBeGreaterThan(minSize("game", unit).h);
    await grid(false);
    expect(node("w-game").minH).toBe(minSize("game", unit).h);
  });

  it("stopsAtTheMinimumOfTheLayoutsFormLikeTheRefusal", async () => {
    // A phone layout shown in a frame as large as a tablet (the device centre's preview, zoomed): the minimum is the
    // phone's, as the editor's refusal reads it (layout.form, review minor 8), not the frame's size.
    size(1024, 768);
    const profile = defaultProfile();
    profile.deviceLayouts = [{ ...newDeviceLayout("phone", "Handy"), id: "lay-phone" }];
    fakeDeck.reset({ profile });
    await grid(true);
    expect(node("w-game").minH).toBe(deviceMinSize("game", unitOf(page), false, { w: 6, h: 6 }, "phone").h);
    expect(node("w-game").minH).toBe(6);
  });
});
