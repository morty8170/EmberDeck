// E24: a phone or tablet in continuous use: dimmed at night, a screen saver (clock or black) after the layout's minutes
// without a touch, a small pixel shift every minute; a tap wakes it and does not reach the widget underneath.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { cleanStandby, defaultStandby, saverMinutesOf, Standby } from "./Standby";

const saver = () => document.querySelector<HTMLElement>(".remote-saver");
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 13, 12, 0, 0)); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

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

  it("nightDimSetsAndRestoresBrightness: in the app the night dims the screen itself (no dark layer) and gives the brightness back", async () => {
    const setBrightness = vi.fn();
    vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 1, version: "1.0.0", code: 1, webview: "124", via: "cable" }), setBrightness });
    vi.setSystemTime(new Date(2026, 11, 13, 6, 59, 0));
    await render(<Standby settings={{ dimNight: true, saver: "off", saverMinutes: 10, shift: false }}><span>Widget</span></Standby>);
    expect(setBrightness).toHaveBeenLastCalledWith(0.15);
    expect(document.querySelector(".remote-dim")).toBeNull();
    // Seven o'clock: day again, the system's brightness is back.
    await later(2 * 60_000);
    expect(setBrightness).toHaveBeenLastCalledWith(-1);
    vi.setSystemTime(new Date(2026, 11, 13, 23, 0, 0));
    await later(60_000);
    expect(setBrightness).toHaveBeenLastCalledWith(0.15);
    // Leaving the page gives the brightness back.
    cleanup();
    expect(setBrightness).toHaveBeenLastCalledWith(-1);
  });

  it("nightDimSetsAndRestoresBrightness: without the app the dark layer stays", async () => {
    vi.setSystemTime(new Date(2026, 11, 13, 23, 0, 0));
    await render(<Standby settings={{ dimNight: true, saver: "off", saverMinutes: 10, shift: false }}><span>Widget</span></Standby>);
    expect(document.querySelector(".remote-dim")).not.toBeNull();
  });

  it("takes the focus with the screen saver and leaves nothing under it reachable", async () => {
    // Finding B-9: keyboard and screen reader never reach a widget under the screen saver.
    await render(<Standby settings={{ dimNight: false, saver: "black", saverMinutes: 1, shift: false }}><button>Widget</button></Standby>);
    const wrapper = document.querySelector<HTMLElement>(".remote-standby")!;
    expect(wrapper.hasAttribute("inert")).toBe(false);
    await later(60_000);
    expect(wrapper.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(saver());
    await act(async () => { saver()!.click(); });
    expect(wrapper.hasAttribute("inert")).toBe(false);
  });

  it("does not dim at night unless the layout switches it on", () => {
    // User decision: the night dimming (15 % in the app) is off by default, also for a layout or stored value without it.
    expect(defaultStandby.dimNight).toBe(false);
    expect(cleanStandby({ saver: "off", saverMinutes: 10, shift: true })?.dimNight).toBe(false);
  });

  it("keeps the saver's minutes finite, from 1 to 720, whatever was stored", async () => {
    // Finding B-6: a stored "Infinity" or "NaN" must not start the saver at once (a timer of NaN fires right away).
    expect([0, 1, 30.4, 720, 9999, Number.NaN, Number.POSITIVE_INFINITY, -5].map(saverMinutesOf)).toEqual([1, 1, 30, 720, 720, 10, 10, 1]);
    expect(saverMinutesOf("5")).toBe(10);
    expect(cleanStandby({ dimNight: "yes", saver: "rainbow", saverMinutes: null, shift: 1 })).toEqual(defaultStandby);
    expect(cleanStandby({ dimNight: false, saver: "clock", saverMinutes: 3, shift: false })).toEqual({ dimNight: false, saver: "clock", saverMinutes: 3, shift: false });
    expect(cleanStandby(null)).toBeUndefined();
    expect(cleanStandby("x")).toBeUndefined();
    await render(<Standby settings={{ dimNight: false, saver: "clock", saverMinutes: Number.NaN, shift: false }}><span>Widget</span></Standby>);
    await later(1000);
    expect(saver()).toBeNull();
    await later(10 * 60_000);
    expect(saver()).not.toBeNull();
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
