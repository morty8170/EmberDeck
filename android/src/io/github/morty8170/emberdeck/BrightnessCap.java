package io.github.morty8170.emberdeck;

/**
 * The page's night dimming (Standby, setBrightness) is a ceiling, not a lock: it never makes the screen brighter than
 * the phone's own brightness setting, and a change of that setting by the user ends it at once, so the phone's own
 * slider keeps working (bug report 0.31.1: "Helligkeit kann nicht mehr vom Handy selbst gesteuert werden"). Pure Java,
 * tested on the PC (BrightnessCapTest).
 */
final class BrightnessCap {
    /** The value that gives the choice back to the system. */
    static final float SYSTEM = -1f;
    /** The phone's brightness is unknown (the setting cannot be read). */
    static final float UNKNOWN = -1f;
    /** The raw setting cannot be read (Settings.System default). */
    static final int RAW_UNKNOWN = -1;
    /** The usual scale of Settings.System.SCREEN_BRIGHTNESS; some phones (e.g. MIUI) use 0 to 2047 or 4095. */
    static final int USUAL_MAX = 255;
    /** A change of the system setting by less than this share of its scale is rounding, not the user's slider. */
    static final float NOTICEABLE = 0.02f;

    private BrightnessCap() {
    }

    /** What the window gets for the page's {@code cap} (0 to 1, or SYSTEM) while the phone is set to {@code system}. */
    static float window(float cap, float system) {
        if (cap < 0) {
            return SYSTEM;
        }
        float limit = Math.min(1f, cap);
        return system < 0 ? limit : Math.min(limit, system);
    }

    /**
     * The phone's own brightness was moved by its user (not by the page): the dimming steps back. Decided on the raw
     * setting, so it also works on phones with a scale wider than 0 to 255 (review I-1): a step of at least 2 % of
     * the larger of 255 and the values seen.
     */
    static boolean userMoved(int before, int now) {
        if (before < 0 || now < 0) {
            return false;
        }
        int scale = Math.max(USUAL_MAX, Math.max(before, now));
        return Math.abs(now - before) >= Math.max(1, Math.round(NOTICEABLE * scale));
    }

    /**
     * The phone's setting (0 to 255, as Settings.System usually gives it) as 0 to 1. UNKNOWN when it cannot be read
     * or lies above 255 (a wider scale of unknown size): then the page's cap alone applies, no ceiling math.
     */
    static float systemLevel(int setting) {
        return setting < 0 || setting > USUAL_MAX ? UNKNOWN : setting / (float) USUAL_MAX;
    }
}
