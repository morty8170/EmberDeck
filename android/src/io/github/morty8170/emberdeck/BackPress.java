package io.github.morty8170.emberdeck;

/**
 * The app's back button (MainActivity.onBackPressed), without Android classes so Test-AndroidLogic.ps1 tests it. The page
 * is asked first with ASK_PAGE: it closes what is open on top (a sheet, a dialog, the device sheet: remote/appBack.ts) on
 * the cancelable window event "emberdeck-back" and says so with preventDefault, so the script evaluates to true.
 * Otherwise - also without an answer within ANSWER_MS (a page still loading or hung, not EmberDeck's page, an older page
 * without the event) - a short hint, and a second press within EXIT_MS closes the app.
 * No page can keep the app from closing: after MAX_PAGE_STREAK presses in a row that the page took without a touch or a
 * key on the screen in between (MainActivity reports them: interacted), the page is passed by - the hint, and the next
 * press closes however slow it comes. A touch lets the page answer again (normal use: a sheet opened with a tap, closed
 * with back). Answers are matched to their press; a late "true" after the timeout (the page closed its sheet after all)
 * takes back the armed exit, so the next press is not the second of an exit.
 */
final class BackPress {
    /** Evaluated in the page; its result is "true" only when a listener called preventDefault. */
    static final String ASK_PAGE = "!window.dispatchEvent(new Event('emberdeck-back',{cancelable:true}))";
    /** How long the app waits for the page's answer before it goes on by itself. */
    static final long ANSWER_MS = 800;
    /** A second unhandled press within this time after the hint closes the app. */
    static final long EXIT_MS = 2000;
    /** Presses in a row (no touch between them) the page may take before it is passed by. */
    static final int MAX_PAGE_STREAK = 3;

    /** What the app does after a press: nothing (the page took it, or the answer was not the current one), the hint, or close. */
    enum Step { NONE, HINT, EXIT }

    private static final long NEVER = Long.MIN_VALUE / 2;
    private int question;
    /** The question whose answer did not come in time (a late "true" for it disarms the exit), else 0. */
    private int timedOut;
    private long lastHint = NEVER;
    private int streak;

    /** A touch or a key on the screen (not back): the person uses the page, so it may answer back presses again. */
    void interacted() {
        streak = 0;
    }

    /** A back press at uptime `now`: the number of the question to the page, or 0 when the page is passed by (then
     * the caller acts on unhandled(now) at once). */
    int ask(long now) {
        if (streak >= MAX_PAGE_STREAK) {
            return 0;
        }
        return ++question;
    }

    /** The page's answer to question n: evaluateJavascript's result, or null when none came within ANSWER_MS. */
    Step answer(int n, String result, long now) {
        if (n == 0) {
            return Step.NONE;
        }
        if (n == timedOut && "true".equals(result)) {
            timedOut = 0;
            taken();
            return Step.NONE;
        }
        if (n != question) {
            return Step.NONE;
        }
        question++;
        if ("true".equals(result)) {
            taken();
            return Step.NONE;
        }
        timedOut = result == null ? n : 0;
        streak = 0;
        return unhandled(now);
    }

    /** The page did not take the press (or was passed by): the hint, or close when the hint came less than EXIT_MS ago -
     * or at any time while the page is passed by. */
    Step unhandled(long now) {
        if (lastHint != NEVER && (streak >= MAX_PAGE_STREAK || now - lastHint < EXIT_MS)) {
            lastHint = NEVER;
            return Step.EXIT;
        }
        lastHint = now;
        return Step.HINT;
    }

    /** The page took a press: one more in the streak, and an earlier hint no longer counts. */
    private void taken() {
        streak++;
        lastHint = NEVER;
    }
}
