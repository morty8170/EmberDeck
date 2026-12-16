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
    /** A change of the system setting by less than this (0 to 1) is rounding, not the user's slider. */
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

    /** The phone's own brightness was moved by its user (not by the page): the dimming steps back. */
    static boolean userMoved(float before, float now) {
        return before >= 0 && now >= 0 && Math.abs(now - before) >= NOTICEABLE;
    }

    /** The phone's setting (0 to 255, as Settings.System gives it) as 0 to 1; UNKNOWN when it cannot be read. */
    static float systemLevel(int setting) {
        return setting < 0 ? UNKNOWN : Math.min(1f, setting / 255f);
    }
}
