// The room the Home Screen app of an iPhone gives back when iOS counts its status bar twice (fullHeight.ts), and that no other
// page is touched. The numbers are those of WebKit bug 313800; no real iPhone was asked.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import type { DeviceInfo } from "./device";
import { applyFullHeight, useFullHeight } from "./fullHeight";
import { SIZE_SETTLE_MS } from "./screenReport";

vi.mock("./screenReport", async (original) => ({ ...await original<typeof import("./screenReport")>(), freeEdges: () => ({ top: 62, right: 0, bottom: 34, left: 0 }) }));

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

  it("follows the page: from the pairing screen to the dashboard, and to another theme", async () => {
    vi.useFakeTimers();
    try {
      page(402, 812);
      const colour = () => root.style.backgroundColor;
      const later = () => act(async () => { await vi.advanceTimersByTimeAsync(SIZE_SETTLE_MS + 50); });
      const Page = ({ paired }: { paired: boolean }) => {
        useFullHeight({ platform: "iphone", form: "phone", standalone: true }, paired);
        return paired ? <div className="app" style={{ backgroundColor: "rgb(4, 5, 6)" }} /> : <main className="remote-pair" style={{ backgroundColor: "rgb(19, 18, 25)" }} />;
      };
      document.body.innerHTML = "";
      await render(<Page paired={false} />);
      await later();
      expect(colour()).toBe("rgb(19, 18, 25)");
      await render(<Page paired />);
      await later();
      expect(colour()).toBe("rgb(4, 5, 6)");
      // The dashboard's own colours, then the palette on the root (shell/useThemeVars.ts).
      const app = document.querySelector<HTMLElement>(".app")!;
      app.style.backgroundColor = "rgb(7, 8, 9)";
      await later();
      expect(colour()).toBe("rgb(7, 8, 9)");
      const style = vi.spyOn(window, "getComputedStyle").mockReturnValue({ backgroundColor: "rgb(10, 11, 12)" } as CSSStyleDeclaration);
      root.style.setProperty("--tc-nh", "20");
      await later();
      expect(colour()).toBe("rgb(10, 11, 12)");
      // Its own writing starts nothing again.
      const looks = style.mock.calls.length;
      for (let i = 0; i < 8; i++) await later();
      expect(style.mock.calls.length).toBeLessThanOrEqual(looks + 1);
      style.mockRestore();
    } finally { vi.useRealTimers(); }
  });

  it("notices the dashboard that comes later: a paired phone waits for the PC's profile first", async () => {
    vi.useFakeTimers();
    try {
      page(402, 812);
      document.body.innerHTML = "";
      const later = () => act(async () => { await vi.advanceTimersByTimeAsync(SIZE_SETTLE_MS + 50); });
      const Page = () => { useFullHeight({ platform: "iphone", form: "phone", standalone: true }, true); return null; };
      await render(<Page />);
      await later();
      expect(root.style.backgroundColor).toBe("");
      // The dashboard is drawn and puts its design on the root (shell/useThemeVars.ts).
      document.body.insertAdjacentHTML("beforeend", '<div class="app" style="background-color: rgb(1, 2, 3)"></div>');
      root.dataset.ultra = "classic";
      await later();
      expect(root.style.backgroundColor).toBe("rgb(1, 2, 3)");
    } finally { vi.useRealTimers(); delete root.dataset.ultra; }
  });

  it("listens on an iPhone's Home Screen app only", async () => {
    const listens = vi.spyOn(window, "addEventListener");
    const Page = ({ device }: { device: DeviceInfo }) => { useFullHeight(device, true); return null; };
    for (const device of [{ platform: "iphone", form: "phone", standalone: false }, { platform: "ipad", form: "tablet", standalone: true }, { platform: "android", form: "phone", standalone: true }] as DeviceInfo[])
      await render(<Page device={device} />, { strict: false });
    expect(listens.mock.calls.filter(([name]) => name === "resize")).toEqual([]);
    await render(<Page device={{ platform: "iphone", form: "phone", standalone: true }} />, { strict: false });
    expect(listens.mock.calls.filter(([name]) => name === "resize")).toHaveLength(1);
    listens.mockRestore();
  });
});
