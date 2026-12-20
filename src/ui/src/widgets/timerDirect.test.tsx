// The timer's direct controls (lane L9t, "Das Ding selbst ist der Knopf"): on a phone or tablet whose timer card uses the
// direct controls, the ring is a dial (drag round it, or the slider's keys, set the minutes), a tap in its middle starts
// or pauses, a small ↺ resets – for the kitchen timer (right „PC-Steuerung“) and the music sleep timer (tier „Bedienen“).
// Without the right a tap names the way to it; the preview never sends; a tablet card with room keeps the normal look;
// and the PC's panel is unchanged. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { TimerWidget } from "../extraWidgets";
import { forgetTimers, takeTimers } from "../kitchenTimer";
import { defaultProfile, newWidget } from "../profile";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import { SleepTimerWidget } from "../SleepTimer";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { cssRules } from "../test/cssRules";
import { asRole } from "../test/roles";
import type { HostRole } from "../transport";
import type { DeviceLayout, Snapshot, Widget } from "../types";
import { RefusalTextContext, WidgetIdContext } from "../widgetContext";
import { forgetHintsForTests } from "./direct/OnceHint";

const kitchen: Widget = { ...newWidget("timer"), id: "w-timer", config: {} };
const way = "Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte → PC-Steuerung freigeben.";
const link = (rights: Partial<LinkState>): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["media"], secure: false,
    tier: "control", name: "Demo-Pixel", pcControl: true, lastConnected: null, everOpen: true, identify: null, ...rights } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};

interface Setup { role: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; rights?: Partial<LinkState>; sleep?: boolean; snapshot?: Partial<Snapshot> }
/** The timer widget in a card of `width` × `height` px on a device with a layout of `form`. */
async function timer({ role, form = "phone", width = 180, height = 180, rights = {}, sleep = false, snapshot = {} }: Setup) {
  asRole(role);
  const profile = defaultProfile();
  profile.deviceLayouts = [newDeviceLayout(form, "Gerät")];
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...snapshot } as Snapshot });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  await render(<RemoteLinkContext.Provider value={role === "panel" ? null : link(rights)}>
    <RefusalTextContext.Provider value={role === "panel" ? null : () => way}>
      <WidgetIdContext.Provider value={kitchen.id}>
        <div className="app"><div className="grid-stack-item-content">{sleep ? <SleepTimerWidget /> : <TimerWidget widget={kitchen} />}</div></div>
      </WidgetIdContext.Provider>
    </RefusalTextContext.Provider>
  </RemoteLinkContext.Provider>);
}
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const dial = () => queryByRole("slider");
const runs = (prefix: string) => fakeDeck.actions.run.mock.calls.filter(([method]) => method.startsWith(prefix) && method !== "timer.read").map(([method, args]) => [method, args]);

beforeEach(() => { localStorage.clear(); forgetHintsForTests(); forgetTimers(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the kitchen timer on the PC's panel", () => {
  it("is unchanged: no dial, nothing measured or marked", async () => {
    await timer({ role: "panel" });
    expect(document.querySelector(".timer-widget")).not.toBeNull();
    expect(getByRole("button", "Start").classList.contains("play-button")).toBe(true);
    expect(dial()).toBeNull();
    expect(document.querySelector(".timer-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });
});

describe("the kitchen timer with the direct controls on a phone", () => {
  it("makes the ring a dial for the minutes, its middle starts, the small ↺ resets", async () => {
    await timer({ role: "remote" });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(document.querySelector(".timer-widget")).toBeNull();
    const ring = dial()!;
    expect(ring.getAttribute("aria-label")).toBe("Timer-Minuten");
    expect(ring.getAttribute("aria-valuenow")).toBe("25");
    expect(ring.getAttribute("aria-valuetext")).toBe("25 Minuten");
    // The dial's keys set a new length (the host keeps it, as the presets do).
    await key(ring, "ArrowUp");
    expect(runs("timer.")).toEqual([["timer.set", { widget: kitchen.id, minutes: 26 }]]);
    fakeDeck.actions.run.mockClear();
    await click(getByRole("button", "Start"));
    expect(runs("timer.")).toEqual([["timer.start", { widget: kitchen.id }]]);
    await click(getByRole("button", "Zurücksetzen"));
    expect(runs("timer.")).toEqual([["timer.start", { widget: kitchen.id }], ["timer.reset", { widget: kitchen.id }]]);
  });

  it("pauses with the middle while it runs, and the dial waits until it stops", async () => {
    await timer({ role: "remote" });
    await act(async () => { takeTimers({ now: Date.now(), timers: { [kitchen.id]: { duration: 600, end: Date.now() + 300_000, remaining: 600, dndSet: false, rang: null } } }); });
    const pause = getByRole("button", "Pause");
    expect(pause.textContent).toContain("5:00");
    expect(dial()!.getAttribute("aria-disabled")).toBe("true");
    await key(dial()!, "ArrowUp");
    expect(runs("timer.set")).toEqual([]);
    await click(pause);
    expect(runs("timer.")).toEqual([["timer.pause", { widget: kitchen.id }]]);
  });

  it("shows the set minutes on the idle ring (one turn an hour, as the sleep dial), the time left once it ran", async () => {
    await timer({ role: "remote" });
    const fill = () => document.querySelector<HTMLElement>(".timer-dial")!.style.getPropertyValue("--fill");
    expect(fill()).toBe("150deg");
    // Paused after 5 of 10 minutes: half of the ring.
    await act(async () => { takeTimers({ now: Date.now(), timers: { [kitchen.id]: { duration: 600, end: null, remaining: 300, dndSet: false, rang: null } } }); });
    expect(fill()).toBe("180deg");
  });

  it("keeps a timer longer than the dial's two hours (set on the PC) on its value, never sending a jump", async () => {
    await timer({ role: "remote" });
    await act(async () => { takeTimers({ now: Date.now(), timers: { [kitchen.id]: { duration: 180 * 60, end: null, remaining: 180 * 60, dndSet: false, rang: null } } }); });
    const ring = dial()!;
    expect(ring.getAttribute("aria-valuenow")).toBe("180");
    expect(Number(ring.getAttribute("aria-valuemax"))).toBeGreaterThanOrEqual(180);
    await key(ring, "ArrowUp");
    await key(dial()!, "ArrowDown");
    expect(runs("timer.")).toEqual([["timer.set", { widget: kitchen.id, minutes: 181 }], ["timer.set", { widget: kitchen.id, minutes: 179 }]]);
  });

  it("names the way to „PC-Steuerung“ instead of sending without it", async () => {
    await timer({ role: "remote", rights: { pcControl: false } });
    await click(getByRole("button", "Start"));
    await key(dial()!, "ArrowUp");
    await click(getByRole("button", "Zurücksetzen"));
    expect(runs("timer.")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
  });

  it("shows the dial in the device centre's preview but never sends", async () => {
    await timer({ role: "preview" });
    expect(dial()).not.toBeNull();
    await click(getByRole("button", "Start"));
    await key(dial()!, "ArrowUp");
    expect(runs("timer.")).toEqual([]);
  });

  it("opens the own-time sheet on a real paired phone and starts the timer with the length", async () => {
    await timer({ role: "remote" });
    expect(document.querySelector(".widget-sheet")).toBeNull();
    await click(getByRole("button", "Eigene Zeit"));
    expect(document.querySelector(".widget-sheet")).not.toBeNull();
    await click(getByRole("button", "Starten"));
    expect(document.querySelector(".widget-sheet")).toBeNull();
    expect(runs("timer.").map(([method]) => method)).toContain("timer.set");
  });

  it("opens the sheet in the device centre's preview too (a picker sends nothing), and its Start sends nothing there", async () => {
    await timer({ role: "preview" });
    await click(getByRole("button", "Eigene Zeit"));
    expect(document.querySelector(".widget-sheet")).not.toBeNull();
    await click(getByRole("button", "Starten"));
    expect(document.querySelector(".widget-sheet")).toBeNull();
    expect(runs("timer.")).toEqual([]);
  });

  it("names the way to „PC-Steuerung“ instead of opening the sheet without the right", async () => {
    await timer({ role: "remote", rights: { pcControl: false } });
    await click(getByRole("button", "Eigene Zeit"));
    expect(document.querySelector(".widget-sheet")).toBeNull();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
  });
});

describe("the kitchen timer with the normal controls on a device", () => {
  it("keeps a tablet card with room as on the PC, and switches a too small one to the dial (the safety net)", async () => {
    await timer({ role: "remote", form: "tablet", width: 400, height: 460 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(dial()).toBeNull();
    expect(document.querySelector(".timer-widget")).not.toBeNull();
    cleanup();
    await timer({ role: "remote", form: "tablet", width: 180, height: 140 });
    expect(dial()).not.toBeNull();
  });
});

describe("the dial's time at a larger text size (phone fit bench: „25:00“ hidden on a tablet card at text 1.4)", () => {
  // The time grew with the text size (16 % of the dial × --font-scale) past the dial's middle (66 % of the dial), so the
  // page hid it. It now grows only as far as the middle holds it: a share of the dial that no text size multiplies, a
  // smaller one for a time with hours or three-digit minutes. The test page applies no stylesheet: the rule is checked.
  const rules = cssRules(readFileSync(join(__dirname, "timerDirect.css"), "utf8"));
  const of = (selector: string, prop: string) => rules.find((r) => r.selector === selector && !r.context.length)?.declarations.find((d) => d.prop === prop)?.value;

  it("caps the time at a share of the dial that the text size does not scale", () => {
    expect(of(".timer-dial-middle strong", "font-size")).toBe("min(calc(clamp(15px, 16cqmin, 40px) * var(--font-scale)), var(--cap, 20cqmin))");
    expect(of(".timer-dial-middle strong[data-long]", "--cap")).toBe("15cqmin");
    // Its status line under it (shown from 130 px) likewise keeps its words in the middle instead of ending in "…".
    expect(of(".timer-dial-middle small", "font-size")).toBe("min(max(12px, calc(12px * var(--font-scale))), 11cqmin)");
  });

  it("marks a longer time, so it takes the smaller share", async () => {
    await timer({ role: "remote" });
    const time = () => document.querySelector<HTMLElement>(".timer-dial-middle strong")!;
    expect(time().textContent).toBe("25:00");
    expect(time().dataset.long).toBeUndefined();
    await act(async () => { takeTimers({ now: Date.now(), timers: { [kitchen.id]: { duration: 120 * 60, end: null, remaining: 120 * 60, dndSet: false, rang: null } } }); });
    expect(time().textContent).toBe("120:00");
    expect(time().dataset.long).toBe("true");
  });
});

describe("the music sleep timer", () => {
  const running = { active: true, mode: "time" as const, paused: false, endsAt: Date.now() + 20 * 60_000, left: 1200, total: 1800, fade: 60, fading: false };

  it("is unchanged on the PC's panel", async () => {
    await timer({ role: "panel", sleep: true });
    expect(dial()).toBeNull();
    expect(document.querySelector(".timer-direct")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });

  it("sets its minutes on the dial and starts with the middle on a phone", async () => {
    await timer({ role: "remote", sleep: true });
    expect(card().dataset.controlStyle).toBe("direct");
    const ring = dial()!;
    expect(ring.getAttribute("aria-label")).toBe("Sleep-Timer-Minuten");
    expect(ring.getAttribute("aria-valuenow")).toBe("30");
    expect(document.querySelector<HTMLElement>(".timer-dial")!.style.getPropertyValue("--fill")).toBe("180deg");
    await key(ring, "ArrowUp");
    // Chosen on the device; nothing runs until the middle is tapped.
    expect(runs("sleep.")).toEqual([]);
    await click(getByRole("button", "Sleep-Timer 35 Minuten starten"));
    expect(runs("sleep.")).toEqual([["sleep.start", { mode: "time", minutes: 35, fade: 60 }]]);
  });

  it("pauses with the middle and ends with ↺ while it runs", async () => {
    await timer({ role: "remote", sleep: true, snapshot: { sleepTimer: running } });
    expect(dial()!.getAttribute("aria-disabled")).toBe("true");
    await click(getByRole("button", "Sleep-Timer anhalten"));
    await click(getByRole("button", "Sleep-Timer beenden"));
    expect(runs("sleep.")).toEqual([["sleep.pause", undefined], ["sleep.cancel", undefined]]);
  });

  it("names the way to „Bedienen“ on a device that only views", async () => {
    await timer({ role: "remote", sleep: true, rights: { tier: "view" } });
    await click(getByRole("button", "Sleep-Timer 30 Minuten starten"));
    expect(runs("sleep.")).toEqual([]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(way);
    expect(queryByRole("button", "Sleep-Timer anhalten")).toBeNull();
  });
});
