// Component tests (happy-dom, no host) of the device center's live preview: the real phone page in a frame with the
// device's real CSS viewport, scaled into the free space, inert while nothing is edited. happy-dom loads no frame
// pages, so the frame is rendered outside the document and what is checked is what gets rendered.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import { PreviewFrame } from "./PreviewFrame";
import { deviceSizes } from "./deviceSizes";
import { act } from "react";
import { defaultPreviewScopes, PREVIEW_ORIGIN } from "./previewHost";

beforeEach(() => {
  fakeDeck.reset();
  // happy-dom has no layout: the free space of the preview is 195 × 600 CSS pixels.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("preview-frame") ? 195 : 0; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("preview-frame") ? 600 : 0; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("live preview frame", () => {
  it("shows the phone page with the device's real viewport, scaled to fit, and inert", async () => {
    const shown = await render(<PreviewFrame layoutId="dl-1" size={deviceSizes.iphone} orientation="portrait" scopes={defaultPreviewScopes} />, { detached: true });
    const frame = shown.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("https://emberdeck.local/remote.html#preview");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
    // The page acts as the preview only in a frame with this marker (remote/pageRole.ts).
    expect(frame.hasAttribute("data-emberdeck-preview")).toBe(true);
    expect(frame.hasAttribute("inert")).toBe(true);
    expect(frame.getAttribute("title")).toBe("Live-Vorschau (390 × 844)");
    expect(frame.style.width).toBe("390px");
    expect(frame.style.height).toBe("844px");
    expect(frame.style.transform).toBe("scale(0.5)");
    const device = shown.querySelector<HTMLElement>(".preview-device")!;
    expect(device.style.width).toBe("195px");
    expect(device.style.height).toBe("422px");
    expect(device.getAttribute("role")).toBe("img");
    expect(device.getAttribute("aria-label")).toBe("Live-Vorschau (390 × 844)");
  });

  it("shows a calm loading surface instead of a black frame until the page has started", async () => {
    const shown = await render(<PreviewFrame layoutId="dl-1" size={deviceSizes.iphone} orientation="portrait" scopes={defaultPreviewScopes} />, { detached: true });
    const device = shown.querySelector<HTMLElement>(".preview-device")!;
    expect(device.hasAttribute("data-loading")).toBe(true);
    expect(shown.querySelector(".preview-loading")?.textContent).toBe("Vorschau wird geladen …");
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

  it("turns with the orientation and takes input only while editing", async () => {
    const shown = await render(<PreviewFrame layoutId={null} size={deviceSizes.iphone} orientation="landscape" scopes={[]} editable />, { detached: true });
    const frame = shown.querySelector("iframe")!;
    expect(frame.style.width).toBe("844px");
    expect(frame.style.height).toBe("390px");
    expect(frame.hasAttribute("inert")).toBe(false);
    expect(shown.querySelector(".preview-device")!.hasAttribute("role")).toBe(false);
  });
});
