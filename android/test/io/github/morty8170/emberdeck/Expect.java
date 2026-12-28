package io.github.morty8170.emberdeck;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Small helpers of the PC tests: comparisons with a readable message, and the vector files shared with the host's tests. */
final class Expect {
    private Expect() {
    }

    static void that(boolean condition, String what) {
        if (!condition) {
            throw new AssertionError(what);
        }
    }

    static void equal(Object expected, Object actual, String what) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError(what + ": expected <" + expected + "> but was <" + actual + ">");
        }
    }

    /** A vector file of tests/EmberDeck.Tests/Fixtures (Test-AndroidLogic.ps1 names the folder). */
    static Map<String, Object> fixture(String name) throws IOException {
        String folder = System.getProperty("emberdeck.fixtures");
        that(folder != null, "Test-AndroidLogic.ps1 sets emberdeck.fixtures");
        Map<String, Object> file = Json.object(new String(Files.readAllBytes(Path.of(folder, name)), StandardCharsets.UTF_8));
        that(file != null, name + " is readable");
        return file;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(Object value) {
        return (List<Object>) value;
    }

    static String text(Map<String, Object> map, String name) {
        return (String) map.get(name);
    }

    static long number(Map<String, Object> map, String name) {
        return (Long) map.get(name);
    }

    /** n times the same text. */
    static String times(String text, int n) {
        StringBuilder out = new StringBuilder(text.length() * n);
        for (int i = 0; i < n; i++) {
            out.append(text);
        }
        return out.toString();
    }
}
