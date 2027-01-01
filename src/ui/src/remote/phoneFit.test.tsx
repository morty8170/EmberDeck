// The phone page's rule for lists (A3, E8, task 4.3): a list that scrolls on the panel shows whole entries on a phone or
// tablet, page by page, never a scrollbar and never a cut-off entry; the shortcut tiles fill their card. happy-dom lays
// nothing out, so the sizes of the list and its entries are given here. Invented shortcuts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import { defaultProfile } from "../profile";
import { cssRules } from "../test/cssRules";
import { cleanup, render } from "../test/dom";
import { setTransport } from "../transport";
import type { Widget } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { bodyLevels, clearCutEntries, controlCut, entryPages, fitLists, hideCutEntries, MORE_HEIGHT, MORE_ROOM, textCut, type EntryLine } from "./fitLevel";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";
import { soon } from "../test/soon";

const line = (start: number, end: number, i: number): EntryLine => ({ first: i, last: i, start, end });

describe("pages of whole lines", () => {
  it("listsShowWholeEntriesOnly", () => {
    // Five lines of 40 px with 8 px between them in a list 150 px high: never a cut line, room for "+N" at the end.
    const lines = [0, 48, 96, 144, 192].map((start, i) => line(start, start + 40, i));
    const pages = entryPages(lines, 150, 0, 0, MORE_ROOM.height);
    expect(pages.map((p) => [p.from, p.to])).toEqual([[0, 2], [2, 4], [4, 5]]);
    // Each page starts with its first line at the top and ends with a whole line before the button.
    expect(pages.map((p) => p.offset)).toEqual([0, 96, 192]);
    for (const p of pages) expect(lines[p.to - 1].end - p.offset).toBeLessThanOrEqual(150 - MORE_ROOM.height);
    // Everything fits: one page, nothing moved, no button room taken.
    expect(entryPages(lines, 240, 0, 0, MORE_ROOM.height)).toEqual([{ from: 0, to: 5, offset: 0 }]);
    // A line taller than the list still gets a page of its own.
    expect(entryPages([line(0, 300, 0), line(308, 340, 1)], 150, 0, 0, MORE_ROOM.height).map((p) => [p.from, p.to])).toEqual([[0, 1], [1, 2]]);
  });
});

describe("text that a line clamp ends", () => {
  // The hardware card upright on a phone (L4-4): the temperature's box (two lines at most, clipped) was squeezed below one
  // line by its column, so "52 °C" showed only its upper half. A clamp ends a text on purpose, but only on whole lines.
  const rect = (top: number, height: number) => ({ top, left: 0, bottom: top + height, right: 100, height, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  let boxHeight = 10;
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.classList.contains("clamped") ? rect(0, boxHeight) : rect(0, 100);
    });
    vi.spyOn(Range.prototype, "getClientRects").mockImplementation(() => [rect(0, 16)] as unknown as DOMRectList);
  });
  afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ""; });

  it("halfALineInAClampedBoxCountsAsCut", () => {
    const root = document.createElement("div");
    // happy-dom reads text-overflow but not -webkit-line-clamp; both are the same deliberate end (fitLevel.ts cutTexts).
    root.innerHTML = '<span class="clamped" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">52 °C</span>';
    document.body.append(root);
    boxHeight = 10;
    expect(textCut(root)).toBe(true);
    // As high as its line: the clamp ends the text, nothing is cut.
    boxHeight = 16;
    expect(textCut(root)).toBe(false);
  });

  it("aTightLineHeightIsNoHalfLine", () => {
    // Two lines of a large title at a line height of 20 px, each line's own box 24 px high: the third line's box starts 2 px
    // above the end of the clamp and shows nothing. (A long title sent its whole card to the smallest level and was hidden.)
    vi.spyOn(Range.prototype, "getClientRects").mockImplementation(() => [rect(-2, 24), rect(18, 24), rect(38, 24)] as unknown as DOMRectList);
    const root = document.createElement("div");
    root.innerHTML = '<strong class="clamped" style="display:block;overflow:hidden;text-overflow:ellipsis">A long title over three lines</strong>';
    document.body.append(root);
    boxHeight = 40;
    expect(textCut(root)).toBe(false);
    // Half of the second line: cut as before.
    boxHeight = 30;
    expect(textCut(root)).toBe(true);
    // The same title in parts (a file name's line may end after "_"): the part on the third line shows nothing either.
    root.innerHTML = '<strong class="clamped" style="display:block;overflow:hidden;text-overflow:ellipsis">Recording_<wbr>2026-05-17_<wbr>take.flac</strong>';
    let part = 0;
    vi.spyOn(Range.prototype, "getClientRects").mockImplementation(() => [rect(-2 + 20 * (part++ % 3), 24)] as unknown as DOMRectList);
    boxHeight = 40;
    expect(textCut(root)).toBe(false);
    boxHeight = 30;
    expect(textCut(root)).toBe(true);
  });

  it("aCutButtonMakesTheCardStepDown", () => {
    // A button only partly in its card (the news card's one entry, the audio devices' "+N") has no text the text check
    // could find; the card steps down a level instead (RemoteWidgets.tsx DeviceLists), as the phone fit test asks.
    const root = document.createElement("div");
    root.innerHTML = '<button class="clamped">Weiter</button><button class="hidden-page" data-device-hidden="">Seite 2</button>';
    document.body.append(root);
    boxHeight = 120; // the button reaches 20 px below the card (the card is 100 px high)
    expect(controlCut(root)).toBe(true);
    boxHeight = 40;
    expect(controlCut(root)).toBe(false);
  });

  it("theNumberAboveTheFingerIsNeverCutText", () => {
    // It lies over all cards (popover), outside the box of the one it belongs to.
    const root = document.createElement("div");
    root.innerHTML = '<div popover="manual"><b class="clamped" style="display:block;overflow:hidden">64 %</b></div>';
    document.body.append(root);
    boxHeight = 10;
    expect(textCut(root)).toBe(false);
    hideCutEntries(root);
    expect(root.querySelector("[data-device-cut]")).toBeNull();
  });

  it("cutTextIsHiddenForTheEyeOnlyAndKeepsItsTooltip", () => {
    // Still cut at the smallest level: hidden for the eye (screen readers keep it), its part gets the whole text as
    // tooltip; a part whose name already says it gets none. The next fitting starts clean.
    const root = document.createElement("div");
    root.innerHTML = '<div class="holder"><span class="clamped" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">52 °C</span></div>'
      + '<div aria-label="GPU 53 °C"><span class="clamped" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">53 °C</span></div>';
    document.body.append(root);
    boxHeight = 10;
    hideCutEntries(root);
    const [first, second] = [...root.querySelectorAll<HTMLElement>(".clamped")];
    expect(first.dataset.deviceCut).toBe("y");
    expect(second.dataset.deviceCut).toBe("y");
    expect(root.querySelector<HTMLElement>(".holder")!.title).toBe("52 °C");
    expect(second.parentElement!.hasAttribute("title")).toBe(false);
    const css = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    const cut = css.find((r) => r.selector.endsWith("[data-device-cut]"))?.declarations ?? [];
    expect(cut).toEqual(expect.arrayContaining([{ prop: "clip-path", value: "inset(50%)", important: false }, { prop: "position", value: "absolute", important: false }]));
    expect(cut.some((d) => d.prop === "visibility" || d.prop === "display")).toBe(false);
    clearCutEntries(root);
    expect(root.querySelector("[data-device-cut]")).toBeNull();
    expect(root.querySelector(".holder")!.hasAttribute("title")).toBe(false);
  });
});

describe("kinds from the phone fit test's findings (task 4.3)", () => {
  const rules = () => cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));

  it("pageButtonHasA44pxTargetInItsOwnRoom", () => {
    // Review M-3: the "+N" target reached over the list's last row. It is 44 px high and lies in the room the list keeps
    // free at its end (MORE_ROOM), nothing of it above, and nothing below the card, which would be larger than its box.
    const value = (selector: string, prop: string) => rules().find((r) => r.selector === selector)?.declarations.find((d) => d.prop === prop)?.value ?? "";
    const [above, , below] = value(".remote-more::after", "inset").split(/\s+/).map((v) => -parseFloat(v)), height = parseFloat(value(".remote-more", "height"));
    expect([height, height + above, Math.abs(below)]).toEqual([MORE_HEIGHT, 44, 0]);
    // Drawn at the room's lower end with a 2 px gap: the target ends where the room begins.
    expect(height + above + 2).toBeLessThanOrEqual(MORE_ROOM.height);
  });

  it("pageDotsOnADeviceHave44pxTargets", () => {
    // Review K-3: on a device the page dots' target ended in a 4 px margin (31 px high) so the page never grew. The device
    // keeps room below the dots instead: 44 px as on the panel, ending inside that margin.
    const fx = cssRules(readFileSync(join(__dirname, "../styles/themefx.css"), "utf8"));
    const value = (list: ReturnType<typeof rules>, selector: string, prop: string) => list.find((r) => r.selector === selector)?.declarations.find((d) => d.prop === prop)?.value;
    const [top, , panelBottom] = (value(fx, ".page-dots button::before", "inset") ?? "").split(/\s+/).map((v) => parseFloat(v));
    const bottom = parseFloat(value(rules(), '.app[data-role="device"] .page-dots button::before', "bottom") ?? String(panelBottom));
    const button = parseFloat(value(fx, ".page-dots button", "height") ?? "0");
    expect(button - top - bottom).toBeGreaterThanOrEqual(44);
    expect(-bottom).toBeLessThanOrEqual(parseFloat(value(rules(), '.app[data-role="device"] .page-dots', "margin-bottom") ?? "0"));
  });
});

describe("page buttons on a smaller level (review K-2)", () => {
  // At z80 the body is drawn at 80 %: the room and the button's 44 px target shrank with it (35 px). The room is kept in
  // screen pixels, and the buttons' anchor undoes the body's zoom.
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  const rect = (top: number, height: number) => ({ top, left: 0, bottom: top + height, right: 96, height, width: 96, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  const isList = (el: Element) => el.classList.contains("long-list");
  beforeAll(() => {
    for (const name of ["clientHeight", "offsetHeight"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    // The list: 250 CSS px high, drawn 200 px high on the screen (zoom .8).
    for (const name of ["clientHeight", "offsetHeight"]) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return isList(this) ? 250 : 0; } });
  });
  afterAll(() => { for (const [name, d] of Object.entries(saved)) if (d) Object.defineProperty(HTMLElement.prototype, name, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]; });
  afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ""; });

  it("pageButtonsKeep44pxAtEveryLevel", () => {
    // Three lines (screen px): 0–70, 80–160, 170–230. Beside a 46 px room only the first fits a 200 px page; beside the
    // room shrunk to 36.8 px the second one ran under the button's target.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (isList(this)) return rect(0, 200);
      const i = this.parentElement ? [...this.parentElement.children].indexOf(this) : -1;
      return i >= 0 && isList(this.parentElement!) ? [rect(0, 70), rect(80, 80), rect(170, 60)][i] : rect(0, 0);
    });
    const card = document.createElement("div");
    card.innerHTML = `<ul class="long-list" style="overflow-y: auto">${"<li>Eintrag</li>".repeat(3)}</ul>`;
    document.body.append(card);
    const [found] = fitLists(card, null);
    // Page 1: the first line, two entries after it (before: two lines, one after them).
    expect([found.pages, found.more]).toEqual([2, 2]);
    // The anchor of "+N" undoes every level's zoom: its 44 px target stays 44 screen px.
    const css = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    const zoom = (selector: string) => parseFloat(css.find((r) => r.selector === selector)?.declarations.find((d) => d.prop === "zoom")?.value ?? "NaN");
    for (const level of bodyLevels.slice(1)) expect([level, Math.abs(zoom(`.widget-body[data-fit="${level}"]`) * zoom(`[data-fit="${level}"] > .remote-more-anchor`) - 1) < .001]).toEqual([level, true]);
  });
});

describe("a widget whose own small variants are not enough", () => {
  // The card's body is 100 px high; its content is as high as the level lets it be.
  const tall: Record<string, number> = { full: 160, z90: 140, z80: 100, z70: 90 };
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  const isBody = (el: HTMLElement) => el.classList.contains("widget-body");
  beforeAll(() => {
    for (const name of ["clientHeight", "scrollHeight"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return isBody(this) ? 100 : 0; } });
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get(this: HTMLElement) { return isBody(this) ? tall[this.dataset.fit ?? "full"] : 0; } });
  });
  // Gone again when happy-dom had them on Element.prototype only (left in place, they reached the next tests).
  afterAll(() => { for (const [name, d] of Object.entries(saved)) if (d) Object.defineProperty(HTMLElement.prototype, name, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]; });
  beforeEach(() => { fakeDeck.reset(); clearRefused(); setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote"); });
  afterEach(() => cleanup());

  it("widgetBodyStepsDownInsteadOfCutting", async () => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "view",
      name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
    const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
    const clock: Widget = { id: "w-clock", kind: "clock", x: 0, y: 0, w: 2, h: 2, config: {} };
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <div className="widget-body"><WidgetFrame widget={clock}><WidgetContent widget={clock} /></WidgetFrame></div></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    // The first level at which the content fits: a little smaller, never cut off and never scrolling.
    expect(document.querySelector<HTMLElement>(".widget-body")?.dataset.fit).toBe("z80");
    const zoom = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8")).filter((r) => r.selector.includes(".widget-body[data-fit="));
    expect(zoom.map((r) => [r.selector.match(/data-fit="(\w+)"/)![1], r.declarations.find((d) => d.prop === "zoom")?.value])).toEqual([["z90", ".9"], ["z80", ".8"], ["z70", ".7"]]);
  });

  it("neverMakesAPictureSmallerThanItsCard", async () => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["photos"], secure: false, tier: "view",
      name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
    const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "photos.list" ? { found: true, missing: 0, items: [{ url: "https://photos.emberdeck.local/a.jpg", name: "Hafen", date: 0 }] } : undefined));
    const photos: Widget = { id: "w-photos", kind: "photos", x: 0, y: 0, w: 2, h: 2, config: { photoSource: { id: "p1", name: "Urlaub", kind: "folder" } } };
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <div className="widget-body"><WidgetFrame widget={photos}><WidgetContent widget={photos} /></WidgetFrame></div></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    await soon(async () => {
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
      expect(document.querySelector(".photo-frame.show")).not.toBeNull();
      expect(document.querySelector("[data-fit-pending]")).toBeNull();
    });
    expect(document.querySelector<HTMLElement>(".widget-body")?.dataset.fit).toBe("full");
  });
});

describe("a card that has just come", () => {
  // The browser reports the size a card begins with, right after it was fitted for exactly that size: every card of a page
  // turned to was fitted twice.
  const reports: { body: Element; report: () => void }[] = [];
  let width = 200;
  beforeEach(() => {
    fakeDeck.reset(); clearRefused(); reports.length = 0; width = 200;
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
    vi.stubGlobal("ResizeObserver", class { constructor(private readonly answer: () => void) {} observe(body: Element) { reports.push({ body, report: this.answer }); } unobserve() { /* never */ } disconnect() { /* never */ } });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.classList.contains("widget-body") ? width : 0; });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("isFittedOnceForItsSizeAndAgainForAnotherOne", async () => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "view",
      name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
    const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
    const sensors: Widget = { id: "w-sensors", kind: "sensors", x: 0, y: 0, w: 3, h: 3, config: {} };
    // Every fitting looks at all parts of the body (fitLevel.ts fitLists and titleClamped); the quick look does not.
    let looks = 0;
    const all = Element.prototype.querySelectorAll;
    vi.spyOn(Element.prototype, "querySelectorAll").mockImplementation(function (this: Element, selector: string) { if (selector === "*" && this.classList.contains("widget-body")) looks++; return all.call(this, selector); } as typeof all);
    const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 320)));
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <div className="widget-body"><WidgetFrame widget={sensors}><WidgetContent widget={sensors} /></WidgetFrame></div></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    await settle();
    // (The widget itself may watch its size as well.)
    const sizeIsTold = async () => { looks = 0; act(() => { for (const { body, report } of reports) if (body.classList.contains("widget-body")) report(); }); await settle(); };
    expect(document.querySelector<HTMLElement>(".widget-body")?.dataset.fit).toBe("full");
    await sizeIsTold();
    expect(looks).toBe(0);
    width = 260;
    await sizeIsTold();
    expect(looks).toBeGreaterThan(0);
  });
});

describe("a card whose parts keep changing", () => {
  // Music playing: the visualizer writes its bars' styles about twenty times a second. Every change ran the whole fitting
  // of the card (review fix 4). Now: nothing inside a decoration hidden from screen readers counts, the widget's own
  // changes are fitted at most four times a second (the last one always), and when only styles changed and nothing runs
  // out, nothing is fitted at all.
  beforeEach(() => { fakeDeck.reset(); clearRefused(); setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote"); });
  afterEach(() => cleanup());
  const sleep = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  it("refitsAtMostFourTimesASecondAndNeverForDecorations", async () => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "view",
      name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
    const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
    // The hardware card: live with the data area "System", and without a clock of its own (a ticking clock changes its
    // text every second).
    const sensors: Widget = { id: "w-sensors", kind: "sensors", x: 0, y: 0, w: 3, h: 3, config: {} };
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <div className="widget-body"><WidgetFrame widget={sensors}><WidgetContent widget={sensors} /></WidgetFrame></div></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    const body = document.querySelector<HTMLElement>(".remote-more-anchor")!.parentElement!;
    expect(body.classList.contains("widget-body")).toBe(true);
    const line = document.createElement("input"), bars = document.createElement("span"), bar = document.createElement("i"), part = document.createElement("span"), value = document.createElement("span");
    bars.setAttribute("aria-hidden", "true");
    bars.append(bar);
    line.type = "range";
    // A value the eye sees in a part hidden from screen readers (the fader's percent, Audio.tsx; the volume, Basics.tsx).
    value.setAttribute("aria-hidden", "true");
    value.textContent = "40 %";
    body.firstElementChild!.append(line, bars, part, value);
    await sleep(400);
    // Every fitting looks at all parts of the body twice (its lists, then shortened texts: fitLevel.ts fitLists and
    // titleClamped); the quick look does not.
    let looks = 0;
    const all = body.querySelectorAll.bind(body);
    body.querySelectorAll = ((selector: string) => { if (selector === "*") looks++; return all(selector); }) as typeof body.querySelectorAll;
    const runs = () => looks / 2;
    // The real time from the first change to the last: a busy PC (the security gate runs the .NET tests and Semgrep beside
    // this suite) stretches the second the twenty changes take, and four fittings a second allow more in a longer span.
    let span = 0;
    const every = (ms: number, times: number, change: (i: number) => void) => new Promise<void>((resolve) => {
      let i = 0, first = 0;
      const id = setInterval(() => {
        const now = performance.now();
        if (!i) first = now;
        change(i++);
        if (i >= times) { clearInterval(id); span = now - first; resolve(); }
      }, ms);
    });
    // At most one fitting per 250 ms of that span, plus the first and the last (5 for the nominal 950 ms, never twenty).
    const most = () => Math.floor(span / 250) + 2;
    // The visualizer: twenty frames a second for a second – nothing.
    await act(() => every(50, 20, (i) => { bar.style.height = `${i % 7}px`; }));
    await sleep(400);
    expect(runs()).toBe(0);
    // A title's time line, which runs in small steps – not even a quick look (body.scrollHeight and its like).
    await act(() => every(50, 20, (i) => { line.style.setProperty("--slider-fill", `${i}%`); }));
    expect(body.hasAttribute("data-fit-pending")).toBe(false);
    expect(runs()).toBe(0);
    // The widget's own styles change, nothing runs out – nothing either.
    await act(() => every(50, 20, (i) => { part.style.opacity = String(i % 2); }));
    await sleep(400);
    expect(runs()).toBe(0);
    // The widget's own text changes twenty times a second: a few fittings (four a second and the last), not twenty.
    await act(() => every(50, 20, (i) => { part.textContent = `Wert ${i}`; }));
    await sleep(400);
    expect(runs()).toBeGreaterThanOrEqual(1);
    expect(runs()).toBeLessThanOrEqual(most());
    // Only the decorations' styles are left out (review K-4): a value's text in a part hidden from screen readers is
    // fitted like any text – new text (React's text node) and a new child.
    for (const change of [(i: number) => { (value.firstChild as Text).data = `${i} %`; }, (i: number) => { value.textContent = `${i} %`; }]) {
      looks = 0;
      await act(() => every(50, 20, change));
      await sleep(400);
      expect(runs()).toBeGreaterThanOrEqual(1);
      expect(runs()).toBeLessThanOrEqual(most());
    }
  });
});

describe("a widget that picks its variant by its own room", () => {
  // The batteries on a flat card (phone fit, 412×915 at text size 1.4): a smaller level gives the widget more room, it
  // picks its larger variant a moment later, and that one fits on the full level again – the levels went back and forth
  // without end. Here: the larger variant (class "roomy") is 90 px high on every level, the smaller one 120/110/96/90.
  const small: Record<string, number> = { full: 120, z90: 110, z80: 96, z70: 90 };
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  const isBody = (el: HTMLElement) => el.classList.contains("widget-body");
  let watch: MutationObserver | null = null;
  beforeAll(() => {
    for (const name of ["clientHeight", "scrollHeight"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return isBody(this) ? 100 : 0; } });
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get(this: HTMLElement) {
      return !isBody(this) ? 0 : this.querySelector(".roomy") ? 90 : small[this.dataset.fit ?? "full"];
    } });
  });
  // Gone again when happy-dom had them on Element.prototype only (left in place, they reached the next tests).
  afterAll(() => { for (const [name, d] of Object.entries(saved)) if (d) Object.defineProperty(HTMLElement.prototype, name, d); else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name]; });
  beforeEach(() => { fakeDeck.reset(); clearRefused(); setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote"); });
  afterEach(() => { watch?.disconnect(); cleanup(); });

  it("bodyLevelSettlesWhenTheWidgetSwitchesVariants", async () => {
    const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "view",
      name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
    const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
    const clock: Widget = { id: "w-clock", kind: "clock", x: 0, y: 0, w: 2, h: 2, config: {} };
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <div className="widget-body"><WidgetFrame widget={clock}><WidgetContent widget={clock} /></WidgetFrame></div></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    const body = document.querySelector<HTMLElement>(".widget-body")!;
    const part = body.firstElementChild as HTMLElement;
    // The widget's own size check: after every change of the level, a moment later, the variant for that room.
    const levels: string[] = [];
    watch = new MutationObserver(() => {
      if (levels[levels.length - 1] === body.dataset.fit) return;
      levels.push(body.dataset.fit ?? "");
      const roomy = body.dataset.fit !== "full";
      setTimeout(() => part.classList.toggle("roomy", roomy), 5);
    });
    watch.observe(body, { attributes: true, attributeFilter: ["data-fit"] });
    // The variant for the level the body has after its first fit.
    part.classList.toggle("roomy", body.dataset.fit !== "full");
    // (The widget's own changes are fitted at most four times a second.)
    await act(() => new Promise((resolve) => setTimeout(resolve, 1600)));
    // A few changes at most, then one level that stays – never cut off: the smaller variant fits there too.
    const settled = levels.length;
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(levels.length).toBe(settled);
    expect(settled).toBeLessThan(10);
    expect(body.dataset.fit).toBe("z80");
  });
});

describe("lists and shortcut tiles on a phone", () => {
  // Layout stand-in: a list with two entries per row, 60 px high with 8 px between the rows, in a card 200 px high.
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  const rect = (top: number, left: number, height: number, width: number) =>
    ({ top, left, bottom: top + height, right: left + width, height, width, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
  beforeAll(() => {
    for (const name of ["clientHeight", "clientWidth"]) saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    saved.rect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
    for (const name of ["clientHeight", "clientWidth"]) Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return this.matches(".long-list, .even-tiles") ? 200 : 0; } });
    Object.defineProperty(Element.prototype, "getBoundingClientRect", { configurable: true, value(this: Element) {
      if (this.classList.contains("long-list")) return rect(0, 0, 200, 200);
      if (this.matches(".long-list > li")) {
        const i = [...this.parentElement!.children].indexOf(this);
        return rect(Math.floor(i / 2) * 68, (i % 2) * 104, 60, 96);
      }
      return rect(0, 0, 0, 0);
    } });
  });
  afterAll(() => {
    for (const name of ["clientHeight", "clientWidth"]) if (saved[name]) Object.defineProperty(HTMLElement.prototype, name, saved[name]!);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
    if (saved.rect) Object.defineProperty(Element.prototype, "getBoundingClientRect", saved.rect);
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    const profile = defaultProfile();
    profile.shortcuts = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, label: `Kachel ${i + 1}`, type: "url" as const, target: `https://example.com/${i}` }));
    fakeDeck.reset({ profile });
    clearRefused();
    setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
  });
  afterEach(() => cleanup());

  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: true, tier: "launch",
    name: "Testgerät", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false, lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null } as LinkState;
  const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined, get: () => state };
  const widget: Widget = { id: "w-shortcuts", kind: "shortcuts", x: 0, y: 0, w: 3, h: 3, config: {} };

  it("everyPagedListGetsItsButton", () => {
    // Two lists in one card that both need pages: each gets its own "+N" (review minor 5; only the first had one).
    const card = document.createElement("div");
    card.innerHTML = [0, 1].map((n) => `<ul class="long-list" style="overflow-y: auto" data-n="${n}">${"<li>Eintrag</li>".repeat(8)}</ul>`).join("");
    document.body.append(card);
    const found = fitLists(card, null);
    expect(found.map((f) => (f.list as HTMLElement).dataset.n)).toEqual(["0", "1"]);
    expect(found.every((f) => f.pages === 2 && f.more === 4)).toBe(true);
    card.remove();
  });

  it("shortcutsFillTheCardInsteadOfScrolling", async () => {
    await render(<RemoteLinkContext.Provider value={link}><WidgetGateContext.Provider value={RemoteGate}>
      <WidgetFrame widget={widget}><WidgetContent widget={widget} /></WidgetFrame></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
    // The tiles come with the widget's own first update; the lists are fitted again in the next frame.
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    // Four rows of two in the card's 200 px (direct/EvenTiles.tsx), each a tile with its name: no list to turn page by page.
    const tiles = [...document.querySelectorAll<HTMLElement>(".even-tiles > .shortcut-button")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(Array.from({ length: 8 }, (_, i) => `Kachel ${i + 1}`));
    expect(document.querySelector("[data-device-list], .remote-more, .plus-chip")).toBeNull();
    const rules = cssRules(readFileSync(join(__dirname, "remote.css"), "utf8"));
    expect(rules.find((r) => r.selector.includes("[data-device-list][data-device-list]"))?.declarations).toContainEqual({ prop: "overflow", value: "hidden", important: false });
    // Never a scroll box, not even before the card is measured.
    const own = cssRules(readFileSync(join(__dirname, "deviceTiles.css"), "utf8"));
    expect(own.find((r) => r.selector.endsWith(".even-tiles[data-look][data-look]"))?.declarations).toContainEqual({ prop: "overflow", value: "hidden", important: false });
    // Entries of other pages are hidden whole (a text still cut at the smallest level only for the eye, above).
    expect(rules.find((r) => r.selector.endsWith("[data-device-hidden]"))?.declarations).toContainEqual({ prop: "visibility", value: "hidden", important: false });
  });
});
