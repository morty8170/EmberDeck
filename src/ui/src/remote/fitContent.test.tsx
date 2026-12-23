// Content first, then size (fitLevel.ts fitContent): a part shows the most that fits with its smallest letters, then draws
// that as large as its room allows, so a larger card never shows less than a smaller one; of the looks that show the same it
// takes the calmest, and another only for letters a quarter larger. And the body of the widget around
// such a part (RemoteWidgets.tsx DeviceLists): the part picks again on every level of the body, and the size it finds for
// itself starts no new fitting. happy-dom lays nothing out, so the sizes are given here. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
import { setTransport } from "../transport";
import type { Snapshot, Widget } from "../types";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { fitContent } from "./fitLevel";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";

describe("content first, then size", () => {
  /** What each look needs at its largest. Its letters stop at half of it. */
  const need: Record<string, number> = { all: 100, "all beside": 80, some: 60, least: 20 };
  /** The look and size a card with `room` ends up with; `large`: the letters of a look at its largest (else 20 px). */
  const inRoom = (room: number, looks: readonly (readonly string[])[], large: Record<string, number> = {}, checked: [string, number][] = []) => {
    let drawn: [string, number] = ["", -1];
    fitContent(looks, (look, size) => { drawn = [look, size]; return (large[look] ?? 20) * Math.max(.5, size); }, (look, size) => {
      // Only what stands on the card can be measured, and a look's smallest size comes first.
      expect(drawn).toEqual([look, size]);
      if (size) expect(checked).toContainEqual([look, 0]);
      checked.push([look, size]);
      return need[look] * Math.max(.5, size) <= room;
    });
    expect(checked[checked.length - 1]).toEqual(drawn);
    return drawn;
  };
  const looks = [["all"], ["some"], ["least"]], same = [["all", "all beside"], ["least"]];

  it("shows the most that fits with the smallest letters, as large as that allows", () => {
    expect([100, 80, 50, 45, 30, 5].map((room) => inRoom(room, looks))).toEqual([["all", 1], ["all", .8], ["all", .5], ["some", .75], ["some", .5], ["least", 0]]);
  });

  it("keeps to the first of the looks that show the same, and takes the next where that one has no room at all", () => {
    expect([100, 80, 50, 45, 39].map((room) => inRoom(room, same))).toEqual([["all", 1], ["all", .8], ["all", .5], ["all beside", .55], ["least", 1]]);
  });

  it("takes a later look that shows the same only for letters a quarter larger, never one that shows less", () => {
    expect(inRoom(80, same, { "all beside": 20 })).toEqual(["all", .8]);
    expect(inRoom(80, same, { "all beside": 21 })).toEqual(["all beside", 1]);
    expect(inRoom(60, same, { "all beside": 30 })).toEqual(["all beside", .75]);
    expect(inRoom(50, looks, { some: 90, least: 90 })).toEqual(["all", .5]);
  });

  it("leaves the look it chose on the card, measured once more after another was tried", () => {
    const checked: [string, number][] = [];
    expect(inRoom(51, same, {}, checked)).toEqual(["all", .5]);
    expect(checked).toContainEqual(["all beside", 0]);
    expect(checked.slice(-2)).toEqual([["all", 0], ["all", .5]]);
  });

  it("more room never shows less", () => {
    const shown = Array.from({ length: 120 }, (_, room) => looks.findIndex(([look]) => look === inRoom(room, looks)[0]));
    expect(shown.filter((level, room) => room > 0 && level > shown[room - 1])).toEqual([]);
    expect([...new Set(shown)]).toEqual([2, 1, 0]);
  });
});

describe("a part that picks for itself, in a body with levels", () => {
  // The agents' card without the right to answer: 100 px high, on a smaller level of the body with room for more.
  const zoom: Record<string, number> = { full: 1, z90: .9, z80: .8, z70: .7 };
  let need: Record<string, number> = {};
  /** The card's height (0: the grid has not placed it yet), and how often a look of the part was measured. */
  let high = 100, measured = 0;
  const restore: (() => void)[] = [];
  const bodyOf = (el: HTMLElement) => el.closest<HTMLElement>(".widget-body"), scale = (el: HTMLElement) => zoom[bodyOf(el)?.dataset.fit ?? "full"];
  const content = () => need[document.querySelector<HTMLElement>(".agent-overview")?.dataset.fit?.split(" ")[0] ?? "full"] ?? 0;
  const give = (name: "clientHeight" | "scrollHeight", of: (el: HTMLElement) => number) => {
    const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return of(this); } });
    restore.push(() => { if (own) Object.defineProperty(HTMLElement.prototype, name, own); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]; });
  };
  const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  beforeEach(async () => {
    high = 100; measured = 0;
    give("clientHeight", (el) => (el.matches(".widget-body, .grid-stack-item-content") ? high : el.classList.contains("agent-overview") ? high / scale(el) : 0));
    give("scrollHeight", (el) => { if (el.classList.contains("agent-overview")) { measured++; return content(); } return el.classList.contains("widget-body") ? content() * scale(el) : 0; });
    clearRefused();
    fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { status: "Verbunden", sessions: [], sessionCount: 1, activeCount: 0, waitingCount: 0 } } as unknown as Snapshot });
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
  });
  afterEach(() => { cleanup(); restore.splice(0).forEach((fn) => fn()); });
  const card = async () => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["agents"], secure: false, tier: "view",
      name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
    const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
    const agents: Widget = { id: "w-agents", kind: "agents", x: 0, y: 0, w: 4, h: 3, config: { agent: "codex" } };
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <div className="grid-stack-item-content"><div className="widget-body"><WidgetFrame widget={agents}>{null}</WidgetFrame></div></div></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    const part = document.querySelector<HTMLElement>(".agent-overview")!;
    return { part, body: bodyOf(part)! };
  };

  it("picks again on every level, so the body comes back to its own size", async () => {
    need = { full: 140, reset: 120, bars: 95, counts: 60 };
    const { body, part } = await card();
    expect([body.dataset.fit, part.dataset.fit]).toEqual(["full", "bars"]);
    // The card was lower for a moment: the body is on a smaller level, and there the part found room for everything.
    body.dataset.fit = "z70";
    part.dataset.fit = "full";
    window.dispatchEvent(new Event("resize"));
    await sleep(100);
    expect([body.dataset.fit, part.dataset.fit]).toEqual(["full", "bars"]);
  });

  it("a card the grid has not placed yet tries nothing, it is fitted with the size it begins with", async () => {
    // The content is drawn first, then the grid places its cards: without a size nothing fits, and every look was tried at
    // every level of the body (Safari stood still for seconds whenever the page of the agents' card opened).
    const reports: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class { constructor(private readonly report: () => void) {} observe() { reports.push(this.report); } unobserve() { /* never */ } disconnect() { /* never */ } });
    restore.push(() => vi.unstubAllGlobals());
    need = { full: 140, reset: 120, bars: 95, counts: 60 };
    high = 0;
    const { body, part } = await card();
    expect([measured, body.dataset.fit, part.dataset.fit]).toEqual([0, undefined, undefined]);
    high = 100;
    await act(async () => reports.forEach((report) => report()));
    await sleep(100);
    expect([body.dataset.fit, part.dataset.fit]).toEqual(["full", "bars"]);
  });

  it("the size it finds for itself is no change of the widget, so a card that nothing fits comes to rest", async () => {
    need = { full: 500, reset: 500, bars: 500, counts: 500 };
    const { body, part } = await card();
    expect([body.dataset.fit, part.dataset.fit]).toEqual(["z70", "counts line short broken"]);
    await sleep(300);
    let looks = 0;
    const all = body.querySelectorAll.bind(body);
    body.querySelectorAll = ((selector: string) => { if (selector === "*") looks++; return all(selector); }) as typeof body.querySelectorAll;
    part.setAttribute("style", "--size: .3");
    await sleep(500);
    expect(looks).toBe(0);
    // (Another part's style is a change of the widget's.)
    part.parentElement!.setAttribute("style", "color: red");
    await sleep(500);
    expect(looks).toBeGreaterThan(0);
  });
});
