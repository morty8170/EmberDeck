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
    }

    void testSlowPressesEscapeATrappingPageAsWell() {
        // Review INT2 M1: a page that always says "taken", pressed once every 2.5 s without touching the screen.
        BackPress back = new BackPress();
        long now = 10_000;
        for (int i = 0; i < BackPress.MAX_PAGE_STREAK; i++, now += 2_500) {
            back.answer(back.ask(now), "true", now);
        }
        expect(back.ask(now) == 0, "no time resets the streak: still passed by");
        expect(back.unhandled(now) == BackPress.Step.HINT, "the hint");
        now += 2_500;
        expect(back.ask(now) == 0, "passed by again");
        expect(back.unhandled(now) == BackPress.Step.EXIT, "while passed by, the next press closes however slow it is");
    }

    void testATouchBetweenPressesLetsThePageAnswerAgain() {
        // Normal use: a sheet opened with a tap, closed with back, again and again.
        BackPress back = new BackPress();
        long now = 10_000;
        for (int i = 0; i < 10; i++, now += 1_000) {
            back.interacted();
            int n = back.ask(now);
            expect(n != 0, "press " + i + " goes to the page");
            expect(back.answer(n, "true", now) == BackPress.Step.NONE, "and the page closes its sheet");
        }
    }

    void testALateYesDisarmsTheExit() {
        // Review INT2 M2: the page answers "true" after the timeout already showed the hint.
        BackPress back = new BackPress();
        int first = back.ask(10_000);
        expect(back.answer(first, null, 10_000 + BackPress.ANSWER_MS) == BackPress.Step.HINT, "no answer in time: the hint");
        expect(back.answer(first, "true", 10_000 + BackPress.ANSWER_MS + 200) == BackPress.Step.NONE, "late yes: the sheet closed");
        // The next press is not the second of an exit: the page is asked, and without a sheet it is only the hint again.
        int second = back.ask(11_500);
        expect(second != 0, "the page is asked");
        expect(back.answer(second, "false", 11_510) == BackPress.Step.HINT, "a hint, not closing the app");
        // A late "false" changes nothing.
        BackPress other = new BackPress();
        int n = other.ask(10_000);
        other.answer(n, null, 10_000 + BackPress.ANSWER_MS);
        expect(other.answer(n, "false", 10_000 + BackPress.ANSWER_MS + 100) == BackPress.Step.NONE, "late no is ignored");
        expect(other.answer(other.ask(11_000), "false", 11_000) == BackPress.Step.EXIT, "so the next press within 2 s closes");
    }

    void testTheScriptDispatchesTheCancelableEventOfThePage() {
        expect(BackPress.ASK_PAGE.startsWith("!window.dispatchEvent(new Event('emberdeck-back',")
                && BackPress.ASK_PAGE.contains("cancelable:true"), "the page's contract (SHEET_BACK_EVENT)");
    }
}
