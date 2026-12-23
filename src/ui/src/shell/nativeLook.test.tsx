// The colours the host's own windows take over (nativeLook.ts): read as they come out on screen, told once per change,
// and never from a phone or tablet. Component tests (happy-dom, no host); how the host mixes and guards the colours is
// tested there (NativeDialogTests.cs).
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({ ready: true, call: vi.fn<(method: string, args: unknown) => Promise<unknown>>() }));
vi.mock("../bridge", () => ({ nativeAvailable: () => bridge.ready, call: bridge.call }));

import { computedHex } from "../color";
import { cleanup, render } from "../test/dom";
import { readLook, useNativeLook } from "./nativeLook";

/** What the browser answers for the colour an element wears: here the theme's four, by the property that names them. */
let colors: Record<string, string>;
beforeEach(() => {
  bridge.ready = true;
  bridge.call.mockReset().mockResolvedValue(true);
  colors = { "--u-base": "oklch(0.31 0.042 163)", "--u-ink": "rgb(255, 248, 241)", "--u-dim": "oklch(0.875 0.02 250)", "--accent": "color(srgb 0.949 0.769 0.412)" };
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
    const worn = /var\((--[\w-]+)(?:, var\((--[\w-]+)\))?\)/.exec((element as HTMLElement).style.color);
    return { color: (worn && (colors[worn[1]] ?? colors[worn[2]])) ?? "" } as CSSStyleDeclaration;
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("computed colours", () => {
  it("reads every form a browser answers with", () => {
    expect(computedHex("rgb(36, 32, 37)")).toBe("#242025");
    expect(computedHex("rgba(36, 32, 37, 1)")).toBe("#242025");
    expect(computedHex("color(srgb 0.1 0.2 0.3)")).toBe("#1a334d");
    expect(computedHex("color(srgb 1.02 -0.01 0.5)")).toBe("#ff0080");
    expect(computedHex("oklch(1 0 none)")).toBe("#ffffff");
    expect(computedHex("oklch(0.72 0.13 55)")).toMatch(/^#[\da-f]{6}$/);
  });
  it("says nothing about a colour that lets something through or that it does not know", () => {
    for (const value of ["", "transparent", "rgba(0, 0, 0, 0.5)", "color(srgb 0.1 0.2 0.3 / 0.94)", "color(display-p3 1 0 0)", "lab(50 20 30)", "rgb(from red r g b)"])
      expect(computedHex(value), value).toBeNull();
  });
});

describe("the look for the host's windows", () => {
  it("names the ground, the texts and the accent, and leaves nothing behind", () => {
    const place = document.createElement("div");
    expect(readLook(place)).toEqual({ page: computedHex(colors["--u-base"]), ink: "#fff8f1", muted: computedHex(colors["--u-dim"]), accent: "#f2c469" });
    expect(place.childNodes).toHaveLength(0);
    // A window colour of the person's own comes before the theme's.
    colors["--user-window"] = "rgb(20, 40, 90)";
    expect(readLook(place)?.page).toBe("#14285a");
    // One colour the browser does not say: nothing half is told.
    colors["--accent"] = "";
    expect(readLook(place)).toBeNull();
  });

  function Probe({ active = true, theme }: { active?: boolean; theme: string }) {
    const place = useRef<HTMLDivElement>(null);
    useNativeLook(place, active, theme);
    return <div ref={place} />;
  }

  it("tells the host when the theme changes the colours, and only then", async () => {
    await render(<Probe theme="a" />);
    expect(bridge.call).toHaveBeenCalledTimes(1);
    expect(bridge.call).toHaveBeenLastCalledWith("window.look", { page: computedHex(colors["--u-base"]), ink: "#fff8f1", muted: computedHex(colors["--u-dim"]), accent: "#f2c469" });
    // Something else about the theme changed: the same colours are not told again.
    await render(<Probe theme="b" />);
    expect(bridge.call).toHaveBeenCalledTimes(1);
    colors["--accent"] = "rgb(22, 96, 57)";
    await render(<Probe theme="c" />);
    expect(bridge.call).toHaveBeenCalledTimes(2);
    expect(bridge.call).toHaveBeenLastCalledWith("window.look", expect.objectContaining({ accent: "#166039" }));
  });

  it("tries again with the next change when the host did not take it", async () => {
    bridge.call.mockRejectedValueOnce(new Error("no"));
    await render(<Probe theme="a" />);
    await render(<Probe theme="b" />);
    expect(bridge.call).toHaveBeenCalledTimes(2);
  });

  it("stays silent on a phone or tablet, before the profile is there and without a host", async () => {
    await render(<Probe active={false} theme="a" />);
    bridge.ready = false;
    await render(<Probe theme="b" />);
    expect(bridge.call).not.toHaveBeenCalled();
  });
});
