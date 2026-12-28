// How a screenshot ended, for a button that stands on no capture card (an own widget, a long press): the deck's message says it, unless
// a capture card on the page does. Loaded with the first such tap.
import type { ToastAction } from "../DeckContext";
import type { SnapshotStore } from "../snapshotStore";
import { said } from "./captureSpoken";
import { captureCardShown } from "./captureStage";
import { captureState } from "./captureTypes";
import { captureWords, unsavedCause } from "./captureWords";

/** Nobody waits longer for a picture (ms); a driver that hangs is given up after five seconds. */
const LONGEST = 12_000;

/** Listens for the end of the capture that was asked for just now (`since`, ms). */
export function answerCapture(store: SnapshotStore, since: number, toast: (text: string, action?: ToastAction) => unknown): void {
  const look = () => {
    const state = captureState(store.get().capture);
    if (state && state.shots !== "ok") { stop(); toast(captureWords.impossible()[0]); return; }
    if (!state?.result || state.result.at < since) return;
    stop();
    if (!captureCardShown()) toast(state.result.error && state.waiting ? `${said(state)}. ${unsavedCause(state.waiting.error)}` : said(state));
  };
  const leave = store.subscribe(look), timer = window.setTimeout(() => stop(), LONGEST);
  function stop() { leave(); window.clearTimeout(timer); }
  look();
}
