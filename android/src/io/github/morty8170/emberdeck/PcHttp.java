package io.github.morty8170.emberdeck;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpRetryException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The app's own HTTP requests to the PC, outside the WebView: always a new connection, never a proxy, a redirect or a
 * cache. A connection that something else on the cable's port kept open can therefore never be used again. Every request
 * ends as a whole after its time ({@link Limit}): the time-outs of a connection begin anew with every byte, so somebody in
 * the PC's place could hold a request, and everything that waits for it, for as long as he likes.
 */
final class PcHttp {
    static {
        // Android's HttpURLConnection reads this once per process; every process of the app that sends goes through here.
        System.setProperty("http.keepAlive", "false");
    }

    /** Status 0: no answer. {@code stood}: a connection was there, so something may have been sent. */
    record Answer(int status, String body, boolean stood) {
    }

    /** The request under way, so another thread can cut it (the person cancelled). */
    static final class Call {
        private HttpURLConnection running;
        private boolean cut;

        private synchronized boolean begin(HttpURLConnection c) {
            running = c;
            return !cut;
        }

        private synchronized void end() {
            running = null;
        }

        /** Cuts the request under way; every later one is not even begun until {@link #allow}. */
        void cut() {
            HttpURLConnection c;
            synchronized (this) {
                cut = true;
                c = running;
            }
            if (c != null) {
                disconnect(c);
            }
        }

        synchronized void allow() {
            cut = false;
        }
    }

    private static final ExecutorService WATCH = Executors.newCachedThreadPool(run -> {
        Thread t = new Thread(run, "pc-limit");
        t.setDaemon(true);
        return t;
    });

    /** Ends what goes over a connection when its time is up, unless it is closed before. */
    static final class Limit implements AutoCloseable {
        private final HttpURLConnection connection;
        private final long until;
        private boolean closed;

        Limit(HttpURLConnection connection, long ms) {
            this.connection = connection;
            until = System.nanoTime() + ms * 1_000_000;
            WATCH.execute(this::watch);
        }

        private void watch() {
            synchronized (this) {
                try {
                    long left;
                    while (!closed && (left = (until - System.nanoTime()) / 1_000_000) >= 0) {
                        wait(left + 1);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                if (closed) {
                    return;
                }
            }
            disconnect(connection);
        }

        boolean over() {
            return System.nanoTime() - until >= 0;
        }

        /** After every step that may have waited: a step that came through in the last moment does not count either. */
        void check() throws IOException {
            if (over()) {
                throw new IOException("took too long");
            }
        }

        @Override
        public synchronized void close() {
            closed = true;
            notifyAll();
        }
    }

    private PcHttp() {
    }

    /** A connection that is not open yet. {@code base}: "http://host:port/", {@code path}: "/api/…". */
    static HttpURLConnection open(String base, String path, int connectMs, int readMs) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path.substring(1)).openConnection(Proxy.NO_PROXY);
        c.setConnectTimeout(connectMs);
        c.setReadTimeout(readMs);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setRequestProperty("Connection", "close");
        c.setRequestProperty("Accept-Encoding", "identity");
        return c;
    }

    /**
     * One POST with its whole answer (at most {@code limit} bytes, otherwise it counts as none). {@code headers}: name,
     * value, name, value … Everything together takes at most {@code connectMs + readMs}. Never throws.
     */
    static Answer post(Call call, String base, String path, String[] headers, byte[] body, int length, int connectMs, int readMs, int limit) {
        HttpURLConnection c = null;
        boolean stood = false;
        try {
            c = open(base, path, connectMs, readMs);
            if (!call.begin(c)) {
                return new Answer(0, null, false);
            }
        } catch (IOException | RuntimeException e) {
            return new Answer(0, null, false);
        }
        try (Limit time = new Limit(c, (long) connectMs + readMs)) {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            // Streamed, so nothing is ever sent a second time by itself. Only the sign-in is not: some versions hide the
            // body of a 401 to a streamed request, and there it says why. A challenge is good for one try anyway.
            if (!"/api/auth".equals(path)) {
                c.setFixedLengthStreamingMode(length);
            }
            for (int i = 0; i < headers.length; i += 2) {
                c.setRequestProperty(headers[i], headers[i + 1]);
            }
            c.connect();
            time.check();
            stood = true;
            try (OutputStream out = c.getOutputStream()) {
                out.write(body, 0, length);
            }
            int status = c.getResponseCode();
            InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
            String text = in == null ? "" : read(in, limit, time);
            return text == null ? new Answer(0, null, true) : new Answer(status, text, true);
        } catch (HttpRetryException e) {
            // A 401 to a streamed request: its body is hidden, its status is not.
            return new Answer(e.responseCode(), "", true);
        } catch (IOException | RuntimeException e) {
            // Broken off, timed out, refused, or cut by another thread.
            return new Answer(0, null, stood);
        } finally {
            call.end();
            disconnect(c);
        }
    }

    static void disconnect(HttpURLConnection c) {
        try {
            c.disconnect();
        } catch (RuntimeException e) {
            // some versions throw when two threads close the same connection
        }
    }

    /** The whole text, or null when it has more than {@code limit} bytes; only as long as {@code time} allows. */
    static String read(InputStream in, int limit, Limit time) throws IOException {
        try (InputStream stream = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[1024];
            int n;
            while ((n = stream.read(buffer)) > 0) {
                time.check();
                if (out.size() + n > limit) {
                    return null;
                }
                out.write(buffer, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
