package io.github.morty8170.emberdeck;

import java.util.Objects;

/** The night dimming is a ceiling that the phone's own brightness slider can lift (BrightnessCap.java). */
final class BrightnessCapTest {
    void testTheCeilingNeverBrightensADarkPhone() {
        equal(0.05f, BrightnessCap.window(0.15f, 0.05f));
        equal(0.15f, BrightnessCap.window(0.15f, 0.9f));
        equal(0.15f, BrightnessCap.window(0.15f, BrightnessCap.UNKNOWN));
    }

    void testNoCapGivesTheChoiceBackToTheSystem() {
        equal(BrightnessCap.SYSTEM, BrightnessCap.window(-1f, 0.4f));
        equal(1f, BrightnessCap.window(5f, 2f));
    }

    void testTheUsersSliderEndsTheDimming() {
        check(BrightnessCap.userMoved(0.3f, 0.6f), "raised");
        check(BrightnessCap.userMoved(0.6f, 0.3f), "lowered");
        check(!BrightnessCap.userMoved(0.3f, 0.305f), "rounding is not the user");
        check(!BrightnessCap.userMoved(BrightnessCap.UNKNOWN, 0.6f), "nothing known before");
        check(!BrightnessCap.userMoved(0.3f, BrightnessCap.UNKNOWN), "unreadable now");
    }

    void testTheSettingIsRead() {
        equal(1f, BrightnessCap.systemLevel(255));
        equal(1f, BrightnessCap.systemLevel(300));
        equal(BrightnessCap.UNKNOWN, BrightnessCap.systemLevel(-1));
        check(Math.abs(BrightnessCap.systemLevel(128) - 0.5f) < 0.01f, "half");
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("expected " + expected + " but was " + actual);
        }
    }

    private static void check(boolean condition, String what) {
        if (!condition) {
            throw new AssertionError(what);
        }
    }
}
