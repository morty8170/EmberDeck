package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Several files for the PC, one after the other. One that cannot be sent does not stop the others, except when nothing
 * can be sent at all (no right, no room, no PC). Run it again and it sends what is still missing. Pure Java.
 */
final class Shipment {
    /** A file that was not sent, and why (FileSender.Result). */
    record Problem(String name, String word) {
    }

    /**
     * For the screen. {@code size} -1: still being measured. {@code stop}: why everything stopped, or null. {@code done}
     * files are on the PC, the last one as {@code last} in {@code folder}.
     */
    record State(int index, int count, String name, long sent, long size, boolean waiting, boolean finished, int done, String last, String folder, List<Problem> problems, String stop) {
        /** There is something that trying again could still send. */
        boolean canRetry() {
            if (stop != null) {
                return !"cancelled".equals(stop);
            }
            for (Problem p : problems) {
                if (!"size".equals(p.word)) {
                    return true;
                }
            }
            return false;
        }
    }

    /** Called from the sending thread. */
    interface Watcher {
        void now(State state);
    }

    /** With these nothing else has a chance either. */
    private static final Set<String> STOPS = Set.of("refused", "rights", "space", "folder", "not-paired", "away", "cancelled");

    private final PcLink link;
    private final PcLink.Phone phone;
    private final Watcher watcher;
    private final List<FileSender.Source> files;
    private final List<FileSender> senders = new ArrayList<>();
    private final boolean[] sent;
    private volatile boolean cancelled;
    private volatile FileSender current;
    private int done;
    private String last;
    private String folder;

    Shipment(PcLink link, PcLink.Phone phone, List<? extends FileSender.Source> files, Watcher watcher) {
        this.link = link;
        this.phone = phone;
        this.watcher = watcher;
        this.files = List.copyOf(files);
        sent = new boolean[files.size()];
        for (int i = 0; i < files.size(); i++) {
            senders.add(null);
        }
    }

    /** From another thread. */
    void cancel() {
        cancelled = true;
        FileSender sender = current;
        if (sender != null) {
            sender.cancel();
        }
    }

    State run() {
        List<Problem> problems = new ArrayList<>();
        String stop = null;
        int index = 0;
        for (int i = 0; i < files.size() && stop == null; i++) {
            if (sent[i]) {
                continue;
            }
            index = i;
            FileSender.Source file = files.get(i);
            FileSender sender = senders.get(i);
            if (sender == null) {
                int at = i;
                sender = new FileSender(link, file, phone, (bytes, size, waiting) ->
                        watcher.now(new State(at, files.size(), file.name(), bytes, size, waiting, false, done, last, folder, List.copyOf(problems), null)));
                senders.set(i, sender);
            }
            current = sender;
            FileSender.Result result = cancelled ? new FileSender.Result("cancelled", file.name(), null) : sender.run();
            current = null;
            if ("done".equals(result.word())) {
                sent[i] = true;
                senders.set(i, null);
                done++;
                last = result.name();
                folder = result.folder();
            } else if (STOPS.contains(result.word())) {
                stop = result.word();
            } else {
                problems.add(new Problem(file.name(), result.word()));
            }
        }
        link.close();
        State end = new State(index, files.size(), files.isEmpty() ? "" : files.get(index).name(), 0, 0, false, true, done, last, folder, List.copyOf(problems), stop);
        watcher.now(end);
        return end;
    }
}
