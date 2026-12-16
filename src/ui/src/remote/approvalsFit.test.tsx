// The approval card on a phone or tablet (DeviceApprovals.tsx) at every size and text size (review F2: on an iPhone
// upright the command shrank to a sliver and "Ablehnen"/"Zulassen" were cut in half). Its buttons and the pager never
// shrink; the request's text takes the room they leave and steps down through its levels (approvalLevels) until it fits,
// a narrow row of buttons shows symbols (actionLevels), and what a level leaves out counts as not shown, so "Zulassen"
// waits for the whole text. happy-dom lays nothing out: the stylesheet's rules are read, and the sizes the levels measure
// are given here. The real layout at iPhone, Android and iPad sizes: e2e/webkit-phone.spec.ts. Invented data only.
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
    expect(cardAt("lean flat line")).toEqual({ code: 1, hidden: new Set([".device-approval-why", ".device-approval-files", ".device-approval-where", ".device-approvals-head"]) });
  });

  it("noLevelHidesAButtonTheHeadlineTheCommandAWarningOrANote", () => {
    // Only the reason, the files, the folder and the agent's line ever go; of a button only its label (it stays the
    // button's aria-label) or its symbol, never the button itself.
    const gone = rules.filter((r) => r.declarations.some((d) => d.prop === "display" && d.value === "none")).flatMap((r) => selectors(r.selector));
    for (const selector of gone) {
      const target = selector.split(/\s+/).at(-1)!;
      if (selector.startsWith(".device-approval-actions"))
        expect([selector, /^(span|svg)$/.test(target) && /> (button(:not\([^)]*\))?|\.device-approval-open) > (span|svg)$/.test(selector)]).toEqual([selector, true]);
      else expect([selector, target.replace(/^:is\(|\)$/g, "").split(",").every((part) => /^\.device-approval(-why|-files|-where|s-head)$/.test(part))]).toEqual([selector, true]);
    }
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
const names = () => allByRole("button").map(nameOf);
const button = (name: string) => allByRole("button").find((b) => nameOf(b) === name);
/** A level's place in its list; "none" (or no level) after the last one. */
const at = (levels: readonly string[], level: string | undefined) => { const i = levels.indexOf(level as never); return i < 0 ? levels.length : i; };

/** The card's text fits from `textFrom` on (a level of approvalLevels, "none": never), its row of buttons from `rowFrom`
 * on (actionLevels). */
let textFrom = "full", rowFrom = "label";
const size = (prop: "scrollHeight" | "scrollWidth", fn: (el: HTMLElement) => number) => {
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

  it("aCardWithRoomShowsEverythingAndAllowsAtOnce", async () => {
    // As before the levels: a request the card shows whole can be allowed without the sheet.
    await card();
    expect(root().dataset.fit).toBe("full");
    expect(row().dataset.fit).toBe("label");
    await armed();
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen", "Zulassen"]));
    expect(button("Ganzen Text zeigen")).toBeUndefined();
  });

  it("aSmallCardStepsDownToTheFirstLevelThatFitsAndAllowsOnlyAfterTheWholeText", async () => {
    // The reason and the files go first ("lean"); the reason is then not on the card, so the whole text comes first.
    textFrom = "lean";
    await card();
    expect(root().dataset.fit).toBe("lean");
    const why = document.querySelector<HTMLElement>(".device-approval-why")!;
    expect(getComputedStyle(why).display).toBe("none");
    await armed();
    expect(button("Zulassen")).toBeUndefined();
    await tap("Ganzen Text zeigen");
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Prüft die Tests der Demo.");
    await tap("Schließen");
    await armed();
    expect(button("Zulassen")).toBeDefined();
    // Nothing fits at all: the last level stays (the agent's line goes, the command keeps its line).
    cleanup();
    textFrom = "none";
    await card();
    expect(root().dataset.fit).toBe("lean flat line");
    expect(getComputedStyle(document.querySelector<HTMLElement>(".device-approvals-head")!).display).toBe("none");
    expect(getComputedStyle(document.querySelector<HTMLElement>(".device-approval code")!).display).not.toBe("none");
  });

  it("aNarrowRowShowsSymbolsAndKeepsEveryButtonsName", async () => {
    open = [request({ detail: "npm test\nnpm run build" })];
    rowFrom = "icon text";
    await card();
    // The labels without their symbols, "Ganzen Text zeigen" as its symbol; every name stays.
    expect(row().dataset.fit).toBe("icon text");
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen", "Ganzen Text zeigen"]));
    expect(getComputedStyle(document.querySelector<HTMLElement>(".device-approval-open > span")!).display).toBe("none");
    // Narrower still: every button as its symbol, the label its name; after the whole text "Zulassen" joins them.
    cleanup();
    rowFrom = "none";
    await card();
    expect(row().dataset.fit).toBe("icon bare");
    await tap("Ganzen Text zeigen");
    await tap("Schließen");
    await armed();
    expect(names()).toEqual(expect.arrayContaining(["Ablehnen", "Zulassen", "Ganzen Text zeigen"]));
    for (const name of ["Ablehnen", "Zulassen"]) expect(getComputedStyle(button(name)!.querySelector("span")!).display).toBe("none");
  });

  it("theAgentsLineComesBackWhenNoRequestIsLeft", async () => {
    textFrom = "none";
    await card();
    expect(root().dataset.fit).toBe("lean flat line");
    await tap("Ablehnen");
    expect(document.body.textContent).toContain("Keine offenen Freigaben");
    expect(root().dataset.fit).toBeUndefined();
  });
});
