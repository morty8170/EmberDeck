package io.github.morty8170.emberdeck;

/**
 * How long the app's own screens keep the display on (review RA I-2). A page decides that itself (setKeepAwake, with its
 * standby, black saver, pixel shift and night dimming); the app's own screens have none of that. The set-up screen and
 * "WebView too old" let the display go at once; the reconnect screen keeps it on only for a short retry window after it
 * appeared (a PC that restarts EmberDeck is back within it), never all night with a static screen for a PC that is off.
 * Pure Java, tested on the PC (ScreenAwakeTest).
 */
final class ScreenAwake {
    /** The reconnect screen keeps the display on this long after it appeared. */
    static final long RETRY_WINDOW_MS = 3 * 60 * 1000;

    private ScreenAwake() {
    }

    /** Milliseconds the reconnect screen shown since {@code since} still keeps the display on at {@code now}; 0: let it go. */
    static long retryLeft(long since, long now) {
        long left = since + RETRY_WINDOW_MS - now;
        return left > 0 && left <= RETRY_WINDOW_MS ? left : 0;
    }
}
