// A button that takes a screenshot but stands on no capture card (a shortcut, a built widget, a long press): nothing on it would show
// that anything happened, so the deck's message says how it ended (captureAnswer.ts, loaded with the first one).
import { useDeckActions, useSnapshotStore } from "../DeckContext";
import { lazyModule } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const captureAnswer = lazyModule(notOnPhone("capture/captureAnswer.ts", () => import("./captureAnswer")), { nearPcOnly: true });

interface Runs { type: string; target?: string }
const takesShot = (step: Runs & { steps?: readonly Runs[] }) => [step, ...step.steps ?? []].some(({ type, target }) => type === "capture" && target === "screenshot");

/** `done`: true once the host ran it; what went wrong the host has said by then. */
export function useShotAnswer() {
  const store = useSnapshotStore(), { toast } = useDeckActions();
  return (step: Runs & { steps?: readonly Runs[] }, done: Promise<unknown>) => {
    if (!takesShot(step)) return;
    const since = Date.now();
    void Promise.resolve(done).then((ran) => ran ? captureAnswer().then((m) => m.answerCapture(store, since, toast)) : undefined).catch(() => undefined);
  };
}
