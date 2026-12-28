package io.github.morty8170.emberdeck;

import java.util.Objects;

/**
 * One notification as the PC may see it: cleaned, cut and allowed (NotificationFilter). {@code postedAt} is the phone's
 * clock; the PC only ever hears the age. Without title and text it says that there is something, nothing more. Says
 * nothing about itself in a log line.
 */
record Notice(String id, String app, String kind, String title, String text, long postedAt, boolean quiet) {
    /** Whether the PC would show the same: only a change of these is worth a message. */
    boolean showsLike(Notice other) {
        return other != null && app.equals(other.app) && kind.equals(other.kind) && Objects.equals(title, other.title) && Objects.equals(text, other.text);
    }

    @Override
    public String toString() {
        return "notice";
    }
}
