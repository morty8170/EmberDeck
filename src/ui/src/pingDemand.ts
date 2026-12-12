// Latency checks (a ping to the router and to 1.1.1.1) only while something on screen shows a ping: the network
// widget, the gaming view's ping tile or a built widget with a ping value. The host stops by itself 15 s after the
// last renewal, so a closed or reloaded interface never leaves the ping running. While the window is hidden the ping
// is off and comes back at once when it shows again (lease.ts).
import { useEffect } from "react";
import { call, nativeAvailable } from "./bridge";
import { createLease, onPageVisibility, pageVisibleNow } from "./lease";

const RENEW_MS = 5000;
// Swiping or re-rendering unmounts and mounts a widget within a moment: keep the ping (and its values) meanwhile.
const RELEASE_DELAY_MS = 1500;

// A failed renewal needs no handling: the next follows in 5 s and the host logs a failed command itself.
const ping = createLease((enabled) => void call("network.ping", { enabled }).catch(() => undefined), RENEW_MS, RELEASE_DELAY_MS, nativeAvailable, pageVisibleNow());
onPageVisibility((visible) => ping.setVisible(visible));

/** Keeps the host's latency check running while the calling component shows a ping and `active` is true. */
export function usePingDemand(active = true) {
  useEffect(() => {
    if (!active) return;
    ping.acquire();
    return ping.release;
  }, [active]);
}
