// Every text and every sign on the media page stays readable whatever the cover looks like: computed for covers that are white,
// black, grey, neon, striped, noisy and plain colours, in both schemes, against the ink, the secondary text and the surfaces of
// every theme. The shares of the surfaces are read from the stylesheet, so a change there is checked.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, oklch, parseHex, type Rgba } from "../color";
import { dominantColor } from "../themes";
import { looks, mix, share } from "../test/surfaces";
import type { Scheme } from "../types";
import { accentOf, meanTone, softRoom, warmed } from "./coverTones";

const SIDE = 48;
const paint = (at: (x: number, y: number) => readonly [number, number, number]) => {
  const pixels = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) pixels.set([...at(x, y), 255], (y * SIDE + x) * 4);
  return pixels;
};
/** The same every time. */
const noise = (() => { let seed = 7; return () => (seed = (seed * 16807) % 2147483647) % 256; })();
const covers: Record<string, Uint8ClampedArray> = {
  white: paint(() => [255, 255, 255]), black: paint(() => [0, 0, 0]), grey: paint(() => [128, 128, 128]),
  "black and white": paint((x) => (x < 24 ? [250, 250, 250] : [6, 6, 6])),
  "black with a white dot": paint((x, y) => (Math.hypot(x - 24, y - 24) < 8 ? [255, 255, 255] : [0, 0, 0])),
  "neon pink and green": paint((x, y) => ((x + y) % 24 < 12 ? [255, 0, 200] : [0, 255, 90])),
  "neon yellow": paint(() => [240, 255, 0]), "neon cyan": paint(() => [0, 255, 255]),
  "fine stripes": paint((x) => (x % 2 ? [255, 255, 255] : [0, 0, 0])), "wide stripes": paint((_, y) => ([[255, 40, 40], [255, 255, 255], [20, 40, 255], [0, 0, 0]] as const)[Math.floor(y / 4) % 4]!),
  noise: paint(() => [noise(), noise(), noise()]),
  "a sea with lamps": paint((x, y) => (x % 16 === 8 && y % 16 === 8 ? [255, 190, 90] : [18, 44, 92 + y])),
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => { const at = i * 30, part = (o: number) => Math.round(127.5 + 127.5 * Math.cos((at - o) * Math.PI / 180)); return [`hue ${at}`, paint(() => [part(0), part(120), part(240)])]; })),
};
const schemes: Scheme[] = ["dark", "light"];
const colours = (pixels: Uint8ClampedArray): Rgba[] => Array.from({ length: pixels.length / 4 }, (_, i) => ({ r: pixels[i * 4]!, g: pixels[i * 4 + 1]!, b: pixels[i * 4 + 2]!, a: 1 }));
/** The room's colours with the least and the most light: everything between them reads better than one of the two. */
const ends = (pixels: Uint8ClampedArray) => { const all = colours(pixels).sort((a, b) => contrastRatio(a, { r: 0, g: 0, b: 0, a: 1 }) - contrastRatio(b, { r: 0, g: 0, b: 0, a: 1 })); return [all[0]!, all.at(-1)!]; };
const cases = Object.entries(covers).flatMap(([name, pixels]) => schemes.map((scheme) => ({ name, scheme, pixels, room: softRoom(pixels, SIDE, scheme), tones: accentOf({ spot: dominantColor(pixels), pixels }, scheme) })));

describe("the room behind the page", () => {
  it("keeps its lightness in our band for every cover, whatever the cover's own is", () => {
    for (const { name, scheme, room } of cases) for (const colour of colours(room.pixels)) {
      const { l, c } = oklch(colour), at = `${name} ${scheme}`;
      expect(l, at).toBeGreaterThan(scheme === "dark" ? .165 : .855);
      expect(l, at).toBeLessThan(scheme === "dark" ? .35 : .98);
      expect(c, at).toBeLessThan(.1);
    }
  });

  it("keeps the shapes of a black cover and does not glare with a white one", () => {
    const spread = (name: string) => { const [low, high] = ends(cases.find((one) => one.name === name && one.scheme === "dark")!.room.pixels); return oklch(high!).l - oklch(low!).l; };
    expect(spread("black with a white dot")).toBeGreaterThan(.08);
    for (const name of ["white", "black", "grey"]) expect(spread(name), name).toBeLessThan(.01);
  });

  it("names its end that is farthest from the texts, on which the record's ring stands", () => {
    for (const { name, scheme, room } of cases) {
      const [low, high] = ends(room.pixels), ground = parseHex(room.ground)!;
      expect(oklch(ground).l, name).toBeCloseTo(oklch(scheme === "dark" ? low! : high!).l, 1);
    }
  });
});

describe("texts and signs over it", () => {
  const css = readFileSync(join(__dirname, "mediaStage.css"), "utf8");
  const well = share(css, /--well: color-mix\(in srgb, var\(--u-ink\) (\d+)%, transparent\)/), on = share(css, /--picked: color-mix\(in srgb, var\(--u-ink\) (\d+)%, transparent\)/);
  // The player's own fill is strongest at its end, where the name stands at a low level; the shared one while it is pulled.
  const fader = readFileSync(join(__dirname, "../widgets/fader/fader.css"), "utf8"), level = Math.max(share(css, /--fill: linear-gradient\(90deg, .*color-mix\(in srgb, var\(--tint\) (\d+)%, transparent\)\);/),
    share(fader, /\.level-bar > span \{ background: var\(--fill, color-mix\(in srgb, var\(--tint\) (\d+)%, transparent\)\)/));

  it.each(looks)("$name: title, secondary text and the names on every surface have 4.5:1 over every cover", ({ scheme, ink, muted }) => {
    for (const one of cases.filter((c) => c.scheme === scheme)) for (const under of ends(one.room.pixels)) {
      const surface = mix(ink, under, well), accent = parseHex(one.tones.accent)!;
      for (const [text, ground, what] of [[ink, under, "title"], [muted, under, "artist and time"], [ink, surface, "name on a key"], [muted, surface, "second line on a key"], [ink, mix(ink, under, well + on), "chosen player"],
        [ink, mix(accent, under, level), "name on the level"]] as const) expect(contrastRatio(text, ground), `${one.name}: ${what}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the accent stands out from the room, from a key and from the record's ring, and what is written on it is readable", () => {
    for (const { name, scheme, room, tones } of cases) {
      const accent = parseHex(tones.accent)!, ink = parseHex(scheme === "dark" ? "#fff8f1" : "#241e27")!;
      for (const under of ends(room.pixels)) for (const ground of [under, mix(ink, under, well)]) expect(contrastRatio(accent, ground), `${name} ${scheme}`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(accent, parseHex(room.ground)!), `${name} ${scheme}`).toBeGreaterThanOrEqual(4);
      expect(contrastRatio(accent, parseHex(tones.ink)!), `${name} ${scheme}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the colours that come from the cover", () => {
  it("the room has the tone of the whole picture, the accent the one of its most colourful spot", () => {
    const sea = cases.find((one) => one.name === "a sea with lamps" && one.scheme === "dark")!;
    const near = (a: number, b: number) => Math.abs((a - b + 540) % 360 - 180);
    expect(near(meanTone(sea.pixels).h, 264)).toBeLessThan(25);
    const middle = oklch(colours(sea.room.pixels)[SIDE * 8]!);
    expect(near(middle.h, 264)).toBeLessThan(25);
  });

  it("leads a dark yellow to orange instead of olive, without a step and without touching any other hue", () => {
    for (const hue of [0, 20, 45, 140, 200, 264, 330, 359]) expect(warmed(hue)).toBe(hue);
    expect(warmed(70)).toBeLessThan(56);
    expect(warmed(95)).toBeLessThan(78);
    for (let hue = 0; hue < 360; hue += .5) { const step = warmed(hue + .5) - warmed(hue); expect(step, `at ${hue}`).toBeGreaterThan(0); expect(step, `at ${hue}`).toBeLessThan(1); }
  });
  it("a cover without any colour gives a calm tone, and is not the same as no cover", () => {
    for (const name of ["white", "black", "grey", "black and white", "fine stripes"]) for (const scheme of schemes) {
      expect(dominantColor(covers[name]!)).toBeNull();
      const { c, l } = oklch(parseHex(cases.find((one) => one.name === name && one.scheme === scheme)!.tones.accent)!);
      expect(c, name).toBeLessThan(.02);
      expect(l > .8, name).toBe(scheme === "dark");
    }
  });
});
