// A button that takes a screenshot but stands on no capture card (a shortcut, a built widget, a long press): nothing on it would show
// that anything happened, so the deck's message says how it ended (captureAnswer.ts, loaded with the first one). What went wrong is said
// whoever asked for the capture, a keyboard shortcut too: useCaptureTrouble, once for the whole deck (App.tsx).
import { useEffect, useRef } from "react";
import { useDeckActions, useSnapshot, useSnapshotStore } from "../DeckContext";
import { lazyModule } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const captureAnswer = lazyModule(notOnPhone("capture/captureAnswer.ts", () => import("./captureAnswer")), { nearPcOnly: true });

/** What is older (ms) is no news: the deck has just started or was connected again. */
const FRESH = 15_000;

/** Says that a capture did not work or is not saved, once each, unless a capture card on the page does. */
export function useCaptureTrouble(): void {
  const store = useSnapshotStore(), actions = useDeckActions(), at = useSnapshot(({ capture }) => capture?.result?.error ? capture.result.at : 0), told = useRef(0);
  useEffect(() => {
    if (!at || at === told.current) return;
    told.current = at;
    if (Date.now() - at < FRESH) void captureAnswer().then((m) => m.sayTrouble(store, actions)).catch(() => undefined /* the part could not be loaded: lazyPart.tsx reported it */);
  }, [at, store, actions]);
}

interface Runs { type: string; target?: string }
const takesShot = (step: Runs & { steps?: readonly Runs[] }) => [step, ...step.steps ?? []].some(({ type, target }) => type === "capture" && target === "screenshot");

/** `done`: true once the host ran it; what went wrong the host has said by then. */
export function useShotAnswer() {
  const store = useSnapshotStore(), { toast } = useDeckActions();
  return (step: Runs & { steps?: readonly Runs[] }, done: Promise<unknown>) => {
    if (!takesShot(step)) return;
    const since = Date.now();
    void Promise.resolve(done).then((ran) => ran ? captureAnswer().then((m) => m.answerCapture(store, since, toast)) : undefined).catch(() => undefined /* the start itself failed: whoever started it says so */);
  };
}
