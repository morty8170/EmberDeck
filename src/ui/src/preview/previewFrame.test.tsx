// Component tests (happy-dom, no host) of the device center's live preview: the real phone page in a frame with the
// device's real CSS viewport inside a drawn phone or tablet, scaled as a whole into the free space, inert while nothing
// is edited. happy-dom loads no frame pages, so the frame is rendered outside the document and what is checked is what
// gets rendered.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
// The panel's side of the preview, recorded on the way through: which safe area the page is given.
const configs = vi.hoisted(() => [] as { insets?: unknown }[]);
vi.mock("./previewHost", async (original) => {
  const real = await original<typeof import("./previewHost")>();
  return {
    ...real,
    createPreviewHost: (deps: Parameters<typeof real.createPreviewHost>[0], initial: Parameters<typeof real.createPreviewHost>[1]) => {
      configs.push(initial);
      const host = real.createPreviewHost(deps, initial);
      return { configure: (next: typeof initial) => { configs.push(next); host.configure(next); }, dispose: () => host.dispose() };
    },
  };
});

import { act } from "react";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import { widgetAtPoint } from "../devices/previewPick";
import { PREVIEW_START_MS, PreviewFrame } from "./PreviewFrame";
import { bezelGeometry } from "./bezel";
import { deviceSizes, fromDevice } from "./deviceSizes";
import { defaultPreviewScopes, PREVIEW_ORIGIN } from "./previewHost";

// happy-dom has no layout: the free space of the preview. The iPhone's drawing is 420 × 874 CSS pixels (390 × 844 and
// the frame); with 8 pixels of room on each side for its shadow it fits at half its size into 226 × 600.
let space = { width: 226, height: 600 };
beforeEach(() => {
  fakeDeck.reset();
  configs.length = 0;
  space = { width: 226, height: 600 };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("preview-frame") ? space.width : 0; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("preview-frame") ? space.height : 0; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const px = (value: string) => Number.parseFloat(value);

describe("live preview frame", () => {
  it("shows the phone page with the device's real viewport inside the drawn phone, scaled to fit, and inert", async () => {
    const shown = await render(<PreviewFrame layoutId="dl-1" size={deviceSizes.iphone} orientation="portrait" scopes={defaultPreviewScopes} />, { detached: true });
    const frame = shown.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("https://emberdeck.local/remote.html#preview");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
    // The page acts as the preview only in a frame with this marker (remote/pageRole.ts).
    expect(frame.hasAttribute("data-emberdeck-preview")).toBe(true);
    expect(frame.hasAttribute("inert")).toBe(true);
    expect(frame.getAttribute("title")).toBe("Live-Vorschau (390 × 844)");
    // The frame keeps exactly the viewport; the whole drawing is scaled, not the frame on its own.
    expect(frame.style.width).toBe("390px");
    expect(frame.style.height).toBe("844px");
    expect(frame.style.transform).toBe("");
    const bezel = shown.querySelector<HTMLElement>(".preview-bezel")!;
    expect(bezel.style.width).toBe("420px");
    expect(bezel.style.height).toBe("874px");
    expect(bezel.style.transform).toBe("scale(0.5)");
    const device = shown.querySelector<HTMLElement>(".preview-device")!;
    expect(device.style.width).toBe("210px");
    expect(device.style.height).toBe("437px");
    expect(device.getAttribute("role")).toBe("img");
    expect(device.getAttribute("aria-label")).toBe("Live-Vorschau (390 × 844)");
  });

  it("scales the drawing with its frame into the space", async () => {
    // Height decides: 874 drawn pixels into 600 - 16.
    space = { width: 2000, height: 600 };
    const shown = await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="portrait" scopes={[]} />, { detached: true });
    const scale = 584 / 874;
    expect(px(shown.querySelector<HTMLElement>(".preview-bezel")!.style.transform.slice(6))).toBeCloseTo(scale, 6);
    expect(px(shown.querySelector<HTMLElement>(".preview-device")!.style.height)).toBeCloseTo(584, 6);
    // Never enlarged.
    space = { width: 4000, height: 4000 };
    cleanup();
    const big = await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="portrait" scopes={[]} />, { detached: true });
    expect(big.querySelector<HTMLElement>(".preview-bezel")!.style.transform).toBe("scale(1)");
  });

  it("draws the look of the size, decorative only, with neutral class names", async () => {
    const shown = await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="portrait" scopes={[]} />, { detached: true });
    const bezel = shown.querySelector<HTMLElement>(".preview-bezel")!;
    expect(bezel.classList.contains("bezel-ios")).toBe(true);
    expect(shown.querySelector(".cutout-pill")).not.toBeNull();
    expect(shown.querySelectorAll(".bezel-button")).toHaveLength(3);
    expect(shown.querySelector(".bezel-bar")).not.toBeNull();
    // Every drawn part is hidden from assistive technology; the screen with the frame is not.
    for (const part of shown.querySelectorAll(".bezel-body, .bezel-button, .bezel-camera, .bezel-bar, .cutout-pill, .cutout-hole"))
      expect(part.getAttribute("aria-hidden")).toBe("true");
    expect(shown.querySelector("iframe")!.closest("[aria-hidden]")).toBeNull();
    // No product name anywhere in the drawing.
    expect(bezel.outerHTML).not.toMatch(/island|iphone|ipad|apple|samsung|pixel|galaxy/i);

    await render(<PreviewFrame layoutId={null} size={deviceSizes.android} orientation="portrait" scopes={[]} />, { detached: true });
    expect(shown.querySelector(".preview-bezel")!.classList.contains("bezel-android")).toBe(true);
    expect(shown.querySelector(".cutout-hole")).not.toBeNull();
    expect(shown.querySelector(".cutout-pill")).toBeNull();

    await render(<PreviewFrame layoutId={null} size={deviceSizes.ipad} orientation="portrait" scopes={[]} />, { detached: true });
    expect(shown.querySelector(".preview-bezel")!.className).toContain("bezel-tablet");
    expect(shown.querySelector(".cutout-pill, .cutout-hole")).toBeNull();
    expect(shown.querySelector(".bezel-camera")).not.toBeNull();

    // A paired device reports only its viewport: the neutral frame, nothing drawn in its screen.
    await render(<PreviewFrame layoutId={null} size={fromDevice({ w: 393, h: 852 })!} orientation="portrait" scopes={[]} />, { detached: true });
    expect(shown.querySelector(".preview-bezel")!.classList.contains("bezel-neutral")).toBe(true);
    expect(shown.querySelector(".cutout-pill, .cutout-hole, .bezel-bar")).toBeNull();
  });

  it("shows a calm loading surface in the drawn screen instead of a black one until the page has started", async () => {
    const shown = await render(<PreviewFrame layoutId="dl-1" size={deviceSizes.iphone} orientation="portrait" scopes={defaultPreviewScopes} />, { detached: true });
    const device = shown.querySelector<HTMLElement>(".preview-device")!;
    expect(device.hasAttribute("data-loading")).toBe(true);
    expect(shown.querySelector(".preview-loading")?.textContent).toBe("Vorschau wird geladen …");
    // Inside the screen of the drawn phone, so the frame is there at once.
    expect(shown.querySelector(".preview-loading")!.parentElement!.classList.contains("bezel-screen")).toBe(true);
    // The page asks for its start ("init"), the panel answers: from then on the frame itself is shown.
    const page = { postMessage: vi.fn() };
    Object.defineProperty(shown.querySelector("iframe")!, "contentWindow", { value: page, configurable: true });
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data: { id: "1", method: "init" }, origin: PREVIEW_ORIGIN, source: page as unknown as Window }));
      await new Promise((resolve) => window.requestAnimationFrame(() => resolve(undefined)));
    });
    expect(page.postMessage).toHaveBeenCalled();
    expect(shown.querySelector(".preview-loading")).toBeNull();
    expect(device.hasAttribute("data-loading")).toBe(false);
  });

  it("says when the page does not start and loads a fresh frame on request", async () => {
    // Finding C1-3: a page that never starts (its file missing, a script error) left the loading surface forever.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    try {
      const shown = await render(<PreviewFrame layoutId="dl-1" size={deviceSizes.iphone} orientation="portrait" scopes={defaultPreviewScopes} />, { detached: true });
      const first = shown.querySelector("iframe")!;
      await act(async () => { vi.advanceTimersByTime(PREVIEW_START_MS - 1); });
      expect(shown.querySelector(".preview-failed")).toBeNull();
      await act(async () => { vi.advanceTimersByTime(1); });
      const failed = shown.querySelector(".preview-failed")!;
      expect(failed.getAttribute("role")).toBe("alert");
      expect(failed.textContent).toContain("Die Vorschau ließ sich nicht starten.");
      expect(reported).toHaveBeenCalledTimes(1);
      // Reachable: outside the drawing, which is an image for assistive technology.
      expect(failed.closest("[role='img']")).toBeNull();
      const button = [...failed.querySelectorAll("button")].find((b) => b.textContent?.includes("Neu laden"))!;
      await act(async () => { button.click(); });
      expect(shown.querySelector("iframe")).not.toBe(first);
      expect(shown.querySelector(".preview-failed")).toBeNull();
      expect(shown.querySelector(".preview-loading")?.textContent).toBe("Vorschau wird geladen …");
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("turns with the orientation and takes input only while editing", async () => {
    const shown = await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="landscape" scopes={[]} editable />, { detached: true });
    const frame = shown.querySelector("iframe")!;
    expect(frame.style.width).toBe("844px");
    expect(frame.style.height).toBe("390px");
    expect(frame.hasAttribute("inert")).toBe(false);
    expect(shown.querySelector(".preview-device")!.hasAttribute("role")).toBe(false);
    const bezel = shown.querySelector<HTMLElement>(".preview-bezel")!;
    expect(bezel.dataset.orientation).toBe("landscape");
    expect([bezel.style.width, bezel.style.height]).toEqual(["874px", "420px"]);
    // The pill at the left edge, upright.
    const pill = shown.querySelector<HTMLElement>(".cutout-pill")!;
    expect(px(pill.style.left)).toBeLessThan(20);
    expect(px(pill.style.height)).toBeGreaterThan(px(pill.style.width));
  });

  it("gives the page the safe area of the drawn frame, also after turning", async () => {
    await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="portrait" scopes={[]} />, { detached: true });
    expect(configs[0].insets).toEqual({ top: 59, right: 0, bottom: 34, left: 0 });
    await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="landscape" scopes={[]} />, { detached: true });
    expect(configs.at(-1)!.insets).toEqual({ top: 0, right: 59, bottom: 21, left: 59 });
    await render(<PreviewFrame layoutId={null} size={fromDevice({ w: 393, h: 852 })!} orientation="landscape" scopes={[]} />, { detached: true });
    expect(configs.at(-1)!.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("a tap on the drawn phone still hits the widget under it (devices/previewPick.ts)", async () => {
    const shown = await render(<PreviewFrame layoutId="dl-1" size={deviceSizes.iphone} orientation="portrait" scopes={[]} />, { detached: true });
    const frame = shown.querySelector("iframe")!;
    // Where a browser draws the frame: the device box at (100, 50) of the panel, the screen at its place in the drawing,
    // everything scaled from the drawing's top left corner. Read from what was rendered, not from the geometry.
    const bezel = shown.querySelector<HTMLElement>(".preview-bezel")!;
    const screen = frame.parentElement!;
    const scale = px(bezel.style.transform.slice(6));
    const left = 100 + px(screen.style.left) * scale, top = 50 + px(screen.style.top) * scale;
    Object.defineProperty(frame, "offsetWidth", { value: px(frame.style.width) });
    frame.getBoundingClientRect = () => ({ left, top, width: px(frame.style.width) * scale, height: px(frame.style.height) * scale }) as DOMRect;
    // The page: a clock card at the top below the safe area, a weather card under it (page coordinates).
    const card = (id: string, x: number, y: number, width: number, height: number) => ({
      getAttribute: () => id, getBoundingClientRect: () => ({ left: x, top: y, right: x + width, bottom: y + height }) });
    Object.defineProperty(frame, "contentDocument", { value: { querySelectorAll: () => [card("w-clock", 6, 77, 378, 200), card("w-weather", 6, 289, 378, 200)] } });
    const at = (x: number, y: number) => widgetAtPoint(frame, left + x * scale, top + y * scale);
    expect(at(190, 170)).toBe("w-clock");
    expect(at(190, 380)).toBe("w-weather");
    expect(at(190, 30)).toBeNull();
    // A tap on the rim hits no widget.
    expect(widgetAtPoint(frame, left - 3, top + 100)).toBeNull();
    // The screen sits inside the drawing by the rim and the buttons' room.
    const g = bezelGeometry(deviceSizes.iphone, "portrait");
    expect([px(screen.style.left), px(screen.style.top)]).toEqual([g.screen.x, g.screen.y]);
  });
});
