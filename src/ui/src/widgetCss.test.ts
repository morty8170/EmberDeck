// Widget size rules in the stylesheets (the component tests have no layout, the measured values come from the showcase
// size runs): touch targets in cards stay at 44 px, small texts keep a 12 px floor, the AI Development button stays.
import { describe, expect, it } from "vitest";
import { readStyles } from "./test/styles";

const css = readStyles();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Bodies of every rule whose selector list contains exactly this selector. */
const bodies = (selector: string) => [...css.matchAll(new RegExp(`(?:^|[},\\n])\\s*${escape(selector)}\\s*(?:,[^{]*)?\\{([^}]*)\\}`, "g"))].map((m) => m[1]);

describe("widget stylesheet", () => {
  it("keeps the touch targets in cards at least 44 px high", () => {
    for (const selector of [".timer-presets button", ".checklist-widget.small .check-item", ".game-library-all"]) {
      const heights = bodies(selector).flatMap((body) => [...body.matchAll(/min-height:\s*(\d+)px/g)].map((m) => Number(m[1])));
      expect(heights.length, selector).toBeGreaterThan(0);
      expect(heights.filter((h) => h < 44), selector).toEqual([]);
    }
  });

  it("gives scaled small texts in cards a 12 px floor", () => {
    for (const selector of [".app .widget .cw-number small", ".app .widget .limit-ring strong small",
      ".app .widget .fader > output small", ".app .widget .sensor-source", ".app .widget .net-rate small",
      ".app .widget .oled-content > .oled-hint", ".app .limits-age", ".app .widget :is(.gh-footer, .gh-footer small, .market-footer, .market-error)"]) {
      const sizes = bodies(selector).map((body) => /font-size:\s*([^;]+)/.exec(body)?.[1] ?? "");
      expect(sizes.some((size) => /^max\(12px,|^12px$/.test(size.trim())), selector).toBe(true);
    }
  });

  it("lets every row of a list grow with its text", () => {
    // "auto" as the least height of a row is the min-height of its entry, not its text: with a length as the largest one
    // a task of three lines ran over the tasks above and below it.
    const rows = [...css.matchAll(/grid-auto-rows:([^;}]+)/g)].map((m) => m[1]);
    expect(rows.length).toBeGreaterThan(8);
    expect(rows.filter((value) => /minmax\(\s*(?:auto|0(?:px)?)\s*,\s*(?:\d|calc|max|clamp|var)(?![\d.]*fr)/.test(value))).toEqual([]);
    expect(css).toMatch(/\.checklist-widget > \.check-items \{[^}]*grid-auto-rows:\s*minmax\(min-content,/);
  });

  it("shows only notification entries that fit whole, never one cut at the card's edge", () => {
    // Measured with demo data (Edge, 1280 x 720 to 800 x 480): the last entry ran 12 px past the list into the card's
    // padding. Entries that do not fit wrap into a hidden second column; low cards drop the source line first.
    const list = bodies(".notification-preview").join();
    expect(list).toMatch(/flex-wrap:\s*wrap/);
    expect(list).toMatch(/overflow:\s*hidden/);
    expect(bodies(".notification-preview > div").join()).toMatch(/width:\s*100%/);
    expect(css).toMatch(/@container \(height < 230px\) \{[^@]*\.notification-preview small \{\s*display: none;/);
  });

  it("keeps the AI Development button at the bottom and lets the other parts give way", () => {
    expect(bodies(".app .widget .development-card > button").join()).toMatch(/flex:\s*none/);
    expect(css).toMatch(/@container deck-widget \(max-height: 330px\) \{ \.app \.widget \.development-task \{ display: none; \} \}/);
    expect(css).toMatch(/@container deck-widget \(max-height: 230px\) \{ \.app \.widget \.development-limits \{ display: none; \} \}/);
  });
});
