// The HDR card (HdrCard.tsx) on the PC, on a phone or tablet and in the PC's picture of one: one switch per screen that can do
// HDR, its words in every state, an answer at once, the way back when it fails, and nothing sent that is not allowed. Invented
// screens; nothing is switched.
import { act } from "react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { WidgetSettings } from "../dialogs";
import { setLanguage } from "../i18n";
import { defaultProfile, newWidget } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteGate } from "../remote/RemoteWidgets";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import { controlTiles, type Snapshot, type Widget } from "../types";
import { clearRefused, RefusalTextContext, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { WidgetContent } from "../widgets";
import { hdrScreen } from "./hdrStates";

type Screens = NonNullable<Snapshot["hdr"]>;
type Screen = Screens[number];
const widget: Widget = { id: "w-hdr", kind: "hdr", x: 0, y: 0, w: 4, h: 2, config: {} };
const screen = (id: string, state: Screen["state"], more: Partial<Screen> = {}): Screen => ({ id, state, place: "only", number: 1, ...more });
const left = (state: Screen["state"], more: Partial<Screen> = {}) => screen("left", state, { place: "left", number: 2, ...more });
const right = (state: Screen["state"], more: Partial<Screen> = {}) => screen("right", state, { place: "right", number: 1, main: true, ...more });
/** The one EmberDeck fills. */
const deck = (state: Screen["state"] = "unsupported") => screen("deck", state, { place: "middle", number: 3, deck: true });
const five = (state: Screen["state"] = "off"): Screens => [1, 2, 3, 4, 5].map((number) => screen(`s${number}`, state, { place: "number", number, main: number === 4 }));

let answers: Record<string, (args: Record<string, unknown>) => unknown>;
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const switches = () => allByRole("switch");
const states = () => switches().map((s) => `${s.textContent}: ${s.getAttribute("aria-checked")}`);
const push = async (hdr: Screens) => { await act(async () => { fakeDeck.actions.patchSnapshot({ hdr }); }); };
const sizeOf = (width: number, height: number) => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
};

async function onPanel(hdr: Screens | undefined, { width = 325, height = 126 } = {}) {
  asRole("panel");
  fakeDeck.reset({ snapshot: { ...emptySnapshot, ...(hdr ? { hdr } : {}) } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
  sizeOf(width, height);
  await render(<div className="app"><div className="grid-stack-item-content"><WidgetContent widget={widget} /></div></div>);
}
const refusal = (method: string) => `Für dieses Gerät nicht freigegeben – ${method}`;
async function onDevice(role: HostRole = "remote", rights: Partial<LinkState> = {}, { width = 325, height = 126 } = {}) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => answers[method]?.((args ?? {}) as Record<string, unknown>));
  sizeOf(width, height);
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system"], secure: false, tier: "control",
    name: "Demo", haScripts: false, pcActions: false, pcControl: true, discordControl: false, lastConnected: null, everOpen: true, identify: null, ...rights } as LinkState;
  const link: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
  await render(<RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={refusal}><WidgetGateContext.Provider value={RemoteGate}>
    <div className="app" data-role="device"><div className="grid-stack-item-content"><div className="widget-body"><WidgetFrame widget={widget}><WidgetContent widget={widget} /></WidgetFrame></div></div></div>
  </WidgetGateContext.Provider></RefusalTextContext.Provider></RemoteLinkContext.Provider>);
  await settle();
}
/** What "display.list" with { hdr: true } answers a device. */
const told = (screens: Screens) => ({ oledActive: false, oledTarget: null, monitors: screens.map(({ state, deck, ...rest }) => ({ ...rest, label: `Monitor ${rest.number}`, primary: false, panel: !!deck, hdr: state })) });

beforeEach(() => { localStorage.clear(); clearRefused(); setLanguage("de"); answers = {}; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); setLanguage("de"); });

describe("the HDR card on the PC", () => {
  it("has one switch per screen that can do HDR, named by Windows' number, with one word below", async () => {
    await onPanel([left("off"), right("on")]);
    expect(states()).toEqual(["Monitor 2HDR aus: false", "Monitor 1HDR an: true"]);
    expect(switches().map(nameOf)).toEqual(["Monitor 2, HDR aus", "Monitor 1, HDR an"]);
    expect(document.querySelectorAll(".hdr-screen svg.lucide")).toHaveLength(2);
    cleanup();
    setLanguage("en");
    await onPanel([left("off"), right("on")]);
    expect(switches().map(nameOf)).toEqual(["Monitor 2, HDR off", "Monitor 1, HDR on"]);
  });

  it("is one large switch when only one screen can, and says quietly which one cannot", async () => {
    await onPanel([right("off"), deck()]);
    expect(switches()).toHaveLength(1);
    expect(document.querySelector(".hdr-card")!.hasAttribute("data-one")).toBe(true);
    expect(switches()[0].textContent).toContain("Monitor 1HDR aus");
    // The other one is no switch: in the card's name, and as a line where there is room for it.
    expect(getByRole("group").getAttribute("aria-label")).toBe("HDR. Monitor 3: kann kein HDR");
    const line = async (width: number, height: number, hdr: Screens = [right("off"), deck()]) => {
      cleanup();
      await onPanel(hdr, { width, height });
      expect(switches()).toHaveLength(hdr.length > 2 ? 2 : 1);
      return document.querySelector(".hdr-quiet")?.textContent;
    };
    expect(await line(420, 260)).toBe("Monitor 3: kann kein HDR");
    expect(await line(420, 260, [left("off"), right("on"), deck(), screen("c", "unsupported", { place: "right", number: 4 })])).toBe("Monitor 3, Monitor 4: kann kein HDR");
    setLanguage("en");
    expect(await line(420, 260)).toBe("Monitor 3: no HDR");
  });

  /** What the owner saw: a deck in a window on the large main screen, the panel beside it; the switch named after the main screen went to the
   *  panel. Now the number stands on the switch of the screen that has it, whatever the deck does. */
  it.each([["in a window", {}], ["full screen on the main one", { deck: true }]] as [string, Partial<Screen>][])("switches the monitor whose number was tapped, the deck %s", async (_, more) => {
    answers["display.hdr"] = (args) => ({ id: args.id, state: args.on ? "on" : "off" });
    await onPanel([screen("big", "off", { place: "left", number: 1, main: true, ...more }), screen("panel", "off", { place: "right", number: 2 })], { width: 700, height: 300 });
    expect(states()).toEqual(["Monitor 1HDR aus: false", "Monitor 2HDR aus: false"]);
    await click(getByRole("switch", /^Monitor 1/));
    await click(getByRole("switch", /^Monitor 2/));
    expect(sent("display.hdr")).toEqual([{ id: "big", on: true }, { id: "panel", on: true }]);
  });

  it("keeps the line out of a card without room for it, but in its tooltip and its name", async () => {
    await onPanel([left("off"), right("off"), deck()], { width: 116, height: 96 });
    expect(document.querySelector(".hdr-quiet")).toBeNull();
    const group = getByRole("group");
    expect([group.title, group.getAttribute("aria-label")]).toEqual(["Monitor 3: kann kein HDR", "HDR. Monitor 3: kann kein HDR"]);
  });

  it("says calmly that no screen can, and which ones were looked at", async () => {
    await onPanel([left("unsupported"), right("unsupported"), deck()]);
    const empty = document.querySelector(".empty-state")!;
    expect(empty.querySelector("strong")?.textContent).toBe("Kein Bildschirm kann HDR");
    expect(empty.querySelector("span")?.textContent).toBe("Geprüft: Monitor 2, Monitor 1, Monitor 3. Bei manchen Bildschirmen musst du HDR zuerst im Menü des Bildschirms einschalten.");
    expect(document.querySelectorAll("button")).toHaveLength(0);
    cleanup();
    await onPanel([screen("a", "unsupported")]);
    expect(document.querySelector(".empty-state strong")?.textContent).toBe("Dein Bildschirm kann kein HDR");
  });

  it("shows the reason wherever all of it fits, and never leaves it out silently", async () => {
    // The usual empty state of the PC hides it on every card below 260 px, however much room there is.
    const content = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(120), box = () => document.querySelector<HTMLElement>(".hdr-none")!;
    await onPanel([left("unsupported"), right("unsupported"), deck()], { width: 330, height: 148 });
    expect([box().dataset.says, box().title]).toEqual(["all", box().querySelector("span")!.textContent]);
    cleanup();
    content.mockReturnValue(170);
    await onPanel([left("unsupported"), right("unsupported"), deck()], { width: 330, height: 148 });
    // Too low for it: out of sight, but still in the tooltip and read out.
    expect([box().dataset.says, box().title]).toEqual(["title", box().querySelector("span")!.textContent]);
    cleanup();
    // A larger card may be granted larger letters: they give way before the reason does.
    content.mockImplementation(function (this: HTMLElement) { return this.closest<HTMLElement>(".hdr-none")?.dataset.says === "small" ? 140 : 170; });
    await onPanel([left("unsupported"), right("unsupported"), deck()], { width: 330, height: 148 });
    expect(box().dataset.says).toBe("small");
    const css = readFileSync(join(__dirname, "hdrCard.css"), "utf8");
    expect(css).toMatch(/\.hdr-none:is\(\[data-says=all\],\[data-says=small\]\) \.empty-state > span \{display:block/);
    expect(css).toMatch(/\.hdr-none\[data-says=small\] \.empty-state > span \{font-size:12px/);
    expect(css).toMatch(/\.hdr-none\[data-says=title\] \.empty-state > span \{display:block;position:absolute;[^}]*clip-path/);
  });

  it("has a calm sentence while nothing is read yet, and when there is no screen", async () => {
    await onPanel(undefined);
    expect(document.querySelector(".empty-state strong")?.textContent).toBe("Wird gelesen …");
    await push([]);
    expect(document.querySelector(".empty-state strong")?.textContent).toBe("Kein Bildschirm gefunden");
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it.each([
    ["on", undefined, "HDR an", "HDR on"], ["off", undefined, "HDR aus", "HDR off"],
    ["blocked", "windows", "Pausiert von Windows", "Paused by Windows"], ["blocked", "policy", "Vom Administrator gesperrt", "Blocked by the administrator"],
    ["mirrored", undefined, "Nicht bei doppeltem Bild", "Not while mirrored"], ["unknown", undefined, "Gerade nicht erkennbar", "Cannot tell right now"],
  ] as const)("has its words for %s %s", async (state, reason, german, english) => {
    for (const [language, word] of [["de", german], ["en", english]] as const) {
      setLanguage(language);
      await onPanel([left("off"), right(state, reason ? { reason } : {})], { width: 700, height: 300 });
      expect(document.querySelectorAll(".hdr-screen small")[1].textContent).toBe(word);
      cleanup();
    }
  });

  it("keeps a word only a newer PC knows as not known, never as off", async () => {
    expect(hdrScreen("a", "dimmed", { place: "left", number: 1 })?.state).toBe("unknown");
    await onPanel([left("dimmed" as Screen["state"]), right("on")], { width: 700, height: 300 });
    expect(states()).toEqual(["Monitor 1HDR an: true"]);
    expect(document.querySelector(".hdr-screen small")!.textContent).toBe("Gerade nicht erkennbar");
  });

  it("says something while it switches at every size, and speaks the name first", async () => {
    const every: [Screen["state"], Partial<Screen>, string][] = [["off", { busy: true }, "Schaltet um …"], ["mirrored", {}, "Nicht bei doppeltem Bild"], ["unknown", {}, "Gerade nicht erkennbar"], ["blocked", { reason: "policy" }, "Vom Administrator gesperrt"], ["blocked", { reason: "windows" }, "Pausiert von Windows"], ["on", {}, "HDR an"]];
    for (const [width, height] of sizes) {
      await onPanel([left("on"), right("off")], { width, height });
      for (const [state, more, whole] of every) {
        await push([left("on"), right(state, more)]);
        const place = document.querySelectorAll(".hdr-screen")[1], at = `${state} on ${width}x${height}`;
        if (!place) continue; // one button for both
        const word = place.querySelector("small")!.textContent!, name = nameOf(place);
        expect(word, at).toMatch(/\p{L}{2}/u);
        expect(name, at).toMatch(/^(Nr\. 1, )?Monitor 1, /);
        expect(name.endsWith(whole), `${at}: ${name}`).toBe(true);
        // What stands there is part of what is spoken (WCAG 2.5.3).
        expect(name.toLowerCase(), at).toContain(word.toLowerCase());
      }
      cleanup();
    }
  });

  it("shows a screen Windows holds back as switched on but not lit, and switches it off", async () => {
    answers["display.hdr"] = () => ({ id: "left", state: "off" });
    await onPanel([left("blocked", { reason: "windows" }), right("off")]);
    const held = switches()[0];
    expect([held.getAttribute("aria-checked"), held.classList.contains("on")]).toEqual(["true", false]);
    await click(held);
    expect(sent("display.hdr")).toEqual([{ id: "left", on: false }]);
  });

  it.each([
    ["blocked", "policy", "HDR ist auf diesem PC gesperrt."], ["mirrored", undefined, "HDR geht nicht, solange zwei Bildschirme dasselbe Bild zeigen."],
    ["unknown", undefined, "Windows sagt gerade nicht, ob HDR an ist. Versuch es gleich noch einmal."],
  ] as const)("is no switch while a screen is %s %s; a tap says why and sends nothing", async (state, reason, sentence) => {
    await onPanel([left(state, reason ? { reason } : {}), right("on")]);
    expect(states()).toEqual(["Monitor 1HDR an: true"]);
    const waiting = getByRole("button", /^Monitor 2, /);
    expect([waiting.getAttribute("aria-disabled"), waiting.hasAttribute("disabled")]).toEqual(["true", false]);
    await click(waiting);
    expect(fakeDeck.actions.toast.mock.calls).toEqual([[sentence]]);
    expect(sent("display.hdr")).toEqual([]);
  });
});

/** From the smallest card of a small window to a large one (the card's room, not the card). */
const sizes = [[98, 70], [100, 106], [133, 105], [165, 74], [165, 130], [230, 74], [263, 74], [344, 122], [348, 143], [474, 143], [710, 337]] as const;
describe("the sizes of the card", () => {
  it.each(["de", "en"] as const)("are the same in every state (%s)", async (language) => {
    setLanguage(language);
    const every: [Screen["state"], Partial<Screen>][] = [["on", {}], ["off", {}], ["off", { busy: true }], ["on", { busy: true }], ["blocked", { reason: "policy" }], ["blocked", { reason: "windows" }], ["mirrored", {}], ["unknown", {}]];
    const several = (state: Screen["state"], more: Partial<Screen>): Screens => five().map((s) => ({ ...s, state, ...more }));
    const kinds: ((state: Screen["state"], more: Partial<Screen>) => Screens)[] = [(state, more) => [screen("a", state, more), deck()], (state, more) => [left(state, more), right("on")], (state, more) => [left(state, more), right(state, more), deck()], several];
    for (const [width, height] of sizes) for (const hdr of kinds) {
      const shapes = new Set<string>();
      await onPanel(hdr("on", {}), { width, height });
      for (const [state, more] of every) {
        await push(hdr(state, more));
        const card = document.querySelector<HTMLElement>(".hdr-card")!;
        shapes.add(JSON.stringify([card.getAttribute("style"), card.dataset, card.querySelectorAll(".hdr-screen").length, card.querySelectorAll(".hdr-icon").length, card.querySelector(".hdr-quiet")?.textContent]));
      }
      cleanup();
      expect([...shapes], `${hdr("on", {}).length} on ${width}x${height}`).toHaveLength(1);
    }
  });
});

describe("a tap", () => {
  /** What must not change while a switch runs: every size and place. */
  const shape = () => [document.querySelector(".hdr-card")!.getAttribute("style"), document.querySelector(".hdr-card")!.getAttribute("data-look"), document.querySelectorAll(".hdr-screen").length];

  it("answers at once, then shows what the PC read, and nothing changes its size", async () => {
    let done: (answer: unknown) => void = () => undefined;
    answers["display.hdr"] = () => new Promise((resolve) => { done = resolve; });
    await onPanel([left("off"), right("on")]);
    const before = shape();
    await click(switches()[0]);
    expect(sent("display.hdr")).toEqual([{ id: "left", on: true }]);
    expect(states()).toEqual(["Monitor 2Schaltet um …: true", "Monitor 1HDR an: true"]);
    expect(switches()[0].getAttribute("aria-busy")).toBe("true");
    expect(shape()).toEqual(before);
    // The PC still says the old state while it switches: the switch does not go back and forth.
    await push([left("off", { busy: true }), right("on")]);
    expect(states()[0]).toBe("Monitor 2Schaltet um …: true");
    // A second tap would make the screen dark twice.
    await click(switches()[0]);
    expect(sent("display.hdr")).toHaveLength(1);
    await act(async () => done({ id: "left", state: "on" }));
    expect(states()).toEqual(["Monitor 2HDR an: true", "Monitor 1HDR an: true"]);
    expect(shape()).toEqual(before);
    // From here on the PC's own word counts again.
    await push([left("off"), right("on")]);
    expect(states()[0]).toBe("Monitor 2HDR aus: false");
  });

  it("goes back when it fails; the PC's sentence comes the usual way", async () => {
    // `run` shows the sentence itself and answers with nothing.
    answers["display.hdr"] = () => undefined;
    await onPanel([left("off"), right("on")]);
    await click(switches()[0]);
    expect(states()[0]).toBe("Monitor 2HDR aus: false");
    expect(sent("display.hdr")).toHaveLength(1);
    const [, , options] = fakeDeck.actions.run.mock.calls.find(([method]) => method === "display.hdr") as unknown[];
    expect(options).toBeUndefined();
  });

  it("shows a switch somebody else started without moving the knob before it is done", async () => {
    await onPanel([left("off", { busy: true }), right("on")]);
    expect(states()[0]).toBe("Monitor 2Schaltet um …: false");
    await click(switches()[0]);
    expect(sent("display.hdr")).toEqual([]);
  });

  it("leaves the other screens free to switch", async () => {
    answers["display.hdr"] = () => new Promise(() => undefined);
    await onPanel([left("off"), right("on")]);
    await click(switches()[0]);
    await click(switches()[1]);
    expect(sent("display.hdr")).toEqual([{ id: "left", on: true }, { id: "right", on: false }]);
  });
});

describe("more screens than fit", () => {
  it("shows the main one first and the rest behind +N, each at most two taps away", async () => {
    answers["display.hdr"] = (args) => ({ id: args.id, state: args.on ? "on" : "off" });
    await onPanel([...five(), { ...deck(), number: 6 }], { width: 116, height: 96 });
    const shown = switches().length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(5);
    expect(nameOf(switches()[0])).toMatch(/Monitor 4, HDR aus$/);
    const more = getByRole("button", `${5 - shown} weitere anzeigen`);
    expect(more.textContent).toBe(`+${5 - shown}`);
    await click(more);
    const sheet = getByRole("dialog");
    expect(allByRole("switch", sheet).map(nameOf)).toEqual([4, 1, 2, 3, 5].map((n) => `Monitor ${n}${n === 4 ? " · Hauptmonitor" : ""}, HDR aus`));
    expect(sheet.textContent).toContain("Monitor 6 · EmberDeckKann kein HDR");
    await click(allByRole("switch", sheet)[4]);
    expect(sent("display.hdr")).toEqual([{ id: "s5", on: true }]);
    // It stays open: with several screens somebody may want the next one.
    expect(queryByRole("dialog")).not.toBeNull();
  });

  it("is one button for the list where not even one switch fits beside it", async () => {
    await onPanel([left("on"), right("off")], { width: 98, height: 70 });
    expect(switches()).toEqual([]);
    const all = getByRole("button", "HDR, 1 von 2 an. Alle zeigen");
    expect(all.textContent).toBe("HDR1 von 2 an");
    await click(all);
    expect(allByRole("switch", getByRole("dialog"))).toHaveLength(2);
  });

  it.each([
    ["both off", [left("off"), right("off")], ["0 von 2 an"], "HDR, 0 von 2 an. Alle zeigen"],
    // "0 von 2 an" about screens nobody can read was a claim: they may well be on.
    ["not readable", [left("unknown"), right("unknown")], ["Gerade nicht erkennbar", "Unklar"], /^HDR, (Unklar, )?Gerade nicht erkennbar\. Alle zeigen$/],
    ["blocked", [left("blocked", { reason: "policy" }), right("blocked", { reason: "policy" })], ["Vom Administrator gesperrt", "Gesperrt"], /^HDR, (Gesperrt, )?Vom Administrator gesperrt\. Alle zeigen$/],
    ["held back", [left("blocked", { reason: "windows" }), right("blocked", { reason: "windows" })], ["Pausiert von Windows", "Pausiert"], /^HDR, (Pausiert, )?Pausiert von Windows\. Alle zeigen$/],
    ["on and not readable", [left("on"), right("unknown")], ["Alle zeigen"], "HDR. Alle zeigen"],
    ["off and duplicated", [left("off"), right("mirrored")], ["Alle zeigen"], "HDR. Alle zeigen"],
    ["one switching", [left("on"), right("off", { busy: true })], ["Schaltet um …", "Moment …", "Moment"], /^HDR, (Moment( …)?, )?Schaltet um …\. Alle zeigen$/],
  ] as [string, Screens, string[], string | RegExp][])("that button says what is true of all of them: %s", async (_, hdr, words, name) => {
    await onPanel(hdr, { width: 98, height: 70 });
    const all = getByRole("button", name);
    expect(words).toContain(all.querySelector("small")!.textContent);
  });

  it("shows on that button that a screen from its list is being switched", async () => {
    answers["display.hdr"] = () => new Promise(() => undefined);
    await onPanel([left("on"), right("off")], { width: 98, height: 70 });
    await click(getByRole("button", "HDR, 1 von 2 an. Alle zeigen"));
    await click(allByRole("switch", getByRole("dialog"))[0]);
    expect(getByRole("button", /^HDR, .*Schaltet um …\. Alle zeigen$/)).not.toBeNull();
  });

  it("keeps the order the screens stand in where all of them fit", async () => {
    await onPanel(five(), { width: 900, height: 400 });
    expect(switches().map(nameOf)).toEqual([1, 2, 3, 4, 5].map((n) => `Monitor ${n}, HDR aus`));
    expect(document.querySelector(".plus-chip")).toBeNull();
  });
});

describe("the HDR card on a phone or tablet", () => {
  it("is the same card with the right PC-Steuerung, by handles, and reads the PC itself", async () => {
    answers["display.list"] = () => told([left("off", { id: "h1" }), right("on", { id: "h2" }), { ...deck(), id: "h3" }]);
    answers["display.hdr"] = () => ({ state: "on", id: "h1" });
    await onDevice();
    expect(sent("display.list")[0]).toEqual({ widget: "w-hdr", hdr: true });
    expect(switches().map(nameOf)).toEqual(["Monitor 2, HDR aus", "Monitor 1, HDR an"]);
    await click(switches()[0]);
    expect(sent("display.hdr")).toEqual([{ widget: "w-hdr", id: "h1", on: true }]);
    expect(states()[0]).toBe("Monitor 2HDR an: true");
  });

  it("never lets an answer from before the switch bring the old state back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let late: (answer: unknown) => void = () => undefined, hold = false;
    answers["display.list"] = () => hold ? new Promise((resolve) => { late = resolve; }) : told([left("off", { id: "h1" }), right("on", { id: "h2" })]);
    answers["display.hdr"] = () => ({ state: "on", id: "h1" });
    await onDevice();
    hold = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(5200); });
    const old = late;
    await click(switches()[0]);
    await act(async () => { old(told([left("off", { id: "h1" }), right("on", { id: "h2" })])); });
    expect(states()[0]).toBe("Monitor 2HDR an: true");
  });

  it("no longer claims a state after the PC did not answer for a while", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let silent = false;
    answers["display.list"] = () => silent ? undefined : told([left("off", { id: "h1" }), right("on", { id: "h2" })]);
    await onDevice();
    silent = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
    expect(switches()).toEqual([]);
    expect(document.querySelectorAll(".hdr-screen small")[0].textContent).toBe("Gerade nicht erkennbar");
    silent = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(5200); });
    expect(states()).toEqual(["Monitor 2HDR aus: false", "Monitor 1HDR an: true"]);
  });

  it("says that nobody answered instead of claiming that there is no screen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await onDevice();
    const says = () => document.querySelector(".device-empty strong")?.textContent;
    expect(says()).toBe("Wird gelesen …");
    await act(async () => { await vi.advanceTimersByTimeAsync(16_000); });
    expect(says()).toBe("PC antwortet nicht");
    answers["display.list"] = () => told([left("off", { id: "h1" }), right("on", { id: "h2" })]);
    await act(async () => { await vi.advanceTimersByTimeAsync(5200); });
    expect(states()).toEqual(["Monitor 2HDR aus: false", "Monitor 1HDR an: true"]);
    // An answer that really names no screen is another matter.
    answers["display.list"] = () => told([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(5200); });
    expect(says()).toBe("Kein Bildschirm gefunden");
  });

  it("asks the PC only while somebody can see it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    answers["display.list"] = () => told([left("off", { id: "h1" }), right("on", { id: "h2" })]);
    await onDevice();
    const asked = () => sent("display.list").length, wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const first = asked();
    await wait(10_500);
    expect(asked()).toBe(first + 2);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await wait(60_000);
    expect(asked()).toBe(first + 2);
    hidden.mockReturnValue(false);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(asked()).toBe(first + 3);
    cleanup();
    await wait(60_000);
    expect(asked()).toBe(first + 3);
  });

  it("is the usual calm tile without the right, and asks the PC for nothing", async () => {
    for (const rights of [{ pcControl: false }, { tier: "view" as const }]) {
      await onDevice("remote", rights);
      expect(document.querySelector<HTMLElement>(".remote-placeholder")?.dataset.kind).toBe("not-shared");
      expect(switches()).toEqual([]);
      expect(fakeDeck.actions.run).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("is only looked at in the PC's picture of a device: a tap sends nothing", async () => {
    answers["display.list"] = () => told([left("off"), right("on")]);
    await onDevice("preview");
    await click(switches()[0]);
    expect(sent("display.hdr")).toEqual([]);
    expect(states()[0]).toBe("Monitor 2HDR aus: false");
  });

  it("opens the rest in the sheet of the other cards", async () => {
    answers["display.list"] = () => told(five());
    await onDevice("remote", {}, { width: 116, height: 96 });
    await click(getByRole("button", /weitere anzeigen$/));
    expect(document.querySelector(".widget-sheet")).not.toBeNull();
    expect(allByRole("switch", getByRole("dialog"))).toHaveLength(5);
  });
});

describe("what the card leaves out on purpose", () => {
  it("has no settings of its own and no tile in the PC controls", async () => {
    expect(controlTiles).not.toContain("hdr");
    expect(newWidget("hdr").config).toEqual({});
    asRole("panel");
    const profile = defaultProfile();
    profile.layouts.standard = [{ id: "p1", name: "Start", widgets: [widget] }];
    fakeDeck.reset({ profile });
    await render(<WidgetSettings mode="standard" pageId="p1" widget={widget} onClose={vi.fn()} onPage={vi.fn()} />);
    expect(document.querySelector(".u-primary")!.textContent).toBe("");
  });

  it("switches only what was tapped, and nothing back when it goes away", async () => {
    answers["display.hdr"] = (args) => ({ id: args.id, state: args.on ? "on" : "off" });
    await onPanel([left("off"), right("on")]);
    await click(switches()[0]);
    await push([left("on"), right("off")]);
    cleanup();
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "display.hdr").map(([, args]) => args)).toEqual([{ id: "left", on: true }]);
    // The two commands it knows, and no word about games.
    const code = readdirSync(__dirname).filter((file) => /\.tsx?$/.test(file) && !file.includes(".test.")).map((file) => readFileSync(join(__dirname, file), "utf8")).join("\n");
    expect([...new Set([...code.matchAll(/run\("([\w.]+)"/g)].map(([, method]) => method))].sort()).toEqual(["display.hdr", "display.list"]);
    expect(code).not.toMatch(/\bgames?\b|spiel/i);
  });
});
