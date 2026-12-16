package io.github.morty8170.emberdeck;

/**
 * The app's back button (MainActivity.onBackPressed), without Android classes so Test-AndroidLogic.ps1 tests it. The page
 * is asked first with ASK_PAGE: it closes its top sheet (or the dialog over it) on the cancelable window event
 * "emberdeck-back" (SHEET_BACK_EVENT, src/ui/src/widgets/sheet/WidgetSheet.tsx) and says so with preventDefault, so the
 * script evaluates to true. Otherwise - also without an answer within ANSWER_MS (a page still loading or hung, not
 * EmberDeck's page, an older page without the event) - a short hint, and a second press within EXIT_MS closes the app.
 * A page that took MAX_PAGE_STREAK presses in a row, each within EXIT_MS of the one before, is passed by until a pause,
 * so no page can keep the app from closing. Answers are matched to their press: a late or second answer changes nothing.
 */
final class BackPress {
    /** Evaluated in the page; its result is "true" only when a listener called preventDefault. */
    static final String ASK_PAGE = "!window.dispatchEvent(new Event('emberdeck-back',{cancelable:true}))";
    /** How long the app waits for the page's answer before it goes on by itself. */
    static final long ANSWER_MS = 500;
    /** A second unhandled press within this time after the hint closes the app. */
    static final long EXIT_MS = 2000;
    /** Presses in a row the page may take before it is passed by. */
    static final int MAX_PAGE_STREAK = 3;

    /** What the app does after a press: nothing (the page took it, or the answer was not the current one), the hint, or close. */
    enum Step { NONE, HINT, EXIT }

    private static final long NEVER = Long.MIN_VALUE / 2;
    private int question;
    private long lastHint = NEVER;
    private long lastTaken = NEVER;
    private int streak;

    /** A back press at uptime `now`: the number of the question to the page, or 0 when the page is passed by (then
     * the caller acts on unhandled(now) at once). */
    int ask(long now) {
        if (streak >= MAX_PAGE_STREAK && now - lastTaken < EXIT_MS) {
            return 0;
        }
        return ++question;
    }

    /** The page's answer to question n: evaluateJavascript's result, or null when none came within ANSWER_MS. */
    Step answer(int n, String result, long now) {
        if (n == 0 || n != question) {
            return Step.NONE;
        }
        question++;
        if ("true".equals(result)) {
            streak = now - lastTaken < EXIT_MS ? streak + 1 : 1;
            lastTaken = now;
            return Step.NONE;
        }
        streak = 0;
        return unhandled(now);
    }

    /** The page did not take the press (or was passed by): the hint, or close when the hint came less than EXIT_MS ago. */
    Step unhandled(long now) {
        if (now - lastHint < EXIT_MS) {
            lastHint = NEVER;
            return Step.EXIT;
        }
        lastHint = now;
        return Step.HINT;
    }
}
