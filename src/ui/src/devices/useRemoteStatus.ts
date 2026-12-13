// The status of "Handy & Tablet" for the settings and the device centre: read when shown, then kept current by the
// host's "remote" event (sent after every change, also from the notification area or a device connecting). A failed
// read stays visible (`failed`), never replaced by a guessed state.
import { useCallback, useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import type { RemoteStatus } from "../commands";
import { onRemoteStatus } from "../remote/remoteApi";

/** Only an answer of the right shape counts (a browser preview or a stand-in may answer anything). */
const isStatus = (value: unknown): value is RemoteStatus =>
  !!value && typeof value === "object" && typeof (value as RemoteStatus).usage === "string" && Array.isArray((value as RemoteStatus).devices);

export function useRemoteStatus(active = true) {
  const { run } = useDeckActions();
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [failed, setFailed] = useState(false);
  /** Takes the status an action answered with (each remote.* command answers with the status after the change). */
  const take = useCallback((next: RemoteStatus | undefined): next is RemoteStatus => {
    if (!isStatus(next)) return false;
    setStatus(next);
    setFailed(false);
    return true;
  }, []);
  const read = useCallback(async () => {
    const result = await run("remote.status", {}, { quiet: true });
    if (!take(result)) setFailed(true);
  }, [run, take]);
  useEffect(() => {
    if (!active) return;
    let live = true, heard = false;
    // An event that arrives before the answer is newer than it; the answer then changes nothing.
    const stop = onRemoteStatus((next) => { if (live) { heard = true; take(next); } });
    void run("remote.status", {}, { quiet: true }).then((result) => {
      if (live && !heard && !take(result)) setFailed(true);
    });
    return () => { live = false; stop(); };
  }, [active, run, take]);
  return { status, failed, take, read };
}
