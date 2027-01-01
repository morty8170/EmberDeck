// The layer that never takes the game's keyboard: what is focused in it does not make EmberDeck the window in front, a finger
// opens it without moving the focus, the keyboard gets in and back out, and there is only ever one.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { needsKeyboard } from "../keyboardFocus";
import { registerOverlay } from "../overlayStack";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { confirmArmMs } from "../twoStep";
import { QuietLayer } from "./QuietLayer";

const ring = (on: boolean) => document.documentElement.toggleAttribute("data-ring", on);
let clock = 0;
beforeEach(() => { clock = 10_000; vi.spyOn(performance, "now").mockImplementation(() => clock); });
afterEach(() => { cleanup(); ring(false); vi.restoreAllMocks(); });

const press = (key: string, target: EventTarget = document.body) => act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
const layer = (onClose: () => void, more: Partial<Parameters<typeof QuietLayer>[0]> = {}) =>
  <QuietLayer icon={null} title="Welcher Bildschirm?" onClose={onClose} actions={<><button>Nochmal</button><button className="main">Anderer Ordner</button></>} {...more}><p>Text</p></QuietLayer>;
const backdrop = () => document.querySelector<HTMLElement>(".quiet-backdrop")!;

describe("the quiet layer", () => {
  it("is a named region and no dialog, so a focused button in it takes nothing away from a game", async () => {
    await render(layer(() => undefined));
    const region = getByRole("region", "Welcher Bildschirm?");
    expect(region.closest('[role="dialog"], [aria-modal]')).toBeNull();
    for (const button of region.querySelectorAll("button")) { act(() => button.focus()); expect(document.activeElement).toBe(button); expect(needsKeyboard(button)).toBe(false); }
  });

  it("leaves the focus alone when a finger or the mouse opens it", async () => {
    await render(<button id="key">Screenshot</button>);
    act(() => document.getElementById("key")!.focus());
    await render(<><button id="key">Screenshot</button>{layer(() => undefined)}</>);
    expect(document.activeElement).toBe(document.getElementById("key"));
  });

  it("gives its first button the focus when the keyboard opens it, and gives it back at the end", async () => {
    ring(true);
    await render(<><button id="key">Screenshot</button></>);
    act(() => document.getElementById("key")!.focus());
    await render(<><button id="key">Screenshot</button>{layer(() => undefined)}</>);
    expect(document.activeElement).toBe(getByRole("button", "Schließen"));
    await render(<><button id="key">Screenshot</button></>);
    expect(document.activeElement).toBe(document.getElementById("key"));
  });

  it("closes with X, Escape and a tap beside it, but not with the second tap of the one that opened it", async () => {
    const close = vi.fn();
    await render(layer(close));
    clock += confirmArmMs - 1;
    await click(backdrop());
    expect(close).not.toHaveBeenCalled();
    clock += 1;
    await click(backdrop());
    await click(getByRole("button", "Schließen"));
    await press("Escape");
    expect(close).toHaveBeenCalledTimes(3);
    // A tap on the layer itself is none beside it.
    await click(getByRole("region"));
    expect(close).toHaveBeenCalledTimes(3);
  });

  it("leaves the keys to a window above it and to a text field, and hands others to its owner", async () => {
    const close = vi.fn(), key = vi.fn((event: KeyboardEvent) => event.key === "ArrowLeft"), outside = vi.fn();
    window.addEventListener("keydown", outside);
    await render(<><input id="field" />{layer(close, { onKey: key })}</>);
    await press("ArrowLeft");
    expect(outside).not.toHaveBeenCalled();
    await press("a");
    expect(outside).toHaveBeenCalledTimes(1);
    await press("Escape", document.getElementById("field")!);
    const above = document.createElement("div");
    document.body.append(above);
    const gone = registerOverlay(above);
    await press("Escape");
    expect(close).not.toHaveBeenCalled();
    gone();
    await press("Escape");
    expect(close).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", outside);
  });

  it("is the only one: a second one closes the first", async () => {
    const first = vi.fn(), second = vi.fn();
    await render(<>{layer(first)}</>);
    await render(<>{layer(first)}{layer(second, { title: "Aufnahme" })}</>);
    expect(first).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(queryByRole("region", "Aufnahme")).not.toBeNull();
  });
});
