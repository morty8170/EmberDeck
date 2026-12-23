// Component tests (happy-dom, no host): lens textures and their filters exist only where the refraction can be seen, and
// follow the look of the view shown. The canvas, the frames and the system's display settings are stand-ins.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
const maps = vi.hoisted(() => ({ radii: [] as number[] }));
vi.mock("./design/edgeMap", () => ({ edgeMap: (_w: number, _h: number, radius: number) => { maps.radii.push(radius); return { width: 1, height: 1, pixels: new Uint8ClampedArray(4) }; }, edgeMask: () => ({ width: 1, height: 1, pixels: new Uint8ClampedArray(4) }) }));

import type { Profile } from "./types";

// The settings of Windows, changed live. One list per query, as the module keeps them.
const system = { on: "" };
const lists = new Map<string, { matches: boolean; listeners: Set<() => void> }>();
const setSystem = (query: string) => act(() => { system.on = query; for (const list of lists.values()) for (const listener of [...list.listeners]) listener(); });
vi.stubGlobal("matchMedia", (query: string) => {
  const listeners = lists.get(query)?.listeners ?? new Set<() => void>();
  const list = { get matches() { return !!system.on && query.includes(system.on); }, listeners, addEventListener: (_: string, l: () => void) => listeners.add(l), removeEventListener: (_: string, l: () => void) => listeners.delete(l) };
  lists.set(query, list);
  return list;
});

import { publishGlassLook } from "./glass";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, render } from "./test/dom";
import { GlassSurface } from "./GlassSurface";
import { defaultProfile } from "./profile";

let radius = 22, width = 300;
beforeEach(() => {
  system.on = ""; maps.radii.length = 0; radius = 22;
  width += 10; // a size no texture is cached for
  vi.stubGlobal("CSS", { supports: () => true });
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => { frame(0); return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0");
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, width, height: 80, right: width, bottom: 80, x: 0, y: 0, toJSON: () => ({}) }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ createImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => undefined } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => new Proxy(computed(element), { get: (style, key) => key === "borderTopLeftRadius" ? `${radius}px` : Reflect.get(style, key) }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function dock(change: (settings: Profile["settings"]) => void = () => undefined, style = "ember") {
  const profile = defaultProfile();
  profile.settings.interfaceDesign = "glass";
  change(profile.settings);
  fakeDeck.reset({ profile });
  await render(<div className="app" data-style={style} data-cards="glass"><GlassSurface className="deck-dock">Leiste</GlassSurface></div>);
}
const filters = () => document.querySelectorAll(".glass-filter").length;

describe("lens textures", () => {
  it("exist for the Glass design", async () => {
    await dock();
    expect(maps.radii).toEqual([22]);
    expect(filters()).toBe(1);
  });
  it.each<[string, (settings: Profile["settings"]) => void, string?]>([
    ["Classic", (s) => { s.interfaceDesign = "classic"; }],
    ["no own choice of a design", (s) => { delete s.interfaceDesign; }],
    ["reduced transparency in EmberDeck", (s) => { s.reducedTransparency = true; }],
    ["the plain style (Schlicht)", () => undefined, "flat"],
  ])("are not made with %s", async (_name, change, style) => {
    await dock(change, style);
    expect(maps.radii).toEqual([]);
    expect(filters()).toBe(0);
  });
  it.each(["prefers-reduced-transparency", "prefers-contrast", "forced-colors"])("are not made while Windows asks for %s, and come back after it", async (query) => {
    system.on = query;
    await dock();
    expect(maps.radii).toEqual([]);
    expect(filters()).toBe(0);
    await setSystem("");
    expect(filters()).toBe(1);
    await setSystem(query);
    expect(filters()).toBe(0);
  });
  it("follow the corner radius of a view's own theme on a surface that stays mounted", async () => {
    await dock();
    radius = 8;
    await act(() => { publishGlassLook("bear|glass|8"); });
    expect(maps.radii).toEqual([22, 8]);
    // A view with the plain style: the edge goes, and returns with the next view.
    document.querySelector(".app")!.setAttribute("data-style", "flat");
    await act(() => { publishGlassLook("flat|glass|8"); });
    expect(filters()).toBe(0);
    document.querySelector(".app")!.setAttribute("data-style", "ember");
    await act(() => { publishGlassLook("ember|glass|8"); });
    expect(filters()).toBe(1);
  });
});
