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

/**
 * The app's own HTTP requests to the PC, outside the WebView: always a new connection, never a proxy, a redirect or a
 * cache. A connection that something else on the cable's port kept open can therefore never be used again.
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
     * value, name, value … Never throws.
     */
    static Answer post(Call call, String base, String path, String[] headers, byte[] body, int length, int connectMs, int readMs, int limit) {
        HttpURLConnection c = null;
        boolean stood = false;
        try {
            c = open(base, path, connectMs, readMs);
            if (!call.begin(c)) {
                return new Answer(0, null, false);
            }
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
            stood = true;
            try (OutputStream out = c.getOutputStream()) {
                out.write(body, 0, length);
            }
            int status = c.getResponseCode();
            InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
            return new Answer(status, in == null ? "" : read(in, limit), true);
        } catch (HttpRetryException e) {
            // A 401 to a streamed request: its body is hidden, its status is not.
            return new Answer(e.responseCode(), "", true);
        } catch (IOException | RuntimeException e) {
            // Broken off, timed out, refused, or cut by another thread.
            return new Answer(0, null, stood);
        } finally {
            call.end();
            if (c != null) {
                disconnect(c);
            }
        }
    }

    static void disconnect(HttpURLConnection c) {
        try {
            c.disconnect();
        } catch (RuntimeException e) {
            // some versions throw when two threads close the same connection
        }
    }

    private static String read(InputStream in, int limit) throws IOException {
        try (InputStream stream = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[1024];
            int n;
            while ((n = stream.read(buffer)) > 0) {
                if (out.size() + n > limit) {
                    throw new IOException("too long");
                }
                out.write(buffer, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
