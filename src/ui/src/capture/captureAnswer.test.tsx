// A screenshot taken with a button that stands on no capture card: the deck's message says how it ended, once, and only while no capture
// card on the page says it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { keyInProfile } from "../hotkeys";
import { createSnapshotStore, emptySnapshot, type SnapshotStore } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { answerCapture } from "./captureAnswer";
import { CaptureCard } from "./CaptureCard";
import type { CaptureState } from "./captureTypes";
import { useShotAnswer } from "./shotAnswer";

const NOW = 1_800_000_000_000, id = "1".repeat(32);
const state = (more: Partial<CaptureState> = {}): CaptureState => ({ shots: "ok", clips: "unchecked", screens: [{ monitor: "a", place: "only", number: 1, key: null, main: true }], missing: [], game: false, busy: null, result: null, waiting: null,
  last: null, since: 0, count: 0, replay: { mode: "off", asked: false, state: "off", holds: 0, microphone: false, memory: 0 }, ...more });
let store: SnapshotStore, toast: ReturnType<typeof vi.fn<(text: string) => void>>;
const tell = (more: Partial<CaptureState>) => store.set({ ...store.get(), capture: state(more) });
beforeEach(() => { vi.useFakeTimers({ now: NOW }); store = createSnapshotStore({ ...emptySnapshot, capture: state() }); toast = vi.fn(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the answer for a button without a capture card", () => {
  it("comes with the end of exactly this capture, once", () => {
    tell({ result: { key: "shot", at: NOW - 1, id, copied: true } }); // the one before
    answerCapture(store, NOW, toast);
    expect(toast).not.toHaveBeenCalled();
    tell({ busy: { kind: "shot", key: "shot", at: NOW } });
    tell({ result: { key: "shot", at: NOW + 300, id, copied: true } });
    tell({ result: { key: "shot", at: NOW + 900, id, copied: true } });
    expect(toast.mock.calls).toEqual([["Screenshot gespeichert und kopiert"]]);
  });

  it("says what went wrong, and why it is not saved", () => {
    answerCapture(store, NOW, toast);
    tell({ result: { key: "shot", at: NOW + 300, error: "full" }, waiting: { kind: "shot", key: "shot", until: NOW + 600_000, error: "full" } });
    answerCapture(store, NOW + 400, toast);
    tell({ result: { key: "shot", at: NOW + 500, error: "failed" } });
    answerCapture(store, NOW + 600, toast);
    tell({ shots: "remoteSession" });
    expect(toast.mock.calls.map(([text]) => text)).toEqual(["Der Screenshot ist noch nicht gespeichert. Das Laufwerk ist voll.", "Der Screenshot hat nicht geklappt", "Geht hier nicht"]);
  });

  it("is left to a capture card on the page, and nobody waits for ever", async () => {
    fakeDeck.reset({ snapshot: { ...emptySnapshot, capture: state() } });
    await render(<CaptureCard widget={{ id: "w", kind: "capture", x: 0, y: 0, w: 4, h: 3, config: {} }} />);
    answerCapture(store, NOW, toast);
    tell({ result: { key: "shot", at: NOW + 300, id } });
    expect(toast).not.toHaveBeenCalled();
    cleanup();
    answerCapture(store, NOW + 400, toast);
    vi.advanceTimersByTime(20_000);
    tell({ result: { key: "shot", at: NOW + 21_000, id } });
    expect(toast).not.toHaveBeenCalled();
  });
});

it("belongs to every button that takes a screenshot, and to none that failed or does something else", async () => {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, capture: state() } });
  const answers: ReturnType<typeof useShotAnswer>[] = [], Button = () => { answers.push(useShotAnswer()); return null; };
  await render(<Button />);
  toast = fakeDeck.actions.toast as unknown as typeof toast;
  const tell = (more: Partial<CaptureState>) => fakeDeck.actions.patchSnapshot({ capture: state(more) });
  vi.useRealTimers();
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  answers.at(-1)!({ type: "capture", target: "replay" }, Promise.resolve(true));
  answers.at(-1)!({ type: "url", target: "https://example.com" }, Promise.resolve(true));
  answers.at(-1)!({ type: "capture", target: "screenshot" }, Promise.resolve(undefined));
  await new Promise((resolve) => setTimeout(resolve, 60));
  tell({ result: { key: "shot", at: NOW + 1, id } });
  expect(toast).not.toHaveBeenCalled();
  answers.at(-1)!({ type: "multi", steps: [{ type: "url", target: "https://example.com" }, { type: "capture", target: "screenshot" }] }, Promise.resolve(true));
  // The answer comes with a part that loads now; the end of the capture is told again until it listens.
  await vi.waitFor(() => { tell({ result: { key: "shot", at: NOW + 60_000, id } }); expect(toast.mock.calls).toEqual([["Screenshot gespeichert"]]); });
  expect([keyInProfile("captureShot"), keyInProfile("dnd")]).toEqual([false, true]);
});
