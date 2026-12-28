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
        "einlogg", "sign-in", "sign in", "zugang", "freigabe", "freischalt", "aktivier", "activat", "transaktionsnummer", "geheimzahl", "geheimnummer", "sicherheit", "security", "confirm",
        "one-time", "one time", "onetime", "passkey", "token",
        "c\u00F3dig", "codice", "mot de passe", "contrase\u00F1", "parol", "wachtwoord", "inlog", "has\u0142o", "\u015Fifre", "do\u011Frulama", "l\u00F6senord", "passord", "adgangskod", "koodi",
        // Greek, Russian, Chinese, Japanese, Korean, Arabic, Hebrew: code, password, confirmation
        "\u03BA\u03C9\u03B4\u03B9\u03BA", "\u043A\u043E\u0434", "\u043F\u0430\u0440\u043E\u043B", "\u9A8C\u8BC1\u7801", "\u9A57\u8B49\u78BC", "\u6821\u9A8C\u7801", "\u52A8\u6001\u7801", "\u5BC6\u7801", "\u5BC6\u78BC",
        "\u8A8D\u8A3C", "\u30B3\u30FC\u30C9", "\u30D1\u30B9\u30EF\u30FC\u30C9", "\u6697\u8A3C", "\uC778\uC99D", "\uBE44\uBC00\uBC88\uD638", "\u0631\u0645\u0632", "\u05E7\u05D5\u05D3");
    /** The same as whole words only ("Tristan", "Spinat" and "Enclave" are none). */
    private static final Set<String> CODE_WORDS = Set.copyOf(spelled("pin", "puk", "tan", "mtan", "smstan", "pushtan", "phototan", "fototan", "chiptan", "apptan", "qrtan", "etan", "itan",
        "mobiletan", "mobiltan", "otp", "totp", "2fa", "mfa", "kod", "kodu", "kode", "koden", "clave", "senha", "heslo", "jelsz\u00F3"));
    private static final Set<String> CURRENCIES = Set.copyOf(spelled("eur", "euro", "euros", "usd", "dollar", "dollars", "chf", "franken", "gbp", "pfund", "pounds", "sek", "nok", "dkk", "kr",
        "pln", "z\u0142", "czk", "k\u010D", "huf", "ft", "try", "tl", "rub", "\u0440\u0443\u0431", "jpy", "yen", "inr", "rs", "brl", "cny"));
    private static final String BRACKETS = "()[]{}";
    /** How far a telling word is looked for beside digits that may as well be something else. */
    private static final int NEAR = 80;
    /** Apps for codes and passwords, by the words such apps carry in their own name. */
    private static final String[] SAFE_PARTS = {"authenticat", "authentif", "passwor", "passwd", "kennwort", "passkey", "keychain"};
    private static final Set<String> SAFE_WORDS = Set.of("otp", "totp", "hotp", "2fa", "mfa");
    /**
     * What stands before "pass" in the name of a ticket, a document or an ordinary word. Such an app keeps no passwords,
     * and "pass" alone is no such name either.
     */
    private static final Set<String> OTHER_PASS = Set.copyOf(spelled("boarding", "game", "ski", "season", "saison", "battle", "day", "tages", "monats", "jahres", "city", "travel", "tour",
        "event", "guest", "g\u00E4ste", "visitor", "museum", "museums", "kultur", "ferien", "freizeit", "sport", "fitness", "class", "bus", "bahn", "rail", "reise", "impf", "mutter", "notfall",
        "by", "eng", "over", "under", "tres", "com", "kom", "encom"));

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
                if (SAFE_WORDS.contains(word) || (word.length() > 4 && word.endsWith("pass") && !OTHER_PASS.contains(word.substring(0, word.length() - 4)))) {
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
     * A one-time code: something that looks like a code (4 to 8 digits, also written in small groups, or letters mixed with
     * digits) together with a word such as code, PIN, TAN or password, anywhere in the texts; or a text that is nothing but
     * a code. What looks as much like a price, a time or a parcel's number (9 or 10 digits; groups split by brackets, commas or
     * colons) is one only right beside such a word. A guess from words: it can miss one, and it can hold back a harmless
     * message.
     */
    private static boolean holdsCode(String title, String text, String longText) {
        String[] all = {NoticeText.plain(title), NoticeText.plain(text), NoticeText.plain(longText)};
        boolean code = false;
        boolean word = false;
        for (String t : all) {
            code |= looksLikeCode(t);
            word |= telling(t);
        }
        // Who wrote may be a phone number; a text that is digits alone is a code.
        return (code && (word || onlyACode(all[1]) || onlyACode(all[2]))) || (word && besideAWord(all));
    }

    private static boolean telling(String text) {
        return newTan(text) || namesCode(text.toLowerCase(Locale.ROOT));
    }

    /**
     * Digits that may as well be something else count only beside a telling word: among the three words before or behind
     * them, title and text read one after the other, or anywhere when their own text has no letter.
     */
    private static boolean besideAWord(String[] texts) {
        String all = String.join(" ", texts);
        int start = 0;
        for (String text : texts) {
            boolean letters = hasLetter(text);
            for (int i = 0; i < text.length(); i++) {
                if (!digit(text.charAt(i))) {
                    continue;
                }
                int to = looseEnd(text, i);
                if (mayBeCode(text, i, to)) {
                    String before = all.substring(Math.max(0, start + i - NEAR), start + i);
                    String behind = all.substring(start + to, Math.min(all.length(), start + to + NEAR));
                    if (!letters || telling(lastWords(before)) || telling(firstWords(behind))) {
                        return true;
                    }
                }
                i = to;
            }
            start += text.length() + 1;
        }
        return false;
    }

    /** The end of the digits from {@code at} on with everything that is split off them the same way: by commas, colons or brackets. */
    private static int looseEnd(String text, int at) {
        int end = digitsEnd(text, at);
        if (end - at == 9 || end - at == 10) {
            return end;
        }
        char sign = end < text.length() ? text.charAt(end) : 0;
        boolean brackets = sign != ',' && sign != ':';
        for (int next = brackets ? bracketsEnd(text, end) : end + 1; next > 0 && next < text.length() && digit(text.charAt(next)); ) {
            end = digitsEnd(text, next);
            next = brackets ? bracketsEnd(text, end) : end < text.length() && text.charAt(end) == sign ? end + 1 : 0;
        }
        return end;
    }

    private static int digitsEnd(String text, int at) {
        int end = at;
        while (end < text.length() && digit(text.charAt(end))) {
            end++;
        }
        return end;
    }

    /** Behind one or two brackets from {@code at} on, each with or without spaces; 0 when there is none. */
    private static int bracketsEnd(String text, int at) {
        int end = at;
        int found = 0;
        end += end < text.length() && text.charAt(end) == ' ' ? 1 : 0;
        while (found < 2 && end < text.length() && BRACKETS.indexOf(text.charAt(end)) >= 0) {
            found++;
            end++;
            end += end < text.length() && text.charAt(end) == ' ' ? 1 : 0;
        }
        return found == 0 ? 0 : end;
    }

    /** 9 or 10 digits; or 2 to 4 groups of 2 to 4 digits or 4 to 8 single ones that are no price and no time. */
    private static boolean mayBeCode(String text, int from, int to) {
        List<String> groups = new ArrayList<>();
        for (int i = from; i < to; i++) {
            if (digit(text.charAt(i))) {
                int end = digitsEnd(text, i);
                groups.add(text.substring(i, end));
                i = end;
            }
        }
        int count = groups.size();
        if (count == 1) {
            return to - from == 9 || to - from == 10;
        }
        boolean several = count <= 4;
        boolean single = count >= 4 && count <= 8;
        for (String g : groups) {
            several &= group(g.length());
            single &= g.length() == 1;
        }
        if (!several && !single) {
            return false;
        }
        String found = text.substring(from, to);
        if (found.indexOf(',') >= 0) {
            return !(count == 2 && groups.get(1).length() == 2) && !money(text, from, to);
        }
        if (found.indexOf(':') < 0) {
            return true;
        }
        boolean sixty = groups.get(0).length() <= 2;
        for (String g : groups.subList(1, count)) {
            sixty &= g.length() == 2 && g.charAt(0) < '6';
        }
        return !(sixty && (count == 2 || (count == 3 && Integer.parseInt(groups.get(0)) <= 24)));
    }

    /** A currency directly before or behind, with or without a space. */
    private static boolean money(String text, int from, int to) {
        int left = from > 0 && text.charAt(from - 1) == ' ' ? from - 1 : from;
        int right = to < text.length() && text.charAt(to) == ' ' ? to + 1 : to;
        if ((left > 0 && Character.getType(text.charAt(left - 1)) == Character.CURRENCY_SYMBOL) || (right < text.length() && Character.getType(text.charAt(right)) == Character.CURRENCY_SYMBOL)) {
            return true;
        }
        int start = left;
        int end = right;
        while (start > 0 && left - start <= 10 && Character.isLetter(text.charAt(start - 1))) {
            start--;
        }
        while (end < text.length() && end - right <= 10 && Character.isLetter(text.charAt(end))) {
            end++;
        }
        return CURRENCIES.contains(text.substring(start, left).toLowerCase(Locale.ROOT)) || CURRENCIES.contains(text.substring(right, end).toLowerCase(Locale.ROOT));
    }

    private static String lastWords(String text) {
        int words = 0;
        for (int i = text.length() - 1; i >= 0; i--) {
            if (Character.isLetterOrDigit(text.charAt(i)) && (i == 0 || !Character.isLetterOrDigit(text.charAt(i - 1))) && ++words == 3) {
                return text.substring(i);
            }
        }
        return text;
    }

    private static String firstWords(String text) {
        int words = 0;
        for (int i = 0; i < text.length(); i++) {
            if (Character.isLetterOrDigit(text.charAt(i)) && (i + 1 == text.length() || !Character.isLetterOrDigit(text.charAt(i + 1))) && ++words == 3) {
                return text.substring(0, i + 1);
            }
        }
        return text;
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
     * 4 to 8 digits in one piece, two groups of 2 to 4 digits side by side, or four single digits in a row (beside: see
     * there); or letters mixed with digits. One pass over the text, whatever its length.
     */
    private static boolean looksLikeCode(String text) {
        int length = text.length();
        // The group before this one: its digits, how many single ones in a row, and where it ended.
        int before = 0;
        int singles = 0;
        int end = -1;
        for (int i = 0; i < length; i++) {
            if (!digit(text.charAt(i))) {
                continue;
            }
            int from = i;
            while (i < length && digit(text.charAt(i))) {
                i++;
            }
            int count = i - from;
            boolean beside = end >= 0 && beside(text, end, from);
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

    /**
     * What people and banks put between two groups of digits, from {@code end} to {@code from}: a space, a point, or a slash
     * or any dash (the minus sign is none by its category), these with or without a space on each side.
     */
    private static boolean beside(String text, int end, int from) {
        if (from - end == 1 && (text.charAt(end) == ' ' || text.charAt(end) == '.')) {
            return true;
        }
        int first = text.charAt(end) == ' ' ? end + 1 : end;
        int last = text.charAt(from - 1) == ' ' ? from - 1 : from;
        if (last - first != 1) {
            return false;
        }
        char c = text.charAt(first);
        return c == '/' || c == '\u2212' || Character.getType(c) == Character.DASH_PUNCTUATION;
    }

    /**
     * A group of 4 to 10 letters and digits: capitals and digits such as 4F7K2Q, or Latin letters and digits that change from
     * one to the other twice at least such as a1b2c3. Once is a model or an amount ("Telefon15", "100euro").
     */
    private static boolean mixedCode(String text) {
        int from = 0;
        for (int i = 0; i <= text.length(); i++) {
            if (i < text.length() && Character.isLetterOrDigit(text.charAt(i))) {
                continue;
            }
            if (i - from >= 4 && i - from <= 10 && mixed(text, from, i)) {
                return true;
            }
            from = i + 1;
        }
        return false;
    }

    private static boolean mixed(String text, int from, int to) {
        boolean digit = false;
        boolean capital = false;
        boolean small = false;
        boolean latin = true;
        int changes = 0;
        for (int i = from; i < to; i++) {
            char c = text.charAt(i);
            digit |= digit(c);
            capital |= Character.isUpperCase(c);
            small |= Character.isLetter(c) && !Character.isUpperCase(c);
            latin &= digit(c) || latin(c);
            changes += i > from && digit(c) != digit(text.charAt(i - 1)) ? 1 : 0;
        }
        return (digit && capital && !small) || (latin && changes >= 2 && !measure(text, from, to, changes));
    }

    private static boolean latin(char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
    }

    /** A time or a size: 19h30, 10x15. */
    private static boolean measure(String text, int from, int to, int changes) {
        int at = from;
        while (at < to && digit(text.charAt(at))) {
            at++;
        }
        return changes == 2 && at > from && "hHxX".indexOf(text.charAt(at)) >= 0 && digit(text.charAt(at + 1));
    }

    /** Looks like a code and has no letter besides. */
    private static boolean onlyACode(String text) {
        return !hasLetter(text) && looksLikeCode(text);
    }

    private static boolean hasLetter(String text) {
        for (int i = 0; i < text.length(); i++) {
            if (Character.isLetter(text.charAt(i))) {
                return true;
            }
        }
        return false;
    }

    /** The words of a text in both readings: "2fa" with its digit, and the letters alone ("OTP123456", "PIN4711"). */
    private static List<String> words(String text) {
        List<String> out = new ArrayList<>();
        int word = 0;
        int letters = 0;
        for (int i = 0; i <= text.length(); i++) {
            boolean letter = i < text.length() && Character.isLetter(text.charAt(i));
            boolean inWord = letter || (i < text.length() && Character.isDigit(text.charAt(i)));
            if (!letter) {
                if (i > letters && (letters > word || inWord)) {
                    out.add(text.substring(letters, i));
                }
                letters = i + 1;
            }
            if (!inWord) {
                if (i > word) {
                    out.add(text.substring(word, i));
                }
                word = i + 1;
            }
        }
        return out;
    }
}