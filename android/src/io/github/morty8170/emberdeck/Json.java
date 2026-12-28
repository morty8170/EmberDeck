package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A small strict JSON reader for what the PC answers and for the app's own files, and the writer of a text. No library
 * (the app has none) and no Android class, so the PC tests run the very same code. Objects become maps, whole numbers
 * Long, other numbers Double. Everything that is not exactly one object is null: a field given twice, half a character,
 * a whole number beyond 64 bits, more than DEPTH levels, anything behind the end.
 */
final class Json {
    private static final int DEPTH = 16;

    private final String text;
    private int at;

    private Json(String text) {
        this.text = text;
    }

    private static final class Bad extends RuntimeException {
        private static final long serialVersionUID = 1;

        Bad() {
            super(null, null, false, false);
        }
    }

    /** The object in {@code text}, or null when it is not exactly one well-formed JSON object. */
    static Map<String, Object> object(String text) {
        if (text == null) {
            return null;
        }
        Json reader = new Json(text);
        try {
            reader.space();
            Map<String, Object> value = reader.map(1);
            reader.space();
            return reader.at == text.length() ? value : null;
        } catch (Bad e) {
            return null;
        }
    }

    private char next() {
        if (at >= text.length()) {
            throw new Bad();
        }
        return text.charAt(at++);
    }

    private void expect(char wanted) {
        if (next() != wanted) {
            throw new Bad();
        }
    }

    private boolean take(char wanted) {
        if (at < text.length() && text.charAt(at) == wanted) {
            at++;
            return true;
        }
        return false;
    }

    private void space() {
        while (at < text.length()) {
            char c = text.charAt(at);
            if (c != ' ' && c != '\n' && c != '\r' && c != '\t') {
                return;
            }
            at++;
        }
    }

    private Map<String, Object> map(int depth) {
        if (depth > DEPTH) {
            throw new Bad();
        }
        expect('{');
        Map<String, Object> out = new LinkedHashMap<>();
        space();
        if (take('}')) {
            return out;
        }
        do {
            space();
            String name = string();
            space();
            expect(':');
            Object value = value(depth);
            if (out.containsKey(name)) {
                throw new Bad();
            }
            out.put(name, value);
            space();
        } while (take(','));
        expect('}');
        return out;
    }

    private List<Object> list(int depth) {
        if (depth > DEPTH) {
            throw new Bad();
        }
        expect('[');
        List<Object> out = new ArrayList<>();
        space();
        if (take(']')) {
            return out;
        }
        do {
            out.add(value(depth));
            space();
        } while (take(','));
        expect(']');
        return out;
    }

    private Object value(int depth) {
        space();
        if (at >= text.length()) {
            throw new Bad();
        }
        char c = text.charAt(at);
        if (c == '{') {
            return map(depth + 1);
        }
        if (c == '[') {
            return list(depth + 1);
        }
        if (c == '"') {
            return string();
        }
        if (c == 't') {
            return word("true", Boolean.TRUE);
        }
        if (c == 'f') {
            return word("false", Boolean.FALSE);
        }
        if (c == 'n') {
            return word("null", null);
        }
        return number();
    }

    private Object word(String word, Object value) {
        if (!text.startsWith(word, at)) {
            throw new Bad();
        }
        at += word.length();
        return value;
    }

    private int digits() {
        int from = at;
        while (at < text.length() && text.charAt(at) >= '0' && text.charAt(at) <= '9') {
            at++;
        }
        if (at == from) {
            throw new Bad();
        }
        return at - from;
    }

    private Object number() {
        int from = at;
        take('-');
        int first = at;
        int count = digits();
        if (count > 1 && text.charAt(first) == '0') {
            throw new Bad();
        }
        boolean whole = true;
        if (take('.')) {
            whole = false;
            digits();
        }
        if (take('e') || take('E')) {
            whole = false;
            if (!take('+')) {
                take('-');
            }
            digits();
        }
        String number = text.substring(from, at);
        try {
            return whole ? (Object) Long.valueOf(number) : (Object) Double.valueOf(number);
        } catch (NumberFormatException e) {
            throw new Bad();
        }
    }

    private String string() {
        expect('"');
        StringBuilder out = new StringBuilder();
        while (true) {
            char c = next();
            if (c == '"') {
                break;
            }
            if (c < 0x20) {
                throw new Bad();
            }
            out.append(c == '\\' ? escaped() : c);
        }
        if (!whole(out)) {
            throw new Bad();
        }
        return out.toString();
    }

    private char escaped() {
        char c = next();
        switch (c) {
            case '"':
            case '\\':
            case '/':
                return c;
            case 'b':
                return '\b';
            case 'f':
                return '\f';
            case 'n':
                return '\n';
            case 'r':
                return '\r';
            case 't':
                return '\t';
            case 'u':
                int value = 0;
                for (int i = 0; i < 4; i++) {
                    char h = next();
                    int digit = h < 0x80 ? Character.digit(h, 16) : -1;
                    if (digit < 0) {
                        throw new Bad();
                    }
                    value = value * 16 + digit;
                }
                return (char) value;
            default:
                throw new Bad();
        }
    }

    /** True when no half of a character stands alone. */
    private static boolean whole(CharSequence text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isHighSurrogate(c) && i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                i++;
            } else if (Character.isSurrogate(c)) {
                return false;
            }
        }
        return true;
    }

    /** Appends {@code text} as a JSON string: letters as they are, control characters escaped, half a character as "?". */
    static void quote(StringBuilder out, String text) {
        out.append('"');
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '"' || c == '\\') {
                out.append('\\').append(c);
            } else if (c == '\n') {
                out.append("\\n");
            } else if (c == '\r') {
                out.append("\\r");
            } else if (c == '\t') {
                out.append("\\t");
            } else if (c < 0x20) {
                out.append("\\u00").append(Character.forDigit(c >> 4, 16)).append(Character.forDigit(c & 15, 16));
            } else if (Character.isHighSurrogate(c) && i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                out.append(c).append(text.charAt(++i));
            } else {
                out.append(Character.isSurrogate(c) ? '?' : c);
            }
        }
        out.append('"');
    }
}
