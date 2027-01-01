// The forms and parts of the media card on phones and tablets (mediaLayout.ts), at the sizes real cards have.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { idleForm, mediaLayout, titleWidth } from "./mediaLayout";

/** "220x156" as a card's inner box. */
const box = (size: string) => { const [width, height] = size.split("x").map(Number); return { width, height }; };
/** Every size with the form it gets. */
const table = (rows: Record<string, string>, of: (size: { width: number; height: number }) => string) => {
  for (const [form, sizes] of Object.entries(rows)) for (const size of sizes.split(" ")) expect(`${size} ${of(box(size))}`).toBe(`${size} ${form}`);
};

describe("the media card's forms", () => {
  it("follow the card's shape: with the direct controls", () => {
    table({ stack: "145x102 145x140 162x156 170x168", tall: "145x180 162x212 220x212 220x662 197x218 278x324 336x436 336x662",
      foot: "197x102 197x180 220x156 250x218 278x212 336x268 336x380", row: "278x156 302x102 407x140", below: "302x218 336x212 407x218",
      bar: "511x102 616x102" }, (size) => mediaLayout(size, false).form);
  });
  it("follow the card's shape: with buttons", () => {
    table({ foot: "382x277 382x373 776x757", tall: "382x565 513x757 645x757 776x1142", row: "511x140", below: "511x218", bar: "616x140 1240x218",
      large: "776x469 1240x680" }, (size) => mediaLayout(size, true).form);
  });
  it("give Spotify's two buttons more the whole width before the cover beside them gets small", () => {
    expect(mediaLayout(box("618x430"), true).form).toBe("large");
    expect(mediaLayout(box("618x430"), true, { spotify: true })).toMatchObject({ form: "foot", extras: true });
    expect(mediaLayout(box("645x373"), true, { spotify: true })).toMatchObject({ form: "foot", extras: true });
    expect(mediaLayout(box("828x530"), true, { spotify: true })).toMatchObject({ form: "large", extras: true });
  });
  it("leave no hole where a timeline would stand when the title has no length", () => {
    table({ stack: "145x102", tall: "220x212 278x268 336x380 776x757", foot: "197x180 220x156 250x218 278x212 336x268 382x277 776x565", row: "336x212 407x218", bar: "511x102", large: "776x469" },
      (size) => mediaLayout(size, size.width > 376 && size.height > 250, { timeline: false }).form);
    expect(mediaLayout(box("776x757"), true, { timeline: false }).time).toBe(false);
  });

  it("never show less on a card that is larger both ways", () => {
    // (A player that lets one jump knows the length of its title.)
    for (const buttons of [false, true]) for (const spotify of [false, true]) for (const [timeline, skip] of [[true, false], [false, false], [true, true]]) {
      const parts = (width: number, height: number) => {
        const { time, modes, extras, next, tuck, skip: skips } = mediaLayout({ width, height }, buttons, { timeline, spotify, skip });
        return +time + 2 * +modes + 4 * +extras + 8 * +next + 16 * +!tuck + 32 * +skips;
      };
      let lost = "", above: number[] = [];
      for (let height = 90; height <= 1200 && !lost; height++) {
        const line: number[] = [];
        for (let width = 140; width <= 1300; width++) {
          const here = parts(width, height), i = width - 140;
          // (Where the 5 seconds find room they come before shuffle, repeat and Spotify's buttons: the person asked for them.)
          const less = (smaller: number) => smaller & ~here & ~(here & 32 && !(smaller & 32) ? 2 + 4 + 8 : 0);
          if ((i && less(line[i - 1])) || (above.length && less(above[i]))) { lost = `${width}x${height}`; break; }
          line.push(here);
        }
        above = line;
      }
      expect(lost, `buttons ${buttons}, Spotify ${spotify}, timeline ${timeline}, 5 s ${skip}`).toBe("");
    }
  });

  it("have the 5 seconds only where they are wanted, on every card as wide as a phone, in a row or two with room for each button", () => {
    for (const buttons of [false, true]) for (const spotify of [false, true]) for (let width = 140; width <= 1300; width += 3) for (let height = 90; height <= 1200; height += 7) {
      const at = `${width}x${height} buttons ${buttons} Spotify ${spotify}`, without = mediaLayout({ width, height }, buttons, { spotify }), { skip, modes, extras, split, form } = mediaLayout({ width, height }, buttons, { spotify, skip: true });
      expect([without.skip, form === "stack" && skip], at).toEqual([false, false]);
      if (width >= 336) expect(skip, at).toBe(true);
      if (!skip) { expect(mediaLayout({ width, height }, buttons, { spotify, skip: true }), at).toEqual(without); continue; }
      const main = buttons ? 5 : 4, side = 1 + 2 * +modes + 2 * +extras, row = (n: number) => 48 * n - 4 + 8 * +buttons;
      expect(Math.max(row(split ? main : main + side), split ? row(side) : 0), at).toBeLessThanOrEqual(width - 2 * Math.min(16, .045 * Math.min(width, height)));
    }
  });

  it("are cover and names above the buttons, without a time line, on the card of the Discord page (346 x 212 px)", () => {
    expect(mediaLayout({ width: 346, height: 212 }, true)).toMatchObject({ form: "foot", time: false, modes: false, skip: false, extras: false, split: false });
  });

  it("add shuffle and repeat to a narrow card only once the cover keeps the whole width above the second row", () => {
    expect([[162, 380], [220, 380], [162, 436], [220, 436], [278, 324]].map(([width, height]) => mediaLayout({ width, height }, false)).map(({ modes, split }) => `${modes} ${split}`))
      .toEqual(["false false", "false false", "true true", "true true", "true false"]);
  });

  it("know the longest word of a title, which keeps its line; a line may end after a hyphen or a file name's underscore", () => {
    expect(titleWidth("Slow Ember")).toBeCloseTo(nameWidth("Ember"), 2);
    expect(titleWidth("Live im Demo-Studio")).toBeCloseTo(nameWidth("Demo-"), 2);
    expect(titleWidth("Mitschnitt_2026-05-17_Probe.flac")).toBeCloseTo(nameWidth("Mitschnitt_"), 2);
    for (const none of ["", " "]) expect(titleWidth(none)).toBe(1);
  });

  it("know how wide a title is on one, two and three lines", () => {
    // (nameWidth looks for a place to break in a longer name; a no-break space keeps it on one line.)
    expect(titleWidth("Slow Ember", 1)).toBeCloseTo(nameWidth("Slow\u00a0Ember"), 1);
    expect(titleWidth("Slow Ember", 2)).toBeCloseTo(nameWidth("Ember"), 2);
    expect(titleWidth("Mitschnitt_2026-05-17_Probe.flac", 2)).toBeCloseTo(nameWidth("Mitschnitt_2026-"), 1);
    expect(titleWidth("Mitschnitt_2026-05-17_Probe.flac", 3)).toBeCloseTo(nameWidth("2026-05-17_"), 1);
    for (const title of ["Driving through the city when all the lights go out", "Nachtfahrt durch die Stadt, wenn alle Lichter ausgehen", "Ember"]) {
      const widths = [titleWidth(title, 1), titleWidth(title, 2), titleWidth(title, 3), titleWidth(title)];
      expect(widths, title).toEqual([...widths].sort((a, b) => b - a));
      expect(widths[0], title).toBeCloseTo(nameWidth(title.replace(/ /g, "\u00a0")), 1);
    }
  });

  it("while nothing plays: the player's, with the app buttons under the names", () => {
    table({ stack: "145x102 162x156", tall: "145x180 278x268 336x324", foot: "197x102 197x180 220x156 278x212 336x268", row: "278x156 407x218 616x102" }, (size) => idleForm(size, false, true));
    table({ tall: "776x757", foot: "382x277 776x565", large: "776x469 1240x680", row: "616x140 1240x218" }, (size) => idleForm(size, true, true));
    // Nothing to start: cover and state only.
    table({ tall: "145x102 197x102 278x212 336x324", row: "407x218 616x102" }, (size) => idleForm(size, false, false));
  });
});
