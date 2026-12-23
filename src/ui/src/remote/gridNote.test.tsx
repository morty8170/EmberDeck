// A widget that does not fit a phone's portrait raster is not dropped silently: a calm note says so and where to arrange
// it (the PC). On the PC the editor shows its own list instead. Invented widgets.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { WidgetGrid } from "../Grid";
import { cleanup, render } from "../test/dom";
import { setTransport } from "../transport";
import type { HostRole } from "../transportTypes";
import type { Page } from "../types";

// Six agent cards (at least 4 × 3, so full width in portrait): the 6 × 12 portrait raster has room for four at most.
const page: Page = { id: "p1", name: "Start", widgets: Array.from({ length: 6 }, (_, i) => ({ id: `w${i}`, kind: "agents" as const, x: (i % 3) * 4, y: i < 3 ? 0 : 3, w: 4, h: 3, config: {} })) };
const as = (role: HostRole) => setTransport({ kind: role === "panel" ? "webview" : "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, role);
const grid = () => render(<WidgetGrid page={page} editing={false} gap={12} columns={12} orientation="portrait" onLayout={() => undefined} onConfigure={() => undefined} onOpenWidget={() => undefined} />);

beforeEach(() => fakeDeck.reset());
afterEach(() => cleanup());

describe("widgets that do not fit a device", () => {
  it("says so calmly on a phone instead of dropping them", async () => {
    as("remote");
    await grid();
    const shown = document.querySelectorAll(".grid-stack-item").length;
    expect(shown).toBeLessThan(page.widgets.length);
    expect(document.querySelector(".grid-device-note")?.textContent)
      .toBe(`${page.widgets.length - shown} Widgets passen auf diesem Gerät nicht – am PC anordnen.`);
  });

  it.each(["panel", "preview"] as const)("says nothing on the PC, where they are arranged (%s): the editors name them", async (role) => {
    as(role);
    await grid();
    expect(document.querySelectorAll(".grid-stack-item").length).toBeLessThan(page.widgets.length);
    expect(document.querySelector(".grid-device-note")).toBeNull();
  });
});
