package io.github.morty8170.emberdeck;

import android.content.Context;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.StandardCopyOption;
import java.util.Map;

/**
 * The two small files between the app's main process and the notification listener, which has a process of its own (two
 * processes must not share SharedPreferences). "sharing.json" is written only by the main process, "sharing-note.json"
 * only by the listener. Each is replaced as a whole (a new file moved over the old one), so a reader never sees half of
 * one. Both lie in the app's private folder that is never backed up, and hold neither the device key nor any text of a
 * notification.
 */
final class HandoverFile implements Sharing.Disk {
    /** What the listener notes: the farewell that is over, and how it goes ({@link NotifyCourier.World#state}). */
    record Note(String done, String state) {
    }

    private final File file;
    private final File note;

    HandoverFile(Context context) {
        File folder = context.getNoBackupFilesDir();
        file = new File(folder, "sharing.json");
        note = new File(folder, "sharing-note.json");
    }

    @Override
    public String read() {
        return read(file);
    }

    @Override
    public boolean write(String text) {
        return write(file, text);
    }

    @Override
    public String farewellDone() {
        return note().done();
    }

    @Override
    public long wall() {
        return System.currentTimeMillis();
    }

    Handover handover() {
        return Handover.read(read());
    }

    Note note() {
        Map<String, Object> o = Json.object(read(note));
        return new Note(o != null && o.get("done") instanceof String done ? done : null, o != null && o.get("state") instanceof String state ? state : "");
    }

    /** Only the listener's process calls this. */
    void note(Note next) {
        StringBuilder out = new StringBuilder("{");
        if (next.done() != null) {
            Json.quote(out.append("\"done\":"), next.done());
            out.append(',');
        }
        Json.quote(out.append("\"state\":"), next.state());
        write(note, out.append('}').toString());
    }

    private static String read(File from) {
        try {
            return new String(Files.readAllBytes(from.toPath()), StandardCharsets.UTF_8);
        } catch (IOException | RuntimeException e) {
            // Not there: nothing is shared.
            return null;
        }
    }

    private static boolean write(File to, String text) {
        try {
            if (text == null) {
                Files.delete(to.toPath());
                return true;
            }
            File next = new File(to.getPath() + ".new");
            try (FileOutputStream out = new FileOutputStream(next)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            Files.move(next.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            return true;
        } catch (NoSuchFileException e) {
            // Deleting what is not there is fine; writing into a folder that is gone is not.
            return text == null;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }
}
