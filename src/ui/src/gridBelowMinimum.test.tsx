// A card stored below its smallest size (an own device layout, a page from before a minimum was raised – a device's
// profile is the host's projection and never repaired there) with a neighbour beside it in a full row. GridStack grows a
// card to the gs-min-w/-h it is given and pushes the neighbour away; with no room left in the raster (maxRow) GridStack's
// _fixCollisions and moveNode call each other until the stack runs out, and the whole phone page fell over ("Die
// Oberfläche hat einen Fehler", RangeError: Maximum call stack size exceeded) – lane CWEB's finding F1: the agents card
// 3 × 4 beside the Discord card 9 × 4 on an iPad turned. The grid never lets GridStack grow a card by itself: the minimum
// it hands over is never larger than the card's place as drawn. Invented widgets.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import type { GridItemHTMLElement } from "gridstack";
import { WidgetGrid } from "./Grid";
import { unitOf } from "./gridUnit";
import { minSize } from "./profile";
import { cleanup, render } from "./test/dom";
import { setTransport } from "./transport";
import type { Page } from "./types";

const grid = (page: Page) => render(<WidgetGrid page={page} editing={false} gap={12} columns={12} orientation="landscape"
  onLayout={() => undefined} onConfigure={() => undefined} onOpenWidget={() => undefined} />);
const node = (id: string) => document.querySelector<GridItemHTMLElement>(`.grid-stack-item[gs-id="${id}"]`)?.gridstackNode;
const place = (id: string) => { const n = node(id); return n && { x: n.x, y: n.y, w: n.w, h: n.h }; };
const size = (width: number, height: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
};

beforeEach(() => {
  // An iPad turned (1180 × 820), the phone page.
  size(1180, 820);
  fakeDeck.reset();
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, "remote");
});
afterEach(() => { cleanup(); size(1024, 768); });

describe("a card stored below its smallest size beside a neighbour", () => {
  it("tabletTurnedAgentsBesideDiscordDoesNotOverflowTheStack", async () => {
    // The page of lane CWEB's repro (e2e/webkit-phone.spec.ts approvalPage): the agents card narrower than its catalogue
    // minimum (4 × 3) and the Discord call filling the rest of the row.
    const page: Page = { id: "p-approvals", name: "Freigaben", widgets: [
      { id: "w-agents", kind: "agents", x: 0, y: 0, w: 3, h: 4, portrait: { x: 0, y: 0, w: 3, h: 6 }, config: {} },
      { id: "w-discord", kind: "discord", x: 3, y: 0, w: 9, h: 4, portrait: { x: 0, y: 6, w: 6, h: 6 }, config: {} },
    ] };
    await expect(grid(page)).resolves.toBeDefined();
    // GridStack left both cards where the layout puts them: nothing grew, nothing was pushed.
    expect(place("w-agents")).toEqual({ x: 0, y: 0, w: 3, h: 4 });
    expect(place("w-discord")).toEqual({ x: 3, y: 0, w: 9, h: 4 });
    expect(node("w-agents")!.minW).toBe(3);
  });

  it("aCardMadeSmallerOnThePcWhileItsPageIsShownStaysWhereItIsPut", async () => {
    // The page is being arranged on the PC: the same cards at new places, so the grid stays the same one. GridStack read
    // the smallest sizes when it was made and would grow the card back over its neighbour.
    const page = (agents: number): Page => ({ id: "p-live", name: "Live", widgets: [
      { id: "w-agents", kind: "agents", x: 0, y: 0, w: agents, h: 4, config: {} },
      { id: "w-discord", kind: "discord", x: agents, y: 0, w: 12 - agents, h: 4, config: {} },
    ] });
    await grid(page(6));
    expect(node("w-agents")!.minW).toBe(minSize("agents", unitOf(page(6))).w);
    await grid(page(3));
    expect([place("w-agents"), place("w-discord")]).toEqual([{ x: 0, y: 0, w: 3, h: 4 }, { x: 3, y: 0, w: 9, h: 4 }]);
    expect(node("w-agents")!.minW).toBe(3);
  });

  it("aCardAtItsSizeKeepsItsCatalogueMinimum", async () => {
    // Nothing changes for a card at or above its smallest size (every repaired profile, the automatic layouts).
    const page: Page = { id: "p-start", name: "Start", widgets: [
      { id: "w-agents", kind: "agents", x: 0, y: 0, w: 6, h: 4, config: {} },
      { id: "w-discord", kind: "discord", x: 6, y: 0, w: 6, h: 4, config: {} },
    ] };
    await grid(page);
    const unit = unitOf(page);
    expect([node("w-agents")!.minW, node("w-agents")!.minH]).toEqual([minSize("agents", unit).w, minSize("agents", unit).h]);
    expect([node("w-discord")!.minW, node("w-discord")!.minH]).toEqual([minSize("discord", unit).w, minSize("discord", unit).h]);
  });
});
