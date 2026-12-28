package io.github.morty8170.emberdeck;

import java.text.Normalizer;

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
            if (blank(c)) {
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
        return plain(name).isEmpty() ? "App" : cut(clean(name), APP);
    }

    /**
     * For comparing only, never for showing: one line in one spelling, so that nothing hides behind another. Without
     * characters that show nothing, letters without their marks, every digit of any script or shape as 0 to 9.
     */
    static String plain(String text) {
        if (text == null) {
            return "";
        }
        StringBuilder seen = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); ) {
            int c = text.codePointAt(i);
            if (blank(c)) {
                if (seen.length() > 0 && seen.charAt(seen.length() - 1) != ' ') {
                    seen.append(' ');
                }
            } else if (!showsNothing(c)) {
                seen.appendCodePoint(c);
            }
            i += Character.charCount(c);
        }
        String apart = Normalizer.normalize(seen, Normalizer.Form.NFKD);
        StringBuilder out = new StringBuilder(apart.length());
        for (int i = 0; i < apart.length(); ) {
            int c = apart.codePointAt(i);
            int type = Character.getType(c);
            if (type == Character.DECIMAL_DIGIT_NUMBER) {
                out.append((char) ('0' + Character.digit(c, 10)));
            } else if (type != Character.NON_SPACING_MARK && type != Character.ENCLOSING_MARK) {
                out.appendCodePoint(c);
            }
            i += Character.charCount(c);
        }
        return Normalizer.normalize(out, Normalizer.Form.NFC).trim();
    }

    private static boolean blank(int c) {
        return Character.isWhitespace(c) || Character.isSpaceChar(c) || Character.isISOControl(c);
    }

    /** Invisible by its category, or a letter, mark or symbol without anything to see (the host's PhoneText names the same). */
    private static boolean showsNothing(int c) {
        switch (Character.getType(c)) {
            case Character.FORMAT:
            case Character.PRIVATE_USE:
            case Character.UNASSIGNED:
            case Character.SURROGATE:
                return true;
            default:
                return c == 0x115F || c == 0x1160 || c == 0x3164 || c == 0xFFA0 || c == 0x2800 || c == 0xFFFD || c == 0x034F || c == 0x17B4 || c == 0x17B5
                        || (c >= 0x180B && c <= 0x180F) || (c >= 0xFE00 && c <= 0xFE0F) || c == 0x1D159 || (c >= 0xE0100 && c <= 0xE01EF);
        }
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
