package io.github.morty8170.emberdeck;

import java.util.Objects;

/**
 * How long the app's own screens keep the display on (ScreenAwake.java, review RA I-2): the reconnect screen only for a
 * short retry window after it appeared, never all night for a PC that is off.
 */
final class ScreenAwakeTest {
    void testTheReconnectScreenKeepsTheDisplayOnOnlyForTheRetryWindow() {
        long since = 1_000_000;
        equal(ScreenAwake.RETRY_WINDOW_MS, ScreenAwake.retryLeft(since, since));
        equal(ScreenAwake.RETRY_WINDOW_MS - 1000, ScreenAwake.retryLeft(since, since + 1000));
        equal(0L, ScreenAwake.retryLeft(since, since + ScreenAwake.RETRY_WINDOW_MS));
        equal(0L, ScreenAwake.retryLeft(since, since + 8L * 60 * 60 * 1000));
    }

    void testTheWindowIsShort() {
        check(ScreenAwake.RETRY_WINDOW_MS >= 60_000 && ScreenAwake.RETRY_WINDOW_MS <= 5 * 60_000, "one to five minutes");
    }

    void testAClockBeforeTheStartNeverKeepsItOnLonger() {
        // elapsedRealtime never runs back; a broken value must not stretch the window.
        equal(0L, ScreenAwake.retryLeft(5000, 1000));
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
