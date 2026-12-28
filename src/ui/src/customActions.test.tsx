// A tap and a long press on a value of an own widget do what was chosen in its editor, however the value looks (number, ring,
// bar, curve), on the PC and on a device. Without an action a value is no button.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { CustomWidgetView } from "./CustomWidget";
import type { Action, Block, CustomWidget } from "./custom";
import { emptySnapshot } from "./snapshotStore";
import { allByRole, cleanup, click, getByRole, key, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import type { Snapshot } from "./types";
import { CustomDevice } from "./widgets/CustomDevice";

const next: Action = { kind: "deck", action: "nextView" }, dnd: Action = { kind: "deck", action: "dnd" };
const looks = ["value", "ring", "bar", "graph"] as const;
const own = (type: Block["type"], over: Partial<Block>): CustomWidget => ({ layout: "row", blocks: [{ id: "cpu", type, label: "Prozessor", source: { kind: "sensor", id: "cpu" }, unit: "%", min: 0, max: 100, ...over }] });
const ran: string[] = [], hear = (event: Event) => { ran.push((event as CustomEvent<string>).detail); };

beforeEach(() => {
  ran.length = 0;
  window.addEventListener("emberdeck:action", hear);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
  fakeDeck.reset({ snapshot: { ...emptySnapshot, sensors: [{ id: "cpu", name: "CPU", group: "Demo", kind: "Load", unit: "%", value: 23 }] } as unknown as Snapshot });
});
afterEach(() => { window.removeEventListener("emberdeck:action", hear); cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe.each(looks)("on the PC, a value that looks like a %s", (look) => {
  it("runs its action with a tap and with Enter, and says its name and value", async () => {
    await render(<CustomWidgetView custom={own(look, { action: next })} />);
    const button = getByRole("button", /^Prozessor: 23\s%$/);
    expect(button.tabIndex).toBe(0);
    await click(button);
    await key(button, "Enter");
    await key(button, " ");
    expect(ran).toEqual(["nextView", "nextView", "nextView"]);
  });
  it("runs its long press once, without the tap", async () => {
    await render(<CustomWidgetView custom={own(look, { action: next, longAction: dnd })} />);
    vi.useFakeTimers();
    const button = getByRole("button", /^Prozessor/);
    expect(button.dataset.hold).toBe("");
    await act(async () => { button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); vi.advanceTimersByTime(600); button.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); button.click(); });
    expect(ran).toEqual(["dnd"]);
  });
  it("is no button without one", async () => {
    await render(<CustomWidgetView custom={own(look, {})} />);
    expect(allByRole("button")).toEqual([]);
  });
});

describe.each(looks)("on a device, a value that looks like a %s", (look) => {
  it("is a button that asks the PC to run its action", async () => {
    await render(<CustomDevice custom={own(look, { action: { kind: "power", action: "lock" }, longAction: next })} />);
    const button = getByRole("button", /^Prozessor: 23\s%$/);
    expect(button.classList.contains("cwd-tile")).toBe(true);
    expect(button.dataset.type).toBe(look);
  });
  it("is none without one", async () => {
    await render(<CustomDevice custom={own(look, {})} />);
    expect(allByRole("button")).toEqual([]);
  });
});
