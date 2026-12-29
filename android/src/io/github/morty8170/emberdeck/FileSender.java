package io.github.morty8170.emberdeck;

import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Map;

/**
 * Sends one file to the PC, piece after piece (POST /api/upload), and goes on by itself after a lost link, a lost answer
 * or a restart of EmberDeck. Says "done" only when the PC proved that it has exactly these bytes: people delete a photo
 * from the phone after that word. Run it again after "failed" or "away" and it goes on where it was. One thread runs it;
 * cancel() may come from another. No Android class: tested over real HTTP against a stand-in for the PC (FileSenderTest).
 */
final class FileSender {
    /** What is sent. Its name, type and size are only what another app says: the size is checked while reading. */
    interface Source {
        String name();

        String type();

        /** Bytes, or a negative number when the other app does not know. */
        long size();

        InputStream open() throws IOException;
    }

    interface Progress {
        /** {@code waiting}: the link is gone or the PC is busy; it goes on by itself. */
        void at(long sent, long size, boolean waiting);
    }

    /**
     * {@code word}: done (with the name the file got and its folder, null for the top of a drive), size, space, folder,
     * refused, rights, read, not-paired, away, failed or cancelled.
     */
    record Result(String word, String name, String folder) {
    }

    private static final int BUSY_LIMIT = 12;
    private static final int NOT_NOW_LIMIT = 60;
    private static final int STUMBLE_LIMIT = 6;
    private static final int RESTART_LIMIT = 2;
    /** A command the PC dropped goes again after a second, this often in a row; the word that ends an upload less often. */
    private static final int DROPPED_LIMIT = 60;
    private static final int DROPPED_CANCEL_LIMIT = 3;
    private static final long DROPPED_MS = 1000;

    private final PcLink link;
    private final Source source;
    private final PcLink.Phone phone;
    private final Progress progress;
    private final SecureRandom random = new SecureRandom();
    private final byte[] piece = new byte[UploadKeys.PIECE];
    private volatile boolean cancelled;

    private long size;
    private boolean measured;
    private InputStream in;
    private String once;
    private String upload;
    /** The session whose key this upload is bound to on the PC, and that key. */
    private PcSession session;
    private byte[] key;
    private boolean askWhere;
    private long pos;
    /** Bytes in {@code piece} that start at pos and are not confirmed yet. */
    private int held;
    private long number;
    private MessageDigest sum;
    private String whole;

    private int restarts;
    private int stumbles;
    private int notNow;
    private int busy;
    private int macs;

    FileSender(PcLink link, Source source, PcLink.Phone phone, Progress progress) {
        this.link = link;
        this.source = source;
        this.phone = phone;
        this.progress = progress;
        size = source.size();
    }

    /** From another thread: ends run() soon with "cancelled"; the PC is told to forget the half file. */
    void cancel() {
        cancelled = true;
        link.stop();
    }

    Result run() {
        stumbles = 0;
        notNow = 0;
        busy = 0;
        macs = 0;
        try {
            if (size < 0 && !measured) {
                size = measure();
            }
            while (!cancelled) {
                if (size > UploadKeys.LARGEST) {
                    return ended("size");
                }
                if (link.lost()) {
                    // Noticed between two requests: said before the PC is looked for, which may take minutes.
                    progress.at(pos, size, true);
                }
                PcSession now = link.session();
                if (now == null) {
                    return cancelled ? leave("cancelled") : ended(link.why());
                }
                if (now != session) {
                    // Another session: the PC binds the upload to it when it is asked where to go on.
                    session = now;
                    key = null;
                    askWhere = upload != null;
                }
                progress.at(pos, size, false);
                Result r = upload == null ? begin() : askWhere ? where() : pos < size ? piece() : end();
                if (r != null) {
                    return r;
                }
            }
            return leave("cancelled");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return leave("cancelled");
        } catch (Unreadable e) {
            return leave(cancelled ? "cancelled" : "read");
        }
    }

    private static final class Unreadable extends Exception {
        private static final long serialVersionUID = 1;
    }

    private Result ended(String word) {
        return new Result(word, source.name(), null);
    }

    /** Ends for good: the PC forgets the half file (as far as it can be told), and the file is closed. */
    private Result leave(String word) {
        if (upload != null && session != null && session.isOpen()) {
            link.allow();
            forgetThere();
        }
        fresh();
        return ended(word);
    }

    /** The PC dropped this upload: the next one, if there is one, begins with the first byte. */
    private Result dropped(String word) {
        fresh();
        return ended(word);
    }

    /** Nothing of the upload before counts any more: a new wish, the file from its start. */
    private void fresh() {
        upload = null;
        once = null;
        key = null;
        askWhere = false;
        pos = 0;
        held = 0;
        number = 0;
        sum = null;
        whole = null;
        shut();
    }

    /* ---------------- reading ---------------- */

    private void shut() {
        if (in != null) {
            try {
                in.close();
            } catch (IOException | RuntimeException e) {
                // nothing to save
            }
            in = null;
        }
    }

    private InputStream opened() throws Unreadable {
        try {
            InputStream stream = source.open();
            if (stream == null) {
                throw new Unreadable();
            }
            return stream;
        } catch (IOException | RuntimeException e) {
            // Deleted, not loaded from the cloud, no right any more, or the other app died.
            throw new Unreadable();
        }
    }

    private static int read(InputStream stream, byte[] buffer, int from, int length) throws Unreadable {
        try {
            return stream.read(buffer, from, length);
        } catch (IOException | RuntimeException e) {
            throw new Unreadable();
        }
    }

    /**
     * The real size, by reading the file once: the other app did not know it, or said something else. Beyond the largest
     * file there is nothing more to learn, and another app's stream may have no end.
     */
    private long measure() throws Unreadable {
        measured = true;
        long count = 0;
        progress.at(0, -1, false);
        in = opened();
        int n;
        while (!cancelled && count <= UploadKeys.LARGEST && (n = read(in, piece, 0, piece.length)) >= 0) {
            count += n;
        }
        shut();
        return count;
    }

    /** Reads the next piece; false when the file is shorter or longer than its size. */
    private boolean fill() throws Unreadable {
        if (in == null) {
            in = opened();
            sum = Macs.sha256();
        }
        int wanted = (int) Math.min(piece.length, size - pos);
        int got = 0;
        while (got < wanted) {
            int n = read(in, piece, got, wanted - got);
            if (n < 0) {
                return false;
            }
            got += n;
        }
        if (pos + wanted == size && read(in, new byte[1], 0, 1) >= 0) {
            return false;
        }
        held = wanted;
        return true;
    }

    /* ---------------- the four steps ---------------- */

    /**
     * One command. Many small files are more of them than the PC takes at once; what it dropped goes again after a second.
     * No stumble, and no word on the screen: the link is fine.
     */
    private PcSession.Reply ask(String method, String args) throws InterruptedException {
        PcSession.Reply reply = session.command(method, args);
        for (int i = 0; i < DROPPED_LIMIT && reply.outcome() == PcSession.Outcome.DROPPED && !cancelled; i++) {
            phone.pause(DROPPED_MS);
            reply = session.command(method, args);
        }
        return reply;
    }

    /** A command that brought no answer: null goes on, as in the steps. */
    private Result unanswered(PcSession.Outcome outcome) throws InterruptedException {
        switch (outcome) {
            case REFUSED:
                return ended("refused");
            case DROPPED:
                return cancelled ? null : ended("failed");
            default:
                return lost();
        }
    }

    private Result begin() throws InterruptedException {
        if (once == null) {
            once = Macs.random(random, 16);
        }
        StringBuilder args = new StringBuilder("{");
        Json.quote(args.append("\"name\":"), UploadKeys.name(source.name()));
        args.append(",\"size\":").append(size);
        String type = source.type();
        if (type != null && !type.isEmpty() && type.length() <= 100) {
            Json.quote(args.append(",\"type\":"), type);
        }
        args.append(",\"once\":\"").append(once).append("\"}");
        PcSession.Reply reply = ask("files.begin", args.toString());
        if (reply.outcome() != PcSession.Outcome.ANSWERED) {
            return unanswered(reply.outcome());
        }
        Map<String, Object> m = reply.result();
        String error = m == null ? null : text(m, "error");
        if (error != null) {
            switch (error) {
                case "size":
                case "space":
                case "folder":
                    return ended(error);
                case "busy":
                    if (++busy > BUSY_LIMIT) {
                        return ended("failed");
                    }
                    pause(5000);
                    return null;
                case "road":
                    return stumble();
                default:
                    return ended("failed");
            }
        }
        String id = m == null ? null : text(m, "upload");
        if (Macs.bytes(id, 16) == null || !(m.get("next") instanceof Long next) || !Long.valueOf(UploadKeys.PIECE).equals(m.get("piece"))) {
            return ended("failed");
        }
        upload = id;
        askWhere = false;
        key = session.uploadKey(id);
        return take(next, false);
    }

    private Result where() throws InterruptedException {
        PcSession.Reply reply = ask("files.status", "{\"upload\":\"" + upload + "\"}");
        if (reply.outcome() != PcSession.Outcome.ANSWERED) {
            return unanswered(reply.outcome());
        }
        Map<String, Object> m = reply.result();
        String error = m == null ? null : text(m, "error");
        if ("unknown".equals(error)) {
            return startOver();
        }
        if ("road".equals(error)) {
            return stumble();
        }
        if (error != null || m == null || !(m.get("next") instanceof Long next)) {
            return leave("failed");
        }
        askWhere = false;
        key = session.uploadKey(upload);
        return take(next, false);
    }

    /**
     * How far the PC is. Only two answers are possible: it has the piece in hand (perhaps from a request whose answer was
     * lost), or it wants that piece (again). {@code again}: asking for it again is a stumble.
     */
    private Result take(long next, boolean again) throws InterruptedException {
        if (held > 0 && next == pos + held) {
            sum.update(piece, 0, held);
            pos = next;
            held = 0;
            stumbles = 0;
            notNow = 0;
            macs = 0;
            progress.at(pos, size, false);
            return null;
        }
        if (next == pos) {
            return again ? stumble() : null;
        }
        forget();
        return startOver();
    }

    private void forget() {
        forgetThere();
        upload = null;
    }

    /** The PC forgets the half file, as far as it can be told. */
    private void forgetThere() {
        String args = "{\"upload\":\"" + upload + "\"}";
        try {
            for (int i = 0; session.command("files.cancel", args, 5000).outcome() == PcSession.Outcome.DROPPED && i < DROPPED_CANCEL_LIMIT; i++) {
                phone.pause(DROPPED_MS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private Result piece() throws InterruptedException, Unreadable {
        if (held == 0 && !fill()) {
            // Not the file it said it is: measured once, then from the start.
            forget();
            shut();
            size = measure();
            return cancelled ? null : startOver();
        }
        // The key of a session that has ended would sign for nobody.
        if (key == null || !session.isOpen()) {
            askWhere = true;
            return null;
        }
        PcHttp.Answer answer = session.piece(key, upload, pos, ++number, piece, held);
        Map<String, Object> m = answer.status() == 0 ? null : Json.object(answer.body());
        String word = m == null ? null : text(m, "error");
        if (answer.status() == 200 && word == null) {
            return m != null && m.get("next") instanceof Long next ? take(next, true) : lost();
        }
        if (word == null) {
            word = byStatus(answer.status());
        }
        switch (word) {
            case "offset":
                return m != null && m.get("next") instanceof Long next ? take(next, true) : lost();
            case "mac":
                if (++macs >= 2) {
                    return leave("failed");
                }
                return stumble();
            case "session":
                return stumble();
            case "unknown":
            case "write":
                return startOver();
            case "space":
            case "rights":
                return dropped(word);
            case "not-now":
                if (++notNow > NOT_NOW_LIMIT) {
                    return ended("failed");
                }
                pause(2000);
                return null;
            case "lost":
                return lost();
            default:
                // header and length are faults of the app itself; everything else is unknown.
                return leave("failed");
        }
    }

    /** What an answer without a word counts as. */
    private static String byStatus(int status) {
        switch (status) {
            case 401:
                return "session";
            case 404:
                return "unknown";
            case 503:
            case 429:
                return "not-now";
            default:
                return status == 0 || status == 408 || status >= 500 || (status >= 200 && status < 300) ? "lost" : "failed";
        }
    }

    private Result end() throws InterruptedException, Unreadable {
        if (whole == null) {
            // A file without a byte has no piece that would have noticed that it is not empty.
            if (size == 0 && !fill()) {
                forget();
                shut();
                size = measure();
                return cancelled ? null : startOver();
            }
            whole = Macs.text(sum.digest());
        }
        PcSession.Reply reply = ask("files.end", "{\"upload\":\"" + upload + "\",\"sha256\":\"" + whole + "\"}");
        if (reply.outcome() != PcSession.Outcome.ANSWERED) {
            return unanswered(reply.outcome());
        }
        Map<String, Object> m = reply.result();
        String error = m == null ? null : text(m, "error");
        if (error != null) {
            switch (error) {
                case "unknown":
                case "sum":
                case "write":
                    return startOver();
                case "incomplete":
                    return m.get("next") instanceof Long next ? take(next, true) : lost();
                case "road":
                    return stumble();
                case "space":
                case "folder":
                    return dropped(error);
                default:
                    return leave("failed");
            }
        }
        String name = m == null ? null : text(m, "name");
        // Nobody without this phone's key can say "done".
        if (name == null || key == null || !Macs.same(UploadKeys.saved(key, whole, name), text(m, "proof"))) {
            if (++macs >= 2) {
                return ended("failed");
            }
            return stumble();
        }
        upload = null;
        shut();
        return new Result("done", name, text(m, "folder"));
    }

    private static String text(Map<String, Object> m, String name) {
        return m.get(name) instanceof String value ? value : null;
    }

    /* ---------------- when something brings nothing ---------------- */

    /** No answer. With the session gone the next one goes on by itself; otherwise this request alone was lost. */
    private Result lost() throws InterruptedException {
        if (cancelled) {
            return null;
        }
        if (!session.isOpen()) {
            progress.at(pos, size, true);
            return null;
        }
        link.doubt();
        return stumble();
    }

    /** Pauses of 1, 2, 4, 8, 16 s, then ask where to go on; the sixth time without progress it fails. */
    private Result stumble() throws InterruptedException {
        if (++stumbles >= STUMBLE_LIMIT) {
            askWhere = upload != null;
            return ended("failed");
        }
        askWhere = upload != null;
        pause(1000L << (stumbles - 1));
        return null;
    }

    private void pause(long ms) throws InterruptedException {
        if (!cancelled) {
            progress.at(pos, size, true);
            phone.pause(ms);
        }
    }

    private Result startOver() {
        fresh();
        if (++restarts > RESTART_LIMIT) {
            restarts = 0;
            return ended("failed");
        }
        return null;
    }
}
