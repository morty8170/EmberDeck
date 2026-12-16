// The clock on a phone or tablet at a larger text size (phone fit bench: „13:36“ hidden on a flat tablet card at text
// 1.4). Its digits are a share of the card (min(22cqw, 47cqh)) times the text size, so at 1.4 they reached past the card
// and the page hid them. On a device they now stay within the panel's share of the card's height, whatever the text
// size; the PC's panel keeps its own rule. The test page applies no stylesheet: the rules are checked.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cssRules } from "../test/cssRules";

const remote = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"), "remote.css");
const panel = cssRules(readFileSync(join(__dirname, "..", "styles", "spacing.css"), "utf8"), "spacing.css");
const fontSize = (rules: typeof remote, selector: string) => rules.find((r) => r.selector === selector)?.declarations.find((d) => d.prop === "font-size")?.value;

describe("the clock's digits on a device", () => {
  it("never take more than the panel's share of the card's height, at any text size", () => {
    const panelRule = fontSize(panel, ".app .workspace:not([data-view=standby]) .widget .clock-digits");
    expect(panelRule).toBe("calc(clamp(38px, min(22cqw, 47cqh), 130px) * var(--font-scale))");
    expect(fontSize(remote, '.app[data-role="device"] .workspace:not([data-view=standby]) .widget .clock-digits')).toBe(`min(${panelRule}, 47cqh)`);
  });
});
