// The device sheet: a modal dialog that takes the focus without a ring after a touch, keeps it inside, closes with
// Escape; the keep-awake help names the device setting first and the "hold on EmberDeck" modes as an addition.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeviceNav } from "../App";
import { cleanup, getByRole, render } from "../test/dom";
import { DeviceSheet } from "./DeviceSheet";

const nav: DeviceNav = { pages: [{ id: "p1", name: "Start", widgets: [] }, { id: "p2", name: "Seite 2", widgets: [] }], pageIndex: 0,
  goToPage: vi.fn(), mode: "standard", selectMode: vi.fn(), views: ["standard", "media"] };
const noWake = { available: false, held: false, toggle: vi.fn() };
const tab = (shift = false) => act(async () => {
  document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: shift, bubbles: true, cancelable: true }));
});

afterEach(() => cleanup());

describe("device sheet", () => {
  it("takes the focus onto the sheet itself, keeps it inside and closes with Escape", async () => {
    const close = vi.fn();
    await render(<DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={close} onForget={vi.fn()} />);
    const sheet = getByRole("dialog", "Dieses Gerät");
    expect(document.activeElement).toBe(sheet);
    // Shift+Tab from the sheet goes to its last control, Tab from the last back to the first.
    await tab(true);
    const buttons = [...sheet.querySelectorAll("button")];
    expect(document.activeElement).toBe(buttons.at(-1));
    await tab();
    expect(document.activeElement).toBe(buttons[0]);
    await act(async () => { sheet.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(close).toHaveBeenCalled();
  });

  it("names the automatic lock first and holding the device on EmberDeck only as an addition", async () => {
    await render(<DeviceSheet nav={nav} platform="iphone" wake={noWake} onClose={vi.fn()} onForget={vi.fn()} />);
    const help = document.querySelector(".remote-keep-awake")!;
    expect(help.querySelector("h3")?.textContent).toBe("Bildschirm wach halten");
    expect(help.textContent).toContain("Automatische Sperre: Nie.");
    expect(help.querySelector("h4")?.textContent).toBe("Zusätzlich: Gerät auf EmberDeck festhalten");
    expect(help.textContent).toContain("Der Bildschirm geht damit trotzdem aus.");
    cleanup();
    // With a wake lock (secure context) the heading and the button do not say the same.
    await render(<DeviceSheet nav={nav} platform="android" wake={{ available: true, held: false, toggle: vi.fn() }} onClose={vi.fn()} onForget={vi.fn()} />);
    const lock = document.querySelector(".remote-keep-awake")!;
    expect(lock.querySelector("h3")?.textContent).toBe("Bildschirm");
    expect(lock.querySelector("button")?.textContent).toBe("Bildschirm wach halten");
  });
});
