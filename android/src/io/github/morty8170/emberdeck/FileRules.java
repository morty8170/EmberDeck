package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;

/**
 * Which files the app takes from other apps, and how it shows them. Another app names the addresses, so every one is
 * suspicious: only content: of somebody else is read. A path (file:) would be opened with EmberDeck's own rights, an
 * address of EmberDeck's own would hand out its own files. Pure Java, tested on the PC (FileRulesTest).
 */
final class FileRules {
    private static final int SHOWN = 60;

    private FileRules() {
    }

    static boolean allowed(String scheme, String authority, String app) {
        return "content".equals(scheme) && authority != null && !authority.isEmpty() && !authority.equals(app) && !authority.startsWith(app + ".") && authority.indexOf('@') < 0;
    }

    /** What a page's file input asks for as MIME types; everything when it asks for nothing or for something unknown. */
    static List<String> types(String[] accept) {
        List<String> types = new ArrayList<>();
        if (accept != null) {
            for (String entry : accept) {
                for (String part : (entry == null ? "" : entry).split(",")) {
                    String type = part.trim();
                    if (type.isEmpty()) {
                        continue;
                    }
                    int slash = type.indexOf('/');
                    if (slash <= 0 || slash == type.length() - 1 || type.indexOf('/', slash + 1) >= 0) {
                        return List.of("*/*");
                    }
                    types.add(type);
                }
            }
        }
        return types.isEmpty() ? List.of("*/*") : types;
    }

    /** Only pictures and videos: Android's own photo picker can offer them. */
    static boolean onlyMedia(List<String> types) {
        for (String type : types) {
            if (!type.startsWith("image/") && !type.startsWith("video/")) {
                return false;
            }
        }
        return !types.isEmpty();
    }

    /** A file's name for the screen: one line, nothing invisible, a long one shortened in the middle (its ending stays). */
    static String shown(String name, String without) {
        String text = NoticeText.visible(NoticeText.clean(name));
        if (text.isEmpty()) {
            return without;
        }
        if (text.length() <= SHOWN) {
            return text;
        }
        int tail = text.length() - 19;
        if (Character.isLowSurrogate(text.charAt(tail))) {
            tail++;
        }
        return NoticeText.cut(text, SHOWN - 19) + text.substring(tail);
    }

    /** Whole percent; 100 only when everything is there. */
    static int percent(long sent, long size) {
        if (size <= 0 || sent <= 0) {
            return 0;
        }
        return sent >= size ? 100 : (int) Math.min(99, sent * 100.0 / size);
    }
}
