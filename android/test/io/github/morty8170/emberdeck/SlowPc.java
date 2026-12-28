package io.github.morty8170.emberdeck;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Something in the PC's place that never finishes: it takes the connection and then sends one byte every now and then (in
 * the head or in the body of its answer), or never reads what is sent. No single wait of the phone runs out with it.
 */
final class SlowPc implements AutoCloseable {
    enum Way { HEAD, BODY, DEAF }

    private final ServerSocket server;
    private final Way way;
    private final int everyMs;
    private final List<Socket> open = new ArrayList<>();
    volatile int met;

    SlowPc(Way way, int everyMs) throws IOException {
        this.way = way;
        this.everyMs = everyMs;
        server = new ServerSocket(0, 50, InetAddress.getByAddress(new byte[] {127, 0, 0, 1}));
        start(this::accept);
    }

    String base() {
        return "http://127.0.0.1:" + server.getLocalPort() + "/";
    }

    private static void start(Runnable what) {
        Thread t = new Thread(what, "slow-pc");
        t.setDaemon(true);
        t.start();
    }

    private void accept() {
        try {
            while (true) {
                Socket s = server.accept();
                met++;
                synchronized (open) {
                    open.add(s);
                }
                start(() -> answer(s));
            }
        } catch (IOException e) {
            // closed
        }
    }

    private void answer(Socket s) {
        if (way == Way.DEAF) {
            return;
        }
        try {
            OutputStream out = s.getOutputStream();
            out.write((way == Way.HEAD ? "HTTP/1.1 200 OK\r\nX-Slow: " : "HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            for (int i = 0; i < 900; i++) {
                out.write('x');
                out.flush();
                Thread.sleep(everyMs);
            }
        } catch (IOException | InterruptedException e) {
            // the phone gave up
        }
    }

    @Override
    public void close() throws IOException {
        server.close();
        synchronized (open) {
            for (Socket s : open) {
                s.close();
            }
        }
    }

    /** Runs {@code what} in a thread of its own; the milliseconds it took, or {@code most} when it is still not done then. */
    static long took(Runnable what, long most) throws InterruptedException {
        long from = System.nanoTime();
        Thread t = new Thread(what, "timed");
        t.setDaemon(true);
        t.start();
        t.join(most);
        return t.isAlive() ? most : (System.nanoTime() - from) / 1_000_000;
    }
}
