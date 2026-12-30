// What the Home Screen app of an iPhone does when iOS keeps its page shorter than the screen (fullHeight.ts), and that no other
// page is touched. The numbers are those of WebKit bug 313800; e2e/iphone.spec.ts looks at a real iOS.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import type { DeviceInfo } from "./device";
import { applyFullHeight, useFullHeight } from "./fullHeight";
import { SECOND_LOOK_MS, SIZE_SETTLE_MS } from "./screenReport";

vi.mock("./screenReport", async (original) => ({ ...await original<typeof import("./screenReport")>(), freeEdges: () => ({ top: 62, right: 0, bottom: 34, left: 0 }) }));

const root = document.documentElement;
const page = (width: number, height: number, screen = { width: 402, height: 874 }) => { vi.stubGlobal("innerWidth", width); vi.stubGlobal("innerHeight", height); vi.stubGlobal("screen", screen); };
beforeEach(() => { document.body.innerHTML = '<div class="app" style="background-color: rgb(1, 2, 3)"></div>'; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); root.removeAttribute("style"); root.removeAttribute("data-short"); });
const short = () => root.hasAttribute("data-short");

describe("the whole height", () => {
  it("ends a page that stays short above the strip and colours the strip, only while the numbers fit", () => {
    page(402, 812);
    applyFullHeight(() => 62);
    // The room for the status bar is never given away: the page begins at the top of the screen (0.36.1 slid under the clock).
    expect([short(), root.style.backgroundColor, root.style.getPropertyValue("--safe-top")]).toEqual([true, "rgb(1, 2, 3)", ""]);
    // Turned, or iOS gave the page the whole screen: as the stylesheet has it.
    page(874, 340);
    applyFullHeight(() => 0);
    expect([short(), root.style.backgroundColor]).toEqual([false, ""]);
    page(402, 874);
    applyFullHeight(() => 62);
    expect([short(), root.getAttribute("style") ?? ""]).toEqual([false, ""]);
  });

  it("waits until iOS had the time to give the strip back: called short too early, the page would stay so", async () => {
    vi.useFakeTimers();
    try {
      page(402, 812);
      const Page = () => { useFullHeight({ platform: "iphone", form: "phone", standalone: true }, true); return null; };
      await render(<Page />);
      root.style.setProperty("--tc-nh", "20"); // the theme arrives and asks for a look
      await act(async () => { await vi.advanceTimersByTimeAsync(SECOND_LOOK_MS - 100); });
      expect(short()).toBe(false);
      page(402, 874);
      await act(async () => { await vi.advanceTimersByTimeAsync(400); });
      expect(short()).toBe(false);
      // Later sizes are looked at as soon as they have settled.
      page(402, 812);
      window.dispatchEvent(new Event("resize"));
      await act(async () => { await vi.advanceTimersByTimeAsync(SIZE_SETTLE_MS + 50); });
      expect(short()).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("the styles give the Home Screen app of an iPhone the whole screen, and every other page its own height", () => {
    const css = readFileSync(join(__dirname, "remote.css"), "utf8");
    expect(css).toContain(':root[data-home-app="iphone"]:not([data-short]) { --page-high: 100lvh; }');
    expect(css.match(/100lvh; \}/g)).toHaveLength(2); // nobody else
    // The mark comes from the entry of the page, before anything is drawn, and only for that app.
    expect(readFileSync(join(__dirname, "../remoteMain.tsx"), "utf8")).toMatch(/platform === "iphone" && currentDevice\(\)\.standalone\) document\.documentElement\.dataset\.homeApp = "iphone";/);
    expect(css).toMatch(/--page-high: 100dvh;\s+--status-fade: 0px;\s+--band-sink: 0px;/);
    expect(css).toMatch(/\.app\[data-role="device"\] \{\s+height: var\(--page-high\);/);
    // Upright only: turned, an iPhone has no status bar, and nothing is blurred.
    expect(css).toMatch(/@media \(orientation: portrait\) \{\s+:root\[data-home-app="iphone"\] \{ --status-fade: 20px; --band-sink: min\(20px, var\(--safe-bottom\)\); \}/);
    expect(readFileSync(join(__dirname, "../design/details.css"), "utf8")).toContain(".remote-pair{height:var(--page-high)");
    // The dot at the menu button keeps still like the button: the burn-in shift would push it onto the button's lines.
    expect(readFileSync(join(__dirname, "../design/mobile.css"), "utf8")).toMatch(/&\[data-home-app=iphone\] \{[^}]*\.remote-link-state \{[^}]*translate:none/);
  });

  it("follows the page: from the pairing screen to the dashboard, and to another theme", async () => {
    vi.useFakeTimers();
    try {
      page(402, 812);
      const colour = () => root.style.backgroundColor;
      const later = () => act(async () => { await vi.advanceTimersByTimeAsync(SECOND_LOOK_MS + 50); });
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
      const later = () => act(async () => { await vi.advanceTimersByTimeAsync(SECOND_LOOK_MS + 50); });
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
