// How a capture ended, for a button that stands on no capture card (an own widget, a long press), and what went wrong with any (a
// keyboard shortcut too): the deck's message says it, unless a capture card on the page does. Loaded with the first one.
import type { DeckActions, ToastAction } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import type { SnapshotStore } from "../snapshotStore";
import { said, shortcutRests } from "./captureSaid";
import { captureCardShown } from "./captureStage";
import { captureState } from "./captureTypes";
import { unsavedCause } from "./captureCause";
import { captureWords } from "./captureWords";

/** Nobody waits longer for a picture (ms); a driver that hangs is given up after five seconds. */
const LONGEST = 12_000;

/** What went wrong with the last capture, why, and the way to another folder while it still waits. */
export function sayTrouble(store: SnapshotStore, { run, toast }: Pick<DeckActions, "run" | "toast">): void {
  const state = captureState(store.get().capture);
  if (!state?.result?.error) return;
  // A card says it all the time: nobody would see that the press was heard.
  const rests = shortcutRests(state);
  if (rests) { toast(rests); return; }
  if (captureCardShown()) return;
  const { waiting, game } = state;
  if (!waiting) { toast(said(state)); return; }
  toast(`${said(state)}. ${unsavedCause(waiting.error)}`, { label: game ? `${t("Anderer Ordner")} (${t("verlässt das Spiel")})` : t("Anderer Ordner"), run: () => {
    const since = Date.now();
    void Promise.resolve(run("capture.folder", { kind: waiting.kind })).then((chosen) => { if (chosen) answerCapture(store, since, toast); });
  } });
}

/** Listens for the end of the capture that was asked for just now (`since`, ms). What went wrong comes from above. */
export function answerCapture(store: SnapshotStore, since: number, toast: (text: string, action?: ToastAction) => unknown): void {
  const look = () => {
    const state = captureState(store.get().capture);
    if (state && state.shots !== "ok" && !state.result?.key.startsWith("clip:")) { stop(); toast(captureWords.impossible()[0]); return; }
    if (!state?.result || state.result.at < since) return;
    stop();
    if (!state.result.error && !captureCardShown()) toast(said(state));
  };
  const leave = store.subscribe(look), timer = window.setTimeout(() => stop(), LONGEST);
  function stop() { leave(); window.clearTimeout(timer); }
  look();
}
