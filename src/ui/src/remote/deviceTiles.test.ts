// What is said on tiles that are on, on a phone or tablet (deviceTiles.css, homeDirect.css), computed for every theme (Node,
// no layout). The shares are read from the stylesheets, so a change there is checked.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../color";
import { nameWidth } from "../evenRow";
import { looks, mix, share } from "../test/surfaces";

const read = (file: string) => readFileSync(join(__dirname, file), "utf8");

describe("the tiles of a card on a phone or tablet", () => {
  const css = read("deviceTiles.css"), base = read("../design/dashboard.css");
  const surface = 1 - share(base, /--u-well:color-mix\(in srgb,var\(--u-base\),var\(--u-ink\) (\d+)%\)/);
  const fills = [share(css, /\.home-control\.on:enabled \{background:color-mix\(in srgb,var\(--accent\) (\d+)%/),
    share(read("../widgets/homeDirect.css"), /\.home-tile-level::after \{[^}]*color-mix\(in srgb, var\(--accent\) (\d+)%, transparent\)/),
    share(read("../widgets/pcControlDirect.css"), /linear-gradient\(to top, color-mix\(in srgb, var\(--accent\) (\d+)%, transparent\)/),
    share(base, /\.deck-tile\.on\{background:color-mix\(in srgb,var\(--u-base\),var\(--accent\) (\d+)%\)/)];

  it("fill a level and a switch that is on alike, and say its state in the ink", () => {
    expect(new Set(fills.slice(0, 3)).size).toBe(1);
    expect(css).toContain("& :is(.direct-level:has(.direct-level-fill),.on) :is(small,.home-tile-state) {color:var(--u-ink)}");
  });
  it.each(looks)("$name: a state keeps 4.5:1 on the accent, and on a tile that is off", ({ base: panel, ink, muted, accents }) => {
    const tile = mix(panel, ink, surface);
    expect(contrastRatio(muted, tile)).toBeGreaterThanOrEqual(4.5);
    for (const accent of accents) for (const fill of fills) expect(contrastRatio(ink, mix(accent, tile, fill))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("letters at a small text size (a phone begins with 90 %)", () => {
  it("stop at 12 px in the switches, in the question before a start and in the cards' titles", () => {
    for (const file of ["deviceTiles.css", "../widgets/homeDirect.css", "../widgets/deviceAsk.css"]) {
      const sizes = [...read(file).matchAll(/font-size:\s*([^;}]*--font-scale[^;}]*)/g)].map(([, value]) => value.trim());
      expect(sizes.length, file).toBeGreaterThan(0);
      // A floor of its own, or part of a size that has one (--tile-size, the title of a question: 20px).
      for (const value of sizes) expect([file, value, /^(max|clamp)\(1[2-9]px,|^min\(clamp\(20px,/.test(value)]).toEqual([file, value, true]);
    }
  });
});

describe("the question before a PC action", () => {
  it("keeps the words of its title whole on a narrow phone, with the largest text too", () => {
    const most = share(read("deviceTiles.css"), /\.dialog-header h2 \{font-size:min\([^{}]*,([\d.]+)vw\)\}/);
    // Beside the title: the edges and paddings (50 px), the mark (28), the button to close it (48) and two gaps (design/panels.css).
    for (const width of [320, 360, 412]) for (const word of ["Herunterfahren?", "Energiesparen?", "Ruhezustand?", "Hibernate?"])
      expect([width, word, nameWidth(word) * width * most <= width - 146]).toEqual([width, word, true]);
  });
});
