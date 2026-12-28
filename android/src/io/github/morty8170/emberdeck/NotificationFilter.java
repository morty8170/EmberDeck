package io.github.morty8170.emberdeck;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * What of the phone's notifications may go to the PC, decided before anything is encrypted (contract of
 * /api/app/notify, "what never leaves the phone"). Whatever is held back is held back as a whole; in doubt it stays on
 * the phone. Reads the uncut texts. Pure Java, tested on the PC (NotificationFilterTest); no regular expressions, so
 * Android and the PC cannot differ.
 */
final class NotificationFilter {
    /** Kinds that show a state instead of news: running, playing, on the way, in a call. */
    private static final Set<String> STATES = Set.of("transport", "service", "progress", "sys", "navigation", "call", "stopwatch", "location_sharing", "workout");
    /** Words that make a group of digits a code, anywhere in a word. */
    private static final String[] CODE_PARTS = {"code", "c\u00F3dig", "codig", "codice", "kennwort", "passwor", "parol", "contrase", "mot de passe", "wachtwoord",
        "einmal", "best\u00E4tig", "bestaetig", "verifi", "verify", "authenti", "login", "log in", "log-in", "anmeld", "einlogg", "sign in", "sign-in", "zugang", "freigabe",
        "freischalt", "confirm", "sicherheit", "security", "one-time", "one time", "onetime"};
    /** The same as whole words only ("Tristan" and "Spinat" are none). */
    private static final Set<String> CODE_WORDS = Set.of("pin", "puk", "tan", "mtan", "smstan", "pushtan", "phototan", "chiptan", "etan", "itan", "otp", "totp", "2fa", "mfa", "kod", "kodu");
    /** Apps for codes and passwords, by the words such apps carry in their own name. */
    private static final String[] SAFE_PARTS = {"authenticat", "authentif", "password", "passwort", "passwd", "kennwort", "passkey", "keychain"};
    private static final Set<String> SAFE_WORDS = Set.of("otp", "totp", "hotp", "2fa", "mfa");

    private NotificationFilter() {
    }

    static boolean passes(Posted p, ShareChoice choice) {
        if (p.own || !p.ownUser || p.pack == null || !choice.apps().contains(p.pack) || keepsToItself(p.pack, p.app)) {
            return false;
        }
        if (p.secret || p.ongoing || p.service || p.media || p.progress || p.localOnly || p.groupSummary || (p.category != null && STATES.contains(p.category))) {
            return false;
        }
        if (p.importance < Posted.IMPORTANCE_DEFAULT && !choice.silent()) {
            return false;
        }
        return !holdsCode(p.title, p.text, p.longText);
    }

    /** An app for one-time codes or passwords: nothing of it ever goes to the PC, it cannot even be chosen. */
    static boolean keepsToItself(String pack, String app) {
        for (String name : new String[] {pack, app}) {
            if (name == null) {
                continue;
            }
            String text = oneSpelling(name).toLowerCase(Locale.ROOT);
            for (String part : SAFE_PARTS) {
                if (text.contains(part)) {
                    return true;
                }
            }
            for (String word : words(text)) {
                if (SAFE_WORDS.contains(word) || (word.endsWith("pass") && !word.endsWith("compass"))) {
                    return true;
                }
            }
        }
        return false;
    }

    /** The notice for the PC; only for a notification that passes. */
    static Notice notice(Posted p, ShareChoice choice, String id) {
        boolean nameOnly = !choice.texts() || p.hidden;
        return new Notice(id, NoticeText.app(p.app), kind(p.category), nameOnly ? null : line(p.title, NoticeText.TITLE), nameOnly ? null : line(p.text, NoticeText.TEXT),
                p.postedAt, p.before || p.quietUpdate || p.importance < Posted.IMPORTANCE_DEFAULT);
    }

    private static String line(String text, int max) {
        String clean = NoticeText.clean(text);
        return clean.isEmpty() ? null : NoticeText.cut(clean, max);
    }

    private static String kind(String category) {
        if (category == null) {
            return "other";
        }
        switch (category) {
            case "msg":
                return "message";
            case "email":
                return "mail";
            case "missed_call":
                return "missed";
            case "event":
                return "calendar";
            case "reminder":
                return "reminder";
            case "social":
                return "social";
            default:
                return "other";
        }
    }

    /* ---------------- one-time codes and passwords ---------------- */

    /**
     * A one-time code: something that looks like a code (4 to 8 digits, also written in groups, or capitals mixed with
     * digits) together with a word such as code, PIN, TAN or password, anywhere in the texts; or a text that is nothing but
     * a code. A guess from words: it can miss one, and it can hold back a harmless message.
     */
    private static boolean holdsCode(String title, String text, String longText) {
        String[] all = {oneSpelling(title), oneSpelling(text), oneSpelling(longText)};
        boolean code = false;
        boolean word = false;
        for (String t : all) {
            code |= looksLikeCode(t);
            word |= namesCode(t.toLowerCase(Locale.ROOT));
        }
        return code && (word || onlyDigits(all[1]) || onlyDigits(all[2]));
    }

    private static boolean namesCode(String text) {
        for (String part : CODE_PARTS) {
            if (text.contains(part)) {
                return true;
            }
        }
        for (String word : words(text)) {
            if (CODE_WORDS.contains(word)) {
                return true;
            }
        }
        return false;
    }

    private static boolean looksLikeCode(String text) {
        int length = text.length();
        for (int i = 0; i < length; i++) {
            if (!Character.isDigit(text.charAt(i)) || (i > 0 && Character.isDigit(text.charAt(i - 1)))) {
                continue;
            }
            // Groups of digits with one space, hyphen or point between them: each alone, or all together.
            int at = i;
            int total = 0;
            while (at < length && Character.isDigit(text.charAt(at))) {
                int from = at;
                while (at < length && Character.isDigit(text.charAt(at))) {
                    at++;
                }
                int count = at - from;
                if (count >= 4 && count <= 8) {
                    return true;
                }
                total = count < 2 || count > 8 ? 100 : total + count;
                if (total >= 4 && total <= 8) {
                    return true;
                }
                if (at + 1 < length && (text.charAt(at) == ' ' || text.charAt(at) == '-' || text.charAt(at) == '.') && Character.isDigit(text.charAt(at + 1))) {
                    at++;
                }
            }
        }
        return mixedCode(text);
    }

    /** A group such as 4F7K2Q: capitals and digits, 4 to 10 of them. */
    private static boolean mixedCode(String text) {
        int from = 0;
        for (int i = 0; i <= text.length(); i++) {
            if (i < text.length() && Character.isLetterOrDigit(text.charAt(i))) {
                continue;
            }
            boolean digit = false;
            boolean capital = false;
            boolean small = false;
            for (int k = from; k < i; k++) {
                char c = text.charAt(k);
                digit |= Character.isDigit(c);
                capital |= Character.isUpperCase(c);
                small |= Character.isLetter(c) && !Character.isUpperCase(c);
            }
            if (digit && capital && !small && i - from >= 4 && i - from <= 10) {
                return true;
            }
            from = i + 1;
        }
        return false;
    }

    private static boolean onlyDigits(String text) {
        boolean digit = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            digit |= Character.isDigit(c);
            if (Character.isLetter(c)) {
                return false;
            }
        }
        return digit;
    }

    private static List<String> words(String text) {
        List<String> out = new ArrayList<>();
        int from = 0;
        for (int i = 0; i <= text.length(); i++) {
            if (i == text.length() || !Character.isLetterOrDigit(text.charAt(i))) {
                if (i > from) {
                    out.add(text.substring(from, i));
                }
                from = i + 1;
            }
        }
        return out;
    }

    /** One line in one spelling, without characters that show nothing: a code cannot hide behind them. */
    private static String oneSpelling(String text) {
        return text == null ? "" : NoticeText.visible(Normalizer.normalize(NoticeText.clean(text), Normalizer.Form.NFKC));
    }
}
