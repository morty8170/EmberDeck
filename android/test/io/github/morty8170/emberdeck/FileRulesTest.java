package io.github.morty8170.emberdeck;

import java.util.List;

/** Which addresses of files the app takes from others, what a page's file input asks for, and sizes in words. */
final class FileRulesTest {
    private static final String APP = "io.github.morty8170.emberdeck";

    void testOnlyContentOfOtherApps() {
        Expect.that(FileRules.allowed("content", "media", APP), "the phone's pictures");
        Expect.that(FileRules.allowed("content", "com.example.files.provider", APP), "a file manager");
        Expect.that(!FileRules.allowed("file", null, APP), "a path: the app would read it with its own rights");
        Expect.that(!FileRules.allowed("file", "media", APP), "a path with an authority");
        Expect.that(!FileRules.allowed("http", "example.com", APP), "the network");
        Expect.that(!FileRules.allowed("android.resource", "com.example", APP), "a resource");
        Expect.that(!FileRules.allowed(null, null, APP), "nothing");
        Expect.that(!FileRules.allowed("content", null, APP), "nobody");
        Expect.that(!FileRules.allowed("content", "", APP), "nobody at all");
        Expect.that(!FileRules.allowed("content", APP, APP), "the app's own");
        Expect.that(!FileRules.allowed("content", APP + ".files", APP), "one that looks like the app's own");
        Expect.that(!FileRules.allowed("content", "10@media", APP), "another user's");
        Expect.that(!FileRules.allowed("CONTENT", "media", APP), "Android compares exactly, so does the app");
    }

    void testWhatAPageAsksFor() {
        Expect.equal(List.of("image/*"), FileRules.types(new String[] {"image/*"}), "pictures");
        Expect.equal(List.of("image/*", "video/*"), FileRules.types(new String[] {"image/*,video/*"}), "in one text");
        Expect.equal(List.of("image/*", "video/*"), FileRules.types(new String[] {" image/* ", "video/*"}), "in two");
        Expect.equal(List.of("*/*"), FileRules.types(new String[] {""}), "nothing asked: everything");
        Expect.equal(List.of("*/*"), FileRules.types(null), "no list");
        Expect.equal(List.of("*/*"), FileRules.types(new String[] {".jpg"}), "an ending is no type: everything");
        Expect.equal(List.of("*/*"), FileRules.types(new String[] {"image/*", "nonsense"}), "one that is unknown: everything");
        Expect.that(FileRules.onlyMedia(List.of("image/png", "video/*")), "the photo picker");
        Expect.that(!FileRules.onlyMedia(List.of("image/*", "application/pdf")), "not the photo picker");
        Expect.that(!FileRules.onlyMedia(List.of("*/*")), "everything is more than photos");
    }

    void testNamesOnTheScreen() {
        Expect.equal("a b.jpg", FileRules.shown("a\n\u202Eb.jpg", "File"), "one line, no trick with the direction");
        Expect.equal("File", FileRules.shown(null, "File"), "no name");
        Expect.equal("File", FileRules.shown(" \u200B ", "File"), "a name that shows nothing");
        String longName = FileRules.shown(Expect.times("x", 300) + ".jpg", "File");
        Expect.that(longName.length() <= 60 && longName.endsWith(".jpg") && longName.contains("\u2026"), "long names keep their end: " + longName);
    }

    void testPercentNeverLies() {
        Expect.equal(0, FileRules.percent(0, 100), "start");
        Expect.equal(99, FileRules.percent(999, 1000), "not 100 before the end");
        Expect.equal(100, FileRules.percent(1000, 1000), "end");
        Expect.equal(0, FileRules.percent(0, 0), "an empty file");
        Expect.equal(0, FileRules.percent(5, -1), "unknown size");
        Expect.equal(50, FileRules.percent(2_147_483_648L, 4_294_967_296L), "beyond 2 GB");
    }
}
