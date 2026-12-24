// What the agents' card says about an agent on a phone or tablet (AgentOverview.tsx): its name, its connection, its
// sessions as numbers and its limits as bars. It shows the most that fits with its smallest letters (overviewLevels), then
// as large as that allows, so a larger card never shows less; the name and the connection stay at every level, and all of
// it reads the same in English. happy-dom lays nothing out: the sizes the levels measure are given here, the rules are read
// from the stylesheet. The real layout at every size: e2e/webkit-phone.spec.ts. Invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { setLanguage } from "../i18n";
import { en } from "../locales/en";
import { enHost } from "../locales/en-host";
import { cssRules, selectorList } from "../test/cssRules";
import { cleanup, render } from "../test/dom";
import { AgentOverview, overviewLevels, type AgentOnDevice } from "./AgentOverview";

const now = new Date("2026-03-04T14:00:00");
const windows = (used: number, week = 12) => ({ rateLimits: {
  primary: { usedPercent: used, windowDurationMins: 300, resetsAt: new Date("2026-03-04T17:28:00").getTime() / 1000 },
  secondary: { usedPercent: week, windowDurationMins: 10080, resetsAt: new Date("2026-03-06T15:14:00").getTime() / 1000 } } });
const agent = (over: Record<string, unknown> = {}) => ({ status: "Verbunden", sessions: [], sessionCount: 3, activeCount: 2, waitingCount: 1,
  limits: windows(34), limitsAt: now.toISOString(), ...over }) as unknown as AgentOnDevice;
const box = () => document.querySelector<HTMLElement>(".agent-overview")!;
const texts = (selector: string) => [...box().querySelectorAll(selector)].map((el) => el.textContent);
const show = (state: AgentOnDevice, props: Partial<Parameters<typeof AgentOverview>[0]> = {}) => render(<AgentOverview provider="codex" name="Codex" state={state} {...props} />);

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"], now }); fakeDeck.reset(); });
afterEach(() => { cleanup(); setLanguage("de"); vi.useRealTimers(); });

describe("what the agents' card says", () => {
  it("names the agent, its connection, its sessions and its limits", async () => {
    await show(agent(), { waiting: true });
    expect(texts(".agent-line")).toEqual(["CodexVerbunden"]);
    expect(texts("li")).toEqual(["3 Sitzungen", "2 Aktiv", "1 Wartet auf dich"]);
    // A narrow card draws the short word; the whole one stays what a screen reader reads.
    expect(box().querySelector<HTMLElement>("li [data-short]")!.dataset.short).toBe("Wartet");
    expect(texts(".limit-name")).toEqual(["5 Stunden", "Woche"]);
    expect(texts(".limit-value")).toEqual(["34\u202f%", "12\u202f%"]);
    expect(texts(".limit-block > small:not(.limit-forecast)")).toEqual(["Reset um 17:28", "Reset Fr., 15:14"]);
  });

  it("without the sessions that wait where the card answers them itself, and with how its approvals stand", async () => {
    await show(agent(), { say: "Keine offenen Freigaben" });
    expect(texts("li")).toEqual(["3 Sitzungen", "2 Aktiv"]);
    expect(texts(".agent-say")).toEqual(["Keine offenen Freigaben"]);
  });

  it.each([
    ["de", ["0 Sitzungen", "0 Aktiv", "0 Warten auf dich"], ["1 Sitzung", "1 Aktiv", "1 Wartet auf dich"], ["2 Sitzungen", "2 Aktiv", "2 Warten auf dich"], ["1 Stunde", "2 Stunden", "90 min"]],
    ["en", ["0 Sessions", "0 Active", "0 Waiting for you"], ["1 Session", "1 Active", "1 Waiting for you"], ["2 Sessions", "2 Active", "2 Waiting for you"], ["1 hour", "2 hours", "90 min"]],
  ] as const)("one is one, none and two are many (%s)", async (language, none, one, two, lengths) => {
    setLanguage(language);
    for (const [count, words] of [none, one, two].entries()) {
      await show(agent({ sessionCount: count, activeCount: count, waitingCount: count }), { waiting: true });
      expect(texts("li")).toEqual(words);
      cleanup();
    }
    for (const [i, windowDurationMins] of [60, 120, 90].entries()) {
      await show(agent({ limits: { rateLimits: { primary: { usedPercent: 20, windowDurationMins, resetsAt: now.getTime() / 1000 + 1800 } } } }));
      expect(texts(".limit-name")).toEqual([lengths[i]]);
      cleanup();
    }
  });

  it.each([["de", ["5 Stunden", "Woche"], "Zurückgesetzt"], ["en", ["5 hours", "Week"], "Reset"]] as const)("a window that started anew keeps its name (%s)", async (language, names, anew) => {
    setLanguage(language);
    const { rateLimits } = windows(48);
    await show(agent({ limits: { rateLimits: { ...rateLimits, primary: { ...rateLimits.primary, resetsAt: now.getTime() / 1000 - 60 } } } }));
    expect(texts(".limit-name")).toEqual(names);
    expect(texts(".unavailable > :not(.limit-name)")).toEqual(["—", anew]);
  });

  it("says why there are no limits, and how old they are", async () => {
    await show(agent({ status: "CLI nicht angemeldet", limits: undefined, auth: { loggedIn: false } }), { provider: "claude", name: "Claude Code" });
    expect(texts(".agent-windows")).toEqual(["Nutzungslimits: Nicht angemeldet"]);
    cleanup();
    await show(agent({ limitsAt: new Date("2026-03-04T13:20:00").toISOString() }));
    expect(box().querySelector(".agent-windows")!.classList.contains("stale")).toBe(true);
    expect(texts(".limits-age")).toEqual(["Stand 13:20"]);
  });

  it("speaks English throughout", async () => {
    setLanguage("en");
    for (const [status, shown] of [["Verbunden", "Connected"], ["Nicht verbunden", "Not connected"], ["Bereit (pausiert)", "Ready (paused)"], ["CLI angemeldet", "CLI signed in"]]) {
      await show(agent({ status }), { waiting: true });
      expect(texts(".agent-line")).toEqual([`Codex${shown}`]);
      expect(texts("li")).toEqual(["3 Sessions", "2 Active", "1 Waiting for you"]);
      expect(box().querySelector<HTMLElement>("li [data-short]")!.dataset.short).toBe("Waiting");
      expect(texts(".limit-name")).toEqual(["5 hours", "Week"]);
      expect(texts(".limit-block > small:not(.limit-forecast)")[0]).toMatch(/^Reset at 0?5:28\sPM$/);
      cleanup();
    }
  });

  it("has an English text for every status the host sends", () => {
    const adapters = ["CodexAdapter.cs", "ClaudeAdapter.cs"].map((name) => readFileSync(join(__dirname, "../../../EmberDeck/Agents", name), "utf8")).join("\n");
    const lines = adapters.split("\n").filter((line) => /\bstatus\s*=\s*(_agentsOff|Status)|\bStatus\s*=\s*[^=]/i.test(line)).join("\n");
    const statuses = [...new Set([...lines.matchAll(/"((?:Verbunden|Nicht|Bereit|Lokale|CLI)[^"]*)"/g)].map((m) => m[1]))];
    expect(statuses).toEqual(expect.arrayContaining(["Verbunden", "Nicht verbunden", "Bereit (pausiert)", "Lokale Hooks eingerichtet", "CLI angemeldet", "CLI nicht angemeldet"]));
    expect(statuses.filter((status) => !(status in enHost) && !(status in en))).toEqual([]);
  });
});

describe("its levels", () => {
  // (cssRules spaces "~" as a combinator; inside an attribute selector it is part of "~=".)
  const rules = cssRules(readFileSync(join(__dirname, "agentOverview.css"), "utf8")).flatMap((r) => selectorList(r.selector.replace(/ ~ =/g, "~=")).map((selector) => ({ ...r, selector })));
  /** What the card leaves out at `look`: the parts of its rules with display none. */
  const gone = (look: string) => rules.filter((r) => r.declarations.some((d) => d.prop === "display" && d.value === "none")).flatMap((r) => {
    const [, own = "", part] = /^\.agent-overview(:not\([^)]*\)|:is\([^)]*\)|\[[^\]]*\])? (.+)$/.exec(r.selector) ?? [];
    const named = [...own.matchAll(/\[data-fit~="(\w+)"\]/g)].some((m) => look.split(" ").includes(m[1]));
    return part && named !== own.startsWith(":not") ? [part] : [];
  });
  /** The card's look and size in a box of `width` × `height` px in which what `fits` says fits; `wide`: whether its
   * sessions' words are wider than their column; `above`: how far its limits, which stand in the middle, reach out;
   * `letters`: how large its letters are (else always the same). */
  const inBox = async (width: number, height: number, fits: (look: string, size: number) => boolean, props: Parameters<typeof show>[1] = {}, wide: (look: string) => boolean = () => false,
    above: (look: string, size: number) => number = () => 0, letters: (look: string, size: number) => number = () => 16) => {
    const sizes: Record<string, (el: HTMLElement) => number> = { clientWidth: () => width, clientHeight: () => height, scrollWidth: () => 0,
      scrollHeight: (el) => (fits(el.dataset.fit!, Number(el.style.getPropertyValue("--size"))) ? 0 : height + 100) };
    const words = (el: HTMLElement, name: string) => (name === "scrollWidth" && el.classList.contains("agent-counts") && wide(el.parentElement!.dataset.fit!) ? 50 : 0);
    const own = Object.keys(sizes).map((name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const);
    const real = window.getComputedStyle.bind(window), computed = vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      const style = real(el, pseudo), card = el as HTMLElement;
      if (!card.classList.contains("agent-overview")) return style;
      const fontSize = `${letters(card.dataset.fit!, Number(card.style.getPropertyValue("--size")))}px`;
      return new Proxy(style, { get: (target, name) => { const value = name === "fontSize" ? fontSize : Reflect.get(target, name, target); return typeof value === "function" ? value.bind(target) : value; } });
    });
    const place = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const card = this.closest<HTMLElement>(".agent-overview");
      // (The card lies somewhere on the page; what its level leaves out has no box at all.)
      if (!card || (this.classList.contains("agent-windows") && gone(card.dataset.fit!).includes(".agent-windows"))) return new DOMRect(0, 0, 0, 0);
      const out = this.classList.contains("agent-windows") ? above(card.dataset.fit!, Number(card.style.getPropertyValue("--size"))) : 0;
      return new DOMRect(0, 60 - out, width, height + 2 * out);
    });
    for (const [name, of] of Object.entries(sizes)) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return this.classList.contains("agent-overview") ? of(this) : words(this, name); } });
    try {
      await show(agent(), props);
      return [box().dataset.fit, box().style.getPropertyValue("--size")];
    } finally {
      cleanup();
      place.mockRestore();
      computed.mockRestore();
      for (const [name, d] of own) if (d) Object.defineProperty(HTMLElement.prototype, name, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
    }
  };

  it("each leaves out what the one before did, never the agent, its connection or its sessions", () => {
    let before: string[] = [];
    for (const level of overviewLevels) {
      const now = gone(level);
      expect([level, before.filter((part) => !now.includes(part))]).toEqual([level, []]);
      expect([level, now.filter((part) => /agent-(top|line|say|counts)/.test(part))]).toEqual([level, []]);
      before = now;
    }
    expect(gone("full")).toEqual([]);
    expect(gone("counts line").join()).toContain(".agent-windows");
    // Large numbers for the sessions go before the limits do.
    expect(gone("bars line")).toEqual(gone("bars"));
    expect(rules.some((r) => r.selector === '.agent-overview[data-fit~="line"] .agent-counts strong' && r.declarations.some((d) => d.prop === "font-size" && d.value === "inherit"))).toBe(true);
  });

  it("shows the most that fits with the smallest letters, then as large as that allows", async () => {
    for (const from of overviewLevels) expect(await inBox(200, 160, (look) => overviewLevels.indexOf(look as never) >= overviewLevels.indexOf(from))).toEqual([from, "1"]);
    // Everything fits, but not in large letters: the letters give way, nothing the card shows.
    expect(await inBox(200, 160, (look, size) => size <= (look === "full" ? .6 : 1))).toEqual(["full", "0.6"]);
    expect(await inBox(200, 160, (look, size) => size === 0 && look === "full")).toEqual(["full", "0"]);
  });

  it("arranges the same parts for its shape, and otherwise where they have room", async () => {
    expect(await inBox(520, 100, () => true)).toEqual(["full row", "1"]);
    expect(await inBox(320, 150, () => true)).toEqual(["full beside", "1"]);
    expect(await inBox(300, 180, () => true)).toEqual(["full beside", "1"]);
    expect(await inBox(300, 200, () => true)).toEqual(["full", "1"]);
    expect(await inBox(300, 400, () => true)).toEqual(["full", "1"]);
    // Too narrow for two columns, whatever its height.
    expect(await inBox(200, 90, (look) => !/^full( apart| broken)?$/.test(look))).toEqual(["reset", "1"]);
    // Another arrangement only for letters a quarter larger, any before the short word, the short word before anything goes.
    const seventh = (look: string, size: number) => look !== "full beside" || size <= .7;
    expect(await inBox(320, 150, seventh)).toEqual(["full beside", "0.7"]);
    expect(await inBox(320, 150, seventh, {}, undefined, undefined, (look, size) => (look === "full beside" ? 24 : 20) * size)).toEqual(["full beside", "0.7"]);
    expect(await inBox(320, 150, seventh, {}, undefined, undefined, (_, size) => 24 * size)).toEqual(["full", "1"]);
    expect(await inBox(320, 150, (look) => look !== "full beside", { waiting: true })).toEqual(["full", "1"]);
    expect(await inBox(320, 150, (look) => !look.startsWith("full") || look === "full beside short", { waiting: true })).toEqual(["full beside short", "1"]);
  });

  it("keeps the agent's line and its sentence on one line each, unless there is no room or the letters get much larger", async () => {
    const lines = (look: string) => /( apart| broken)?$/.exec(look)![0], px = (_: string, size: number) => 20 * size;
    const upTo = (most: number, more: string) => (look: string, size: number) => size <= most || lines(look) === more;
    // Four fifths of the size are no reason to break a line, three quarters are: first name and connection apart.
    expect(await inBox(320, 150, upTo(.8, " apart"), {}, undefined, undefined, px)).toEqual(["full beside", "0.8"]);
    expect(await inBox(320, 150, upTo(.75, " apart"), {}, undefined, undefined, px)).toEqual(["full beside apart", "1"]);
    expect(await inBox(320, 150, upTo(.75, " broken"), {}, undefined, undefined, px)).toEqual(["full beside broken", "1"]);
    // No room at all: a second line before the short word, that before anything goes.
    expect(await inBox(320, 150, (look) => lines(look) === " apart", { waiting: true })).toEqual(["full beside apart", "1"]);
    expect(await inBox(320, 150, (look) => lines(look) === " broken", { waiting: true })).toEqual(["full beside broken", "1"]);
    expect(await inBox(320, 150, (look) => look.includes("short"), { waiting: true })).toEqual(["full beside short", "1"]);
    const declared = (selector: string, prop: string) => rules.filter((r) => r.selector.replace(/,\s*/g, ", ") === selector).flatMap((r) => r.declarations).filter((d) => d.prop === prop).map((d) => d.value);
    expect([".agent-top", ".agent-top ~ .agent-no-limits", '.agent-overview[data-fit~="broken"] > *'].map((selector) => declared(selector, "white-space"))).toEqual([["nowrap"], ["nowrap"], ["normal"]]);
    expect([".agent-line", '.agent-overview:is([data-fit~="apart"], [data-fit~="broken"]) .agent-line'].map((selector) => declared(selector, "flex-wrap"))).toEqual([[], ["wrap"]]);
  });

  it("puts both notes of every limit on one line, or of every limit below each other", async () => {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth");
    const notes = async (wide: (name: string) => boolean) => {
      // (Only a limit whose two notes stand beside each other can be too wide.)
      Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get(this: HTMLElement) {
        return this.classList.contains("limit-block") && box().dataset.below === undefined && wide(this.querySelector(".limit-name")!.textContent!) ? 200 : 0; } });
      try { await show(agent()); return [box().dataset.fit, box().dataset.below]; }
      finally { cleanup(); if (own) Object.defineProperty(HTMLElement.prototype, "scrollWidth", own); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth; }
    };
    expect(await notes(() => false)).toEqual(["full", undefined]);
    expect(await notes((name) => name === "Woche")).toEqual(["full", ""]);
    expect(await notes(() => true)).toEqual(["full", ""]);
    const below = rules.filter((r) => r.selector === ".agent-overview[data-below] .limit-block > small").flatMap((r) => r.declarations).map((d) => `${d.prop}: ${d.value}`);
    expect(below).toEqual(expect.arrayContaining(["grid-column: 1 / -1", "white-space: normal"]));
  });

  it.each([["de", "Reicht bis Reset", "Reicht bis Reset (Prognose unsicher)"], ["en", "Lasts until reset", "Lasts until reset (forecast uncertain)"]] as const)("measures again when time alone makes a note longer (%s)", async (language, short, long) => {
    setLanguage(language);
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth");
    // (The longer note has no room beside the reset time. The card changes no size with it, only its words.)
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get(this: HTMLElement) {
      return this.classList.contains("limit-block") && box().dataset.below === undefined && this.textContent!.includes(long) ? 200 : 0; } });
    try {
      const now = () => [texts(".limit-forecast")[0], box().dataset.below, texts(".limits-age").length];
      await show(agent({ limits: windows(20) }), { provider: "claude", name: "Claude Code" });
      expect(now()).toEqual([short, undefined, 0]);
      // The card says when the values are from first, the forecast is uncertain a while later.
      await act(async () => { vi.advanceTimersByTime(25 * 60_000); });
      expect(now()).toEqual([short, undefined, 1]);
      await act(async () => { vi.advanceTimersByTime(6 * 60_000); });
      expect(now()).toEqual([long, "", 1]);
    } finally { if (own) Object.defineProperty(HTMLElement.prototype, "scrollWidth", own); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth; }
  });

  it("gives the limits beside the sessions the width their words need", () => {
    // (A limit without a minimum of its own left both columns at half the card, and a line 3 px longer than that lost its
    // forecast on a card larger than one that showed it.)
    const values = (selector: string, prop: string) => rules.filter((r) => r.selector.replace(/,\s*/g, ", ") === selector).flatMap((r) => r.declarations).filter((d) => d.prop === prop).map((d) => d.value);
    expect(values(".device-agent .limit-block", "min-width")).toEqual(["auto"]);
    expect(values('.agent-overview[data-fit~="beside"]', "grid-template").join()).toContain("minmax(min-content, 1fr)");
    // On a card as wide but higher they need no more width: their smallest letters are the same on both, those of the
    // lowest cards (design/cardText.css).
    const least = values('.device-agent:not([data-fit]) > .agent-overview:is([data-fit~="beside"], [data-fit~="row"])', "--least");
    const lowest = Math.min(...[...readFileSync(join(__dirname, "../design/cardText.css"), "utf8").matchAll(/--card-text:min\(var\(--text-user,1\),([\d.]+)\)/g)].map((m) => Number(m[1])));
    expect([lowest, least]).toEqual([1.08, [`calc(12px * clamp(1, var(--card-text), ${lowest}))`]]);
  });

  it("gives the one line that says why there are no limits no column of its own", async () => {
    const none = { state: agent({ status: "Nicht verbunden", limits: null }) };
    expect(await inBox(320, 150, () => true, none)).toEqual(["full", "1"]);
    expect(await inBox(320, 150, (look) => look.includes("beside"), none)).toEqual(["counts line broken", "0"]);
    expect(await inBox(520, 100, () => true, none)).toEqual(["full row", "1"]);
  });

  it("never lets the sessions' words run into the limits beside them", async () => {
    expect(await inBox(320, 150, () => true, { waiting: true }, (look) => look === "full beside")).toEqual(["full", "1"]);
    expect(await inBox(320, 150, (look) => look.includes("beside"), { waiting: true }, (look) => !look.endsWith("short"))).toEqual(["full beside short", "1"]);
  });

  it("never lets the limits in the middle of the card reach out at its top", async () => {
    // (What reaches out below is overflow the box measures itself.)
    expect(await inBox(320, 150, () => true, {}, undefined, (look, size) => (look === "full beside" && size > .8 ? 2 : 0))).toEqual(["full beside", "0.8"]);
    expect(await inBox(320, 150, () => true, {}, undefined, (look) => (look === "full beside" ? 2 : 0))).toEqual(["full", "1"]);
  });

  it("keeps its margin free, and its own box the same at every size", async () => {
    // A box that changed with the letters would have another shape after each fitting, and the card would never settle.
    const own = [...rules, ...cssRules(readFileSync(join(__dirname, "approvals.css"), "utf8"))];
    const values = (selector: string, props: string[]) => own.filter((r) => r.selector === selector).flatMap((r) => r.declarations).filter((d) => props.includes(d.prop)).map((d) => d.value);
    for (const selector of [".agent-overview", ".device-approvals"]) {
      expect([selector, values(selector, ["height", "margin"]).length]).toEqual([selector, 2]);
      expect([selector, values(selector, ["height", "margin"]).filter((value) => /--(size|rim|flank)/.test(value))]).toEqual([selector, []]);
      expect([selector, values(selector, ["padding"]).join()]).toEqual([selector, expect.stringMatching(/--rim.*--flank/)]);
    }
    const reach = own.flatMap((r) => r.declarations).filter((d) => ["--reach", "--aside", "--edge"].includes(d.prop));
    expect(reach.length).toBeGreaterThan(2);
    expect(reach.filter((d) => d.value.includes("--size"))).toEqual([]);
    // What stands in that margin does not fit (the parts here are as high as the card).
    const style = document.createElement("style");
    style.textContent = ".agent-overview { padding: 10px 0; }";
    document.head.append(style);
    try { expect(await inBox(320, 150, () => true)).toEqual(["counts line broken", "0"]); } finally { style.remove(); }
    expect(await inBox(320, 150, () => true)).toEqual(["full beside", "1"]);
  });

  it("keeps its frame on the fixed page Development, whose cards have a narrower margin of their own", () => {
    // (Its content reaches into the frame: with that page's margin an open request ran out of the card's top.)
    const weight = (selector: string) => (selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!not|is|has)[\w-]+/g) ?? []).length;
    const padded = (r: { declarations: { prop: string }[] }) => r.declarations.some((d) => d.prop.startsWith("padding"));
    const frames = rules.filter((r) => /\.widget-body:has\( ?> \.device-agent\)$/.test(r.selector) && !r.selector.includes(".grid-stack") && padded(r));
    const frame = Math.max(...frames.map((r) => weight(r.selector)));
    const page = ["../design/mobile.css", "remote.css", "../styles/views.css"].flatMap((file) => cssRules(readFileSync(join(__dirname, file), "utf8")))
      .filter((r) => r.selector.endsWith(".mode-card-body") && !r.selector.includes("data-widget-kind") && padded(r));
    expect(page.filter((r) => r.selector.includes(".device-view ")).length).toBeGreaterThan(1);
    for (const { selector } of page) expect(frame, selector).toBeGreaterThan(weight(selector));
    // With a request open, the button for the agent's details stands on the agent's line there, too.
    const placed = cssRules(readFileSync(join(__dirname, "../widgets/infoDirect.css"), "utf8")).filter((r) => r.declarations.some((d) => d.prop === "position" && d.value === "relative"));
    expect(placed.flatMap((r) => selectorList(r.selector))).toContain(".device-view-card .device-approvals-head");
  });

  it("names its sizes like nothing the whole page defines (a colour in their place would be no size at all)", () => {
    const names = (file: string) => [...readFileSync(join(__dirname, file), "utf8").matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
    const page = new Set(names("../styles/base.css"));
    expect(page.size).toBeGreaterThan(20);
    expect([...names("agentOverview.css"), ...names("approvals.css")].filter((name) => page.has(name))).toEqual([]);
  });

  it("says nothing smaller than 12 px in the person's text size", () => {
    const values = (prop: string) => rules.flatMap((r) => r.declarations).filter((d) => d.prop === prop).map((d) => d.value);
    expect(values("--least")).toEqual([1.2, 1.2, 1.08].map((most) => `calc(12px * clamp(1, var(--card-text), ${most}))`));
    expect(values("--reading").length).toBeGreaterThan(0);
    for (const value of values("--reading")) expect(value).toMatch(/^max\(var\(--least\),/);
    for (const value of [...values("--title"), ...values("--note")]) expect(value).toMatch(/^max\(1[23]px,/);
    for (const value of [...values("--number"), ...values("--value")]) expect(value).toMatch(/^max\(calc\(1\.\d+ \* var\(--least\)\),/);
  });
});
