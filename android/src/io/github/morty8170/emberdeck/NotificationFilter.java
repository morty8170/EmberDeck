package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * What of the phone's notifications may go to the PC, decided before anything is encrypted (contract of
 * /api/app/notify, "what never leaves the phone"). Whatever is held back is held back as a whole; in doubt it stays on
 * the phone. Reads the uncut texts. Pure Java, tested on the PC (NotificationFilterTest); no regular expressions, so
 * Android and the PC cannot differ. The rule for codes is the one of the host's OneTimeCode (iPhone): both read the
 * cases in one-time-codes.json.
 */
final class NotificationFilter {
    /** Kinds that show a state instead of news: running, playing, on the way, in a call. */
    private static final Set<String> STATES = Set.of("transport", "service", "progress", "sys", "navigation", "call", "stopwatch", "location_sharing", "workout");
    /** Words that make a group of digits a code, anywhere in a word; as plain() spells them, in small letters. */
    private static final List<String> CODE_PARTS = spelled("code", "kennwort", "passwor", "einmal", "best\u00E4tig", "bestaetig", "verif", "authenti", "login", "log-in", "log in", "anmeld",
        "einlogg", "sign-in", "sign in", "zugang", "freigabe", "freischalt", "transaktionsnummer", "sicherheit", "security", "confirm", "one-time", "one time", "onetime",
        "c\u00F3dig", "codice", "mot de passe", "contrase\u00F1", "parol", "wachtwoord", "inlog", "has\u0142o", "\u015Fifre", "do\u011Frulama", "l\u00F6senord", "passord", "adgangskod", "koodi",
        // Greek, Russian, Chinese, Japanese, Korean, Arabic, Hebrew: code, password, confirmation
        "\u03BA\u03C9\u03B4\u03B9\u03BA", "\u043A\u043E\u0434", "\u043F\u0430\u0440\u043E\u043B", "\u9A8C\u8BC1\u7801", "\u9A57\u8B49\u78BC", "\u6821\u9A8C\u7801", "\u52A8\u6001\u7801", "\u5BC6\u7801", "\u5BC6\u78BC",
        "\u8A8D\u8A3C", "\u30B3\u30FC\u30C9", "\u30D1\u30B9\u30EF\u30FC\u30C9", "\u6697\u8A3C", "\uC778\uC99D", "\uBE44\uBC00\uBC88\uD638", "\u0631\u0645\u0632", "\u05E7\u05D5\u05D3");
    /** The same as whole words only ("Tristan", "Spinat" and "Enclave" are none). */
    private static final Set<String> CODE_WORDS = Set.copyOf(spelled("pin", "puk", "tan", "mtan", "smstan", "pushtan", "phototan", "chiptan", "apptan", "qrtan", "etan", "itan", "otp", "totp", "2fa",
        "mfa", "kod", "kodu", "kode", "koden", "clave", "senha", "heslo", "jelsz\u00F3"));
    /** Apps for codes and passwords, by the words such apps carry in their own name. */
    private static final String[] SAFE_PARTS = {"authenticat", "authentif", "passwor", "passwd", "kennwort", "passkey", "keychain"};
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

    private static List<String> spelled(String... words) {
        List<String> out = new ArrayList<>();
        for (String word : words) {
            out.add(NoticeText.plain(word).toLowerCase(Locale.ROOT));
        }
        return out;
    }

    /**
     * An app for one-time codes or passwords, known by the words in its name: nothing of it ever goes to the PC, it cannot
     * even be chosen. One that has only a brand for a name is not recognised.
     */
    static boolean keepsToItself(String pack, String app) {
        for (String name : new String[] {pack, app}) {
            if (name == null) {
                continue;
            }
            String text = NoticeText.plain(name).toLowerCase(Locale.ROOT);
            for (String part : SAFE_PARTS) {
                if (text.contains(part)) {
                    return true;
                }
            }
            for (String word : words(text)) {
                if (SAFE_WORDS.contains(word) || (word.endsWith("pass") && !word.endsWith("ompass"))) {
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
     * A one-time code: something that looks like a code (4 to 8 digits, also written in small groups, or capitals mixed with
     * digits) together with a word such as code, PIN, TAN or password, anywhere in the texts; or a text that is nothing but
     * a code. A guess from words: it can miss one, and it can hold back a harmless message.
     */
    private static boolean holdsCode(String title, String text, String longText) {
        String[] all = {NoticeText.plain(title), NoticeText.plain(text), NoticeText.plain(longText)};
        boolean code = false;
        boolean word = false;
        for (String t : all) {
            code |= looksLikeCode(t);
            word |= newTan(t) || namesCode(t.toLowerCase(Locale.ROOT));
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

    /** "photoTAN", "appTAN" and whatever a bank thinks of next, told from "Tristan" by the capitals. */
    private static boolean newTan(String text) {
        for (int at = text.indexOf("TAN", 1); at > 0; at = text.indexOf("TAN", at + 1)) {
            if (Character.isLowerCase(text.charAt(at - 1)) && (at + 3 == text.length() || !Character.isLetter(text.charAt(at + 3)))) {
                return true;
            }
        }
        return false;
    }

    /**
     * 4 to 8 digits in one piece, two groups of 2 to 4 digits side by side, or four single digits in a row; between two
     * groups stands exactly one space, point or dash. One pass over the text, whatever its length.
     */
    private static boolean looksLikeCode(String text) {
        int length = text.length();
        // The group before this one, when only one such character stands between them: its digits, and how many single ones in a row.
        int before = 0;
        int singles = 0;
        int end = -2;
        for (int i = 0; i < length; i++) {
            if (!digit(text.charAt(i))) {
                continue;
            }
            int from = i;
            while (i < length && digit(text.charAt(i))) {
                i++;
            }
            int count = i - from;
            boolean beside = end == from - 1 && between(text.charAt(end));
            if ((count >= 4 && count <= 8) || (beside && group(before) && group(count))) {
                return true;
            }
            singles = count != 1 ? 0 : beside ? singles + 1 : 1;
            if (singles == 4) {
                return true;
            }
            before = count;
            end = i;
        }
        return mixedCode(text);
    }

    /** NoticeText.plain writes every digit as one of these. */
    private static boolean digit(char c) {
        return c >= '0' && c <= '9';
    }

    private static boolean group(int digits) {
        return digits >= 2 && digits <= 4;
    }

    /** What people and banks put between the digits: a space, a point, any dash (the minus sign is none by its category). */
    private static boolean between(char c) {
        return c == ' ' || c == '.' || c == '\u2212' || Character.getType(c) == Character.DASH_PUNCTUATION;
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
                digit |= digit(c);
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
            digit |= digit(c);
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
}
