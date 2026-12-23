// The pairing window as the dialog follows it. The host opens it (remote.pair.start: a QR code valid for 120 seconds and
// once, and a short code for the Home Screen app for 10 minutes), checks what a device sends, and asks in its own Windows
// dialog before anything is saved. A device that used the window ends it; the status then says that the PC asks, and what
// came of the question (`pairingState`). Leaving the way ends the window, once – also when the dialog goes away with its
// window.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RemoteStatus } from "../../commands";
import { useDeckActions } from "../../DeckContext";

/** How long a QR code is valid. */
export const QR_SECONDS = 120;
const secondsUntil = (until: string | undefined, now: number) => {
  const end = until ? Date.parse(until) : Number.NaN;
  return Number.isNaN(end) ? 0 : Math.max(0, Math.ceil((end - now) / 1000));
};

/** "starting": asked for. "open": the codes are there, each with its own time. "used": a device showed it has the code, the
 * PC asks now. "declined": the person said no there. "dropped": the question got no answer, or the device could not be
 * saved. "ended": the codes are over. "failed": the host opened none (its message says why). */
export type PairWindowState = "closed" | "starting" | "open" | "used" | "declined" | "dropped" | "ended" | "failed";
export type PairWindow = ReturnType<typeof usePairWindow>;
const usedStates = { asking: "used", declined: "declined", ended: "dropped" } as const;
/** What the host says became of the device that used a window (null: nothing). */
export const usedState = (status: RemoteStatus | null) => (status?.pairingState ? usedStates[status.pairingState] : null);

export function usePairWindow({ status, take, wanted, paired }: {
  status: RemoteStatus | null; take: (status: RemoteStatus | undefined) => unknown;
  /** An iPhone or iPad was chosen and the PC can be reached: the window opens by itself, once. */
  wanted: boolean;
  /** The new device is in the list. */
  paired: boolean;
}) {
  const { run } = useDeckActions();
  const pairing = status?.pairing ?? null;
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  // A window of this way was open: what the status says about a used one is about it, not about an earlier one.
  const [shown, setShown] = useState(false);
  // Only the newest start counts (one that was left meanwhile shows nothing any more).
  const turn = useRef(0), started = useRef(false);
  // Whether a window may be open without a device having come (`app`: opened for the Android app over the cable).
  const own = useRef({ active: false, paired: false, cancelled: false, app: false });
  useLayoutEffect(() => { Object.assign(own.current, { active: asking || !!pairing || own.current.app, paired }); });

  const start = () => {
    const mine = ++turn.current;
    started.current = true;
    own.current.cancelled = false;
    setAsking(true); setFailed(false); setShown(false);
    void run("remote.pair.start").then((next) => {
      if (mine !== turn.current) return;
      take(next);
      setAsking(false); setFailed(!next?.pairing);
    });
  };
  const cancel = useCallback(() => {
    const state = own.current;
    started.current = false;
    setShown(false);
    if (!state.active || state.paired || state.cancelled) return;
    Object.assign(state, { cancelled: true, app: false });
    turn.current++;
    setAsking(false);
    void run("remote.pair.cancel", {}, { quiet: true });
  }, [run]);
  /** The Android app was opened with a window of its own (remote.app.open): it ends with the dialog like the other one. */
  const adopt = useCallback(() => { Object.assign(own.current, { active: true, cancelled: false, app: true }); }, []);

  // Once per way (also in StrictMode's second effect run). The PC out of reach meanwhile: a new one when it is back.
  useEffect(() => {
    if (wanted && !paired && !started.current) start();
    else if (!wanted && started.current) { started.current = false; setShown(false); setFailed(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, paired]);
  // Checked a moment later, so the trial unmount of StrictMode does not end the window it has just opened.
  const mountedAs = useRef<object | null>(null);
  useEffect(() => {
    const token = {};
    mountedAs.current = token;
    return () => { queueMicrotask(() => { if (mountedAs.current === token) cancel(); }); };
  }, [cancel]);

  if (wanted && !asking && pairing && !shown) setShown(true);
  const counting = wanted && !paired && !!pairing;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [counting, pairing?.expires]);

  const state: PairWindowState = asking ? "starting" : pairing ? "open" : failed ? "failed" : shown ? usedState(status) ?? "ended" : "closed";
  return {
    state, pairing, start, cancel, adopt,
    qrLeft: Math.min(QR_SECONDS, secondsUntil(pairing?.expires, now)),
    codeLeft: secondsUntil(pairing?.manualExpires, now),
  };
}
