// Visualizer styles (0.30.0, wish from the community): bars, line, LED blocks and wave on the media page and, opt-in, on
// the media widget. The shapes come from the host's 24 bands; nothing is simulated.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import { barLevels, curveBox, spectrumPath, visualizerStyles } from "./bars";
import { Visualizer } from "./NowPlaying";
import { defaultProfile, validateProfile } from "./profile";
import { cleanup, render } from "./test/dom";

afterEach(() => cleanup());

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("visualizer shapes", () => {
  it("LED blocks light whole segments only", () => {
    // Four bars, each from six of the 24 bands.
    const levels = barLevels([.05, .31, .5, .99].flatMap((level) => Array(6).fill(level)), 4, 10);
    expect(levels).toEqual(["0.100", "0.400", "0.500", "1.000"]);
  });

  it("draws the line along the bottom and keeps every point inside the box", () => {
    const silent = numbers(spectrumPath([], "line"));
    const loud = numbers(spectrumPath(Array(24).fill(1), "line"));
    for (const n of [...silent, ...loud]) { expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(curveBox.width); }
    // Silence: a flat line near the bottom; full level: near the top.
    expect(spectrumPath([], "line").startsWith("M0 ")).toBe(true);
    expect(numbers(spectrumPath([], "line"))[1]).toBeGreaterThan(90);
    expect(numbers(spectrumPath(Array(24).fill(1), "line"))[1]).toBeLessThan(10);
  });

  it("mirrors the wave around the middle and closes it", () => {
    const d = spectrumPath(Array(24).fill(.5), "wave");
    expect(d.endsWith("Z")).toBe(true);
    const ys = numbers(d).filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(curveBox.height, 0);
  });

  it("renders each style as its own element, hidden from screen readers", async () => {
    fakeDeck.reset({});
    for (const style of visualizerStyles) {
      const host = await render(<Visualizer live={false} style={style} />);
      const root = host.firstElementChild!;
      expect(root.getAttribute("aria-hidden")).toBe("true");
      expect(root.className).toContain(style === "line" || style === "wave" ? `eq-${style}` : "eq-bars");
      if (style === "blocks") expect(root.className).toContain("eq-blocks");
      if (style === "line" || style === "wave") expect(root.querySelector("path")?.getAttribute("d")).toMatch(/^M0 /);
      cleanup();
    }
  });
});

describe("visualizer settings in the profile", () => {
  it("accept the four styles and refuse others", () => {
    const p = structuredClone(defaultProfile());
    p.settings.visualizer = "wave";
    expect(() => validateProfile(p)).not.toThrow();
    p.settings.visualizer = "lasershow" as never;
    expect(() => validateProfile(p)).toThrow();
  });

  it("let a media widget have its own style and keep other cards unchanged", () => {
    const p = structuredClone(defaultProfile());
    const media = p.layouts.standard.flatMap((page) => page.widgets).find((w) => w.kind === "media");
    expect(media, "the default profile has a media widget").toBeTruthy();
    expect(media!.config.visualizer).toBeUndefined();
    media!.config.visualizer = "blocks";
    expect(() => validateProfile(p)).not.toThrow();
    media!.config.visualizer = "disco" as never;
    expect(() => validateProfile(p)).toThrow();
  });
});
