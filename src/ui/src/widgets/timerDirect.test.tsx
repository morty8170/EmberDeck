// The timer on a phone or tablet ("Das Ding selbst ist der Knopf"): the ring starts, pauses, sets the minutes and ends the
// alarm, buttons beside or under it do the same, a small card is the button itself, and a sheet has all functions – one
// look for the kitchen timer (right „PC-Steuerung“) and the music sleep timer (tier „Bedienen“). Without the right a tap
// names the way to it; the preview never sends; the PC's own look comes on a device only where a person asked for it; and
// the PC's panel is unchanged. What fits where is timerPlan.test.ts. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { TimerWidget } from "../extraWidgets";
import { setLanguage } from "../i18n";
import { forgetTimers, takeTimers } from "../kitchenTimer";
import { defaultProfile, newWidget } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { SleepTimerWidget } from "../SleepTimer";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render, settle } from "../test/dom";
import { labelsMissingInName } from "../test/labelInName";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, Widget } from "../types";
import { RefusalTextContext, WidgetIdContext } from "../widgetContext";
import { forgetHintsForTests } from "./direct/OnceHint";

const kitchen: Widget = { ...newWidget("timer"), id: "w-timer", config: {} };
const way = "Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → PC-Steuerung freigeben.";
const link = (rights: Partial<LinkState>): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["media"], secure: false,
    tier: "control", name: "Demo-Pixel", pcControl: true, lastConnected: null, everOpen: true, identify: null, ...rights } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};

interface Setup { role: HostRole; form?: DeviceLayout["form"]; mode?: DeviceLayout["controlMode"]; width?: number; height?: number; rights?: Partial<LinkState>; sleep?: boolean; name?: string; config?: Widget["config"]; snapshot?: Partial<Snapshot> }
/** The timer widget in a card of `width` × `height` px on a device with a layout of `form`. A sheet has a phone's width. */
async function timer({ role, form = "phone", mode, width = 180, height = 180, rights = {}, sleep = false, name, config = {}, snapshot = {} }: Setup) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(mode ? { controlMode: mode } : {}) }];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...snapshot } as Snapshot });
  const inSheet = (el: HTMLElement) => !!el.closest(".widget-sheet");
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return inSheet(this) ? 328 : width; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return inSheet(this) ? 380 : height; });
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(rights)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <WidgetIdContext.Provider value={kitchen.id}>
        <div className="app"><div className="grid-stack-item-content">{sleep ? <SleepTimerWidget name={name} /> : <TimerWidget widget={{ ...kitchen, config: { ...config, title: name } }} />}</div></div>
      </WidgetIdContext.Provider>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
/** The PC's answer: the timer as it is now (25 minutes, standing). */
const takes = (state: Record<string, unknown>) => act(async () => { takeTimers({ now: Date.now(), timers: { [kitchen.id]: { duration: 1500, end: null, remaining: 1500, dndSet: false, rang: null, ringing: null, recent: [], ...state } } }); });
const runningFor = (seconds: number, state: Record<string, unknown> = {}) => takes({ end: Date.now() + seconds * 1000, ...state });

const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const stage = () => card().querySelector<HTMLElement>(".timer-stage")!;
const ring = () => card().querySelector<HTMLElement>(".timer-ring")!;
const dial = () => queryByRole("slider");
const time = () => card().querySelector<HTMLElement>(".timer-middle strong")!;
/** The filled part of the ring, 0…1. */
const fill = () => parseFloat(card().querySelector(".timer-fill")?.getAttribute("stroke-dasharray") ?? "0");
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
const names = (scope: ParentNode = card()) => allByRole("button", scope).map(nameOf);
const said = (el: Element) => (el.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
const runs = (prefix: string) => fakeDeck.actions.run.mock.calls.filter(([method]) => method.startsWith(prefix) && method !== "timer.read").map(([method, args]) => [method, args]);
/** A finger on an element: its events, and the click the browser makes of a tap (detail 1). */
const pointer = (el: Element, type: string, x: number, y: number) => act(async () => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, isPrimary: true, pointerType: "touch", button: 0 })); });
const tap = async (el: Element) => { await pointer(el, "pointerdown", 50, 10); await pointer(el, "pointerup", 50, 10); await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); }); await settle(); };
/** A long press as the browser reports it as well (the context menu of a hold, Shift+F10). */
const hold = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); }); await settle(); };

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); forgetTimers(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); setLanguage("de"); });

describe("the kitchen timer on the PC's panel", () => {
  it("is unchanged: no dial, nothing measured or marked", async () => {
    await timer({ role: "panel" });
    expect(document.querySelector(".timer-widget")).not.toBeNull();
    expect(getByRole("button", "Timer starten").classList.contains("play-button")).toBe(true);
    expect(dial()).toBeNull();
    expect(document.querySelector(".timer-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });
});

describe("the kitchen timer on a phone or tablet", () => {
  it("has a ring that is the dial for the minutes, and buttons that start, go on and reset", async () => {
    await timer({ role: "remote" });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".timer-widget")).toBeNull();
    expect(time().textContent).toBe("25:00");
    const minutes = dial()!;
    expect(minutes.getAttribute("aria-label")).toBe("Timer-Minuten");
    expect(minutes.getAttribute("aria-valuenow")).toBe("25");
    expect(minutes.getAttribute("aria-valuetext")).toBe("25 Minuten");
    // The dial's keys set a new length (the host keeps it, as the presets do).
    await key(minutes, "ArrowUp");
    expect(runs("timer.")).toEqual([["timer.set", { widget: kitchen.id, minutes: 26 }]]);
    fakeDeck.actions.run.mockClear();
    await click(getByRole("button", "Timer starten"));
    expect(runs("timer.")).toEqual([["timer.start", { widget: kitchen.id }]]);
    // At its full length there is nothing to reset; once it ran there is.
    expect(queryByRole("button", "Zurücksetzen")).toBeNull();
    await takes({ remaining: 900 });
    fakeDeck.actions.run.mockClear();
    await click(getByRole("button", "Timer fortsetzen"));
    await click(getByRole("button", "Zurücksetzen"));
    expect(runs("timer.")).toEqual([["timer.start", { widget: kitchen.id }], ["timer.reset", { widget: kitchen.id }]]);
  });

  it("starts with a tap on the ring, pauses with it while it runs, and the dial waits until it stops", async () => {
    await timer({ role: "remote" });
    await tap(ring());
    expect(runs("timer.")).toEqual([["timer.start", { widget: kitchen.id }]]);
    await runningFor(300, { duration: 600 });
    fakeDeck.actions.run.mockClear();
    expect(time().textContent).toBe("5:00");
    expect(dial()!.getAttribute("aria-disabled")).toBe("true");
    await key(dial()!, "ArrowUp");
    expect(runs("timer.")).toEqual([]);
    await tap(ring());
    await click(getByRole("button", "Pause"));
    expect(runs("timer.")).toEqual([["timer.pause", { widget: kitchen.id }], ["timer.pause", { widget: kitchen.id }]]);
  });

  it("sets the minutes with a finger that turns the ring: they show while it turns and are sent once, at the end", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, toJSON: () => ({}) } as DOMRect);
    await timer({ role: "remote" });
    await pointer(ring(), "pointerdown", 50, 0);
    await pointer(ring(), "pointermove", 100, 50); // a quarter: a quarter of an hour more
    expect(time().textContent).toBe("40:00");
    expect(fill()).toBeCloseTo(40 / 60);
    expect(runs("timer.")).toEqual([]);
    await pointer(ring(), "pointerup", 100, 50);
    expect(runs("timer.")).toEqual([["timer.set", { widget: kitchen.id, minutes: 40 }]]);
    // They stay until the PC has them, instead of jumping back for the way there and back.
    expect(time().textContent).toBe("40:00");
    await takes({ duration: 2400, remaining: 2400 });
    expect(time().textContent).toBe("40:00");
    expect(dial()!.getAttribute("aria-valuenow")).toBe("40");
  });

  it("shows the set minutes on the standing ring (one turn an hour, as the sleep timer), the time left once it ran", async () => {
    await timer({ role: "remote" });
    expect(fill()).toBeCloseTo(25 / 60);
    // Paused after 5 of 10 minutes: half of the ring.
    await takes({ duration: 600, remaining: 300 });
    expect(fill()).toBeCloseTo(.5);
    // More than an hour is a whole ring.
    await takes({ duration: 7200, remaining: 7200 });
    expect(fill()).toBe(1);
  });

  it("keeps a timer longer than the dial's two hours (set on the PC) on its value, never sending a jump", async () => {
    await timer({ role: "remote" });
    await takes({ duration: 180 * 60, remaining: 180 * 60 });
    expect(time().textContent).toBe("180:00");
    expect(dial()!.getAttribute("aria-valuenow")).toBe("180");
    expect(Number(dial()!.getAttribute("aria-valuemax"))).toBeGreaterThanOrEqual(180);
    await key(dial()!, "ArrowUp");
    // The next key counts from the minutes just set, also before the PC answered.
    await key(dial()!, "ArrowDown");
    await key(dial()!, "ArrowDown");
    expect(runs("timer.")).toEqual([181, 180, 179].map((minutes) => ["timer.set", { widget: kitchen.id, minutes }]));
  });

  it("offers every function on a card with room: the lengths while it stands, steps while it runs", async () => {
    await timer({ role: "remote", width: 336, height: 324 });
    expect(names()).toEqual(["Timer starten", "Eigene Zeit", "5 min", "15 min", "25 min", "45 min"]);
    expect(allByRole("button", card()).map((b) => b.getAttribute("aria-pressed"))).toEqual([null, null, "false", "false", "true", "false"]);
    await click(getByRole("button", "45 min"));
    await runningFor(300);
    expect(names()).toEqual(["Pause", "Zurücksetzen", "+1 min", "+5 min", "+10 min", "+15 min"]);
    await click(getByRole("button", "+10 min"));
    expect(runs("timer.")).toEqual([["timer.set", { widget: kitchen.id, minutes: 45 }], ["timer.extend", { widget: kitchen.id, minutes: 10 }]]);
  });

  it("says when it rings on this device's clock, that it is silent, and what it is when it stands", async () => {
    await timer({ role: "remote", width: 336, height: 660 });
    const line = () => [...card().querySelectorAll(".timer-line")].map((el) => el.textContent);
    expect(line()).toEqual(["Timer"]);
    const end = new Date(Date.now() + 754_000), at = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
    await takes({ end: end.getTime(), dndSet: true });
    expect(line()).toEqual([`Klingelt um ${at}`, "Nicht stören"]);
    await takes({ remaining: 754 });
    expect(line()).toEqual(["Pausiert"]);
    expect(time().textContent).toBe("12:34");
  });

  it("shows the name a person gave the card, unless the card hides its title", async () => {
    await timer({ role: "remote", name: "Nudeln" });
    expect(card().querySelector(".timer-line")?.textContent).toBe("Nudeln");
    cleanup();
    await timer({ role: "remote", name: "Nudeln", config: { hideTitle: true } });
    expect(card().textContent).not.toContain("Nudeln");
  });

  it("names the way to „PC-Steuerung“ instead of sending without it", async () => {
    await timer({ role: "remote", rights: { pcControl: false } });
    await click(getByRole("button", "Timer starten"));
    await key(dial()!, "ArrowUp");
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(2);
    // Refused minutes never show as if they were set.
    expect(dial()!.getAttribute("aria-valuenow")).toBe("25");
    await takes({ remaining: 900 });
    await click(getByRole("button", "Zurücksetzen"));
    expect(runs("timer.")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(3);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(way);
  });

  it("shows the dial in the device centre's preview but never sends", async () => {
    await timer({ role: "preview" });
    expect(dial()).not.toBeNull();
    await click(getByRole("button", "Timer starten"));
    await key(dial()!, "ArrowUp");
    await tap(ring());
    expect(runs("timer.")).toEqual([]);
  });

  it("opens the own-time sheet on a real paired phone and starts the timer with the length", async () => {
    await timer({ role: "remote" });
    expect(sheet()).toBeNull();
    await click(getByRole("button", "Eigene Zeit"));
    expect(sheet()).not.toBeNull();
    await click(getByRole("button", "Starten"));
    expect(sheet()).toBeNull();
    expect(runs("timer.").map(([method]) => method)).toContain("timer.set");
  });

  it("opens the sheet in the device centre's preview too (a picker sends nothing), and its Start sends nothing there", async () => {
    await timer({ role: "preview" });
    await click(getByRole("button", "Eigene Zeit"));
    expect(sheet()).not.toBeNull();
    await click(getByRole("button", "Starten"));
    expect(sheet()).toBeNull();
    expect(runs("timer.")).toEqual([]);
  });

  it("names the way to „PC-Steuerung“ instead of opening the sheet without the right", async () => {
    await timer({ role: "remote", rights: { pcControl: false } });
    await click(getByRole("button", "Eigene Zeit"));
    expect(sheet()).toBeNull();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
  });

  it("says once how to set the minutes, in a row of its own, and stops when the ring was turned", async () => {
    await timer({ role: "remote", width: 336, height: 436 });
    const hint = () => card().querySelector(".timer-hint")?.textContent;
    expect(hint()).toContain("Minuten am Ring einstellen");
    await key(dial()!, "ArrowUp");
    expect(hint()).toBeUndefined();
    cleanup();
    await timer({ role: "remote", width: 336, height: 436 });
    expect(hint()).toBeUndefined();
  });
});

describe("a small timer card", () => {
  const small = { role: "remote", width: 104, height: 100 } as const;

  it("is one button that starts and pauses, says the time and does not turn", async () => {
    await timer(small);
    expect(stage().dataset.form).toBe("card");
    expect(dial()).toBeNull();
    const button = getByRole("button", "Timer starten");
    expect(said(button)).toEqual(["25:00", "25 Minuten"]);
    await tap(button);
    expect(runs("timer.")).toEqual([["timer.start", { widget: kitchen.id }]]);
    await runningFor(300);
    fakeDeck.actions.run.mockClear();
    expect(said(getByRole("button", "Pause"))[0]).toBe("5:00");
    // The room beside the round ring is the button as well.
    await tap(stage());
    expect(runs("timer.")).toEqual([["timer.pause", { widget: kitchen.id }]]);
  });

  it("opens all functions with a long press, or with a button for the keyboard and screen readers", async () => {
    await timer(small);
    expect(names()).toEqual(["Timer starten", "Alle Timer-Funktionen"]);
    await hold(getByRole("button", "Timer starten"));
    expect(names(sheet()!.querySelector(".timer-stage")!)).toEqual(["Timer starten", "Eigene Zeit", "5 min", "15 min", "25 min", "45 min"]);
    // The hold is no tap.
    expect(runs("timer.")).toEqual([]);
    await click(getByRole("button", "15 min", sheet()!));
    expect(runs("timer.")).toEqual([["timer.set", { widget: kitchen.id, minutes: 15 }]]);
    // Started there: back to the card.
    await click(getByRole("button", "Timer starten", sheet()!));
    await runningFor(900, { duration: 900 });
    await settle();
    expect(sheet()).toBeNull();
    await click(getByRole("button", "Alle Timer-Funktionen"));
    expect(names(sheet()!.querySelector(".timer-stage")!)).toEqual(["Pause", "Zurücksetzen", "+1 min", "+5 min", "+10 min", "+15 min"]);
  });

  it("a card that shows every function has no second place for them", async () => {
    await timer({ role: "remote", width: 336, height: 324 });
    expect(queryByRole("button", "Alle Timer-Funktionen")).toBeNull();
    await hold(ring());
    expect(sheet()).toBeNull();
  });
});

describe("the alarm of the kitchen timer", () => {
  it("is ended by a tap anywhere on the card, and that tap never starts the timer again", async () => {
    for (const size of [{ width: 104, height: 100 }, { width: 180, height: 180 }, { width: 336, height: 324 }]) {
      forgetTimers();
      await timer({ role: "remote", ...size });
      await takes({ ringing: Date.now() - 1000 });
      // The small card says what a tap does instead of the time that is over.
      expect(time().textContent).toBe(size.width === 104 ? "Alarm aus" : "0:00");
      expect(getByRole("alert").textContent).toBe("Abgelaufen");
      expect(queryByRole("button", "Timer starten")).toBeNull();
      await tap(stage());
      expect(runs("timer.")).toEqual([["timer.dismiss", { widget: kitchen.id }]]);
      // Whoever ended it, here or on the PC: a tap that was on its way to the alarm starts nothing.
      await tap(size.width === 104 ? stage() : ring());
      await click(getByRole("button", "Timer starten"));
      expect(runs("timer.start")).toEqual([]);
      const later = performance.now() + 1000;
      vi.spyOn(performance, "now").mockImplementation(() => later);
      await click(getByRole("button", "Timer starten"));
      expect(runs("timer.start")).toHaveLength(1);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("has a button that says what it does, on every size of card", async () => {
    // (Among them a low wide one, where its other buttons are so narrow that they show their symbols alone.)
    for (const [width, height] of [[104, 100], [180, 180], [336, 324], [251, 128], [104, 437]]) for (const [language, name, words] of [["de", "Alarm beenden", /Alarm (beenden|aus)/], ["en", "End alarm", /End alarm|Stop/]] as const) {
      forgetTimers();
      setLanguage(language);
      await timer({ role: "remote", width, height });
      await takes({ ringing: Date.now() - 1000 });
      const button = allByRole("button", card())[0];
      expect(nameOf(button)).toContain(name);
      expect(button.textContent, `${language}, ${width}×${height}`).toMatch(words);
      expect(labelsMissingInName(card(), ".timer-middle")).toEqual([]);
      await click(button);
      expect(runs("timer.")).toEqual([["timer.dismiss", { widget: kitchen.id }]]);
      cleanup();
      vi.restoreAllMocks();
    }
  });

  it("is silenced on a device that only views, without sending and without a refusal", async () => {
    await timer({ role: "remote", rights: { tier: "view", pcControl: false } });
    await takes({ ringing: Date.now() - 1000 });
    await click(getByRole("button", "Alarm beenden"));
    expect(runs("timer.")).toEqual([]);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    expect(queryByRole("alert")).toBeNull();
  });
});

describe("the kitchen timer with the PC's controls on a device", () => {
  it("shows them only where a person asked for them and the card has their room", async () => {
    await timer({ role: "remote", form: "tablet", width: 400, height: 460 });
    expect(card().dataset.controlStyle).toBe("direct");
    cleanup();
    await timer({ role: "remote", form: "tablet", mode: "buttons", width: 400, height: 460 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(dial()).toBeNull();
    expect(document.querySelector(".timer-widget")).not.toBeNull();
    cleanup();
    await timer({ role: "remote", form: "tablet", mode: "buttons", width: 180, height: 140 });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".timer-stage")).not.toBeNull();
  });
});

describe("the music sleep timer", () => {
  const running = { active: true, mode: "time" as const, paused: false, endsAt: Date.now() + 20 * 60_000, left: 1200, total: 1800, fade: 60, fading: false };
  const playing = { media: { ...emptySnapshot.media, available: true, playing: true } } as Partial<Snapshot>;

  it("is unchanged on the PC's panel", async () => {
    await timer({ role: "panel", sleep: true });
    expect(dial()).toBeNull();
    expect(document.querySelector(".timer-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });

  it("sets its minutes on the dial and starts with its button or a tap on the ring", async () => {
    await timer({ role: "remote", sleep: true });
    expect(card().dataset.controlStyle).toBe("direct");
    const minutes = dial()!;
    expect(minutes.getAttribute("aria-label")).toBe("Sleep-Timer-Minuten");
    expect(minutes.getAttribute("aria-valuenow")).toBe("30");
    expect(fill()).toBeCloseTo(.5);
    await key(minutes, "ArrowUp");
    // Chosen on the device; nothing runs until it is started.
    expect(runs("sleep.")).toEqual([]);
    await click(getByRole("button", "Sleep-Timer 35 Minuten starten"));
    await tap(ring());
    expect(runs("sleep.")).toEqual([1, 2].map(() => ["sleep.start", { mode: "time", minutes: 35, fade: 60 }]));
  });

  it("pauses and ends with its buttons while it runs", async () => {
    await timer({ role: "remote", sleep: true, snapshot: { sleepTimer: running } });
    expect(dial()!.getAttribute("aria-disabled")).toBe("true");
    await click(getByRole("button", "Sleep-Timer anhalten"));
    await click(getByRole("button", "Sleep-Timer beenden"));
    expect(runs("sleep.")).toEqual([["sleep.pause", undefined], ["sleep.cancel", undefined]]);
    cleanup();
    await timer({ role: "remote", sleep: true, snapshot: { sleepTimer: { ...running, paused: true, endsAt: null } } });
    await click(getByRole("button", "Sleep-Timer fortsetzen"));
    expect(runs("sleep.")).toEqual([["sleep.resume", undefined]]);
  });

  it("offers the lengths and the end of the track on a card with room, the steps while it runs", async () => {
    await timer({ role: "remote", sleep: true, width: 336, height: 436, snapshot: playing });
    expect(names().slice(0, 7)).toEqual(["Sleep-Timer 30 Minuten starten", "Eigene Zeit", "15 min", "30 min", "45 min", "60 min", "Nach diesem Titel"]);
    await click(getByRole("button", "45 min"));
    expect(runs("sleep.")).toEqual([]);
    expect(time().textContent).toBe("45:00");
    await click(getByRole("button", "Nach diesem Titel"));
    expect(runs("sleep.")).toEqual([["sleep.start", { mode: "track", minutes: 0, fade: 60 }]]);
    cleanup();
    await timer({ role: "remote", sleep: true, width: 336, height: 436, snapshot: { sleepTimer: running } });
    // Nothing plays: there is no track to wait for.
    expect(getByRole("button", "Nach diesem Titel").hasAttribute("disabled")).toBe(true);
    await click(getByRole("button", "+15 min"));
    expect(runs("sleep.")).toEqual([["sleep.extend", { minutes: 15 }]]);
  });

  it("has all functions and the fade-out in a sheet, also where its card shows every button", async () => {
    await timer({ role: "remote", sleep: true, width: 336, height: 436 });
    await hold(ring());
    expect(sheet()).not.toBeNull();
    expect(allByRole("radio", sheet()!).map(nameOf)).toEqual(["Aus", "1 Min", "3 Min", "5 Min"]);
    await click(allByRole("radio", sheet()!)[2]);
    await click(getByRole("button", "Sleep-Timer 30 Minuten starten", sheet()!));
    expect(runs("sleep.")).toEqual([["sleep.start", { mode: "time", minutes: 30, fade: 180 }]]);
  });

  it("names the way to „Bedienen“ on a device that only views", async () => {
    await timer({ role: "remote", sleep: true, rights: { tier: "view" } });
    await click(getByRole("button", "Sleep-Timer 30 Minuten starten"));
    expect(runs("sleep.")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    expect(queryByRole("button", "Sleep-Timer anhalten")).toBeNull();
  });
});

describe("both timers in German and English", () => {
  const on = { active: true, mode: "time" as const, paused: false, endsAt: Date.now() + 20 * 60_000, left: 1200, total: 1800, fade: 60, fading: false };
  const german = /Starten|Fortsetzen|Eigene|Zurück|Beenden|beenden|Titel|Klingelt|Stoppt|Pausiert|Abgelaufen|Funktionen|Minuten/;

  it("name every control with the word it shows, at every size, and leave no German in English", async () => {
    const wrong: string[] = [];
    for (const language of ["de", "en"] as const) for (const [width, height] of [[104, 100], [180, 180], [220, 100], [336, 324], [336, 660]]) for (const state of ["standing", "running", "paused", "ringing", "sleep", "sleep runs", "sleep pauses", "sleep waits for the track"]) {
      forgetTimers();
      setLanguage(language);
      const sleepTimer = { "sleep runs": on, "sleep pauses": { ...on, paused: true, endsAt: null }, "sleep waits for the track": { ...on, mode: "track" as const, estimated: true } }[state];
      await timer({ role: "remote", width, height, sleep: state.startsWith("sleep"), snapshot: sleepTimer ? { sleepTimer } as Partial<Snapshot> : {} });
      if (state === "running") await runningFor(754);
      if (state === "paused") await takes({ remaining: 754 });
      if (state === "ringing") await takes({ ringing: Date.now() - 1000 });
      const at = `${language}, ${width}×${height}, ${state}: `;
      // A small card's button shows the time, which ticks: that is its description.
      wrong.push(...labelsMissingInName(card(), ".timer-middle").map((found) => at + found));
      if (language === "en") for (const el of [card(), ...card().querySelectorAll("*")]) for (const text of [el.childElementCount ? "" : el.textContent ?? "", el.getAttribute("aria-label") ?? "", el.getAttribute("aria-valuetext") ?? "", el.getAttribute("title") ?? ""])
        if (german.test(text)) wrong.push(at + text);
      cleanup();
      vi.restoreAllMocks();
    }
    expect(wrong).toEqual([]);
  });
});
