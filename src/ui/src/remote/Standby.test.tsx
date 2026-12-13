// E24: a phone or tablet in continuous use: dimmed at night, a screen saver (clock or black) after the layout's minutes
// without a touch, a small pixel shift every minute; a tap wakes it and does not reach the widget underneath.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { Standby } from "./Standby";

const saver = () => document.querySelector<HTMLElement>(".remote-saver");
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 13, 12, 0, 0)); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("standby on a device", () => {
  it("standby saver starts after inactivity and wakes on tap", async () => {
    const tapped = vi.fn();
    await render(<Standby settings={{ dimNight: false, saver: "clock", saverMinutes: 2, shift: false }}><button onClick={tapped}>Widget</button></Standby>);
    await later(60_000);
    // A touch in between starts the waiting time again.
    await act(async () => { window.dispatchEvent(new Event("pointerdown")); });
    await later(90_000);
    expect(saver()).toBeNull();
    await later(30_000);
    expect(saver()).not.toBeNull();
    expect(saver()!.dataset.saver).toBe("clock");
    expect(saver()!.textContent).toMatch(/12:0\d/);
    await act(async () => { saver()!.click(); });
    expect(saver()).toBeNull();
    expect(tapped).not.toHaveBeenCalled();
  });

  it("goes black for OLED screens, dims at night and shifts the content every minute", async () => {
    vi.setSystemTime(new Date(2026, 11, 13, 23, 0, 0));
    await render(<Standby settings={{ dimNight: true, saver: "black", saverMinutes: 1, shift: true }}><span>Widget</span></Standby>);
    expect(document.querySelector(".remote-dim")).not.toBeNull();
    const wrapper = document.querySelector<HTMLElement>(".remote-standby")!;
    const first = wrapper.style.getPropertyValue("--device-shift-x");
    expect(first).toMatch(/^-?\d+px$/);
    await later(60_000);
    expect(saver()?.dataset.saver).toBe("black");
    expect(saver()?.textContent).toBe("");
    expect(wrapper.style.getPropertyValue("--device-shift-x")).not.toBe(first);
  });

  it("does nothing in the preview or without a saver", async () => {
    await render(<Standby enabled={false} settings={{ dimNight: true, saver: "clock", saverMinutes: 1, shift: true }}><span>Widget</span></Standby>);
    await later(120_000);
    expect(saver()).toBeNull();
    expect(document.querySelector(".remote-dim")).toBeNull();
    cleanup();
    await render(<Standby settings={{ dimNight: false, saver: "off", saverMinutes: 1, shift: false }}><span>Widget</span></Standby>);
    await later(120_000);
    expect(saver()).toBeNull();
  });
});
