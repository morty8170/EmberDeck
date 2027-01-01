// Component tests (happy-dom, no host) for the players and their controls: one time convention in every player, a
// timeline that keys and cancelled gestures can use, sliders that wait for the confirmation, and clocks and positions
// that render only when what they show changes. useDeck's hooks are replaced; fixtures are invented.
import { act, Profiler, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Media, Profile, Snapshot, Widget } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => {
  const value = () => deck.value as { profile: Profile; snapshot: Snapshot };
  return {
    useDeckActions: () => deck.value,
    useProfile: () => value().profile,
    useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
    useInbox: () => ({ requests: [], notifications: [] }),
    useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(value().snapshot),
    useSnapshotOf: () => value().snapshot,
    useSnapshotStore: () => ({ get: () => value().snapshot, subscribe: () => () => undefined, set: () => undefined }),
  };
});

import { defaultProfile, newWidget } from "./profile";
import { ClockWidget, MediaWidget, Slider } from "./widgets";
import { Timeline } from "./NowPlaying";
import { MediaTimeline } from "./widgets/MediaTimeline";
import { setShowRemaining } from "./playbackTime";
import { setLanguage } from "./i18n";
import { settle } from "./test/dom";

const NOW = new Date(2026, 11, 12, 9, 41, 46).getTime();
const track = (extra: Partial<Media> = {}): Media => ({
  available: true, source: "Demo-Player", title: "Slow Ember", artist: "Demo Ensemble", playing: true, position: 10, positionAt: NOW, duration: 200,
  controls: { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true }, ...extra,
} as Media);
const snapshotWith = (media: Media): Snapshot => ({
  sensors: [], oledActive: false, monitors: [], haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] }, claude: { status: "Nicht verbunden", sessions: [] }, media,
} as Snapshot);
function setDeck(snapshot: Snapshot, run = vi.fn(async () => undefined)) {
  deck.value = { profile: defaultProfile(), snapshot, run, update: vi.fn(), toast: vi.fn() };
  return run;
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  setDeck(snapshotWith(track()));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  setShowRemaining(false);
  setLanguage("de");
});
/** What is drawn, with the parts that load when they are first shown (the card's player, the window's). */
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
  await settle();
}
/** Moves the clock in small steps, each in its own act, so every tick that renders is its own commit. */
async function advance(ms: number, step = 250) {
  for (let done = 0; done < ms; done += step) await act(async () => { vi.advanceTimersByTime(Math.min(step, ms - done)); });
}
/** Commits of the subtree (one per update, also in StrictMode). */
function counted(node: ReactNode) {
  const commits = { n: 0 };
  return { commits, node: <Profiler id="probe" onRender={() => { commits.n++; }}>{node}</Profiler> };
}
const widget = (kind: Widget["kind"], config: Widget["config"] = {}): Widget => ({ ...newWidget(kind), config });
const times = () => [...container.querySelectorAll<HTMLButtonElement>(".time-toggle")].map((b) => b.textContent);
const pointer = (target: Element, type: string, clientX = 0) =>
  act(async () => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, button: 0, pointerId: 1 })); });
const key = (target: Element, name: string) => act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });

describe("media card ticks", () => {
  it("does not render while a track plays on a small card without a timeline", async () => {
    const probe = counted(<MediaWidget />);
    await render(probe.node);
    // (The player itself, not the empty place it is loaded into.)
    expect(container.querySelector(".media-panel strong")?.textContent).toBe("Slow Ember");
    const before = probe.commits.n;
    await advance(3000);
    expect(probe.commits.n - before).toBe(0);
  });

  it("moves the ring and the time of the large player once per second, not four times", async () => {
    const probe = counted(<MediaWidget expanded />);
    await render(probe.node);
    const shown = () => [container.querySelector(".mp-clock b")?.textContent, container.querySelector(".disc [role=slider]")?.getAttribute("aria-valuenow")];
    expect(shown()).toEqual(["0:10", "10"]);
    const before = probe.commits.n;
    await advance(3100);
    expect(shown()).toEqual(["0:13", "13"]);
    // Three ticks, the ring and the time in one commit or two (until 0.26: twelve ticks).
    expect(probe.commits.n - before).toBeLessThanOrEqual(6);
  });

  it("draws nothing while the player is paused, on the card and in the large player", async () => {
    for (const expanded of [false, true]) {
      setDeck(snapshotWith(track({ playing: false })));
      const probe = counted(<MediaWidget expanded={expanded} />);
      await render(probe.node);
      expect(container.textContent).toContain("Slow Ember");
      const before = probe.commits.n;
      await advance(3000);
      expect(probe.commits.n - before, `expanded ${expanded}`).toBe(0);
    }
  });
});

describe("digital clock", () => {
  it("wakes only at the minute boundary while seconds are hidden", async () => {
    const probe = counted(<ClockWidget widget={widget("clock")} />);
    await render(probe.node);
    expect(container.querySelector(".clock-digits")?.textContent).toBe("09:41");
    const before = probe.commits.n;
    await advance(14_100);
    expect(container.querySelector(".clock-digits")?.textContent).toBe("09:42");
    await advance(45_000);
    expect(probe.commits.n - before).toBe(1);
  });

  it("still ticks every second when seconds are shown", async () => {
    const probe = counted(<ClockWidget widget={widget("clock", { showSeconds: true })} />);
    await render(probe.node);
    const before = probe.commits.n;
    await advance(5100);
    expect(probe.commits.n - before).toBe(5);
  });
});

describe("one time convention in every player", () => {
  it("shows the total length everywhere; a tap switches every player to the time left and is remembered", async () => {
    await render(<><Timeline media={track()} seekable /><MediaWidget expanded /></>);
    expect(times()).toEqual(["3:20", "von 3:20"]);
    await act(async () => { container.querySelector<HTMLButtonElement>(".time-toggle")!.click(); });
    expect(times()).toEqual(["-3:10", "noch 3:10"]);
    expect(container.querySelector(".time-toggle")?.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("emberdeck-media-remaining")).toBe("1");
    await act(async () => { container.querySelectorAll<HTMLButtonElement>(".time-toggle")[1].click(); });
    expect(times()).toEqual(["3:20", "von 3:20"]);
  });
});

describe("media page timeline", () => {
  it("can be used with the keyboard: arrows 5 s, Page Up/Down 30 s, Home and End", async () => {
    const run = setDeck(snapshotWith(track()));
    await render(<Timeline media={track()} seekable />);
    const bar = container.querySelector<HTMLElement>("[role=slider]")!;
    expect(bar.tabIndex).toBe(0);
    await key(bar, "PageUp");
    await key(bar, "ArrowRight");
    await key(bar, "PageDown");
    await key(bar, "End");
    await key(bar, "Home");
    expect(run.mock.calls.map((call) => (call as unknown[])[1])).toEqual([40, 15, 0, 199, 0].map((position) => ({ action: "seek", position, source: "Demo-Player" })));
  });

  it("shows the real position again after a cancelled gesture or a lost pointer capture", async () => {
    await render(<Timeline media={track()} seekable />);
    const bar = container.querySelector<HTMLElement>("[role=slider]")!;
    await pointer(bar, "pointerdown", 0.5);
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    await pointer(bar, "lostpointercapture");
    expect(bar.getAttribute("aria-valuenow")).toBe("10");
    await pointer(bar, "pointerdown", 0.75);
    expect(bar.getAttribute("aria-valuenow")).toBe("150");
    await pointer(bar, "pointercancel");
    expect(bar.getAttribute("aria-valuenow")).toBe("10");
  });

  it("ends a pull unsent when another title or player comes, or the title has no length for a moment", async () => {
    const run = setDeck(snapshotWith(track())), bar = () => container.querySelector<HTMLElement>("[role=slider]")!;
    for (const other of [{ title: "Paper Lanterns" }, { source: "Demo-Browser" }, { duration: 0 }]) {
      await render(<Timeline media={track()} seekable />);
      await pointer(bar(), "pointerdown", 0.5);
      expect(bar().getAttribute("aria-valuenow")).toBe("100");
      await render(<Timeline media={track(other)} seekable />);
      await render(<Timeline media={track()} seekable />);
      expect(bar().getAttribute("aria-valuenow")).toBe("10");
      // The finger is still down.
      await pointer(bar(), "pointermove", 0.75);
      await pointer(bar(), "pointerup", 0.75);
      expect([bar().getAttribute("aria-valuenow"), run.mock.calls]).toEqual(["10", []]);
    }
  });

  it("is not focusable when the player cannot seek", async () => {
    await render(<Timeline media={track()} seekable={false} />);
    expect(container.querySelector<HTMLElement>("[role=slider]")!.tabIndex).toBe(-1);
  });
});

describe("slider", () => {
  it("names the minus step in the interface language", async () => {
    setLanguage("en");
    await render(<Slider label="Volume" value={0.4} onCommit={() => undefined} stepButtons />);
    const labels = [...container.querySelectorAll(".slider-step")].map((b) => b.getAttribute("aria-label"));
    expect(labels).toEqual(["Decrease Volume", "Increase Volume"]);
  });

  it("lets go when the device is turned under the finger, and takes the keys again afterwards", async () => {
    const onCommit = vi.fn(), width = vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
    await render(<Slider label="Wiedergabeposition" value={0.2} onCommit={onCommit} />);
    const input = container.querySelector<HTMLInputElement>("input[type=range]")!;
    const says = (value: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
    await pointer(input, "pointerdown");
    await says("40");
    width.mockReturnValue(844);
    // The finger is still down, now over another place of the turned line.
    await says("90");
    await says("95");
    await pointer(input, "pointerup");
    expect(onCommit.mock.calls).toEqual([[0.4]]);
    expect(input.value).toBe("40");
    await key(input, "ArrowRight");
    await says("41");
    await act(async () => { input.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true })); });
    expect(onCommit.mock.calls).toEqual([[0.4], [0.41]]);
    width.mockRestore();
  });

  it("ends a pull unsent when the title changes or the line is switched off under the finger", async () => {
    const onCommit = vi.fn(), line = (of: string, value: number, disabled = false) => render(<Slider label="Wiedergabeposition" of={of} value={value} disabled={disabled} onCommit={onCommit} />);
    const input = () => container.querySelector<HTMLInputElement>("input[type=range]")!;
    const says = (value: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value); input().dispatchEvent(new Event("input", { bubbles: true })); });
    for (const [of, disabled] of [["b", false], ["a", true]] as const) {
      await line("a", .2);
      await pointer(input(), "pointerdown");
      await says("40");
      await line(of, .1, disabled);
      expect(input().value).toBe("10");
      // The finger is still down.
      await says("90");
      await pointer(input(), "pointerup");
      expect([input().value, onCommit.mock.calls]).toEqual(["10", []]);
      // It follows its title again, and the next pull counts.
      await line(of, .3);
      expect(input().value).toBe("30");
      await pointer(input(), "pointerdown");
      await says("50");
      await pointer(input(), "pointerup");
      expect(onCommit.mock.calls).toEqual([[.5]]);
      onCommit.mockClear();
      await render(null);
    }
  });

  it("sends a title without a length for a moment no jump to its beginning", async () => {
    const onSeek = vi.fn(), input = () => container.querySelector<HTMLInputElement>("input[type=range]")!;
    await render(<MediaTimeline media={track()} onSeek={onSeek} />);
    await pointer(input(), "pointerdown");
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), "40"); input().dispatchEvent(new Event("input", { bubbles: true })); });
    expect(input().value).toBe("40");
    await render(<MediaTimeline media={track({ duration: 0 })} onSeek={onSeek} />);
    await pointer(input(), "pointerup");
    await render(<MediaTimeline media={track()} onSeek={onSeek} />);
    expect([input().value, onSeek.mock.calls]).toEqual(["5", []]);
  });

  it("keeps the new value until Windows confirms instead of jumping back to an old one", async () => {
    const onCommit = vi.fn();
    await render(<Slider label="Lautstärke" value={0.2} onCommit={onCommit} stepButtons />);
    const input = () => container.querySelector<HTMLInputElement>("input[type=range]")!.value;
    await act(async () => { container.querySelectorAll<HTMLButtonElement>(".slider-step")[1].click(); });
    expect(onCommit).toHaveBeenCalledWith(0.21);
    // An update that left before the change arrives: the thumb stays where it was let go.
    await render(<Slider label="Lautstärke" value={0.19} onCommit={onCommit} stepButtons />);
    expect(input()).toBe("21");
    // No confirmation after 1.5 s: the slider shows the real value again.
    await advance(1600);
    expect(input()).toBe("19");
  });
});
