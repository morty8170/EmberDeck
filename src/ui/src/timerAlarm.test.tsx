// Component tests (happy-dom, no host) for the timer alarm: it is watched app-wide, so a timer reports once and on time
// even while its widget is on another page or view; the widget only shows the state. Fixtures are invented.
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

import { defaultProfile, newWidget } from "./profile";
import { loadTimer, timerKey, useTimerAlarms } from "./timerAlarm";
import { TimerWidget } from "./extraWidgets";

const NOW = new Date(2026, 11, 12, 9, 0, 0).getTime();
const timer: Widget = { ...newWidget("timer"), id: "timer-on-page-2", config: { timerDnd: true } };
function profileWithTimer(): Profile {
  const p = defaultProfile();
  p.layouts.standard = [...p.layouts.standard, { id: "page-2", name: "Zwei", widgets: [timer] }];
  return p;
}
function Watcher() { useTimerAlarms(); return null; }

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
let update: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  localStorage.clear();
  run = vi.fn(async () => true);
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
const alarms = () => run.mock.calls.filter((call) => (call as unknown[])[0] === "notification.add");
const runningFor = (seconds: number, dndSet = false) =>
  localStorage.setItem(timerKey(timer.id), JSON.stringify({ duration: 25 * 60, end: NOW + seconds * 1000, remaining: 25 * 60, dndSet }));

describe("timer alarm", () => {
  it("reports once and on time while the timer widget is not on screen", async () => {
    runningFor(4, true);
    await render(<Watcher />);
    await advance(3900);
    expect(alarms()).toHaveLength(0);
    await advance(200);
    expect(alarms()).toHaveLength(1);
    expect((alarms()[0] as unknown[])[1]).toMatchObject({ source: "Timer", title: "Timer abgelaufen", message: "25 Minuten sind um." });
    // "Nicht stören" that the timer switched on goes off again, as an automatic change (no undo step).
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toEqual({ history: false });
    expect(loadTimer(timer.id).end).toBeNull();
    await advance(120_000);
    expect(alarms()).toHaveLength(1);
  });

  it("reports once when the widget is shown as well, and the widget shows the reset timer", async () => {
    runningFor(2);
    await render(<><Watcher /><TimerWidget widget={timer} /></>);
    expect(container.textContent).toContain("0:02");
    for (let i = 0; i < 12; i++) await advance(250);
    expect(alarms()).toHaveLength(1);
    expect(update).not.toHaveBeenCalled();
    expect(container.textContent).toContain("25:00");
    expect(container.textContent).toContain("25 Minuten");
  });

  it("does not wake up while no timer runs", async () => {
    await render(<Watcher />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts watching a timer the widget starts", async () => {
    await render(<><Watcher /><TimerWidget widget={timer} /></>);
    await act(async () => { container.querySelector<HTMLButtonElement>("button.play-button")!.click(); });
    expect(loadTimer(timer.id).end).toBe(NOW + 25 * 60_000);
    await advance(25 * 60_000 + 100);
    expect(alarms()).toHaveLength(1);
  });
});
