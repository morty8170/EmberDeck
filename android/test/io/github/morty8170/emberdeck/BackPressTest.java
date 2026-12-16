package io.github.morty8170.emberdeck;

/**
 * BackPress: the app's back button asks the page first (an open sheet closes, SHEET_BACK_EVENT); otherwise, or without an
 * answer in time, a hint, and a second press within 2 seconds closes the app. No page can keep the app from closing.
 */
final class BackPressTest {
    private static void expect(boolean ok, String what) {
        if (!ok) {
            throw new AssertionError(what);
        }
    }

    void testThePageThatTookItEndsThePress() {
        BackPress back = new BackPress();
        int n = back.ask(10_000);
        expect(n != 0, "the page is asked");
        expect(back.answer(n, "true", 10_010) == BackPress.Step.NONE, "handled by the page: nothing else");
        // The timeout after the answer changes nothing.
        expect(back.answer(n, null, 10_500) == BackPress.Step.NONE, "a late timeout is ignored");
    }

    void testUnhandledHintsAndASecondPressWithinTwoSecondsCloses() {
        BackPress back = new BackPress();
        expect(back.answer(back.ask(10_000), "false", 10_010) == BackPress.Step.HINT, "first press: the hint");
        expect(back.answer(back.ask(11_000), "false", 11_010) == BackPress.Step.EXIT, "second within 2 s: close");
        BackPress slow = new BackPress();
        slow.answer(slow.ask(10_000), "false", 10_000);
        expect(slow.answer(slow.ask(12_500), "false", 12_500) == BackPress.Step.HINT, "after 2 s only the hint again");
    }

    void testNoAnswerInTimeOrAnyOtherResultIsUnhandled() {
        BackPress back = new BackPress();
        int n = back.ask(10_000);
        expect(back.answer(n, null, 10_500) == BackPress.Step.HINT, "no answer within the time: the hint");
        expect(back.answer(n, "false", 10_700) == BackPress.Step.NONE, "the page's late answer does not act again");
        // "null" (a page that threw, or no page yet) is not a yes.
        BackPress other = new BackPress();
        expect(other.answer(other.ask(10_000), "null", 10_000) == BackPress.Step.HINT, "'null' is unhandled");
    }

    void testAnOlderQuestionIsIgnoredAfterANewPress() {
        BackPress back = new BackPress();
        int first = back.ask(10_000);
        int second = back.ask(10_100);
        expect(back.answer(first, "false", 10_200) == BackPress.Step.NONE, "the older answer is ignored");
        expect(back.answer(second, "false", 10_210) == BackPress.Step.HINT, "the newest answer counts");
    }

    void testAPageCannotKeepTheAppFromClosing() {
        BackPress back = new BackPress();
        long now = 10_000;
        for (int i = 0; i < BackPress.MAX_PAGE_STREAK; i++, now += 300) {
            back.answer(back.ask(now), "true", now);
        }
        expect(back.ask(now) == 0, "after a streak of taken presses the page is passed by");
        expect(back.unhandled(now) == BackPress.Step.HINT, "then the hint");
        expect(back.ask(now + 300) == 0, "still passed by");
        expect(back.unhandled(now + 300) == BackPress.Step.EXIT, "so a second press closes the app");
        expect(back.ask(now + 5_000) != 0, "after a pause the page is asked again");
    }

    void testTheScriptDispatchesTheCancelableEventOfThePage() {
        expect(BackPress.ASK_PAGE.startsWith("!window.dispatchEvent(new Event('emberdeck-back',")
                && BackPress.ASK_PAGE.contains("cancelable:true"), "the page's contract (SHEET_BACK_EVENT)");
    }
}
