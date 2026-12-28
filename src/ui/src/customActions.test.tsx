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
import { WidgetIdContext } from "./widgetContext";

const next: Action = { kind: "deck", action: "nextView" }, dnd: Action = { kind: "deck", action: "dnd" };
const looks = ["value", "ring", "bar", "graph"] as const;
const own = (type: Block["type"], over: Partial<Block>): CustomWidget => ({ layout: "row", blocks: [{ id: "cpu", type, label: "Prozessor", source: { kind: "sensor", id: "cpu" }, unit: "%", min: 0, max: 100, ...over }] });
/** What the host was asked to start, and in short. */
const started = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "shortcut.run").map(([, step]) => step as Record<string, unknown>), ran = () => started().map(({ type, target }) => `${type} ${target}`);

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
  fakeDeck.reset({ snapshot: { ...emptySnapshot, sensors: [{ id: "cpu", name: "CPU", group: "Demo", kind: "Load", unit: "%", value: 23 }] } as unknown as Snapshot });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe.each(looks)("on the PC, a value that looks like a %s", (look) => {
  it("runs its action with a tap and with Enter, and says its name and value", async () => {
    await render(<CustomWidgetView custom={own(look, { action: next })} />);
    const button = getByRole("button", /^Prozessor: 23\s%$/);
    expect(button.tabIndex).toBe(0);
    await click(button);
    await key(button, "Enter");
    await key(button, " ");
    expect(ran()).toEqual(["view next", "view next", "view next"]);
  });
  it("runs its long press once, without the tap", async () => {
    await render(<CustomWidgetView custom={own(look, { action: next, longAction: dnd })} />);
    vi.useFakeTimers();
    const button = getByRole("button", /^Prozessor/);
    expect(button.dataset.hold).toBe("");
    await act(async () => { button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); vi.advanceTimersByTime(600); button.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); button.click(); });
    expect(ran()).toEqual(["dnd deck"]);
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

describe("a button on the PC", () => {
  const button = (id: string, action: Action, over: Partial<Block> = {}): Block => ({ id, type: "button", label: `Knopf ${id}`, action, ...over });
  const show = (...blocks: Block[]) => render(<WidgetIdContext.Provider value="w1"><CustomWidgetView custom={{ layout: "row", blocks }} /></WidgetIdContext.Provider>), dialog = () => document.querySelector("[role=dialog]");
  const press = (id: string) => click(getByRole("button", `Knopf ${id}`));

  it("starts as the step that does the same, by an id of its own", async () => {
    await show(button("a", { kind: "power", action: "sleep" }), button("b", { kind: "ha", entity: "light.desk" }), button("c", { kind: "url", url: "https://example.com/" }), button("d", { kind: "audio", profile: "p1" }), button("e", { kind: "deck", action: "lock" }));
    for (const id of ["a", "b", "c", "d", "e"]) await press(id);
    expect(started()).toEqual([
      { type: "power", target: "sleep", id: "builder-custom:w1/a/tap", label: "Knopf a" }, { type: "ha", target: "light.desk", value: "toggle", id: "builder-custom:w1/b/tap", label: "Knopf b" },
      { type: "url", target: "https://example.com/", id: "builder-custom:w1/c/tap", label: "Knopf c" }, { type: "audio", target: "p1", id: "builder-custom:w1/d/tap", label: "Knopf d" },
      { type: "power", target: "lock", id: "builder-custom:w1/e/tap", label: "Knopf e" }]);
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method !== "shortcut.run")).toEqual([]);
  });
  // The host starts one id once at a time.
  it("does not wait for another one that is still at work", async () => {
    fakeDeck.actions.run.mockImplementation(() => new Promise(() => undefined));
    await show(button("a", { kind: "ha", entity: "light.desk" }), button("b", { kind: "ha", entity: "light.door" }));
    await press("a");
    await press("b");
    expect(started().map(({ id }) => id)).toEqual(["builder-custom:w1/a/tap", "builder-custom:w1/b/tap"]);
  });
  it("leaves the question to the host: it hands over where it came from and whether it always asks", async () => {
    await show(button("a", { kind: "deck", action: "discordMute", confirm: true, imported: true }), button("b", { kind: "ha", entity: "light.desk", confirm: true, imported: true }),
      button("c", { kind: "url", url: "https://example.com/", confirm: true, imported: "always" }), button("d", { kind: "power", action: "shutdown", confirm: true }));
    for (const id of ["a", "b", "c", "d"]) { await press(id); expect(dialog(), id).toBeNull(); }
    expect(started().map(({ type, confirm, imported }) => [type, confirm, imported])).toEqual([["discord", true, true], ["ha", true, true], ["url", true, "always"], ["power", true, undefined]]);
  });
  it("of the person's own never asks, not even one that ends the session", async () => {
    await show(button("a", { kind: "power", action: "restart" }));
    await press("a");
    expect([dialog(), ran(), started()[0].confirm]).toEqual([null, ["power restart"], undefined]);
  });
  it("says what it is where it has no name", async () => {
    await show(button("a", { kind: "url", url: "https://example.com/" }, { label: undefined }));
    await click(getByRole("button", "Knopf"));
    expect(started()[0].label).toBe("Webseite");
  });
});

it("a curve goes on when its card is drawn anew, as when the editor lifts it out of the page", async () => {
  const custom = own("graph", {}), view = () => <WidgetIdContext.Provider value="lifted"><CustomWidgetView custom={custom} /></WidgetIdContext.Provider>;
  const points = () => document.querySelector(".net-graph polyline")?.getAttribute("points")?.trim().split(/\s+/).length ?? 0;
  const next = (time: string, value: number) => act(async () => { fakeDeck.actions.setSnapshot({ ...emptySnapshot, time, sensors: [{ id: "cpu", name: "CPU", group: "Demo", kind: "Load", unit: "%", value }] } as unknown as Snapshot); });
  await render(view());
  for (let i = 1; i <= 5; i++) await next(`10:00:0${i}`, 20 + i);
  const before = points();
  expect(before).toBeGreaterThan(3);
  // Its place is there before the first two values, so nothing jumps when they come.
  await render(<b />);
  await render(view());
  await next("10:00:06", 30);
  expect(points()).toBeGreaterThanOrEqual(before);
});
it("a curve keeps its place while there is nothing to draw yet", async () => {
  await render(<CustomWidgetView custom={own("graph", { source: { kind: "sensor", id: "gone" } })} />);
  expect(document.querySelector(".cw-graph > .net-graph")).not.toBeNull();
  expect(document.querySelector(".net-graph polyline")).toBeNull();
});
