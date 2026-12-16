package io.github.morty8170.emberdeck;

import java.util.Objects;

/**
 * When the app may restart its process after a cable gap (RestartBackoff.java, ruling R23): the first restart at once,
 * a flapping cable (restarts right after the earliest allowed time) waits twice as long each time up to 2 minutes, a calm
 * cable starts at 10 seconds again. Times are SystemClock.elapsedRealtime() values (since boot, kept across processes).
 */
final class RestartBackoffTest {
    void testTheFirstRestartHappensAtOnce() {
        equal(0L, RestartBackoff.waitFor(50_000, 0, 0));
        equal(RestartBackoff.FIRST_MS, RestartBackoff.nextWait(50_000, 0, 0));
    }

    void testASecondRestartWaitsForTheLastWait() {
        long last = 100_000;
        equal(4_000L, RestartBackoff.waitFor(last + 6_000, last, 10_000));
        equal(0L, RestartBackoff.waitFor(last + 10_000, last, 10_000));
        equal(0L, RestartBackoff.waitFor(last + 60_000, last, 10_000));
    }

    void testAFlappingCableDoublesTheWaitUpToTwoMinutes() {
        long last = 100_000;
        // A restart right at (or shortly after) the earliest allowed time: the cable keeps failing.
        equal(20_000L, RestartBackoff.nextWait(last + 10_000, last, 10_000));
        equal(40_000L, RestartBackoff.nextWait(last + 20_000 + RestartBackoff.FLAP_MS - 1, last, 20_000));
        equal(RestartBackoff.MAX_MS, RestartBackoff.nextWait(last + 100_000, last, 100_000));
        equal(RestartBackoff.MAX_MS, RestartBackoff.nextWait(last + RestartBackoff.MAX_MS, last, RestartBackoff.MAX_MS));
    }

    void testGapsThatEndLongAfterTheirTurnNeverGrowTheWait() {
        // Gaps that end now and then, 20 to 50 seconds apart (as in the emulator test bench): a restart that did not have
        // to wait for its turn is no flapping, so no backoff builds up and none of them is held back.
        long at = 100_000;
        long wait = RestartBackoff.nextWait(at, 0, 0);
        for (long gap : new long[] {20_000, 32_000, 50_000, 25_000, 40_000}) {
            long next = at + gap;
            equal(0L, RestartBackoff.waitFor(next, at, wait));
            wait = RestartBackoff.nextWait(next, at, wait);
            equal(RestartBackoff.FIRST_MS, wait);
            at = next;
        }
    }

    void testACalmCableStartsAgainAtTheFirstWait() {
        long last = 100_000;
        equal(RestartBackoff.FIRST_MS, RestartBackoff.nextWait(last + 40_000 + RestartBackoff.FLAP_MS, last, 40_000));
    }

    void testAPhoneRestartForgetsTheLastRestart() {
        // elapsedRealtime starts at 0 again after the phone restarted: an earlier "last restart" lies in the future.
        equal(0L, RestartBackoff.waitFor(5_000, 900_000, 120_000));
        equal(RestartBackoff.FIRST_MS, RestartBackoff.nextWait(5_000, 900_000, 120_000));
    }

    void testBrokenStoredValuesNeverBlockForLong() {
        equal(0L, RestartBackoff.waitFor(10_000, -5, -5));
        long wait = RestartBackoff.waitFor(10_000, 9_000, Long.MAX_VALUE);
        check(wait <= RestartBackoff.MAX_MS, "a stored wait beyond the cap is capped");
        equal(RestartBackoff.MAX_MS, RestartBackoff.nextWait(10_000, 9_000, Long.MAX_VALUE));
    }

    private static void check(boolean condition, String what) {
        if (!condition) {
            throw new AssertionError(what);
        }
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("expected <" + expected + "> but was <" + actual + ">");
        }
    }
}
