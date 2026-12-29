package io.github.morty8170.emberdeck;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Map;

/**
 * One signed-in link to the PC without the page: protocol v1 over its HTTP way (sign-in, stream, signed commands) plus
 * the pieces of an upload. The PC proves itself first; before that the phone says nothing but what it is. The stream is
 * read all the time by a thread of its own, which keeps only answers to this session's commands. The key of the session
 * never leaves this class except as the key of one upload.
 */
final class PcSession {
    /** How a sign-in over one way ended. */
    enum SignIn {
        OK,
        /** The PC is there but busy: the same way again after a pause. */
        BUSY,
        /** The challenge was used or too old: again at once, once. */
        AGAIN,
        /** The PC does not know this phone's key (any more). The key is kept all the same. */
        NOT_PAIRED,
        /** Nobody there, a broken answer, or something that is not the paired PC. */
        LOST
    }

    /**
     * What became of a command. LOST: no answer came, whatever the reason; REFUSED: the PC itself said no; DROPPED: the PC
     * had too many commands at once and did not look at this one (40, then 20 a second). Nothing is broken: the same again
     * in a moment.
     */
    enum Outcome { ANSWERED, REFUSED, LOST, DROPPED }

    /** {@code result} is null when the answer is no object. */
    record Reply(Outcome outcome, Map<String, Object> result) {
    }

    private static final int CONNECT_MS = 2000;
    private static final int SIGN_IN_MS = 10_000;
    /** A comment comes every 15 s; silence for this long means the link is gone. */
    private static final int STREAM_MS = 30_000;
    private static final int PIECE_MS = 40_000;
    private static final long ANSWER_MS = 90_000;
    private static final int ANSWER_LIMIT = 65_536;

    private final PcHttp.Call call;
    private final String base;
    private final String origin;
    private final SecureRandom random = new SecureRandom();
    private final Object lock = new Object();
    private byte[] key;
    private String id;
    private boolean mayUpload;
    private HttpURLConnection stream;
    private boolean closed;
    private long seq;
    private String waitingFor;
    private Reply arrived;

    PcSession(PcHttp.Call call, String base) {
        this.call = call;
        this.base = base;
        origin = Connection.originOf(base);
    }

    /** What the phone says about itself at the sign-in: no size (the PC keeps the page's), the app as the page names it. */
    static String hello(int bridgeApi, String version, String webView) {
        StringBuilder out = new StringBuilder("{\"t\":\"hello\",\"form\":\"phone\",\"platform\":\"android\",\"client\":{\"app\":").append(bridgeApi);
        Json.quote(out.append(",\"version\":"), version);
        Json.quote(out.append(",\"webview\":"), webView);
        return out.append("}}").toString();
    }

    /* ---------------- sign-in ---------------- */

    SignIn signIn(String device, String deviceKey, String hello) {
        PcHttp.Answer first = json("/api/session", null, hello, SIGN_IN_MS);
        if (first.status() == 503) {
            return SignIn.BUSY;
        }
        Map<String, Object> challenge = first.status() == 200 ? Json.object(first.body()) : null;
        if (challenge == null || !"challenge".equals(challenge.get("t")) || !Long.valueOf(1).equals(challenge.get("v")) || !(challenge.get("nonceS") instanceof String nonceS)
                || !(challenge.get("session") instanceof String pending) || Macs.bytes(pending, 16) == null) {
            return SignIn.LOST;
        }
        String nonceC = Macs.random(random, 16);
        StringBuilder auth = new StringBuilder("{\"t\":\"auth\",\"device\":");
        Json.quote(auth, device);
        auth.append(",\"nonceC\":\"").append(nonceC).append("\",\"mac\":\"").append(UploadKeys.auth(deviceKey, nonceS, nonceC)).append("\"}");
        PcHttp.Answer second = json("/api/auth", pending, auth.toString(), SIGN_IN_MS);
        Map<String, Object> ready = Json.object(second.body());
        if (second.status() != 200) {
            Object code = ready == null ? null : ready.get("code");
            if (Long.valueOf(4408).equals(code)) {
                return SignIn.AGAIN;
            }
            if (Long.valueOf(4401).equals(code) || Long.valueOf(4403).equals(code)) {
                return SignIn.NOT_PAIRED;
            }
            return Long.valueOf(4429).equals(code) || Long.valueOf(4503).equals(code) || Long.valueOf(1011).equals(code) ? SignIn.BUSY : SignIn.LOST;
        }
        // Before anything else of it is believed: only the paired PC can make this.
        if (ready == null || !(ready.get("mac") instanceof String mac) || !Macs.same(UploadKeys.ready(deviceKey, nonceS, nonceC), mac)
                || !(ready.get("session") instanceof String session) || Macs.bytes(session, 16) == null) {
            return SignIn.LOST;
        }
        key = UploadKeys.session(deviceKey, nonceS, nonceC);
        id = session;
        mayUpload = Boolean.TRUE.equals(ready.get("files")) && ("control".equals(ready.get("tier")) || "launch".equals(ready.get("tier")));
        return listen() ? SignIn.OK : SignIn.LOST;
    }

    /** The PC lets this phone send files (its right there, and an EmberDeck that knows it). */
    boolean mayUpload() {
        return mayUpload;
    }

    private PcHttp.Answer json(String path, String session, String body, int readMs) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        String[] headers = session == null ? new String[] {"Origin", origin, "Content-Type", "application/json"}
                : new String[] {"Origin", origin, "Content-Type", "application/json", "X-ED-Session", session};
        return PcHttp.post(call, base, path, headers, bytes, bytes.length, CONNECT_MS, readMs, ANSWER_LIMIT);
    }

    /* ---------------- the stream ---------------- */

    /** Opens the stream (it must be there before the first command) and reads it in a thread of its own. */
    private boolean listen() {
        InputStream in;
        HttpURLConnection c;
        try {
            c = PcHttp.open(base, "/api/stream", CONNECT_MS, STREAM_MS);
        } catch (IOException | RuntimeException e) {
            close();
            return false;
        }
        synchronized (lock) {
            stream = c;
        }
        // Until it is open it is a request like every other one; only then may it last.
        try (PcHttp.Limit time = new PcHttp.Limit(c, CONNECT_MS + SIGN_IN_MS)) {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(2);
            c.setRequestProperty("Origin", origin);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("X-ED-Session", id);
            c.getOutputStream().write(new byte[] {'{', '}'});
            if (c.getResponseCode() != 200) {
                close();
                return false;
            }
            in = c.getInputStream();
            time.check();
        } catch (IOException | RuntimeException e) {
            close();
            return false;
        }
        Thread reader = new Thread(() -> read(in), "pc-stream");
        reader.setDaemon(true);
        reader.start();
        return true;
    }

    private void read(InputStream in) {
        try (InputStream s = in) {
            byte[] buffer = new byte[8192];
            ByteArrayOutputStream line = new ByteArrayOutputStream();
            boolean tooLong = false;
            int n;
            while ((n = s.read(buffer)) >= 0) {
                int from = 0;
                for (int i = 0; i < n; i++) {
                    if (buffer[i] != '\n') {
                        continue;
                    }
                    if (!tooLong && line.size() + i - from <= ANSWER_LIMIT) {
                        line.write(buffer, from, i - from);
                        line(line);
                    }
                    line.reset();
                    tooLong = false;
                    from = i + 1;
                }
                // The dashboard's own frames can be large; none of them is for this session.
                tooLong |= line.size() + n - from > ANSWER_LIMIT;
                if (!tooLong) {
                    line.write(buffer, from, n - from);
                }
            }
        } catch (IOException | RuntimeException e) {
            // the link is gone
        }
        close();
    }

    private void line(ByteArrayOutputStream bytes) {
        String text = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        if (!text.startsWith("data: ")) {
            return;
        }
        String wanted;
        synchronized (lock) {
            wanted = waitingFor;
        }
        boolean mine = wanted != null && text.contains(wanted);
        if (!mine && !text.startsWith("data: {\"t\":\"close\"")) {
            return;
        }
        Map<String, Object> frame = Json.object(text.substring(6));
        if (frame == null) {
            return;
        }
        if ("close".equals(frame.get("t"))) {
            close();
        } else if (mine && wanted.equals(frame.get("id"))) {
            Object result = frame.get("result");
            @SuppressWarnings("unchecked")
            Map<String, Object> map = result instanceof Map ? (Map<String, Object>) result : null;
            synchronized (lock) {
                if (wanted.equals(waitingFor)) {
                    arrived = frame.get("error") != null ? new Reply(Outcome.REFUSED, null) : new Reply(Outcome.ANSWERED, map);
                    lock.notifyAll();
                }
            }
        }
    }

    boolean isOpen() {
        synchronized (lock) {
            return !closed;
        }
    }

    /** The link is gone: nothing is sent over this session any more, and nobody waits for it. */
    void close() {
        HttpURLConnection c;
        synchronized (lock) {
            closed = true;
            c = stream;
            stream = null;
            if (key != null) {
                java.util.Arrays.fill(key, (byte) 0);
            }
            lock.notifyAll();
        }
        if (c != null) {
            // In a thread of its own: closing may wait for the reader, and the reader for a PC that says nothing.
            Thread closer = new Thread(() -> PcHttp.disconnect(c), "pc-close");
            closer.setDaemon(true);
            closer.start();
        }
    }

    /** Leaves the PC, so the device's place there is free at once. */
    void bye() {
        if (isOpen()) {
            json("/api/cmd", id, "{\"t\":\"bye\"}", CONNECT_MS);
        }
        close();
    }

    /** Ends the wait for an answer; the session itself stays. */
    void stopWaiting() {
        synchronized (lock) {
            if (waitingFor != null && arrived == null) {
                arrived = new Reply(Outcome.LOST, null);
                lock.notifyAll();
            }
        }
    }

    /* ---------------- commands and pieces (one at a time) ---------------- */

    Reply command(String method, String args) {
        return command(method, args, ANSWER_MS);
    }

    Reply command(String method, String args, long waitMs) {
        Reply lost = new Reply(Outcome.LOST, null);
        String body;
        String wanted = Macs.random(random, 12);
        synchronized (lock) {
            if (closed) {
                return lost;
            }
            waitingFor = wanted;
            arrived = null;
            long number = ++seq;
            StringBuilder out = new StringBuilder("{\"id\":\"").append(wanted).append("\",\"seq\":").append(number);
            Json.quote(out.append(",\"method\":"), method);
            Json.quote(out.append(",\"a\":"), args);
            Json.quote(out.append(",\"mac\":"), UploadKeys.command(key, number, method, args));
            body = out.append('}').toString();
        }
        PcHttp.Answer answer = json("/api/cmd", id, body, SIGN_IN_MS);
        if (answer.status() == 401 || answer.status() == 400 || answer.status() == 403 || answer.status() == 413) {
            close();
        }
        synchronized (lock) {
            // Without the 202 no answer will come; one that is there already counts all the same.
            long until = System.nanoTime() + waitMs * 1_000_000;
            while (answer.status() == 202 && arrived == null && !closed) {
                long left = (until - System.nanoTime()) / 1_000_000;
                if (left <= 0) {
                    break;
                }
                try {
                    lock.wait(left);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
            waitingFor = null;
            Reply reply = arrived;
            arrived = null;
            if (reply == null && (answer.status() == 429 || answer.status() == 409)) {
                return new Reply(Outcome.DROPPED, null);
            }
            return reply == null ? lost : reply;
        }
    }

    /** The key of one upload in this session, or null when the session is gone. */
    byte[] uploadKey(String upload) {
        synchronized (lock) {
            return closed ? null : UploadKeys.upload(key, upload);
        }
    }

    /** One piece; {@code uploadKey} of this session. */
    PcHttp.Answer piece(byte[] uploadKey, String upload, long offset, long number, byte[] bytes, int length) {
        String sum = UploadKeys.sum(bytes, length);
        return PcHttp.post(call, base, "/api/upload", new String[] {"Origin", origin, "Content-Type", "application/octet-stream", "X-ED-Upload", upload,
            "X-ED-Offset", Long.toString(offset), "X-ED-Try", Long.toString(number), "X-ED-Sum", sum, "X-ED-Mac", UploadKeys.piece(uploadKey, offset, number, sum)},
                bytes, length, CONNECT_MS, PIECE_MS, 4096);
    }
}
