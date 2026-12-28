package io.github.morty8170.emberdeck;

import java.util.List;

/** The message inside a request to /api/app/notify: what is there, what changed, what is gone. */
final class NotifyMessage {
    /** Most notices and most removed names in one message (notify-vectors.json limits). */
    static final int NOTICES = 32;
    static final int GONE = 64;
    /** Older ones do not go to the PC. */
    static final int AGE_SECONDS = 86_400;
    /** Beyond this age the PC shows a notice in its list without a banner. */
    private static final int QUIET_AFTER_SECONDS = 120;

    /** The question whether the PC wants notifications; carries nothing. */
    static final String HELLO = "{}";
    /** Nothing there any more: sharing ended. */
    static final String FAREWELL = "{\"all\":true,\"list\":[]}";

    private NotifyMessage() {
    }

    /** Everything there is. {@code now} is the phone's clock. */
    static String whole(List<Notice> list, long now) {
        StringBuilder out = new StringBuilder(4096).append("{\"all\":true,");
        list(out, list, now);
        return out.append('}').toString();
    }

    /** Only what differs from what the PC confirmed. */
    static String change(List<Notice> changed, List<String> gone, long now) {
        StringBuilder out = new StringBuilder(1024).append('{');
        list(out, changed, now);
        out.append(",\"gone\":[");
        for (int i = 0; i < gone.size(); i++) {
            Json.quote(i == 0 ? out : out.append(','), gone.get(i));
        }
        return out.append("]}").toString();
    }

    private static void list(StringBuilder out, List<Notice> list, long now) {
        out.append("\"list\":[");
        for (int i = 0; i < list.size(); i++) {
            Notice n = list.get(i);
            long age = Math.min(AGE_SECONDS, Math.max(0, (now - n.postedAt()) / 1000));
            out.append(i == 0 ? "{\"id\":" : ",{\"id\":");
            Json.quote(out, n.id());
            Json.quote(out.append(",\"app\":"), n.app());
            Json.quote(out.append(",\"kind\":"), n.kind());
            if (n.title() != null) {
                Json.quote(out.append(",\"title\":"), n.title());
            }
            if (n.text() != null) {
                Json.quote(out.append(",\"text\":"), n.text());
            }
            out.append(",\"age\":").append(age);
            if (n.quiet() || age > QUIET_AFTER_SECONDS) {
                out.append(",\"quiet\":true");
            }
            out.append('}');
        }
        out.append(']');
    }
}
