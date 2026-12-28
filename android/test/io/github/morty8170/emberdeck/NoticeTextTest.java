package io.github.morty8170.emberdeck;

/** Texts of notices: one line, never half a character, cut with an ellipsis. */
final class NoticeTextTest {
    void testMakesOneLine() {
        Expect.equal("Essen um sieben?", NoticeText.clean("  Essen\r\n\tum \u0007 sieben?\u2028 "), "breaks, tabs, controls");
        Expect.equal("", NoticeText.clean(null), "nothing");
        Expect.equal("a? b", NoticeText.clean("a\uD83D b"), "half a character");
        Expect.equal("\uD83D\uDC4B", NoticeText.clean("\uD83D\uDC4B"), "a whole one stays");
    }

    void testCutsWithAnEllipsisAndNeverThroughACharacter() {
        Expect.equal("abcd", NoticeText.cut("abcd", 4), "fits");
        Expect.equal("abc\u2026", NoticeText.cut("abcde", 4), "cut");
        Expect.equal("ab\u2026", NoticeText.cut("ab\uD83D\uDC4Bxyz", 4), "not through the pair");
        Expect.equal(4, NoticeText.cut("a\uD83D\uDC4Bxyz", 4).length(), "the pair fits");
    }

    void testAnAppAlwaysHasAName() {
        Expect.equal("App", NoticeText.app(null), "no name");
        Expect.equal("App", NoticeText.app(" \u200B\u202E\uFEFF\n"), "a name that shows nothing");
        for (String name : new String[] {"\u3164", "\u2800\uFE0F", "\u0301"}) {
            Expect.equal("App", NoticeText.app(name), "blank letters and marks show nothing either");
        }
        Expect.equal("Chat", NoticeText.app("Chat"), "a name");
        Expect.equal(40, NoticeText.app(Expect.times("x", 90)).length(), "40 at most");
    }
}
