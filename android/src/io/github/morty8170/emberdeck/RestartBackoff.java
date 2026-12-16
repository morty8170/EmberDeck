package io.github.morty8170.emberdeck;

/**
 * When the app may restart its process after a cable gap (MainActivity, ruling R23). One restart per gap is the rule; a
 * flapping cable must not turn that into a restart loop. The first restart happens at once and the next one waits at
 * least FIRST_MS after it. A restart that comes right at the earliest allowed time (within FLAP_MS of it: a restart that
 * had to wait for its turn) means the cable keeps failing: the wait doubles, up to MAX_MS. Any later restart finds a calm
 * cable and starts at FIRST_MS again - so the window does not grow with the wait. Times are
 * SystemClock.elapsedRealtime() values (since boot, the same across processes, kept in the app's prefs); after the phone
 * restarted, an earlier restart lies "in the future" and is forgotten. Pure Java, tested on the PC (RestartBackoffTest).
 */
final class RestartBackoff {
    static final long FIRST_MS = 10_000;
    static final long MAX_MS = 120_000;
    static final long FLAP_MS = 5_000;

    private RestartBackoff() {
    }

    /** Milliseconds until a restart may happen (0: now), given the last restart's time and the wait set then. */
    static long waitFor(long now, long lastAt, long lastWait) {
        if (lastAt <= 0 || now < lastAt) {
            return 0;
        }
        long due = lastAt + Math.max(0, Math.min(lastWait, MAX_MS));
        return now >= due ? 0 : due - now;
    }

    /** The wait that applies after a restart now: doubled while the cable keeps failing, FIRST_MS when it was calm. */
    static long nextWait(long now, long lastAt, long lastWait) {
        if (lastAt <= 0 || now < lastAt) {
            return FIRST_MS;
        }
        long wait = Math.max(FIRST_MS, Math.min(lastWait, MAX_MS));
        return now - (lastAt + wait) < FLAP_MS ? Math.min(wait * 2, MAX_MS) : FIRST_MS;
    }
}
