// What a phone or tablet says about its screen (screenReport.ts): its real size and free edges in the orientation it is
// held, and nothing about its screen while the page shows less than the device has (keyboard, split window, zoom).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Insets } from "../shell/useSwipes";
import { pageReport, SECOND_LOOK_MS, SIZE_SETTLE_MS, sizeReporter, statusBarTwice, type ScreenEnv, type VisFrame } from "./screenReport";

const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** A page of this size on this screen, with nothing in its way. */
const env = (page: [number, number], screen: [number, number], over: ScreenEnv = {}): ScreenEnv => ({
  innerWidth: page[0], innerHeight: page[1], screen: { width: screen[0], height: screen[1] },
  visualViewport: { width: page[0], scale: 1 }, document: { visibilityState: "visible", activeElement: null, documentElement: { clientWidth: page[0] } }, ...over,
});
const field = { tagName: "INPUT", type: "text", closest: () => null };
const typing = (page: [number, number]): ScreenEnv => ({ document: { visibilityState: "visible", activeElement: field, documentElement: { clientWidth: page[0] } } });

const homeScreen = () => vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", maxTouchPoints: 5, standalone: true });
const browser = () => vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 10; K)", maxTouchPoints: 5 });
const app = () => { browser(); vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 1, version: "1.0.0", webview: "140", via: "usb" }) }); };

beforeEach(browser);
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("the screen a page reports", () => {
  it("from the home screen: the whole screen with its free edges, upright and turned", () => {
    homeScreen();
    const upright = { top: 59, right: 0, bottom: 34, left: 0 }, turned = { top: 0, right: 59, bottom: 21, left: 59 };
    expect(pageReport(env([393, 852], [393, 852]), () => upright)).toEqual({ w: 393, h: 852, screen: { w: 393, h: 852, ...upright, bars: false } });
    // iOS keeps its screen upright, Android turns it: both say the same screen, and the page says how it is held.
    expect(pageReport(env([852, 393], [393, 852]), () => turned)).toEqual({ w: 852, h: 393, screen: { w: 393, h: 852, ...turned, bars: false } });
    expect(pageReport(env([852, 393], [852, 393]), () => turned)).toEqual({ w: 852, h: 393, screen: { w: 852, h: 393, ...turned, bars: false } });
  });

  it("from the home screen of an iPhone that takes its status bar off the page and still asks for that room: the whole screen", () => {
    // WebKit bug 313800 (iOS 26): the page begins below the status bar, 62 px shorter, and env(safe-area-inset-top) says 62.
    homeScreen();
    const edges = { top: 62, right: 0, bottom: 34, left: 0 };
    expect(pageReport(env([402, 812], [402, 874]), () => edges)).toEqual({ w: 402, h: 874, screen: { w: 402, h: 874, ...edges, bars: false } });
    // In the browser the same numbers are the browser's own bars.
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)", maxTouchPoints: 5, standalone: false });
    expect(pageReport(env([402, 812], [402, 874]), () => edges).h).toBe(812);
  });

  it("counts the status bar twice only where the numbers fit exactly", () => {
    const screen = { width: 402, height: 874 };
    expect(statusBarTwice(402, 812, screen, 62)).toBe(true);
    expect(statusBarTwice(402, 811, screen, 62)).toBe(true); // rounding
    expect(statusBarTwice(402, 874, screen, 62)).toBe(false); // as it should be
    expect(statusBarTwice(402, 812, screen, 0)).toBe(false); // nothing kept free: nothing twice
    expect(statusBarTwice(402, 790, screen, 62)).toBe(false); // something else is in the way
    expect(statusBarTwice(874, 340, screen, 62)).toBe(false); // turned
    expect(statusBarTwice(375, 812, screen, 62)).toBe(false); // not the whole width
    expect(statusBarTwice(402, 812, undefined, 62)).toBe(false);
  });

  it("in a browser: what its bars leave, and that there are bars", () => {
    expect(pageReport(env([412, 785], [412, 915]), () => none)).toEqual({ w: 412, h: 785, screen: { w: 412, h: 915, ...none, bars: true } });
    // Held sideways the same bars take a larger share.
    expect(pageReport(env([883, 256], [915, 412]), () => none).screen).toEqual({ w: 915, h: 412, ...none, bars: true });
    expect(pageReport(env([1280, 619], [1280, 800]), () => none).screen).toEqual({ w: 1280, h: 800, ...none, bars: true });
  });

  it("in the EmberDeck app: the whole screen without bars", () => {
    app();
    const hole = { top: 32, right: 0, bottom: 0, left: 0 };
    expect(pageReport(env([412, 915], [412, 915]), () => hole)).toEqual({ w: 412, h: 915, screen: { w: 412, h: 915, ...hole, bars: false } });
  });

  it("a page 980 px wide (desktop pages on a phone) still covers the phone's screen", () => {
    const report = pageReport(env([980, 1643], [393, 852], { visualViewport: { width: 980, scale: 393 / 980 } }), () => none);
    expect(report).toEqual({ w: 980, h: 1643, screen: { w: 393, h: 852, ...none, bars: true } });
  });

  it("the on-screen keyboard changes nothing: the size from before, no screen", () => {
    app();
    expect(pageReport(env([412, 915], [412, 915]), () => none).screen).toBeDefined();
    expect(pageReport(env([412, 520], [412, 915], typing([412, 520])), () => none)).toEqual({ w: 412, h: 915 });
    // A button with the focus shows no keyboard.
    expect(pageReport(env([412, 915], [412, 915], { document: { visibilityState: "visible", activeElement: { tagName: "BUTTON", closest: () => null } } }), () => none).screen).toBeDefined();
    // Turned while typing: the size before no longer counts, and what is left of the page is not the device's own view.
    expect(pageReport(env([915, 190], [915, 412], typing([915, 190])), () => none)).toEqual({ w: 915, h: 190 });
  });

  it("two apps on one screen are no screen of the device", () => {
    const windows: [string, [number, number], [number, number]][] = [
      ["iPad, half", [590, 713], [820, 1180]], ["iPad, two thirds", [782, 713], [820, 1180]], ["iPad, a third", [375, 713], [820, 1180]], ["iPad upright, a third", [320, 1073], [820, 1180]],
      ["phone upright, the upper half", [412, 377], [412, 915]], ["phone upright, two thirds", [412, 560], [412, 915]], ["phone sideways, half", [440, 256], [915, 412]],
      ["Android tablet, half", [640, 619], [1280, 800]],
    ];
    for (const [name, page, screen] of windows) expect(pageReport(env(page, screen), () => none), name).toEqual({ w: page[0], h: page[1] });
    // The same without a browser's bars.
    app();
    for (const [name, page, screen] of windows) expect(pageReport(env(page, screen), () => none), name).toEqual({ w: page[0], h: page[1] });
    // A browser that calls the app's half of the screen the screen: no phone is that stout.
    expect(pageReport(env([412, 440], [412, 440]), () => none).screen).toBeUndefined();
  });

  it("a page in the background or zoomed in says no screen", () => {
    expect(pageReport(env([412, 785], [412, 915]), () => none).screen).toBeDefined();
    const zoomed = { visualViewport: { width: 206, scale: 2 }, document: { visibilityState: "visible", activeElement: null, documentElement: { clientWidth: 412 } } };
    expect(pageReport({ ...env([206, 392], [412, 915]), ...zoomed }, () => none)).toEqual({ w: 412, h: 785 });
    expect(pageReport(env([412, 785], [412, 915], { document: { visibilityState: "hidden", activeElement: null, documentElement: { clientWidth: 412 } } }), () => none)).toEqual({ w: 412, h: 785 });
  });

  it("a browser that tells only the page's size still reports that", () => {
    expect(pageReport({ innerWidth: 390, innerHeight: 844 }, () => none)).toEqual({ w: 390, h: 844 });
    expect(pageReport({ innerWidth: 390, innerHeight: 844, screen: { width: 0, height: 0 } }, () => none)).toEqual({ w: 390, h: 844 });
    expect(pageReport({}, () => none)).toEqual({ w: 0, h: 0 });
    // Without a zoom or a layout width it goes by the page alone.
    expect(pageReport({ innerWidth: 390, innerHeight: 664, screen: { width: 390, height: 844 } }, () => none).screen).toEqual({ w: 390, h: 844, ...none, bars: true });
  });
});

describe("when it reports", () => {
  const listeners = new Map<string, Set<() => void>>();
  const fire = (name: string) => { for (const listener of [...listeners.get(name) ?? []]) listener(); };
  let edges: Insets;
  beforeEach(() => {
    vi.useFakeTimers();
    listeners.clear();
    edges = none;
    vi.stubGlobal("addEventListener", (name: string, listener: () => void) => { listeners.set(name, (listeners.get(name) ?? new Set()).add(listener)); });
    vi.stubGlobal("removeEventListener", (name: string, listener: () => void) => { listeners.get(name)?.delete(listener); });
    vi.stubGlobal("innerWidth", 412);
    vi.stubGlobal("innerHeight", 915);
    vi.stubGlobal("screen", { width: 412, height: 915 });
    // The browser's answer to env(safe-area-inset-*), as the probe element's padding.
    const probe = { style: { cssText: "" }, remove: () => undefined };
    vi.stubGlobal("document", { visibilityState: "visible", activeElement: null, createElement: () => probe, documentElement: { clientWidth: 412, append: () => undefined } });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (name: string) => `${edges[name.replace("padding-", "") as keyof Insets]}px` }));
    app();
  });

  it("looks once more for free edges that came after the size, and says them only when they changed", () => {
    const sent: VisFrame[] = [];
    const size = sizeReporter((frame) => sent.push(frame));
    size.now();
    expect(sent).toEqual([{ t: "vis", visible: true, w: 412, h: 915, screen: { w: 412, h: 915, ...none, bars: false } }]);
    // The app has only just started: the camera's edge arrives a moment later, without a new size.
    edges = { ...none, top: 32 };
    vi.advanceTimersByTime(SECOND_LOOK_MS);
    expect(sent.at(-1)?.screen).toEqual({ w: 412, h: 915, ...none, top: 32, bars: false });
    expect(sent).toHaveLength(2);
    vi.advanceTimersByTime(10 * SECOND_LOOK_MS);
    expect(sent).toHaveLength(2);
    size.stop();
  });

  it("says a turn once it has settled, and nothing after the end", () => {
    const sent: VisFrame[] = [];
    const size = sizeReporter((frame) => sent.push(frame));
    vi.stubGlobal("innerWidth", 915); vi.stubGlobal("innerHeight", 412);
    fire("orientationchange"); fire("resize");
    vi.advanceTimersByTime(SIZE_SETTLE_MS - 1);
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([{ t: "vis", visible: true, w: 915, h: 412, screen: { w: 412, h: 915, ...none, bars: false } }]);
    fire("resize");
    size.stop();
    edges = { ...none, left: 32 };
    vi.advanceTimersByTime(10 * SECOND_LOOK_MS);
    expect(sent).toHaveLength(1);
    expect([...listeners.values()].every((set) => set.size === 0)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
