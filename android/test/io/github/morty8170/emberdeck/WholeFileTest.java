package io.github.morty8170.emberdeck;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

/** The hand-over file on disk (WholeFile): whole or not at all, and nothing of it left beside it. */
final class WholeFileTest {
    private interface Step {
        void run(File folder) throws Exception;
    }

    private static void in(Step step) throws Exception {
        Path folder = Files.createTempDirectory("emberdeck-whole-file-");
        try {
            step.run(folder.toFile());
        } finally {
            try (Stream<Path> all = Files.walk(folder)) {
                for (Path p : all.sorted(Comparator.reverseOrder()).toList()) {
                    Files.delete(p);
                }
            }
        }
    }

    private static List<String> names(File folder) {
        return List.of(folder.list());
    }

    void testWrittenReplacedAndDeleted() throws Exception {
        in(folder -> {
            File file = new File(folder, "sharing.json");
            Expect.equal(null, WholeFile.read(file), "nothing there");
            Expect.that(WholeFile.write(file, null), "deleting what is not there is fine");
            Expect.that(WholeFile.write(file, "eins") && WholeFile.write(file, "zw\u00F6lf"), "written twice");
            Expect.equal("zw\u00F6lf", WholeFile.read(file), "the second one");
            Expect.equal(List.of("sharing.json"), names(folder), "nothing beside it");
            Expect.that(WholeFile.write(file, null), "deleted");
            Expect.equal(List.of(), names(folder), "gone");
            Expect.that(!WholeFile.write(new File(folder, "gone/sharing.json"), "x"), "a folder that is not there");
        });
    }

    void testAFailedWriteLeavesNothingBeside() throws Exception {
        in(folder -> {
            // Something in the file's place that cannot be replaced: the new file is complete, but it cannot be moved.
            File file = new File(folder, "sharing.json");
            Files.createDirectories(new File(file, "in the way").toPath());
            Expect.that(!WholeFile.write(file, "the key and the chosen apps"), "did not work");
            Expect.equal(List.of("sharing.json"), names(folder), "the half-done file is gone: it holds the key");
        });
    }

    void testDeletingTakesWhatAnInterruptedWriteLeft() throws Exception {
        in(folder -> {
            // The process was ended between writing and moving.
            Files.write(new File(folder, "sharing.json.new").toPath(), "the key".getBytes(StandardCharsets.UTF_8));
            Expect.that(WholeFile.write(new File(folder, "sharing.json"), null), "nothing to delete is fine");
            Expect.equal(List.of(), names(folder), "but nothing of it stays");
        });
    }
}