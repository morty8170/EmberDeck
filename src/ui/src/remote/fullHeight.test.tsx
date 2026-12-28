// The room the Home Screen app of an iPhone gives back when iOS counts its status bar twice (fullHeight.ts), and that no other
// page is touched. The numbers are those of WebKit bug 313800; no real iPhone was asked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import type { DeviceInfo } from "./device";
import { applyFullHeight, useFullHeight } from "./fullHeight";

const root = document.documentElement;
const page = (width: number, height: number, screen = { width: 402, height: 874 }) => { vi.stubGlobal("innerWidth", width); vi.stubGlobal("innerHeight", height); vi.stubGlobal("screen", screen); };
beforeEach(() => { document.body.innerHTML = '<div class="app" style="background-color: rgb(1, 2, 3)"></div>'; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); root.removeAttribute("style"); });

describe("the whole height", () => {
  it("gives the second status bar back and colours the strip below, only while the numbers fit", () => {
    page(402, 812);
    applyFullHeight(() => 62);
    expect([root.style.getPropertyValue("--safe-top"), root.style.backgroundColor]).toEqual(["0px", "rgb(1, 2, 3)"]);
    // Turned, or an iOS that does it right: as the stylesheet has it.
    page(874, 340);
    applyFullHeight(() => 0);
    expect([root.style.getPropertyValue("--safe-top"), root.style.backgroundColor]).toEqual(["", ""]);
    page(402, 874);
    applyFullHeight(() => 62);
    expect(root.getAttribute("style") ?? "").toBe("");
  });

  it("listens on an iPhone's Home Screen app only", async () => {
    const listens = vi.spyOn(window, "addEventListener");
    const Page = ({ device }: { device: DeviceInfo }) => { useFullHeight(device); return null; };
    for (const device of [{ platform: "iphone", form: "phone", standalone: false }, { platform: "ipad", form: "tablet", standalone: true }, { platform: "android", form: "phone", standalone: true }] as DeviceInfo[])
      await render(<Page device={device} />, { strict: false });
    expect(listens.mock.calls.filter(([name]) => name === "resize")).toEqual([]);
    await render(<Page device={{ platform: "iphone", form: "phone", standalone: true }} />, { strict: false });
    expect(listens.mock.calls.filter(([name]) => name === "resize")).toHaveLength(1);
    listens.mockRestore();
  });
});
