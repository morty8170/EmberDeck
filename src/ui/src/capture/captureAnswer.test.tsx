// A screenshot taken with a button that stands on no capture card: the deck's message says how it ended, once, and only while no capture
// card on the page says it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { keyInProfile } from "../hotkeys";
import { createSnapshotStore, emptySnapshot, type SnapshotStore } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { answerCapture, sayTrouble } from "./captureAnswer";
import { CaptureCard } from "./CaptureCard";
import type { CaptureState } from "./captureTypes";
import { useCaptureTrouble, useShotAnswer } from "./shotAnswer";

const NOW = 1_800_000_000_000, id = "1".repeat(32);
const state = (more: Partial<CaptureState> = {}): CaptureState => ({ shots: "ok", clips: "unchecked", screens: [{ monitor: "a", place: "only", number: 1, key: null, main: true }], missing: [], game: false, busy: null, result: null, waiting: null,
  last: null, since: 0, count: 0, replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 0 }, ...more });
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

  it("says that it cannot work here; what went wrong is said for every capture alike (below)", () => {
    answerCapture(store, NOW, toast);
    tell({ result: { key: "shot", at: NOW + 500, error: "failed" } });
    expect(toast).not.toHaveBeenCalled();
    answerCapture(store, NOW + 600, toast);
    tell({ shots: "remoteSession" });
    expect(toast.mock.calls.map(([text]) => text)).toEqual(["Geht hier nicht"]);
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

describe("a capture that went wrong while no capture card is on the page", () => {
  const waiting = { kind: "shot" as const, key: "shot", until: NOW + 600_000, error: "full" as const };
  const deck = (answers: Record<string, unknown> = {}) => { fakeDeck.reset({ snapshot: { ...emptySnapshot, capture: state() } }); fakeDeck.actions.run.mockImplementation(async (method) => answers[method]); return fakeDeck.actions.toast as unknown as ReturnType<typeof vi.fn<(text: string, action?: { label: string; run: () => void }) => void>>; };
  const Watch = () => { useCaptureTrouble(); return null; };
  const tell = (more: Partial<CaptureState>) => fakeDeck.actions.patchSnapshot({ capture: state(more) });

  it("is said once, whoever asked for it, with the reason and the way to another folder", async () => {
    vi.useRealTimers();
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const toast = deck({ "capture.folder": {} });
    await render(<Watch />);
    tell({ result: { key: "shot", at: NOW, error: "full" }, waiting });
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    const [text, action] = toast.mock.calls[0];
    expect([text, action!.label]).toEqual(["Der Screenshot ist noch nicht gespeichert. Das Laufwerk ist voll.", "Anderer Ordner"]);
    tell({ result: { key: "shot", at: NOW, error: "full" }, waiting, game: true }); // something else has changed
    action!.run();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("capture.folder", { kind: "shot" });
    // Saved there: the same message as for a button.
    await vi.waitFor(() => { tell({ result: { key: "shot", at: NOW + 60_000, id } }); expect(toast.mock.calls.map(([said]) => said)).toEqual(["Der Screenshot ist noch nicht gespeichert. Das Laufwerk ist voll.", "Screenshot gespeichert"]); });
  });

  it("names what leaves a game, and has no button where nothing can be done", () => {
    const toast = deck(), own = createSnapshotStore({ ...emptySnapshot, capture: state({ result: { key: "shot", at: NOW, error: "full" }, waiting, game: true }) });
    sayTrouble(own, fakeDeck.actions);
    own.set({ ...own.get(), capture: state({ result: { key: "shot", at: NOW + 1, error: "failed" } }) });
    sayTrouble(own, fakeDeck.actions);
    expect(toast.mock.calls.map(([text, action]) => [text, action?.label])).toEqual([["Der Screenshot ist noch nicht gespeichert. Das Laufwerk ist voll.", "Anderer Ordner (verlässt das Spiel)"], ["Der Screenshot hat nicht geklappt", undefined]]);
  });

  it("says why the shortcut for clips saves nothing now, once for each press, also with a card on the page", async () => {
    vi.useRealTimers();
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const toast = deck(), replay = (more: Partial<CaptureState["replay"]>) => ({ clips: "ok" as const, replay: { mode: "games" as const, asked: true, state: "waiting" as const, holds: 30, memory: 200, ...more } });
    const press = (at: number, more: Partial<CaptureState["replay"]>) => tell({ ...replay(more), result: { key: "clip:30", at, error: "notReady" } });
    await render(<><Watch /><CaptureCard widget={{ id: "w", kind: "capture", x: 0, y: 0, w: 4, h: 3, config: { captureKeys: ["screen:main", "clip:30"] } }} /></>);
    const said = async (texts: string[]) => { await vi.waitFor(() => expect(toast.mock.calls.map(([text]) => text)).toEqual(texts)); };
    press(NOW, { mode: "off", state: "off" });
    await said(["Clips sind aus"]);
    // The key goes on saying how it stands, and a screen reader hears it once.
    expect([document.querySelectorAll(".cap-key")[1].textContent, [...document.querySelectorAll("[role=status]")].map((s) => s.textContent)]).toEqual(["Letzte 30 sAus · Einschalten", [""]]);
    tell({ ...replay({ mode: "off", state: "off" }), result: { key: "clip:30", at: NOW, error: "notReady" }, game: true }); // something else has changed
    press(NOW + 1, {});
    await said(["Clips sind aus", "Clips warten auf ein Spiel"]);
    press(NOW + 2, { state: "paused", reason: "battery" });
    await said(["Clips sind aus", "Clips warten auf ein Spiel", "Clips: Pause im Akkubetrieb"]);
    // On their way: the key says it, and nobody else.
    press(NOW + 3, { state: "starting" });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect([toast.mock.calls.length, document.querySelectorAll(".cap-key")[1].textContent]).toEqual([3, "Letzte 30 sEinen Moment …"]);
  });

  it("is left to a card on the page, and nothing old is said when the deck starts", async () => {
    vi.useRealTimers();
    const now = vi.spyOn(Date, "now").mockReturnValue(NOW + 60_000);
    const toast = deck();
    tell({ result: { key: "shot", at: NOW, error: "failed" } });
    await render(<Watch />);
    await new Promise((resolve) => setTimeout(resolve, 60));
    now.mockReturnValue(NOW + 100_000);
    cleanup();
    await render(<><Watch /><CaptureCard widget={{ id: "w", kind: "capture", x: 0, y: 0, w: 4, h: 3, config: {} }} /></>);
    tell({ result: { key: "shot", at: NOW + 100_000, error: "failed" } });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(toast).not.toHaveBeenCalled();
  });
});

it("belongs to every button that captures, and to none that failed or does something else", async () => {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, capture: state() } });
  const answers: ReturnType<typeof useShotAnswer>[] = [], Button = () => { answers.push(useShotAnswer()); return null; };
  await render(<Button />);
  toast = fakeDeck.actions.toast as unknown as typeof toast;
  const tell = (more: Partial<CaptureState>) => fakeDeck.actions.patchSnapshot({ capture: state(more) });
  vi.useRealTimers();
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  answers.at(-1)!({ type: "url", target: "https://example.com" }, Promise.resolve(true));
  answers.at(-1)!({ type: "capture", target: "screenshot" }, Promise.resolve(undefined));
  await new Promise((resolve) => setTimeout(resolve, 60));
  tell({ result: { key: "shot", at: NOW + 1, id } });
  expect(toast).not.toHaveBeenCalled();
  answers.at(-1)!({ type: "multi", steps: [{ type: "url", target: "https://example.com" }, { type: "capture", target: "screenshot" }] }, Promise.resolve(true));
  // The answer comes with a part that loads now; the end of the capture is told again until it listens.
  await vi.waitFor(() => { tell({ result: { key: "shot", at: NOW + 60_000, id } }); expect(toast.mock.calls).toEqual([["Screenshot gespeichert"]]); });
  toast.mockClear();
  answers.at(-1)!({ type: "capture", target: "replay" }, Promise.resolve(true));
  await vi.waitFor(() => { tell({ result: { key: "clip:30", at: NOW + 60_000, id, seconds: 30 } }); expect(toast.mock.calls).toEqual([["Clip gespeichert, 30 Sekunden"]]); });
  expect([keyInProfile("captureShot"), keyInProfile("captureClip"), keyInProfile("dnd")]).toEqual([false, false, true]);
});
