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
        // Raw Settings.System values (0 to 255 on most phones).
        check(BrightnessCap.userMoved(76, 153), "raised");
        check(BrightnessCap.userMoved(153, 76), "lowered");
        check(!BrightnessCap.userMoved(76, 77), "rounding is not the user");
        check(!BrightnessCap.userMoved(BrightnessCap.RAW_UNKNOWN, 153), "nothing known before");
        check(!BrightnessCap.userMoved(76, BrightnessCap.RAW_UNKNOWN), "unreadable now");
    }

    void testTheSliderIsSeenOnAWiderScale() {
        // Review I-1: some phones (e.g. MIUI) store 0 to 2047 or 4095; every position there used to read as 1.0.
        check(BrightnessCap.userMoved(600, 1800), "raised on 0..2047");
        check(BrightnessCap.userMoved(4000, 1000), "lowered on 0..4095");
        check(!BrightnessCap.userMoved(1800, 1810), "a small step on a wide scale is rounding");
        check(BrightnessCap.userMoved(200, 900), "from the 0..255 range into the wider one");
    }

    void testTheSettingIsRead() {
        equal(1f, BrightnessCap.systemLevel(255));
        // Above 255 the scale is not known: no ceiling math on it (the page's cap alone applies).
        equal(BrightnessCap.UNKNOWN, BrightnessCap.systemLevel(300));
        equal(BrightnessCap.UNKNOWN, BrightnessCap.systemLevel(2047));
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
