// The PC's power plan card (PowerPlanPanel.tsx): which plans a card of any size shows, in which words, and what a tap does.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import type { PowerPlan } from "../featureConfig";
import { nameWidth } from "../evenRow";
import { setLanguage } from "../i18n";
import { allByRole, cleanup, click, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import { fitPlans, linesOf, listColumns, PanelPlans, type PlanRoom } from "./PowerPlanPanel";
import { planNames } from "./powerPlanNames";

const names = {
  de: ["Ausbalanciert", "Energiesparmodus", "Höchstleistung", "Ultimative Leistung", "Leise am Abend", "Spielen", "Videoschnitt und Rendern"],
  en: ["Balanced", "Power saver", "High performance", "Ultimate Performance", "Quiet evenings", "Gaming", "Video editing and rendering"],
};
const plansOf = (language: "de" | "en", count: number): PowerPlan[] => names[language].slice(0, count).map((name, i) => ({ id: `p${i}`, name, builtIn: i < 4 }));
const em = (text: string) => nameWidth(text.replace(/ /g, "\u00a0"));
const roomOf = (width: number, height: number, scale = 1): PlanRoom => ({ width, height, gap: Math.min(10, Math.max(5, height * .025)), font: Math.min(18, Math.max(14, Math.min(width * .034, height * .12))) * scale, scale });

let host: HTMLElement;
const show = async (width: number, height: number, plans: PowerPlan[], active = "p0", busy = "") => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  const onChoose = vi.fn();
  host = await render(<PanelPlans state={{ plans, active, error: null }} busy={busy} onChoose={onChoose} />);
  return onChoose;
};
const words = () => [...host.querySelectorAll(".plan-list button")].map((button) => button.textContent);

beforeEach(() => { asRole("panel"); fakeDeck.reset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); });

describe.each(["de", "en"] as const)("the plans that have room on a narrow or a very wide, flat card (%s)", (language) => {
  it.each([2, 3, 4, 7])("shows them whole, and never fewer on a larger card (%i plans)", (count) => {
    const plans = plansOf(language, count);
    for (const scale of [1, 1.2]) {
      for (const [widths, heights] of [[[86, 102, 128, 166, 208, 259], [140, 170, 196, 241, 330, 549]], [[740, 752, 970, 1210, 1472], [52, 76, 108, 138]]]) {
        const shown = heights.map((height) => widths.map((width) => {
          const room = roomOf(width, height, scale), fit = fitPlans(plans, room, em);
          if (!fit) return 1;
          const cell = (width - (fit.columns - 1) * room.gap) / fit.columns, used = Math.min(count, fit.shown + 1), rows = Math.ceil(used / fit.columns);
          expect((height - (rows - 1) * room.gap) / rows, "a button is high enough to hit").toBeGreaterThanOrEqual(44);
          fit.says.forEach((name, i) => {
            expect(planNames(plans[i].name)).toContain(name);
            const lines = linesOf(name, (cell - (fit.symbols ? 47 : 11)) / room.font, em);
            // Only the narrowest cards end a word in "…": the last of a plan's wordings.
            if (lines > 2) expect([width < 110, name], `${width}×${height}`).toEqual([true, planNames(plans[i].name).at(-1)]);
          });
          return fit.shown;
        }));
        shown.forEach((row, r) => row.forEach((n, c) => {
          expect(n, `${widths[c]}×${heights[r]}, wider`).toBeGreaterThanOrEqual(row[c - 1] ?? 0);
          expect(n, `${widths[c]}×${heights[r]}, higher`).toBeGreaterThanOrEqual(shown[r - 1]?.[c] ?? 0);
        }));
      }
    }
  });

  it("has fewer columns in the usual list where a word has no room", () => {
    const plans = plansOf(language, 7);
    for (const [width, height, own] of [[582, 240, 4], [582, 340, 4], [582, 549, 4], [712, 240, 5], [888, 340, 6]]) {
      const room = roomOf(width, height), columns = listColumns(plans, room, em)!;
      const words = ((width - (columns - 1) * room.gap) / columns - 47) / room.font;
      expect(columns, `${width}×${height}`).toBeLessThanOrEqual(own);
      for (const { name } of plans) expect(planNames(name).some((some) => linesOf(some, words, em) < Infinity), `${name} on ${width}×${height}`).toBe(true);
    }
    // Windows' own plans have shorter names: they keep the columns they always had.
    expect(listColumns(plansOf(language, 4), roomOf(582, 240), em)).toBe(4);
    expect(listColumns(plansOf(language, 3), roomOf(582, 240), em)).toBe(3);
  });

  it("shows no list that is higher than its card", async () => {
    for (const [width, height] of [[288, 180], [266, 330], [271, 190], [410, 150]]) {
      expect(listColumns(plansOf(language, 7), { ...roomOf(width, height), gap: 8 }, em), `${width}×${height}`).toBeNull();
      await show(width, height, plansOf(language, 7), "p6");
      const list = host.querySelector<HTMLElement>(".plan-list")!, columns = Number(list.style.getPropertyValue("--plan-columns")), rows = Math.ceil(list.children.length / columns);
      expect((height - (rows - 1) * 8) / rows, `${width}×${height}`).toBeGreaterThanOrEqual(44);
      expect(list.querySelector('[aria-checked="true"]'), "the active one is in view").not.toBeNull();
      cleanup();
    }
  });

  it("breaks no word of the usual list inside itself", async () => {
    // Three columns of 168 px: "Energiesparmodus" is wider than what the symbol leaves of one.
    await show(520, 330, plansOf(language, 3));
    expect(words()).toEqual(language === "de" ? ["Ausbalanciert", "Sparmodus", "Höchstleistung"] : ["Balanced", "Power saver", "High performance"]);
  });
});

describe("the power plans' card on the PC", () => {
  it("has the others below or beside the active one", async () => {
    const onChoose = await show(208, 241, plansOf("de", 4));
    expect(words()).toEqual(names.de.slice(0, 4));
    expect(allByRole("radio").map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false", "false", "false"]);
    await click(allByRole("radio")[2]);
    expect(onChoose).toHaveBeenCalledWith("p2");
    cleanup();
    await show(1472, 138, plansOf("de", 4));
    expect(words()).toHaveLength(4);
    expect(host.querySelector<HTMLElement>(".plan-list")!.style.getPropertyValue("--plan-columns")).toBe("4");
  });

  it("keeps the active one in view and lists the rest behind +n", async () => {
    await show(208, 200, plansOf("de", 7), "p6");
    const shown = words();
    expect(shown.slice(-2)).toEqual(["Videoschnitt und Rendern", `+${7 - (shown.length - 1)}`]);
    const more = host.querySelector(".plan-more")!;
    expect(more.getAttribute("aria-label")).toContain(more.textContent);
    await click(more);
    expect(document.querySelectorAll(".dialog [role=radio]")).toHaveLength(7);
  });

  it("stays one large button on the usual flat sizes", async () => {
    for (const [width, height] of [[208, 138], [334, 138], [460, 138], [724, 138], [232, 108]]) {
      const onChoose = await show(width, height, plansOf("de", 4), "p1");
      expect(host.querySelectorAll("button"), `${width}×${height}`).toHaveLength(1);
      await click(host.querySelector("button")!);
      await click(document.querySelectorAll(".dialog [role=radio]")[2]);
      expect(onChoose).toHaveBeenCalledWith("p2");
      await act(async () => cleanup());
    }
  });
});
