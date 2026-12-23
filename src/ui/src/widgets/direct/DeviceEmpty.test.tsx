// The card with nothing to show on a phone or tablet: how much it says in the room it has, and that it is never blank.
// happy-dom lays nothing out, so how high each wording gets is given here. Invented texts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Newspaper, Plus } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../../test/cssRules";
import { cleanup, click, getByRole, render } from "../../test/dom";
import { DeviceEmpty } from "./DeviceEmpty";

const box = () => document.querySelector<HTMLElement>(".device-empty")!;
/** What the card says in `high` px when each wording is as high as `needs` says, and the lines its name ends after. */
async function said(high: number, needs: Record<string, number>) {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(high);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return needs[this.dataset.say ?? ""] ?? 0; });
  vi.spyOn(window, "getComputedStyle").mockReturnValue({ lineHeight: "13.8px" } as CSSStyleDeclaration);
  await render(<DeviceEmpty icon={Newspaper} title="Feeds gerade nicht erreichbar." detail="Demo-Funk: antwortet nicht" />);
  return [box().dataset.say, box().style.getPropertyValue("--empty-lines")];
}

describe("DeviceEmpty", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  const needs = { all: 120, words: 90, help: 70, name: 60, bare: 45, "bare least": 40 };

  it("says as much as fits whole", async () => {
    for (const [high, say] of [[120, "all"], [75, "help"], [45, "bare"], [40, "bare least"]] as const) {
      expect(await said(high, needs)).toEqual([say, ""]);
      cleanup();
    }
  });

  it("is never blank: where not even its name has the room, it shows whole lines of it", async () => {
    expect(await said(30, needs)).toEqual(["bare least", "2"]);
    cleanup();
    expect(await said(9, needs)).toEqual(["bare least", "1"]);
    // What the clamp needs, in the smallest letters there are.
    const least = cssRules(readFileSync(join(__dirname, "deviceEmpty.css"), "utf8")).find((rule) => /\[data-say ?~ ?=["']?least["']?\] strong$/.test(rule.selector))!;
    const value = (prop: string) => least.declarations.find((d) => d.prop === prop)?.value;
    expect([value("display"), value("-webkit-box-orient"), value("-webkit-line-clamp"), value("overflow"), value("font-size"), value("line-height")]).toEqual(["-webkit-box", "vertical", "var(--empty-lines,none)", "hidden", "12px", "1.15"]);
  });

  it("keeps the plus for the first entry at every size, and the whole card adds it", async () => {
    const add = vi.fn();
    for (const [high, say] of [[120, "all"], [50, "name"], [30, "sign"]] as const) {
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(high);
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return { all: 90, name: 46, sign: 28 }[this.dataset.say ?? ""] ?? 0; });
      await render(<DeviceEmpty add icon={Plus} title="Noch keine Aufgaben" help="Neue Aufgabe" onHelp={add} />);
      expect([box().dataset.say, box().dataset.add]).toEqual([say, ""]);
      const button = getByRole("button", "Noch keine Aufgaben. Neue Aufgabe");
      await click(button);
      expect(add).toHaveBeenLastCalledWith(button);
      cleanup();
      vi.restoreAllMocks();
    }
    const sign = cssRules(readFileSync(join(__dirname, "deviceEmpty.css"), "utf8")).filter((rule) => /\[data-say ?~?= ?["']?sign["']?\]/.test(rule.selector));
    expect(sign.map((rule) => [/> ?svg/.test(rule.selector), rule.declarations.map((d) => `${d.prop}:${d.value}`)])).not.toContainEqual([true, expect.arrayContaining(["display:none"])]);
    expect(sign.some((rule) => /> ?div$/.test(rule.selector) && rule.declarations.some((d) => d.prop === "display" && d.value === "none"))).toBe(true);
  });

  it("has the whole card inside the shared list, too, whose margins are for entries", () => {
    const weight = (selector: string) => (selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!not|is|has)[\w-]+/g) ?? []).length;
    const padding = (file: string, about: RegExp) => cssRules(readFileSync(join(__dirname, file), "utf8")).filter((rule) => about.test(rule.selector) && rule.declarations.some((d) => d.prop.startsWith("padding")));
    const [own] = padding("deviceEmpty.css", /\.widget-body\)?:has\(\.device-empty\)$/), list = padding("fitList.css", /\.widget-body:has\(/);
    expect(own.declarations).toEqual([expect.objectContaining({ prop: "padding", value: "0" })]);
    expect(list.length).toBeGreaterThan(2);
    // (Of the parts in its :is(…) the longest one counts.)
    const [before, parts, after] = /^(.*):is\((.*)\)(:has\(.*\))$/.exec(own.selector)!.slice(1);
    const heavy = weight(before) + Math.max(...parts.split(",").map(weight)) + weight(after);
    for (const rule of list) expect(heavy, rule.selector).toBeGreaterThan(weight(rule.selector));
  });
});
