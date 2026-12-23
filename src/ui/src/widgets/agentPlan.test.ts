import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { agentPlan, type AgentPlan, type AgentTexts } from "./agentPlan";

const known = new Map<string, number>();
const em = (text: string) => { if (!known.has(text)) known.set(text, nameWidth(text.replace(/ /g, "\u00a0"))); return known.get(text)!; };
const usual: AgentTexts = { title: "Bereit für deine nächste Aufgabe", step: false, windows: 2, missing: "", reset: "Reset Fr., 16:10", forecast: "Reicht bis Reset" };
const long: AgentTexts = { ...usual, title: "Sort the settings of the new version into groups and check every link of the documentation", step: true, forecast: "Voll in ~1 Std. 20 Min. (Prognose unsicher)" };
const none: AgentTexts = { ...usual, windows: 0, missing: "Nutzungslimits: Nicht angemeldet", reset: "", forecast: "", hint: "Aufgabe im KI-Center öffnen oder eine vorhandene Sitzung fortsetzen." };
const contents = { usual, long, none, one: { ...usual, windows: 1 } };
const sizes = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
// From the narrowest card of an 800 x 480 window on.
const widths = sizes(207, 1880, 57), heights = sizes(66, 1000, 13);
const at = (width: number, height: number, texts = usual, finger = 44) => agentPlan({ width, height, finger }, texts, em);
const css = () => readFileSync(join(__dirname, "../design/panelCards.css"), "utf8");

const linesOf = (text: string, room: number) => {
  let lines = 1, used = 0;
  for (const word of text.split(" ")) {
    const next = used ? used + .28 + em(word) : em(word);
    if (used && next > room) { lines++; used = em(word); } else used = next;
  }
  return text ? lines : 0;
};
/** Heights of the session's and of the limits' parts, as the stylesheet draws them. */
function used(plan: AgentPlan, texts: AgentTexts, width: number) {
  const { status, title, lines, small, text, near, gap, value, meter } = plan, print = 1.25 * small, side = plan.look === "row" ? plan.side : width;
  const block = (side - 18 * (texts.windows - 1)) / texts.windows, line = (words: string) => words ? near + print * linesOf(words, block / small) : 0;
  const limits = !plan.limits ? 0 : !texts.windows ? print * linesOf(texts.missing, width / small)
    : print + value + meter + 2 * near + (plan.limits > 1 ? line(texts.reset) : 0) + (plan.limits > 2 ? line(texts.forecast) : 0);
  const answer = Math.max(1, linesOf(texts.hint ?? "", (plan.look === "row" ? width - plan.side - 32 : width) / text));
  const session = 1.3 * status + plan.button + 2 * gap + 1.2 * title * lines + (plan.label ? near + 1.3 * small : 0) + (plan.step ? near + 1.3 * text : 0) + (plan.output ? near + 1.5 * text * answer : 0);
  return plan.look === "row" ? Math.max(session, limits) : session + (plan.limits ? 2 * gap + 1 + limits : 0);
}

describe("the agent card on the PC", () => {
  it("shows only what has room, in letters one can read", () => {
    const wrong: string[] = [];
    for (const [name, texts] of Object.entries(contents)) for (const width of widths) for (const height of heights) for (const finger of [44, 55, 32]) {
      const plan = at(width, height, texts, finger), size = `${width}x${height} ${name} ${finger}`;
      if (plan.look !== "flat" && used(plan, texts, width) > height + .5) wrong.push(`${size}: ${Math.round(used(plan, texts, width))} px high`);
      if (Math.min(plan.small, plan.status, plan.text) < 12 || plan.title < 14 || plan.button < finger) wrong.push(`${size}: letters`);
      if (plan.look !== "flat" && !plan.lines) wrong.push(`${size}: no title`);
      if (plan.limits && texts.windows && plan.value * 2.3 > ((plan.look === "row" ? plan.side : width) - 18 * (texts.windows - 1)) / texts.windows && plan.value > 24) wrong.push(`${size}: value wider than its half`);
    }
    expect(wrong).toEqual([]);
  });

  it("never shows less on a larger card", () => {
    const worse: string[] = [];
    for (const [name, texts] of Object.entries({ usual, none, one: contents.one })) for (const width of widths) for (const height of heights) {
      const plan = at(width, height, texts);
      for (const [w, h] of [[width + 57, height], [width, height + 13]]) {
        const next = at(w, h, texts), sizes = `${name} ${width}x${height} -> ${w}x${h}`;
        if (next.limits < plan.limits) worse.push(`${sizes}: limits ${plan.limits} -> ${next.limits}`);
        if (plan.lines && !next.lines) worse.push(`${sizes}: title`);
        if (plan.look !== next.look) continue;
        // A hint may go where its larger letters need one line more.
        for (const part of ["label", "output"] as const) if (plan[part] && !next[part] && !(part === "output" && texts.hint)) worse.push(`${sizes}: ${part}`);
        // Letters get clearly smaller only where that shows more.
        if (next.limits <= plan.limits && next.output === plan.output) for (const part of ["title", "value", "small", "status"] as const) if (next[part] < .82 * plan[part]) worse.push(`${sizes}: ${part} ${plan[part].toFixed(1)} -> ${next[part].toFixed(1)}`);
      }
    }
    expect(worse).toEqual([]);
  });

  it("puts the limits beside the session on a flat card", () => {
    // Room of the cards 4x1.5, 4x2, 4x3, 4x4, 6x2, 6x3 and 12x2 of a 1540 x 720 window.
    expect(at(460, 101)).toMatchObject({ look: "stack", lines: 1, limits: 0 });
    expect(at(460, 137)).toMatchObject({ look: "stack", limits: 0 });
    expect(at(460, 236)).toMatchObject({ look: "stack", limits: 3 });
    expect(at(460, 339)).toMatchObject({ look: "stack", limits: 3, label: true });
    expect(at(712, 137)).toMatchObject({ look: "row", limits: 3 });
    expect(at(712, 236)).toMatchObject({ look: "stack", limits: 3 });
    expect(at(1468, 137)).toMatchObject({ look: "row", limits: 3, output: true });
    // Without limits there is nothing to put beside it.
    expect(at(1468, 137, none)).toMatchObject({ look: "stack", limits: 1 });
    // Too low for a title above the button: beside it on a wide card, as on every smaller one that is high enough.
    expect(at(330, 70)).toMatchObject({ look: "flat", lines: 0 });
    expect(at(744, 72)).toMatchObject({ look: "flat", lines: 2 });
  });

  it("counts every space the stylesheet draws between the lines of a limit", () => {
    // styles/widgets.css gives the small print of every limit 6 px of its own; this card's parts stand `near` apart.
    expect(/\.development-card \.limit-block > small \{([^}]*)\}/.exec(css())?.[1]).toMatch(/(^|;)margin:0;/);
  });

  it("shows the time of old limits only where it stands beside the second name", () => {
    const least = Number(/\(width < (\d+)px\) \{& \.development-card > \.development-limits > \.limits-age \{display:none\}/.exec(css())?.[1]);
    // Half of the narrowest card that has it, without the edges and the space between the limits.
    for (const [name, time] of [["Woche", "Stand 22:22"], ["Week", "As of 22:22"]]) expect(em(name) * 14 + em(time) * 12 + 4, name).toBeLessThan((least - 34 - 18) / 2);
  });

  it("gives a long title its second line before the forecast", () => {
    expect(at(460, 236, long)).toMatchObject({ lines: 2 });
    expect(at(460, 339, long).lines).toBeGreaterThanOrEqual(2);
    // And before larger letters: room of the card 4x4 of an 800 x 480 window.
    expect(at(214, 184, long)).toMatchObject({ lines: 2, limits: 1 });
  });

  it("writes a title that just misses its only line a little smaller instead of cutting it", () => {
    // Room of the cards 4x2 and 4x3 of an 800 x 480 window, the title as wide as in Segoe UI.
    const segoe = (text: string) => .933 * em(text);
    for (const [width, height, texts] of [[222, 102, usual], [214, 120, none]] as const) {
      const plan = agentPlan({ width, height, finger: 44 }, texts, segoe);
      expect(plan.lines).toBe(1);
      expect(plan.title).toBeGreaterThanOrEqual(14);
      expect(plan.title * segoe(texts.title)).toBeLessThanOrEqual(width);
    }
    // One that would need smaller letters than that keeps its own.
    expect(agentPlan({ width: 222, height: 102, finger: 44 }, long, segoe).title).toBeGreaterThan(15);
  });
});
