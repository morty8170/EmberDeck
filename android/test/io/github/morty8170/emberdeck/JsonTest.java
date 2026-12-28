package io.github.morty8170.emberdeck;

import java.util.Map;

/** The app's own strict JSON reader and its writer for texts (Json): no library, the same on the PC and on Android. */
final class JsonTest {
    void testReadsWhatThePcWrites() {
        Map<String, Object> o = Json.object(" {\"name\":\"Gr\\u00FC\\u00dfe \\uD83D\\uDCF7 \\\"a\\\" \\\\ \\/\",\"n\":4294967296,\"yes\":true,\"no\":null,\"in\":{\"a\":[1,-2,3.5,\"x\"]}} ");
        Expect.that(o != null, "readable");
        Expect.equal("Gr\u00FC\u00DFe \uD83D\uDCF7 \"a\" \\ /", o.get("name"), "escapes undone");
        Expect.equal(4294967296L, o.get("n"), "64-bit whole number");
        Expect.equal(Boolean.TRUE, o.get("yes"), "true");
        Expect.that(o.containsKey("no") && o.get("no") == null, "null is there and empty");
        Expect.equal(-2L, Expect.list(Expect.map(o.get("in")).get("a")).get(1), "nested");
        Expect.equal(3.5, Expect.list(Expect.map(o.get("in")).get("a")).get(2), "a fraction is no whole number");
    }

    void testRefusesEverythingElse() {
        String[] bad = {"", " ", "[]", "1", "{", "{}x", "{\"a\":1,\"a\":2}", "{\"a\":01}", "{\"a\":1.}", "{\"a\":+1}", "{\"a\":tru}", "{'a':1}", "{\"a\" 1}", "{\"a\":1,}",
                "{\"a\":[1,]}", "{\"a\":\"\\x\"}", "{\"a\":\"\\u12\"}", "{\"a\":\"line\nbreak\"}", "{\"a\":\"open}", "{\"a\":\"\\ud800\"}", "{\"a\":\"\\udc00\\ud800\"}", "{\"\\ud800\":1}",
                "{\"a\":99999999999999999999}"};
        for (String text : bad) {
            Expect.that(Json.object(text) == null, "refused: " + text);
        }
        Expect.that(Json.object(null) == null, "nothing");
        Expect.that(Json.object("{\"a\":" + Expect.times("[", 40) + Expect.times("]", 40) + "}") == null, "nested too deep");
        Expect.that(Json.object("{\"a\":" + Expect.times("[", 10) + Expect.times("]", 10) + "}") != null, "ten levels are fine");
    }

    void testWritesTextsThatEveryReaderTakes() {
        StringBuilder out = new StringBuilder();
        Json.quote(out, "a\"b\\c\n\t\u0001 \u00FC \uD83D\uDC4B");
        Expect.equal("\"a\\\"b\\\\c\\n\\t\\u0001 \u00FC \uD83D\uDC4B\"", out.toString(), "letters stay as they are, control characters do not");
        StringBuilder half = new StringBuilder();
        Json.quote(half, "x\uD800y\uDC00");
        Expect.equal("\"x?y?\"", half.toString(), "half a character never leaves");
    }
}
