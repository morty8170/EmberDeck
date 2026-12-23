// Component tests (happy-dom, no host): the settings window comes back where it was left. Closed and opened again
// without a target, it shows the same section scrolled as before (also when the section's content arrives later); a
// targeted opening (tour, help links, "Problem melden") still goes to its own section at the top; a touch during the
// restore stops it. happy-dom has no layout: the scrolling element gets a scroll range set by the test.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { rememberedSettingsPlace, scrollerOf, settingsStart } from "./dialogs/settingsPlace";

const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });

// Scroll range of every element: what the content allows below the top (grows when a section's parts arrive).
let room = 2000;
const offsets = new WeakMap<Element, number>();
const original = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")!;
let frames: FrameRequestCallback[] = [];
const flushFrames = async () => { await act(async () => { const now = frames; frames = []; for (const frame of now) frame(performance.now()); }); };

beforeEach(() => {
  viewport(1280, 720);
  fakeDeck.reset({ snapshot: { ...emptySnapshot, monitors: [] } });
  fakeDeck.actions.run.mockImplementation(async () => undefined);
  room = 2000;
  Object.defineProperty(Element.prototype, "scrollTop", { configurable: true,
    get(this: Element) { return offsets.get(this) ?? 0; },
    set(this: Element, value: number) { offsets.set(this, Math.max(0, Math.min(room, value))); } });
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => { frames.push(frame); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  Object.defineProperty(Element.prototype, "scrollTop", original);
  vi.restoreAllMocks();
});

const open = (tab = "") => render(<SettingsDialog mode="standard" initialTab={tab} onClose={vi.fn()} actions={null} />);
/** Closing the settings: the window goes, the app (and what it remembered) stays. */
const close = () => render(<div />);
const scroller = () => scrollerOf(document.querySelector<HTMLElement>(".settings-pane, .settings-overview"))!;
async function scrollTo(top: number) {
  await act(async () => { scroller().scrollTop = top; scroller().dispatchEvent(new Event("scroll")); });
}
const currentSection = () => document.querySelector('[data-tour][aria-current="page"]')?.getAttribute("data-tour");

describe("settings reopen where they were left", () => {
  it("resumes through five minutes after close, then returns to the start unless opened by a link", async () => {
    const clock = vi.spyOn(performance, "now");
    try {
      let now = 1000; // whole milliseconds, so exactly five minutes are exactly five minutes
      clock.mockImplementation(() => now);
      await open("notifications");
      await scrollTo(240);
      now += 360_000;
      await close();
      now += 300_000;
      await open();
      expect(currentSection()).toBe("settings-tab-notifications");
      expect(scroller().scrollTop).toBe(240);
      await close();
      now += 300_001;
      await open();
      expect(currentSection()).toBe("settings-tab-themes");
      expect(scroller().scrollTop).toBe(0);
      await close();
      now += 300_001;
      await open("notifications");
      expect(currentSection()).toBe("settings-tab-notifications");
    } finally { clock.mockRestore(); }
  });

  it("does not follow the PC's time: set back or forward, the five minutes stay five minutes", async () => {
    const real = Date.now();
    const wall = vi.spyOn(Date, "now"), clock = vi.spyOn(performance, "now");
    try {
      let now = 10_000;
      clock.mockImplementation(() => now);
      for (const [shift, away, section] of [[-3_600_000, 300_001, "themes"], [3_600_000, 60_000, "notifications"]] as const) {
        wall.mockImplementation(() => real);
        await open("notifications");
        await close();
        wall.mockImplementation(() => real + shift);
        now += away;
        await open();
        expect(currentSection(), String(shift)).toBe("settings-tab-" + section);
        await close();
      }
    } finally { wall.mockRestore(); clock.mockRestore(); }
  });

  it("shows the same section at the same scroll position after closing and opening again", async () => {
    await open();
    expect(currentSection()).toBe("settings-tab-themes");
    await click(getByRole("button", "Verbindungen"));
    await click(document.querySelector('nav [data-tour="settings-tab-notifications"]')!);
    await scrollTo(240);
    expect(rememberedSettingsPlace()).toEqual({ tab: "notifications", top: 240 });
    await close();
    await open();
    expect(currentSection()).toBe("settings-tab-notifications");
    expect(scroller().scrollTop).toBe(240);
    // Keyboard and screen readers: the dialog itself has the focus, not a control further down.
    expect(document.activeElement?.getAttribute("role")).toBe("dialog");
  });

  it("goes to a targeted section at its top and remembers that instead", async () => {
    await open("notifications");
    await scrollTo(300);
    await close();
    await open("help");
    expect(currentSection()).toBe("settings-tab-help");
    expect(scroller().scrollTop).toBe(0);
    await close();
    await open();
    expect(currentSection()).toBe("settings-tab-help");
    expect(scroller().scrollTop).toBe(0);
  });

  it("opens at the beginning for the tour, whatever was remembered", async () => {
    viewport(800, 480);
    await open("weather");
    await scrollTo(200);
    await close();
    await open(settingsStart);
    expect(document.querySelector(".settings-overview")).not.toBeNull();
    expect(scroller().scrollTop).toBe(0);
  });

  it("waits for content that arrives later before it scrolls back", async () => {
    await open("weather");
    await scrollTo(500);
    await close();
    room = 120;
    await open();
    expect(scroller().scrollTop).toBe(120);
    // The section's parts arrive: the next frame reaches the remembered position, and nothing is lost meanwhile.
    room = 2000;
    await flushFrames();
    expect(scroller().scrollTop).toBe(500);
    expect(rememberedSettingsPlace()).toEqual({ tab: "weather", top: 500 });
    expect(frames).toEqual([]);
  });

  it("stops restoring as soon as a finger touches, so the section never jumps under it", async () => {
    await open("weather");
    await scrollTo(500);
    await close();
    room = 120;
    await open();
    await act(async () => { scroller().dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    room = 2000;
    await flushFrames();
    expect(scroller().scrollTop).toBe(120);
    expect(rememberedSettingsPlace()).toEqual({ tab: "weather", top: 120 });
  });

  it("comes back to the section on small panels too, also to the overview of tiles", async () => {
    viewport(800, 480);
    await open();
    expect(document.querySelector(".settings-overview")).not.toBeNull();
    await scrollTo(90);
    await close();
    await open();
    expect(document.querySelector(".settings-overview")).not.toBeNull();
    expect(scroller().scrollTop).toBe(90);
    await click(getByRole("button", "Wetter"));
    await scrollTo(60);
    await close();
    await open();
    expect(document.querySelector('.settings-strip [aria-current="page"]')?.getAttribute("data-tour")).toBe("settings-tab-weather");
    expect(scroller().scrollTop).toBe(60);
  });

  it("finds the element that scrolls: the section itself where it scrolls, else the dialog's content", () => {
    const content = document.createElement("div");
    content.className = "dialog-content";
    const pane = document.createElement("div");
    content.append(pane);
    document.body.append(content);
    expect(scrollerOf(pane)).toBe(content);
    pane.style.overflowY = "auto";
    expect(scrollerOf(pane)).toBe(pane);
  });
});
