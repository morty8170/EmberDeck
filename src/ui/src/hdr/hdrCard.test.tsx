// The HDR card (HdrCard.tsx) on the PC, on a phone or tablet and in the PC's picture of one: one switch per screen that can do
// HDR, its words in every state, an answer at once, the way back when it fails, and nothing sent that is not allowed. Invented
// screens; nothing is switched.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteGate } from "../remote/RemoteWidgets";
import { RemoteLinkContext } from "../remote/useLink";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { Snapshot, Widget } from "../types";
import { clearRefused, RefusalTextContext, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { WidgetContent } from "../widgets";

type Screens = NonNullable<Snapshot["hdr"]>;
type Screen = Screens[number];
const widget: Widget = { id: "w-hdr", kind: "hdr", x: 0, y: 0, w: 4, h: 2, config: {} };
const screen = (id: string, state: Screen["state"], more: Partial<Screen> = {}): Screen => ({ id, state, place: "only", number: 1, ...more });
const left = (state: Screen["state"], more: Partial<Screen> = {}) => screen("left", state, { place: "left", number: 2, ...more });
const right = (state: Screen["state"], more: Partial<Screen> = {}) => screen("right", state, { place: "right", number: 1, main: true, ...more });
const deck = (state: Screen["state"] = "unsupported") => screen("deck", state, { place: "deck", number: 3 });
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
const told = (screens: Screens) => ({ oledActive: false, oledTarget: null, monitors: screens.map(({ state, ...rest }) => ({ ...rest, label: `Display ${rest.number}`, primary: false, panel: rest.place === "deck", hdr: state })) });

beforeEach(() => { localStorage.clear(); clearRefused(); setLanguage("de"); answers = {}; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); setLanguage("de"); });

describe("the HDR card on the PC", () => {
  it("has one switch per screen that can do HDR, named by its place, with one word below", async () => {
    await onPanel([left("off"), right("on")]);
    expect(states()).toEqual(["LinksHDR aus: false", "RechtsHDR an: true"]);
    expect(switches().map(nameOf)).toEqual(["Links, HDR aus", "Rechts, HDR an"]);
    expect(document.querySelectorAll(".hdr-screen svg.lucide")).toHaveLength(2);
    cleanup();
    setLanguage("en");
    await onPanel([left("off"), right("on")]);
    expect(switches().map(nameOf)).toEqual(["Left, HDR off", "Right, HDR on"]);
  });

  it("is one large switch when only one screen can, and says quietly which one cannot", async () => {
    await onPanel([screen("a", "off", { main: true }), deck()]);
    expect(switches()).toHaveLength(1);
    expect(document.querySelector(".hdr-card")!.hasAttribute("data-one")).toBe(true);
    expect(switches()[0].textContent).toContain("HauptbildschirmHDR aus");
    // The other one is no switch: in the card's name, and as a line where there is room for it.
    expect(getByRole("group").getAttribute("aria-label")).toBe("HDR. EmberDeck: kann kein HDR");
    cleanup();
    await onPanel([screen("a", "off", { main: true }), deck()], { width: 420, height: 260 });
    expect(document.querySelector(".hdr-quiet")?.textContent).toBe("EmberDeck: kann kein HDR");
    expect(switches()).toHaveLength(1);
  });

  it("keeps the line out of a card without room for it, but in its tooltip and its name", async () => {
    await onPanel([left("off"), right("off"), deck()], { width: 170, height: 96 });
    expect(document.querySelector(".hdr-quiet")).toBeNull();
    const group = getByRole("group");
    expect([group.title, group.getAttribute("aria-label")]).toEqual(["EmberDeck: kann kein HDR", "HDR. EmberDeck: kann kein HDR"]);
  });

  it("says calmly that no screen can, and which ones were looked at", async () => {
    await onPanel([left("unsupported"), right("unsupported"), deck()]);
    const empty = document.querySelector(".empty-state")!;
    expect(empty.querySelector("strong")?.textContent).toBe("Kein Bildschirm kann HDR");
    expect(empty.querySelector("span")?.textContent).toBe("Geprüft: Links, Rechts, EmberDeck. Bei manchen muss HDR erst im eigenen Menü eingeschaltet werden.");
    expect(document.querySelectorAll("button")).toHaveLength(0);
    cleanup();
    await onPanel([screen("a", "unsupported")]);
    expect(document.querySelector(".empty-state strong")?.textContent).toBe("Dein Bildschirm kann kein HDR");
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
    expect(states()).toEqual(["RechtsHDR an: true"]);
    const waiting = getByRole("button", /^Links, /);
    expect([waiting.getAttribute("aria-disabled"), waiting.hasAttribute("disabled")]).toEqual(["true", false]);
    await click(waiting);
    expect(fakeDeck.actions.toast.mock.calls).toEqual([[sentence]]);
    expect(sent("display.hdr")).toEqual([]);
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
    expect(states()).toEqual(["LinksSchaltet um …: true", "RechtsHDR an: true"]);
    expect(switches()[0].getAttribute("aria-busy")).toBe("true");
    expect(shape()).toEqual(before);
    // The PC still says the old state while it switches: the switch does not go back and forth.
    await push([left("off", { busy: true }), right("on")]);
    expect(states()[0]).toBe("LinksSchaltet um …: true");
    // A second tap would make the screen dark twice.
    await click(switches()[0]);
    expect(sent("display.hdr")).toHaveLength(1);
    await act(async () => done({ id: "left", state: "on" }));
    expect(states()).toEqual(["LinksHDR an: true", "RechtsHDR an: true"]);
    expect(shape()).toEqual(before);
    // From here on the PC's own word counts again.
    await push([left("off"), right("on")]);
    expect(states()[0]).toBe("LinksHDR aus: false");
  });

  it("goes back when it fails; the PC's sentence comes the usual way", async () => {
    // `run` shows the sentence itself and answers with nothing.
    answers["display.hdr"] = () => undefined;
    await onPanel([left("off"), right("on")]);
    await click(switches()[0]);
    expect(states()[0]).toBe("LinksHDR aus: false");
    expect(sent("display.hdr")).toHaveLength(1);
    const [, , options] = fakeDeck.actions.run.mock.calls.find(([method]) => method === "display.hdr") as unknown[];
    expect(options).toBeUndefined();
  });

  it("shows a switch somebody else started without moving the knob before it is done", async () => {
    await onPanel([left("off", { busy: true }), right("on")]);
    expect(states()[0]).toBe("LinksSchaltet um …: false");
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
    await onPanel([...five(), deck()], { width: 116, height: 96 });
    const shown = switches().length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(5);
    expect(nameOf(switches()[0])).toMatch(/Bildschirm 4, HDR aus$/);
    const more = getByRole("button", `${5 - shown} weitere anzeigen`);
    expect(more.textContent).toBe(`+${5 - shown}`);
    await click(more);
    const sheet = getByRole("dialog");
    expect(allByRole("switch", sheet).map(nameOf)).toEqual([4, 1, 2, 3, 5].map((n) => `Bildschirm ${n}, HDR aus`));
    expect(sheet.textContent).toContain("EmberDeckKann kein HDR");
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

  it("keeps the order the screens stand in where all of them fit", async () => {
    await onPanel(five(), { width: 900, height: 400 });
    expect(switches().map(nameOf)).toEqual([1, 2, 3, 4, 5].map((n) => `Bildschirm ${n}, HDR aus`));
    expect(document.querySelector(".plus-chip")).toBeNull();
  });
});

describe("the HDR card on a phone or tablet", () => {
  it("is the same card with the right PC-Steuerung, by handles, and reads the PC itself", async () => {
    answers["display.list"] = () => told([left("off", { id: "h1" }), right("on", { id: "h2" }), { ...deck(), id: "h3" }]);
    answers["display.hdr"] = () => ({ state: "on", id: "h1" });
    await onDevice();
    expect(sent("display.list")[0]).toEqual({ widget: "w-hdr", hdr: true });
    expect(switches().map(nameOf)).toEqual(["Links, HDR aus", "Rechts, HDR an"]);
    await click(switches()[0]);
    expect(sent("display.hdr")).toEqual([{ widget: "w-hdr", id: "h1", on: true }]);
    expect(states()[0]).toBe("LinksHDR an: true");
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
    expect(states()[0]).toBe("LinksHDR an: true");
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
    expect(states()).toEqual(["LinksHDR aus: false", "RechtsHDR an: true"]);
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
    expect(states()[0]).toBe("LinksHDR aus: false");
  });

  it("opens the rest in the sheet of the other cards", async () => {
    answers["display.list"] = () => told(five());
    await onDevice("remote", {}, { width: 116, height: 96 });
    await click(getByRole("button", /weitere anzeigen$/));
    expect(document.querySelector(".widget-sheet")).not.toBeNull();
    expect(allByRole("switch", getByRole("dialog"))).toHaveLength(5);
  });
});
