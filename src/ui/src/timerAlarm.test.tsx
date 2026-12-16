// Component tests (happy-dom, no host) for the kitchen timer on the panel: since lane L8a of the Android app plan the
// host keeps and rings it (TimerService), the panel shows the host's timer, keeps a copy and hands it over once after a
// start, and switches "Nicht stören" when the host asks for it. Fixtures are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile, Widget } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({
  useDeckActions: () => deck.value,
  useProfile: () => deck.value.profile,
  useSnapshot: () => undefined,
  useSnapshotOf: () => ({}),
}));
const bus = vi.hoisted(() => ({ listeners: new Map<string, Set<(value: unknown) => void>>() }));
vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  subscribe: (name: string, listener: (value: unknown) => void) => {
    const set = bus.listeners.get(name) ?? new Set();
    set.add(listener);
    bus.listeners.set(name, set);
    return () => { set.delete(listener); };
  },
}));

import { defaultProfile, newWidget } from "./profile";
import { forgetTimers } from "./kitchenTimer";
import { loadTimer, timerKey, useTimerAlarms } from "./timerAlarm";
import { TimerWidget } from "./extraWidgets";

const NOW = new Date(2026, 11, 12, 9, 0, 0).getTime();
const timer: Widget = { ...newWidget("timer"), id: "timer-on-page-2", config: { timerDnd: true } };
const sleep: Widget = { ...newWidget("timer"), id: "sleep-timer", config: { timerMode: "sleep" } };
function profileWithTimer(): Profile {
  const p = defaultProfile();
  p.layouts.standard = [...p.layouts.standard, { id: "page-2", name: "Zwei", widgets: [timer, sleep] }];
  return p;
}
function Watcher() { useTimerAlarms(); return null; }
const emit = async (name: string, value: unknown) => { await act(async () => { for (const listener of bus.listeners.get(name) ?? []) listener(value); }); };
const running = (seconds: number, dndSet = false) => ({ duration: 25 * 60, end: NOW + seconds * 1000, remaining: 25 * 60, dndSet, rang: null });

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
let update: ReturnType<typeof vi.fn>;
let hostTimers: Record<string, unknown>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  localStorage.clear();
  forgetTimers();
  bus.listeners.clear();
  hostTimers = {};
  run = vi.fn(async (method: string, args?: { id?: string }) => {
    if (method === "timer.read") return { now: NOW, timers: hostTimers };
    if (method === "timer.adopt") return true;
    if (method.startsWith("timer.")) return { now: NOW, timers: { [args!.id!]: running(25 * 60) } };
    return true;
  });
  update = vi.fn();
  deck.value = { profile: profileWithTimer(), run, update, toast: vi.fn() };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  localStorage.clear();
});
async function render(node: ReactNode) { await act(async () => { root.render(<StrictMode>{node}</StrictMode>); }); }
async function advance(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }
const calls = (method: string) => run.mock.calls.filter((call) => (call as unknown[])[0] === method).map((call) => (call as unknown[])[1]);

describe("kitchen timer on the panel", () => {
  it("never rings by itself: the host gives the notice on the PC", async () => {
    hostTimers = { [timer.id]: running(4, true) };
    await render(<><Watcher /><TimerWidget widget={timer} /></>);
    await advance(10_000);
    expect(calls("notification.add")).toEqual([]);
    // "Nicht stören" is the host's to switch back (event "dnd"), never the widget's.
    expect(update).not.toHaveBeenCalled();
  });

  it("shows the host's timer, follows every change and keeps a copy", async () => {
    await render(<><Watcher /><TimerWidget widget={timer} /></>);
    expect(container.textContent).toContain("25:00");
    await emit("timers", { now: NOW, timers: { [timer.id]: { duration: 300, end: NOW + 120_000, remaining: 300, dndSet: true, rang: null } } });
    expect(container.textContent).toContain("2:00");
    expect(container.textContent).toContain("Läuft · Nicht stören");
    expect(loadTimer(timer.id)).toEqual({ duration: 300, end: NOW + 120_000, remaining: 300, dndSet: true });
    await advance(1010);
    expect(container.textContent).toContain("1:59");
    // The host reset it after it rang: the widget shows the full length again.
    await emit("timers", { now: NOW + 120_000, timers: { [timer.id]: { duration: 300, end: null, remaining: 300, dndSet: false, rang: NOW + 120_000 } } });
    expect(container.textContent).toContain("5:00");
    expect(container.textContent).toContain("5 Minuten");
  });

  it("hands a timer kept before this start over once, only when the host has none", async () => {
    localStorage.setItem(timerKey(timer.id), JSON.stringify({ duration: 600, end: NOW + 60_000, remaining: 600, dndSet: false }));
    localStorage.setItem(timerKey(sleep.id), JSON.stringify({ duration: 60, end: null, remaining: 60, dndSet: false }));
    await render(<Watcher />);
    // StrictMode mounts twice; the first pass is cancelled before it hands anything over.
    expect(calls("timer.adopt")).toEqual([{ id: timer.id, duration: 600, end: NOW + 60_000, remaining: 600, dndSet: false }]);
    act(() => root.unmount());
    root = createRoot(container);
    run.mockClear();
    hostTimers = { [timer.id]: running(60) };
    await render(<Watcher />);
    expect(calls("timer.read").length).toBeGreaterThan(0);
    expect(calls("timer.adopt")).toEqual([]);
  });

  it("switches “Nicht stören” when the host asks, as an automatic change", async () => {
    await render(<Watcher />);
    await emit("dnd", { on: true });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toEqual({ history: false });
    const p = defaultProfile();
    (update.mock.calls[0][0] as (profile: Profile) => void)(p);
    expect(p.settings.dnd).toBe(true);
  });

  it("asks the host for every change of the widget", async () => {
    await render(<><Watcher /><TimerWidget widget={timer} /></>);
    await act(async () => { container.querySelector<HTMLButtonElement>("button.play-button")!.click(); });
    // With the panel's live "Nicht stören" (a switch not saved yet still counts, as before 0.31).
    expect(calls("timer.start")).toEqual([{ id: timer.id, dnd: true, dndOn: false }]);
    expect(container.textContent).toContain("Läuft");
    await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Eine Minute mehr"]')!.click(); });
    await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Zurücksetzen"]')!.click(); });
    expect(calls("timer.extend")).toEqual([{ id: timer.id, minutes: 1 }]);
    expect(calls("timer.reset")).toEqual([{ id: timer.id }]);
    await emit("timers", { now: NOW, timers: {} });
    await act(async () => { [...container.querySelectorAll<HTMLButtonElement>(".timer-presets button")][1].click(); });
    expect(calls("timer.set")).toEqual([{ id: timer.id, minutes: 15 }]);
  });

  it("does not wake up while no timer runs", async () => {
    await render(<Watcher />);
    expect(vi.getTimerCount()).toBe(0);
  });
});
