// Own timer lengths and the repeating alarm, as a person uses them (community reports for 0.34): the kitchen timer's
// "Eigene Zeit" picker (typed or stepped, checked, started from the history), the alarm that repeats until it is ended
// (panel and device), the music sleep timer's own length, and the saved setting. Component tests, invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
const sound = vi.hoisted(() => ({ prepareAlarmSound: vi.fn(), soundAlarm: vi.fn(() => true) }));
vi.mock("./alarmSound", () => sound);
import { TimerWidget } from "./extraWidgets";
import { forgetTimers, takeTimers } from "./kitchenTimer";
import { defaultProfile, newWidget, validateProfile } from "./profile";
import type { LinkState, RemoteLink } from "./remote/remoteLink";
import { RemoteLinkContext } from "./remote/useLink";
import { SleepFade, SleepFadeSetting, SleepTimerPanel } from "./SleepTimer";
import { emptySnapshot } from "./snapshotStore";
import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render, type as typeInto, blur } from "./test/dom";
import { labelsMissingInName } from "./test/labelInName";
import { asRole } from "./test/roles";
import type { HostRole } from "./transport";
import type { Snapshot, Widget } from "./types";
import { WidgetIdContext } from "./widgetContext";

const NOW = new Date(2026, 11, 12, 9, 0, 0).getTime();
const kitchen: Widget = { ...newWidget("timer"), id: "w-timer", config: {} };
const link = (rights: Partial<LinkState>): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["media"], secure: false,
    tier: "control", name: "Demo-Pixel", pcControl: true, lastConnected: null, everOpen: true, identify: null, ...rights } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const timerAnswer = (extra: Record<string, unknown> = {}) => ({ now: NOW, timers: { [kitchen.id]: { duration: 25 * 60, end: null, remaining: 25 * 60, dndSet: false, rang: null, recent: [], ringing: null, ...extra } } });

async function show(role: HostRole = "panel", rights: Partial<LinkState> = {}) {
  asRole(role);
  fakeDeck.reset({ profile: defaultProfile(), snapshot: emptySnapshot as Snapshot });
  // Where the host answers every timer command with the timer as it would then be.
  let state: Record<string, unknown> = {};
  fakeDeck.actions.run.mockImplementation((async (method: string, args: { seconds?: number; minutes?: number }) => {
    if (method === "timer.read") return timerAnswer(state);
    if (method === "timer.set") { state = { ...state, duration: args.seconds ?? (args.minutes ?? 25) * 60, remaining: args.seconds ?? (args.minutes ?? 25) * 60, recent: args.seconds ? [args.seconds] : [] }; return timerAnswer(state); }
    if (method === "timer.start") { state = { ...state, end: NOW + 60_000 }; return timerAnswer(state); }
    if (method === "timer.dismiss") { state = { ...state, ringing: null }; return timerAnswer(state); }
    return undefined;
  }) as never);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(480);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(560);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(rights)}>
    <WidgetIdContext.Provider value={kitchen.id}><div className="app"><div className="grid-stack-item-content"><TimerWidget widget={kitchen} /></div></div></WidgetIdContext.Provider>
  </RemoteLinkContext.Provider>);
}
const runs = (prefix: string) => fakeDeck.actions.run.mock.calls.filter(([method]) => method.startsWith(prefix) && method !== "timer.read").map(([method, args]) => [method, args]);
/** "Eigene Zeit": on the panel the cell of the preset grid (small cards show a round one instead), on a device its one button. */
const ownButton = () => allByRole("button").find((b) => nameOf(b) === "Eigene Zeit" && (b.classList.contains("own-time-button") || b.closest(".timer-direct")))!;
/** "Alarm beenden" while the alarm repeats: the large button and the round one of small cards (CSS shows one of them). */
const endButton = () => allByRole("button").find((b) => nameOf(b) === "Alarm beenden")!;
const field = (name: string) => getByRole("textbox", name) as HTMLInputElement;
const dialog = () => queryByRole("dialog", "Eigene Zeit");

beforeEach(() => { localStorage.clear(); forgetTimers(); sound.soundAlarm.mockClear(); sound.prepareAlarmSound.mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); asRole("panel"); });

describe("the kitchen timer's own length", () => {
  it("opens a dialog with hours, minutes and seconds, starting at the timer's length", async () => {
    await show();
    expect(dialog()).toBeNull();
    await click(ownButton());
    expect(dialog()).not.toBeNull();
    expect([field("Stunden").value, field("Minuten").value, field("Sekunden").value]).toEqual(["0", "25", "0"]);
    expect(queryByRole("button", "Starten")).not.toBeNull();
  });

  it("sets the seconds typed and starts the timer", async () => {
    await show();
    await click(ownButton());
    await typeInto(field("Minuten"), "1");
    await typeInto(field("Sekunden"), "30");
    await typeInto(field("Stunden"), "0");
    expect(getByRole("button", "Starten").hasAttribute("disabled")).toBe(false);
    await click(getByRole("button", "Starten"));
    expect(runs("timer.")).toEqual([["timer.set", { id: kitchen.id, seconds: 90 }], ["timer.start", { id: kitchen.id, dnd: false, dndOn: false }]]);
    expect(dialog()).toBeNull();
  });

  it("starts with the Enter key in a field", async () => {
    await show();
    await click(ownButton());
    await typeInto(field("Minuten"), "2");
    await typeInto(field("Sekunden"), "10");
    await key(field("Sekunden"), "Enter");
    await click(document.body);
    expect(runs("timer.set")).toEqual([["timer.set", { id: kitchen.id, seconds: 130 }]]);
  });

  it("steps with − and +, carrying over, and takes only digits", async () => {
    await show();
    await click(ownButton());
    await typeInto(field("Minuten"), "0");
    await click(getByRole("button", "Sekunden erhöhen"));
    expect(field("Sekunden").value).toBe("5");
    await typeInto(field("Sekunden"), "55");
    await click(getByRole("button", "Sekunden erhöhen"));
    expect([field("Minuten").value, field("Sekunden").value]).toEqual(["1", "0"]);
    await click(getByRole("button", "Minuten verringern"));
    expect([field("Minuten").value, field("Sekunden").value]).toEqual(["0", "0"]);
    expect(getByRole("button", "Minuten verringern").hasAttribute("disabled")).toBe(true);
    await typeInto(field("Minuten"), "1:5a");
    expect(field("Minuten").value).toBe("15");
  });

  it("carries typed minutes into hours once the field is left", async () => {
    await show();
    await click(ownButton());
    await typeInto(field("Minuten"), "90");
    await blur(field("Minuten"));
    expect([field("Stunden").value, field("Minuten").value, field("Sekunden").value]).toEqual(["1", "30", "0"]);
  });

  it("refuses nothing and more than a day, and says why", async () => {
    await show();
    await click(ownButton());
    await typeInto(field("Minuten"), "0");
    expect(getByRole("button", "Starten").hasAttribute("disabled")).toBe(true);
    expect(document.body.textContent).toContain("Stelle mindestens eine Sekunde ein.");
    await typeInto(field("Stunden"), "24");
    await typeInto(field("Sekunden"), "1");
    expect(getByRole("button", "Starten").hasAttribute("disabled")).toBe(true);
    expect(document.body.textContent).toContain("Höchstens 24 Stunden.");
    await typeInto(field("Sekunden"), "0");
    expect(getByRole("button", "Starten").hasAttribute("disabled")).toBe(false);
    await click(getByRole("button", "Starten"));
    expect(runs("timer.set")).toEqual([["timer.set", { id: kitchen.id, seconds: 86400 }]]);
  });

  it("leaves with Escape or Abbrechen without changing the timer", async () => {
    await show();
    await click(ownButton());
    await key(field("Minuten"), "Escape");
    expect(dialog()).toBeNull();
    await click(ownButton());
    await click(getByRole("button", "Abbrechen"));
    expect(dialog()).toBeNull();
    expect(runs("timer.")).toEqual([]);
  });

  it("offers the last own lengths of the host, newest first, and starts one with one tap", async () => {
    await show();
    takeTimers(timerAnswer({ recent: [90, 130, 45] }));
    await click(ownButton());
    const buttons = allByRole("button", dialog()!).filter((b) => nameOf(b).endsWith(" starten"));
    expect(buttons.map(nameOf)).toEqual(["1:30, 1 Min 30 s starten", "2:10, 2 Min 10 s starten", "0:45, 45 s starten"]);
    expect(labelsMissingInName(dialog()!)).toEqual([]);
    await click(buttons[1]);
    expect(runs("timer.")).toEqual([["timer.set", { id: kitchen.id, seconds: 130 }], ["timer.start", { id: kitchen.id, dnd: false, dndOn: false }]]);
  });

  it("is not offered while the timer runs", async () => {
    await show();
    takeTimers(timerAnswer({ end: NOW + 60_000 }));
    await settleRun();
    expect(ownButton().hasAttribute("disabled")).toBe(true);
  });

  it("a phone shows it as a sheet and sends the widget, not an id", async () => {
    await show("remote");
    await click(ownButton());
    expect(document.querySelector(".widget-sheet")).not.toBeNull();
    await typeInto(field("Minuten"), "3");
    await click(getByRole("button", "Starten"));
    expect(runs("timer.set")).toEqual([["timer.set", { widget: kitchen.id, seconds: 180 }]]);
  });
});
async function settleRun() { await act(async () => { await Promise.resolve(); }); }

describe("the repeating alarm", () => {
  it("shows a ringing timer on the panel with a button that ends it everywhere", async () => {
    await show();
    takeTimers(timerAnswer({ ringing: NOW - 2000 }));
    await settleRun();
    expect(document.querySelector(".timer-widget")?.hasAttribute("data-ringing")).toBe(true);
    // A short status inside the ring; the action is a button of its own (not a clipped sentence in the ring).
    expect(document.querySelector(".timer-face small")?.textContent).toBe("Abgelaufen");
    expect(document.querySelector(".timer-ringing-action .timer-end")?.textContent).toBe("Alarm beenden");
    expect(queryByRole("button", "Timer starten")).toBeNull();
    await click(endButton());
    expect(runs("timer.")).toEqual([["timer.dismiss", { id: kitchen.id }]]);
    expect(queryByRole("button", "Timer starten")).not.toBeNull();
  });

  it("rings again and again on a phone until it is ended, and ends it for the PC too", async () => {
    await show("remote");
    vi.useFakeTimers({ now: NOW, toFake: ["setInterval", "clearInterval", "Date"] });
    takeTimers({ now: NOW, timers: { [kitchen.id]: { duration: 300, end: null, remaining: 300, dndSet: false, rang: null, recent: [], ringing: NOW - 1000 } } });
    await settleRun();
    await act(async () => { vi.advanceTimersByTime(12_100); });
    expect(sound.soundAlarm).toHaveBeenCalledTimes(3);
    await click(endButton());
    expect(runs("timer.")).toEqual([["timer.dismiss", { widget: kitchen.id }]]);
    sound.soundAlarm.mockClear();
    await act(async () => { vi.advanceTimersByTime(20_000); });
    expect(sound.soundAlarm).not.toHaveBeenCalled();
  });

  it("a device without the right to control only silences itself", async () => {
    await show("remote", { tier: "view", pcControl: false });
    vi.useFakeTimers({ now: NOW, toFake: ["setInterval", "clearInterval", "Date"] });
    takeTimers({ now: NOW, timers: { [kitchen.id]: { duration: 300, end: null, remaining: 300, dndSet: false, rang: null, recent: [], ringing: NOW - 1000 } } });
    await settleRun();
    await click(endButton());
    expect(runs("timer.")).toEqual([]);
    sound.soundAlarm.mockClear();
    await act(async () => { vi.advanceTimersByTime(20_000); });
    expect(sound.soundAlarm).not.toHaveBeenCalled();
  });

  it("is a setting of the widget, saved as a yes or no only", () => {
    const profile = defaultProfile();
    const widget = { ...newWidget("timer"), config: { timerRepeat: true } as Widget["config"] };
    profile.layouts.standard = [{ id: "p", name: "P", widgets: [widget] }];
    expect(validateProfile(profile).layouts.standard[0].widgets[0].config.timerRepeat).toBe(true);
    (widget.config as Record<string, unknown>).timerRepeat = "yes";
    expect(() => validateProfile(profile)).toThrow();
  });
});

describe("the music sleep timer's own length", () => {
  async function panel() {
    asRole("panel");
    fakeDeck.reset({ profile: defaultProfile(), snapshot: emptySnapshot as Snapshot });
    fakeDeck.actions.run.mockImplementation((async () => true) as never);
    await render(<div className="app"><SleepTimerPanel /></div>);
  }
  it("takes hours and minutes, starts the sleep timer and keeps the length for next time", async () => {
    await panel();
    await click(getByRole("button", "Eigene Zeit"));
    expect(queryByRole("textbox", "Sekunden")).toBeNull();
    await typeInto(field("Stunden"), "1");
    await typeInto(field("Minuten"), "15");
    await click(getByRole("button", "Starten"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("sleep.start", { mode: "time", minutes: 75, fade: 60 });
    expect(JSON.parse(localStorage.getItem("emberdeck-sleep-recent")!)).toEqual([4500]);
    await click(getByRole("button", "Eigene Zeit"));
    expect(queryByRole("button", "1:15:00, 1 Std 15 Min starten")).not.toBeNull();
  });

  it("offers the fade-out on the card: one minute by default, Aus / 1 / 3 / 5 Min, used by every start", async () => {
    await panel();
    const choice = (name: string) => getByRole("radio", name);
    expect(allByRole("radio").map((r) => nameOf(r))).toEqual(["Aus", "1 Min", "3 Min", "5 Min"]);
    expect(choice("1 Min").getAttribute("aria-checked")).toBe("true");
    await click(choice("3 Min"));
    expect(choice("3 Min").getAttribute("aria-checked")).toBe("true");
    await click(getByRole("button", "30 min"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("sleep.start", { mode: "time", minutes: 30, fade: 180 });
    await click(choice("Aus"));
    await click(getByRole("button", "15 min"));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("sleep.start", { mode: "time", minutes: 15, fade: 0 });
    // The picker has the same choice (and says the fade never outlasts the timer).
    await click(getByRole("button", "Eigene Zeit"));
    expect(allByRole("radio").filter((r) => nameOf(r) === "3 Min")).toHaveLength(2);
    expect(document.body.textContent).toContain("nie länger als der Timer läuft");
  });

  it("offers the same choice in the widget's settings and keeps it in step with the card", async () => {
    asRole("panel");
    fakeDeck.reset({ profile: defaultProfile(), snapshot: emptySnapshot as Snapshot });
    await render(<div className="app"><SleepFadeSetting /><SleepFade /></div>);
    expect(allByRole("radio")).toHaveLength(8);
    await click(allByRole("radio").filter((r) => nameOf(r) === "5 Min")[0]);
    expect(allByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true").map((r) => nameOf(r))).toEqual(["5 Min", "5 Min"]);
    expect(JSON.parse(localStorage.getItem("emberdeck-sleep-fade")!)).toBe(300);
  });

  it("uses one 'Eigene Zeit' cell for both timers, in the preset grid beside the other cells", async () => {
    await panel();
    const sleepCell = getByRole("button", "Eigene Zeit");
    expect(sleepCell.classList.contains("own-time-button")).toBe(true);
    expect(sleepCell.parentElement?.classList.contains("sleep-presets")).toBe(true);
    cleanup();
    await show();
    expect(ownButton().parentElement?.classList.contains("timer-presets")).toBe(true);
    expect(ownButton().innerHTML).toBe(sleepCell.innerHTML);
  });
});
