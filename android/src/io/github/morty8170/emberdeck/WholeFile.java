package io.github.morty8170.emberdeck;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/**
 * A small file that is replaced as a whole: a new one beside it is moved over the old one, so a reader never sees half of
 * one. Pure Java, tested on the PC (WholeFileTest).
 */
final class WholeFile {
    private WholeFile() {
    }

    /** The text, or null when there is none. */
    static String read(File from) {
        try {
            return new String(Files.readAllBytes(from.toPath()), StandardCharsets.UTF_8);
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** Writes the file, or deletes it (null); false when that did not work. */
    static boolean write(File to, String text) {
        File next = new File(to.getPath() + ".new");
        if (text == null) {
            delete(next);
            return delete(to);
        }
        try {
            try (FileOutputStream out = new FileOutputStream(next)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            Files.move(next.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            return true;
        } catch (IOException | RuntimeException e) {
            // No room, or it cannot be moved: what was written so far holds the same as the file, so it does not stay.
            delete(next);
            return false;
        }
    }

    /** True when it is gone, also when it was never there. */
    private static boolean delete(File file) {
        try {
            Files.deleteIfExists(file.toPath());
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }
}