// The approval card on a phone or tablet (DeviceApprovals.tsx) at every size and text size (review F2: on an iPhone
// upright the command shrank to a sliver and "Ablehnen"/"Erlauben" were cut in half). Its buttons and the pager never
// shrink below a finger; the request's text takes the room they leave: first as much of it as fits with the smallest
// letters (approvalLevels), then as large as that allows. A narrow row of buttons shows symbols (actionLevels), and what a
// level leaves out counts as not shown, so "Erlauben" waits for the whole text. On a tall card the agent's sessions and
// limits stand below it. happy-dom lays nothing out: the stylesheet's rules are read, and the sizes the levels measure are
// given here. The real layout at iPhone, Android and iPad sizes: e2e/webkit-phone.spec.ts. Invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
import { allByRole, cleanup, nameOf, render, settle } from "../test/dom";
import { setTransport } from "../transport";
import type { Snapshot, Widget } from "../types";
import { WidgetFrame } from "../widgetContext";
import { actionLevels, approvalLevels, DeviceApprovals } from "./DeviceApprovals";
import type { DeviceRequest } from "./deviceInbox";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteLinkContext } from "./useLink";

const css = readFileSync(join(__dirname, "approvals.css"), "utf8");
// (cssRules spaces "~" as a combinator; inside an attribute selector it is part of "~=".)
const rules = cssRules(css).map((r) => ({ ...r, selector: r.selector.replace(/ ~ =/g, "~=") }));
/** A rule's selectors, split at its top-level commas (not those inside :is()). */
function selectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) { out.push(list.slice(start, i).trim()); start = i + 1; }
  }
  return [...out, list.slice(start).trim()];
}
/** Whether every data-fit condition of `selector` holds for `level` ("=": the level, "~=": one of its words). */
const atLevel = (selector: string, level: string) =>
  [...selector.matchAll(/\[data-fit(~?)="([^"]+)"\]/g)].every(([, word, value]) => (word ? level.split(" ").includes(value) : level === value));
const declared = (selector: string, prop: string) => rules.filter((r) => selectors(r.selector).includes(selector)).flatMap((r) => r.declarations).filter((d) => d.prop === prop).at(-1)?.value;

/** What the card shows at each of its levels, read from the stylesheet: the command's lines (--code, source order: the
 * base first, the levels after it) and the parts a level hides. */
function cardAt(level: string) {
  let code = NaN;
  const hidden = new Set<string>();
  for (const rule of rules) for (const selector of selectors(rule.selector)) {
    if (!selector.startsWith(".device-approvals") || selector.startsWith(".device-approvals-") || !atLevel(selector, level)) continue;
    const own = !/\s/.test(selector);
    for (const d of rule.declarations) {
      if (own && d.prop === "--code") code = Number(d.value);
      if (d.prop === "display" && d.value === "none") {
        const target = selector.split(/\s+/).at(-1)!;
        for (const part of target.replace(/^:is\(|\)$/g, "").split(",")) hidden.add(part);
      }
    }
  }
  return { code, hidden };
}

describe("the card's levels in its stylesheet", () => {
  it("everyLevelKeepsTheHeadlineAndALineOfTheCommandAndShowsNoMoreThanTheOneBefore", () => {
    let before = { code: Infinity, hidden: new Set<string>() };
    for (const level of approvalLevels) {
      const now = cardAt(level);
      expect([level, now.code >= 1]).toEqual([level, true]);
      expect([level, now.code <= before.code]).toEqual([level, true]);
      expect([level, [...before.hidden].filter((part) => !now.hidden.has(part))]).toEqual([level, []]);
      before = now;
    }
    expect(cardAt("full")).toEqual({ code: 3, hidden: new Set() });
    expect(cardAt("flat lean line")).toEqual({ code: 1, hidden: new Set([".device-approval-why", ".device-approval-files", ".device-approval-where", ".device-approvals-head"]) });
  });

  it("noLevelHidesAButtonTheHeadlineTheCommandAWarningOrANote", () => {
    // Only the reason, the files, the folder, the agent's line and what stands below the request ever go; of a button only
    // its label (it stays the button's aria-label) or its symbol, never the button itself.
    const gone = rules.filter((r) => r.declarations.some((d) => d.prop === "display" && d.value === "none")).flatMap((r) => selectors(r.selector));
    for (const selector of gone) {
      const target = selector.split(/\s+/).at(-1)!;
      if (selector.startsWith(".device-approval-actions"))
        expect([selector, /^(span|svg)$/.test(target) && /> (button(:not\([^)]*\))?|\.device-approval-open) > (span|svg)$/.test(selector)]).toEqual([selector, true]);
      else expect([selector, target.replace(/^:is\(|\)$/g, "").split(",").every((part) => /^\.(device-approval(-why|-files|-where|s-head)|agent-overview)$/.test(part))]).toEqual([selector, true]);
    }
  });

  it("noWordOfANoteBreaksInTwo", () => {
    // (A path or an address may: the command, the reason, the folder and the files.)
    const anywhere = rules.filter((r) => r.declarations.some((d) => d.prop === "overflow-wrap" && d.value === "anywhere")).flatMap((r) => selectors(r.selector));
    expect(anywhere.map((selector) => selector.replace(/,\s*/g, ", "))).toEqual([".device-approval :where(code, p, .device-approval-where, .device-approval-files)", ".device-approval-sheet pre", ".device-approval-sheet small"]);
    expect(declared(".device-approval-note", "text-wrap")).toBe("balance");
  });

  it("theTextTakesTheRoomTheButtonsLeaveClippedNeverScrolled", () => {
    expect(declared(".device-approval-text", "overflow")).toBe("hidden");
    expect(declared(".device-approval-text", "min-height")).toBe("0");
    expect(declared(".device-approval-text", "flex")).toBe("1");
    // Its parts keep their size: what does not fit is overflow the level measures, never a line squeezed to a sliver.
    expect(declared(".device-approval-text > *", "flex-shrink")).toBe("0");
    // Only the whole text's sheet scrolls; the card never does.
    const scrolling = rules.filter((r) => r.declarations.some((d) => /^overflow(-[xy])?$/.test(d.prop) && /auto|scroll/.test(d.value))).map((r) => r.selector);
    expect(scrolling).toEqual([".device-approval-sheet-text"]);
    // Touch targets of 44 px at every level, the symbol of "Ganzen Text zeigen" included.
    expect(declared(".device-approval-actions button", "min-height")).toBe("44px");
    expect(declared(".device-approval-actions button", "white-space")).toBe("nowrap");
    expect(declared('.device-approval-actions[data-fit~="icon"] > .device-approval-open', "width")).toBe("44px");
    expect(declared(".device-approvals-pager button", "min-height")).toBe("44px");
    expect(declared(".device-approvals-pager button", "min-width")).toBe("44px");
  });
});

// ---- The card measuring itself (happy-dom: the stylesheet is in the document, the sizes come from here) ----
function fakeLink(rights: Partial<LinkState> = {}): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["agents"], secure: false, tier: "control",
    name: "Demo-Pixel", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, identify: null, agentApprovals: true, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const agents: Widget = { id: "w-agents", kind: "agents", x: 0, y: 0, w: 4, h: 3, config: { agent: "codex" } };
const request = (over: Partial<DeviceRequest> = {}): DeviceRequest => ({
  id: "hR0000000000000001", agent: "Codex", project: "demo-app", kind: "command", tool: null, detail: "npm test", reason: "Prüft die Tests der Demo.",
  where: "C:\\Projects\\demo-app", files: [], moreFiles: 0, complete: true, external: false, confirm: false, choices: ["accept", "decline"], at: "2026-12-16T09:30:00.0000000+00:00", ...over });
const root = () => document.querySelector<HTMLElement>(".device-approvals")!;
const row = () => document.querySelector<HTMLElement>(".device-approval-actions")!;
const letters = () => root().style.getPropertyValue("--size");
const names = () => allByRole("button").map(nameOf);
const button = (name: string) => allByRole("button").find((b) => nameOf(b) === name);
/** A level's place in its list; "none" (or no level) after the last one. (The part below the request, the agent's name in
 * the headline and the answers beside it make no room here.) */
const at = (levels: readonly string[], level: string | undefined) => { const i = levels.indexOf(level?.replace(/ (rich|named|beside)\b/g, "") as never); return i < 0 ? levels.length : i; };

/** The card's text fits from `textFrom` on (a level of approvalLevels, "none": never), its row of buttons from `rowFrom`
 * on (actionLevels). */
let textFrom = "full", rowFrom = "label";
const size = (prop: "scrollHeight" | "scrollWidth" | "clientHeight" | "clientWidth", fn: (el: HTMLElement) => number) => {
  const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
  Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return fn(this); } });
  return () => { if (own) Object.defineProperty(HTMLElement.prototype, prop, own); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[prop]; };
};

describe("the card fitting its box", () => {
  let restore: (() => void)[] = [];
  let open: DeviceRequest[] = [];
  const card = async () => {
    await render(<RemoteLinkContext.Provider value={fakeLink()}><WidgetFrame widget={agents}><DeviceApprovals widget={agents} /></WidgetFrame></RemoteLinkContext.Provider>);
    await settle();
  };
  const armed = async () => { await act(async () => { vi.advanceTimersByTime(1100); }); };
  const tap = async (name: string) => {
    const target = button(name)!;
    await act(async () => {
      target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    });
    await settle();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    restore = [() => style.remove(),
      // happy-dom gives every box 0 px: a text that does not fit at the level reports more than its box.
      size("scrollHeight", (el) => (el.classList.contains("device-approval-text") && at(approvalLevels, el.closest<HTMLElement>(".device-approvals")?.dataset.fit) < at(approvalLevels, textFrom) ? 120 : 0)),
      size("scrollWidth", (el) => (el.classList.contains("device-approval-actions") && at(actionLevels, el.dataset.fit) < at(actionLevels, rowFrom) ? 400 : 0))];
    textFrom = "full"; rowFrom = "label";
    open = [request()];
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { status: "Wartet auf dich", sessions: [], sessionCount: 1, activeCount: 1, waitingCount: 1 } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
      if (method === "agents.requests") return open;
      if (method === "agents.decide") { open = open.filter((r) => r.id !== (args as { request: string }).request); return true; }
      return undefined;
    });
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
  });
  afterEach(() => { cleanup(); restore.forEach((fn) => fn()); vi.useRealTimers(); });

  it("tries the next level even for a single rounded pixel of text overflow", async () => {
    const resetSize = size("scrollHeight", (el) => el.classList.contains("device-approval-text") &&
      el.closest<HTMLElement>(".device-approvals")?.dataset.fit === "full" ? 1 : 0);
    try {
      await card();
      expect(root().dataset.fit).toBe("flat named");
    } finally { resetSize(); }
  });

  it("theLettersGetSmallerBeforeAnythingOfTheRequestGoes", async () => {
    // (Never below 12 px: agentOverview.css --reading, approvals.css --least.)
    let most = .8;
    const resetSize = size("scrollHeight", (el) => (el.classList.contains("device-approval-text") && root().dataset.fit === "full" && Number(letters()) > most ? 120 : 0));
    try {
      await card();
      expect([root().dataset.fit, letters()]).toEqual(["full", "0.8"]);
      await armed();
      expect(names()).toContain("Erlauben");
      expect(button("Ganzen Text zeigen")).toBeUndefined();
      cleanup();
      most = 0;
      await card();
      expect([root().dataset.fit, letters()]).toEqual(["full", "0"]);
      // Not even with the smallest letters: the next level, and its letters are as large as its room allows again.
      cleanup();
      most = -1;
      await card();
      expect([root().dataset.fit, letters()]).toEqual(["flat named", "1"]);
    } finally { resetSize(); }
  });

  it("theAnswersKeepTheirWordsHoweverLargeTheLettersCouldBe", async () => {
    // With the smallest letters the words fit without their symbols; with large ones only the symbols would.
    const wide = (el: HTMLElement) => (Number(letters()) > .75 ? !el.dataset.fit!.endsWith("bare") : at(actionLevels, el.dataset.fit) < actionLevels.indexOf("brief text"));
    const resetSize = size("scrollWidth", (el) => (el.classList.contains("device-approval-actions") && wide(el) ? 400 : 0));
    try {
      await card();
      expect([root().dataset.fit, letters(), row().dataset.fit]).toEqual(["full", "0.75", "brief text"]);
    } finally { resetSize(); }
    // Not even the smallest letters have room for them: the symbols, and letters as large as the text's room allows.
    cleanup();
    rowFrom = "icon bare";
    await card();
    expect([letters(), row().dataset.fit]).toEqual(["1", "icon bare"]);
  });

  it("noLetterIsSoLargeThatAPartOfTheCommandRunsOutAtTheSide", async () => {
    const resetSize = size("scrollWidth", (el) => (el.tagName === "CODE" && Number(letters()) > .6 ? 300 : 0));
    try { await card(); expect([root().dataset.fit, letters()]).toEqual(["full", "0.6"]); } finally { resetSize(); }
  });

  it("anOptionOfACommandNeverBreaksBehindItsDashes", async () => {
    const detail = "npm run build --prefix src/ui -- --out C:\\Projects\\demo-app\\artifacts\\report.txt  && npm test\n--reporter dot";
    open = [request({ detail })];
    await card();
    const code = document.querySelector<HTMLElement>(".device-approval code")!;
    // The text is the command's, character by character; its short parts with a sign in them stay whole, a long path breaks.
    expect([code.textContent, code.title]).toEqual([detail, detail]);
    expect([...code.querySelectorAll(".device-approval-part")].map((part) => part.textContent)).toEqual(["--prefix", "src/ui", "--", "--out", "&&", "--reporter"]);
    expect(declared(".device-approval-part", "white-space")).toBe("pre");
    // The sheet shows it as before.
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog] pre")!.innerHTML).toBe(detail.replaceAll("&", "&amp;"));
  });

  it("aFilesNameStaysWholeWithHowManyMoreThereAre", async () => {
    const files = ["src/app/start-screen.ts", "docs/CHANGELOG.md", "README.md", "src/remote/a-folder-of-its-own/index.ts"];
    const parts = (el: Element) => [...el.querySelectorAll(".device-approval-part")].map((part) => part.textContent);
    for (const [selector, detail] of [["code", null], [".device-approval-files", "C:\\Projects\\demo-app"]] as const) {
      open = [request({ kind: "files", detail, files, moreFiles: 3 })];
      await card();
      const list = document.querySelector<HTMLElement>(`.device-approval ${selector}`)!;
      expect([list.textContent, list.title]).toEqual(Array(2).fill("src/app/start-screen.ts, docs/CHANGELOG.md, README.md\u00a0+4"));
      expect(parts(list)).toEqual(["src/app/start-screen.ts,", "docs/CHANGELOG.md,", "README.md\u00a0+4"]);
      cleanup();
    }
    // A long path still breaks where the line ends; what stands behind it stays with it.
    open = [request({ kind: "files", detail: null, files: [files[3]], moreFiles: 2 })];
    await card();
    expect(document.querySelector(".device-approval code")!.innerHTML).toBe("src/remote/a-folder-of-its-own/index.ts&nbsp;+2");
  });

  it("oneLineOfAnyTextIsClearlyLowerThanTwo", () => {
    // DeviceApprovals.tsx tells them apart by their height alone, at 1.85 times the card's letters (--reading).
    const numbers = (selector: string, prop: string, from = rules) => from.filter((r) => selectors(r.selector).includes(selector)).flatMap((r) => r.declarations).filter((d) => d.prop === prop).map((d) => Number(/\.?\d[\d.]*(?! ?px)/.exec(d.value.replace(/\d+px/g, ""))![0]));
    const [headline] = numbers(".device-approvals", "--headline"), lead = numbers(".device-approvals", "--lead"), line = numbers(".device-approval-text", "line-height");
    const [note] = numbers(".device-agent", "--note", cssRules(readFileSync(join(__dirname, "agentOverview.css"), "utf8")));
    expect([headline, lead, line, note]).toEqual([1.2, [1.2, 1.1], [1.3, 1.2], .9]);
    expect(Math.max(headline * Math.max(...lead), ...line)).toBeLessThan(1.7);
    expect(2 * Math.min(headline * Math.min(...lead), note * Math.min(...line))).toBeGreaterThan(2);
  });

  it("theFolderStaysWholeWhereItHasRoomOnOneLine", async () => {
    await card();
    const where = document.querySelector<HTMLElement>(".device-approval-where")!;
    expect([where.textContent, where.querySelector(".device-approval-part")!.textContent]).toEqual(["in C:\\Projects\\demo-app", "C:\\Projects\\demo-app"]);
  });

  it("aTextWithRoomOnOneLineTakesTwoOnlyForMuchLargerLetters", async () => {
    // The reason stands on one line up to `one` of the largest letters, on two above that; the card has room for both.
    let one = .8;
    const two = (el: HTMLElement) => (el.classList.contains("device-approval-why") && Number(letters()) > one ? 40 : 0);
    const undo = [size("scrollHeight", two), size("clientHeight", two)];
    const real = window.getComputedStyle.bind(window), computed = vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      const style = real(el, pseudo);
      if (el !== root()) return style;
      return new Proxy(style, { get: (target, name) => { const value = name === "fontSize" ? `${20 * Number(letters())}px` : Reflect.get(target, name, target); return typeof value === "function" ? value.bind(target) : value; } });
    });
    try {
      await card();
      expect([root().dataset.fit, letters()]).toEqual(["full", "0.8"]);
      cleanup();
      one = .75;
      await card();
      expect([root().dataset.fit, letters()]).toEqual(["full", "1"]);
      // Two lines with the smallest letters already: they are as large as the card has room for.
      cleanup();
      one = -1;
      await card();
      expect([root().dataset.fit, letters()]).toEqual(["full", "1"]);
    } finally { computed.mockRestore(); undo.reverse().forEach((fn) => fn()); }
  });

  it("theAgentsLineGetsSmallerBeforeItEndsTheProjectsNameEarly", async () => {
    const head = () => document.querySelector<HTMLElement>(".device-approvals-head")!;
    await card();
    expect(head().dataset.tight).toBeUndefined();
    cleanup();
    const wide = size("scrollWidth", (el) => (el.parentElement?.classList.contains("device-approvals-head") && el.textContent === "demo-app" ? 90 : 0));
    try { await card(); expect(head().dataset.tight).toBe(""); } finally { wide(); }
    expect(declared(".device-approvals-head[data-tight]", "--title")).toBe("13px");
    expect(declared(".device-approvals-head[data-tight]", "--note")).toBe("12px");
  });

  it("aQuestionIsWordsACommandIsCode", async () => {
    await card();
    expect(document.querySelector<HTMLElement>(".device-approval code")!.dataset.words).toBeUndefined();
    cleanup();
    open = [request({ kind: "question", detail: "Soll ich auch die alten Einträge übersetzen?", choices: [] })];
    await card();
    expect(document.querySelector<HTMLElement>(".device-approval code")!.dataset.words).toBe("true");
    expect(declared(".device-approval code[data-words]", "font-family")).toBe("inherit");
  });

  it("aCommandShortenedBelowTheAgentsLineTakesThatLinesRoom", async () => {
    // It fits with three lines of the command, but the level without the agent's line shows all of it.
    const resetSize = size("scrollHeight", (el) => (el.tagName === "CODE" && root().dataset.fit?.startsWith("full") ? 40 : 0));
    try {
      await card();
      expect(root().dataset.fit).toBe("flat named");
      await armed();
      expect(names()).toContain("Erlauben");
    } finally { resetSize(); }
  });

  it("onATallCardTheLimitsStandBelowTheRequestAndGoBeforeAnyOfIt", async () => {
    const below = () => document.querySelector<HTMLElement>(".device-approvals > .agent-overview")!;
    const resetSize = size("clientHeight", (el) => (el.classList.contains("device-approvals") ? 500 : 0));
    try {
      await card();
      expect([root().dataset.fit, below().dataset.fit]).toEqual(["full rich", "full"]);
      expect(below().querySelector(".agent-top")).toBeNull();
      expect(below().querySelector(".agent-windows")).not.toBeNull();
      // The card names the agent once, in its first line.
      expect(root().textContent!.match(/Codex/g)).toHaveLength(1);
      cleanup();
      textFrom = "flat";
      await card();
      expect(root().dataset.fit).toBe("flat named");
      expect(getComputedStyle(below()).display).toBe("none");
    } finally { resetSize(); }
    // A text there that gets longer by itself (a forecast grown old) changes no size: the card measures again all the same.
    cleanup();
    textFrom = "full";
    const longer = () => below().textContent!.includes("ganz lange her");
    const undo = [size("clientHeight", (el) => (el.classList.contains("device-approvals") ? 500 : 0)),
      size("scrollHeight", (el) => (el.classList.contains("device-approvals") && root().dataset.fit?.includes("rich") && longer() ? 900 : 0))];
    try {
      await card();
      expect(root().dataset.fit).toBe("full rich");
      await act(async () => { below().querySelector(".agent-windows")!.firstChild!.nodeValue = "ganz lange her"; });
      expect(root().dataset.fit).toBe("full");
    } finally { undo.reverse().forEach((fn) => fn()); }
    // A flat card does not even draw them.
    for (const [height, drawn] of [[149, false], [150, true]] as const) {
      cleanup();
      textFrom = "full";
      const flat = size("clientHeight", (el) => (el.classList.contains("device-approvals") ? height : 0));
      try { await card(); expect([height, below() !== null]).toEqual([height, drawn]); } finally { flat(); }
    }
  });

  describe("on a wide card", () => {
    /** The look of a card `width` × `height` px in which the request's text fits where `fits` says; `long`: whether the
     * agent's name leaves the headline no room beside it; `over`: whether its answers are higher than the card; `bare`:
     * whether they have room for their symbols only. */
    const inCard = async (width: number, height: number, fits: (look: string) => boolean = () => true, long = false, over: (look: string) => boolean = () => false,
      bare: (look: string) => boolean = () => false) => {
      const look = () => root()?.dataset.fit ?? "", is = (el: HTMLElement, name: string) => el.classList.contains(name);
      const undo = [size("clientWidth", (el) => (is(el, "device-approvals") ? width : 0)), size("clientHeight", (el) => (is(el, "device-approvals") ? height : 0)),
        size("scrollHeight", (el) => ((is(el, "device-approval-text") && !fits(look())) || (is(el, "device-approval") && over(look())) ? 120 : 0)),
        size("scrollWidth", (el) => ((is(el, "device-approval-action") && long && look().endsWith("named")) || (is(el, "device-approval-actions") && bare(look()) && el.dataset.fit !== "icon bare") ? 300 : 0))];
      try { await card(); return look(); } finally { cleanup(); undo.reverse().forEach((fn) => fn()); }
    };

    it("theSessionsAndLimitsNeverCostTheAnswersTheirWords", async () => {
      // They have room only with the answers beside the request, and in the letters the card keeps with them the answers
      // then only for their symbols.
      const only = (look: string) => !look.includes("rich") || look.includes("beside");
      expect(await inCard(400, 220, only)).toBe("full rich beside");
      expect(await inCard(400, 220, only, false, undefined, (look) => look === "full rich beside")).toBe("full");
      // Where the words have no room in any look, nothing is given up for them.
      expect(await inCard(400, 220, only, false, undefined, () => true)).toBe("full rich beside");
    });

    it("theAnswersStandBesideTheRequestWhereItsShapeAsksForItOrMoreOfItShowsThere", async () => {
      expect(await inCard(400, 90)).toBe("full beside");
      expect(await inCard(600, 180)).toBe("full rich beside");
      expect(await inCard(400, 180)).toBe("full rich");
      // As on the flatter card, which shows all of it there: a higher one never shows less.
      expect(await inCard(400, 180, (look) => look.includes("beside"))).toBe("full rich beside");
      expect(await inCard(400, 90, (look) => !look.includes("beside"))).toBe("full");
      // Too narrow for two columns, whatever fits there.
      expect(await inCard(300, 90, (look) => look.includes("beside"))).toBe("flat lean line named");
    });

    it("aNoteStandsBelowItsButtonThereAndNeverRunsOutOfTheCard", async () => {
      const files = request({ kind: "files", detail: null, files: ["docs/CHANGELOG.md"], choices: ["decline"] });
      open = [files];
      expect(await inCard(600, 140)).toBe("full beside");
      const beside = '.device-approvals[data-fit~="beside"] .device-approval-actions[data-note]', narrow = ".device-approval-actions[data-note]:has( > button)";
      for (const note of [beside, narrow]) expect([note, declared(note, "flex-direction"), declared(`${note} > *`, "flex")]).toEqual([note, "column", "none"]);
      // It may be higher than its button there, but not than the card.
      expect(await inCard(600, 140, undefined, false, (look) => look.includes("beside"))).toBe("full");
    });

    it("withoutAButtonThereIsNothingToStandBesideTheRequest", async () => {
      open = [request({ kind: "question", detail: null, reason: null, where: null, choices: [] })];
      expect(await inCard(600, 140)).toBe("full");
      expect(await inCard(600, 140, (look) => look.includes("beside"))).toBe("flat lean line named");
      open = [request({ kind: "question", detail: null, reason: null, where: null, choices: ["decline"] })];
      expect(await inCard(600, 140)).toBe("full beside");
    });

    it("theAgentsNameStandsInTheHeadlineWhereItTakesNoLineOfIt", async () => {
      const flat = (look: string) => look.startsWith("flat");
      expect(await inCard(300, 90, flat)).toBe("flat named");
      expect(await inCard(300, 90, flat, true)).toBe("flat");
      // Beside the request it stands above the answers, however long the headline is.
      expect(await inCard(400, 90, flat, true)).toBe("flat named beside");
      expect(declared('.device-approvals[data-fit~="named"][data-fit~="beside"] .device-approval-action::after', "position")).toBe("absolute");
      // Several requests: the pager stands there.
      open = [request(), request({ id: "hR0000000000000002" })];
      expect(await inCard(300, 90, flat)).toBe("flat");
      expect(await inCard(400, 90, flat)).toBe("flat beside");
    });
  });

  it("aCardWithRoomShowsEverythingAndAllowsAtOnce", async () => {
    // As before the levels: a request the card shows whole can be allowed without the sheet.
    await card();
    expect(root().dataset.fit).toBe("full");
    expect(row().dataset.fit).toBe("label");
    await armed();
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen", "Erlauben"]));
    expect(button("Ganzen Text zeigen")).toBeUndefined();
  });

  it("aSmallCardStepsDownToTheFirstLevelThatFitsAndAllowsOnlyAfterTheWholeText", async () => {
    // The reason and the files go ("lean"); the reason is then not on the card, so the whole text comes first.
    textFrom = "flat lean";
    await card();
    expect(root().dataset.fit).toBe("flat lean named");
    const why = document.querySelector<HTMLElement>(".device-approval-why")!;
    expect(getComputedStyle(why).display).toBe("none");
    await armed();
    expect(button("Erlauben")).toBeUndefined();
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Prüft die Tests der Demo.");
    await tap("Schließen");
    await armed();
    expect(button("Erlauben")).toBeDefined();
    // Nothing fits at all: the last level stays (the command keeps its line).
    cleanup();
    textFrom = "none";
    await card();
    expect(root().dataset.fit).toBe("flat lean line named");
    expect(getComputedStyle(document.querySelector<HTMLElement>(".device-approvals-head")!).display).toBe("none");
    expect(getComputedStyle(document.querySelector<HTMLElement>(".device-approval code")!).display).not.toBe("none");
  });

  it("aNarrowRowShowsSymbolsAndKeepsEveryButtonsName", async () => {
    /** Whether the request itself opens its whole text: its symbol then stands in the headline's place. */
    const opens = () => [document.querySelector(".device-approval")!.hasAttribute("data-opens"), getComputedStyle(document.querySelector(".device-approval-action > svg")!).visibility === "hidden"];
    open = [request({ detail: "npm test\nnpm run build" })];
    await card();
    expect([row().dataset.fit, ...opens()]).toEqual(["label", false, false]);
    cleanup();
    rowFrom = "icon text";
    await card();
    // The labels without their symbols, "Ganzen Text zeigen" as its symbol; every name stays.
    expect([row().dataset.fit, ...opens()]).toEqual(["icon text", true, true]);
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen", "Ganzen Text zeigen"]));
    expect(getComputedStyle(document.querySelector<HTMLElement>(".device-approval-open > span")!).display).toBe("none");
    // Narrower still: every button as its symbol, the label its name; after the whole text "Erlauben" joins them.
    cleanup();
    rowFrom = "none";
    await card();
    expect([row().dataset.fit, ...opens()]).toEqual(["icon bare", false, false]);
    await tap("Ganzen Text zeigen");
    await tap("Schließen");
    await armed();
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen", "Erlauben", "Ganzen Text zeigen"]));
    for (const name of ["Ablehnen", "Erlauben"]) expect(getComputedStyle(button(name)!.querySelector("span")!).display).toBe("none");
  });

  it("besideANoteDeclineKeepsItsWord", async () => {
    // Files are checked at the PC: the note stands in the place of "Erlauben", and the row leaves out symbols only.
    open = [request({ kind: "files", detail: null, files: ["docs/CHANGELOG.md"] })];
    rowFrom = "none";
    await card();
    expect(row().dataset.fit).toBe("brief text");
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen"]));
    expect(getComputedStyle(button("Ablehnen")!.querySelector("span")!).display).not.toBe("none");
    expect(row().textContent).toContain("Prüfen und erlauben am PC.");
    expect(button("Erlauben")).toBeUndefined();
  });

  it("severalRequestsGoRoundWithTwoArrowsOnANarrowCardWithOne", async () => {
    open = [request(), request({ id: "hR0000000000000002", detail: "npm run lint" })];
    const command = () => document.querySelector(".device-approval code")!.textContent, place = () => document.querySelector(".device-approvals-pager > span")!.textContent;
    await card();
    expect([command(), place()]).toEqual(["npm test", "1 von 2"]);
    await tap("Vorherige Anfrage");
    expect([command(), place()]).toEqual(["npm run lint", "2 von 2"]);
    await tap("Nächste Anfrage");
    expect([command(), place()]).toEqual(["npm test", "1 von 2"]);
    cleanup();
    const resetSize = size("clientWidth", (el) => (el.classList.contains("device-approvals") ? 200 : 0));
    try {
      await card();
      expect(button("Vorherige Anfrage")).toBeUndefined();
      for (const next of ["npm run lint", "npm test"]) { await tap("Nächste Anfrage"); expect(command()).toBe(next); }
      // The shorter "1/2" is drawn, "1 von 2" is still what a screen reader reads.
      expect(place()).toBe("1 von 2");
      expect(document.querySelector<HTMLElement>(".device-approvals-pager > span")!.dataset.short).toBe("1/2");
    } finally { resetSize(); }
  });

  it("theAgentsLineComesBackWhenNoRequestIsLeft", async () => {
    textFrom = "none";
    await card();
    expect(root().dataset.fit).toBe("flat lean line named");
    await tap("Ablehnen");
    expect(document.querySelector(".agent-top .agent-line")).not.toBeNull();
    expect(root().dataset.fit).toBeUndefined();
  });
});
