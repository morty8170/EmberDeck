package io.github.morty8170.emberdeck;

/** Texts of a notice: one line, cut to the shared limits. What may leave the phone is decided before (NotificationFilter). */
final class NoticeText {
    /** Longest app name, title and text (UTF-16 units; notify-vectors.json limits). */
    static final int APP = 40;
    static final int TITLE = 80;
    static final int TEXT = 300;

    private NoticeText() {
    }

    /** One line: every run of spaces, breaks, tabs and control characters is one space, half a character is "?". */
    static String clean(String text) {
        if (text == null) {
            return "";
        }
        StringBuilder out = new StringBuilder(Math.min(text.length(), 4096));
        boolean gap = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isWhitespace(c) || Character.isSpaceChar(c) || Character.isISOControl(c)) {
                gap = out.length() > 0;
                continue;
            }
            if (gap) {
                out.append(' ');
                gap = false;
            }
            if (Character.isHighSurrogate(c) && i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                out.append(c).append(text.charAt(++i));
            } else {
                out.append(Character.isSurrogate(c) ? '?' : c);
            }
        }
        return out.toString();
    }

    /** At most {@code max} units, an ellipsis as the last one when something is missing, never through a character. */
    static String cut(String text, int max) {
        if (text.length() <= max) {
            return text;
        }
        int end = max - 1;
        if (Character.isHighSurrogate(text.charAt(end - 1))) {
            end--;
        }
        return text.substring(0, end) + '\u2026';
    }

    /** An app's name: never empty, also when the app's own name shows nothing. */
    static String app(String name) {
        String text = clean(name);
        return visible(text).isEmpty() ? "App" : cut(text, APP);
    }

    /** The text without characters that show nothing (zero width, direction, joiners). */
    static String visible(String text) {
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); ) {
            int c = text.codePointAt(i);
            if (Character.getType(c) != Character.FORMAT) {
                out.appendCodePoint(c);
            }
            i += Character.charCount(c);
        }
        return out.toString().trim();
    }
}
