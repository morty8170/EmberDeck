// Component tests (happy-dom, no host) for useThemeVars: the style's palette lands on the document root before paint,
// a view's own theme wins for that view, and the theme editor's tint applies only while it is switched on. The live
// data is a fake; the WebView bridge is never reached. Values are invented.
import { useLayoutEffect } from "react";
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import type { Profile, Snapshot } from "../types";

const live = vi.hoisted(() => ({ snapshot: {} as Partial<Snapshot> }));
vi.mock("../DeckContext", () => ({ useSnapshot: <T,>(selector: (s: Snapshot) => T) => selector(live.snapshot as Snapshot) }));

import { defaultProfile } from "../profile";
import { cleanup, render } from "../test/dom";
import type { Mode } from "../types";
import { useThemeVars } from "./useThemeVars";

// happy-dom's inline style cannot be iterated (old palette variables are removed that way).
beforeAll(() => {
  const style = CSSStyleDeclaration.prototype as unknown as Record<symbol, unknown>;
  if (!(Symbol.iterator in style)) style[Symbol.iterator] = function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };
});
afterEach(() => {
  cleanup();
  const root = document.documentElement;
  for (const name of [...root.style]) root.style.removeProperty(name);
  delete root.dataset.scheme;
  delete root.dataset.ultra;
});

let seen: ReturnType<typeof useThemeVars> | null = null;
function Probe({ settings, mode = "standard", hour = 12 }: { settings: Profile["settings"]; mode?: Mode; hour?: number }) {
  seen = useThemeVars(settings, mode, null, hour, 1);
  return null;
}
const root = () => document.documentElement;

describe("useThemeVars", () => {
  it("puts the style's palette on the root and replaces the variables of an earlier style", async () => {
    root().style.setProperty("--tc-old", "1");
    const settings = { ...defaultProfile().settings, style: "bear" as const };
    await render(<Probe settings={settings} />);
    expect(root().style.getPropertyValue("--tc-old")).toBe("");
    expect(root().style.getPropertyValue("--tc-nh")).not.toBe("");
    expect(root().dataset.scheme).toBe("light");
    expect(root().style.colorScheme).toBe("light");
    // Ember dark keeps the original colours of the stylesheet: no palette variables at all.
    await render(<Probe settings={{ ...settings, style: "ember" }} />);
    expect([...root().style].filter((name) => name.startsWith("--tc-"))).toEqual([]);
    expect(root().dataset.scheme).toBe("dark");
  });

  it("has design and palette on the root before any part drawn with it measures itself", async () => {
    // The menu bar and the cards measure in layout effects, which run from the inside out: before those of the app.
    const measured: (string | undefined)[] = [];
    function Part() { useLayoutEffect(() => { measured.push(root().dataset.ultra, root().dataset.scheme); }); return null; }
    function Page({ settings }: { settings: Profile["settings"] }) { useThemeVars(settings, "standard", null, 12, 1); return <Part />; }
    root().dataset.ultra = "classic";
    await render(<Page settings={{ ...defaultProfile().settings, style: "bear", interfaceDesign: "glass" }} />);
    expect(measured).not.toHaveLength(0);
    expect(new Set(measured)).toEqual(new Set(["glass", "light"]));
  });

  it("uses a view's own theme for that view only", async () => {
    const settings = { ...defaultProfile().settings, style: "ember" as const, modeThemes: { gaming: "preset:bear" } };
    await render(<Probe settings={settings} mode="gaming" />);
    expect(seen!.decor.pack.id).toBe("bear");
    expect(root().dataset.scheme).toBe("light");
    await render(<Probe settings={settings} mode="standard" />);
    expect(seen!.decor.pack.id).toBe("ember");
    expect(root().dataset.scheme).toBe("dark");
  });

  it("applies the theme editor's tint and colours only while it is switched on", async () => {
    const off = { ...defaultProfile().settings, colors: { enabled: false, hue: 123, card: "#202020" } };
    await render(<Probe settings={off} />);
    expect(root().style.getPropertyValue("--tc-nh")).not.toBe("123");
    expect(seen!.own).toBeUndefined();
    expect((seen!.vars as Record<string, unknown>)["--user-card"]).toBeUndefined();
    await render(<Probe settings={{ ...off, colors: { ...off.colors, enabled: true } }} />);
    expect(root().style.getPropertyValue("--tc-nh")).toBe("123");
    expect((seen!.vars as Record<string, unknown>)["--user-card"]).toBe("#202020");
  });

  it("dims the wallpaper in the evening hours", async () => {
    const settings = { ...defaultProfile().settings, backgroundBrightness: 0.8, evening: { enabled: true, from: 20, to: 23, brightness: 0.5 } };
    await render(<Probe settings={settings} hour={21} />);
    expect(seen!.wall.backgroundBrightness).toBeCloseTo(0.4);
    await render(<Probe settings={settings} hour={9} />);
    expect(seen!.wall.backgroundBrightness).toBeCloseTo(0.8);
  });
});
