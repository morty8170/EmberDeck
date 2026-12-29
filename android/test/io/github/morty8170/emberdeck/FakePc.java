package io.github.morty8170.emberdeck;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * A stand-in for EmberDeck on the PC, over real HTTP on 127.0.0.1 only, written after the two contracts (files from a
 * phone, notifications from the app) and protocol v1: sign-in, stream, signed commands, pieces, notifications, the
 * cable proof and a small page. It can lose answers, end sessions and say every word of the contract, so the app's own
 * code is tested against the behaviour and not against itself; the bytes are pinned by the shared vectors. The PC tests
 * use it in the same process; Test-AndroidShare.ps1 starts it as a program for the emulator (main). Test data only.
 */
final class FakePc implements AutoCloseable {
    static final int PIECE = 262144;

    private static final class Session {
        final String id;
        final String device;
        final byte[] key;
        long seq;
        volatile OutputStream stream;
        volatile boolean closed;
        volatile boolean silent;

        Session(String id, String device, byte[] key) {
            this.id = id;
            this.device = device;
            this.key = key;
        }
    }

    private static final class Upload {
        final String id;
        final String device;
        final String once;
        final String name;
        final long size;
        final MessageDigest sum = Macs.sha256();
        final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        String session;
        long next;
        long lastTry;
        String finished;
        String digest;

        Upload(String id, String device, String once, String name, long size, String session) {
            this.id = id;
            this.device = device;
            this.once = once;
            this.name = name;
            this.size = size;
            this.session = session;
        }
    }

    final HttpServer server;
    final ModelPc notices = new ModelPc();
    private final ExecutorService threads = Executors.newCachedThreadPool();
    private final SecureRandom random = new SecureRandom();
    private final Map<String, byte[]> devices = new ConcurrentHashMap<>();
    private final Map<String, String[]> pending = new ConcurrentHashMap<>();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final Map<String, Upload> uploads = new LinkedHashMap<>();
    /** Finished files: name -> bytes (kept in memory, or in {@code folder}). */
    final Map<String, byte[]> files = new LinkedHashMap<>();
    /** What happens to the next requests, first in first out: a word for pieces ("503", "drop", "stored-drop", "write" …). */
    final List<String> pieceFaults = new ArrayList<>();
    /** The same for commands, "files.end drop": "drop" (done, but no answer and the session ends), "429" and "409" (not even looked at), "error", "wrong-proof", or a word of the contract. */
    final List<String> commandFaults = new ArrayList<>();
    /** The same for a sign-in: "503" at /api/session; "4408", "4401", "4403", "4429", "bad-mac", "silent-stream" (the stream never answers) at /api/auth. */
    final List<String> signInFaults = new ArrayList<>();
    final List<String> commands = new ArrayList<>();
    final List<String> hellos = new ArrayList<>();
    /** "method path status" of every request. */
    final List<String> requests = new ArrayList<>();
    volatile boolean mayFiles = true;
    volatile String tier = "control";
    volatile String folderName = "EmberDeck";
    volatile Path folder;
    volatile boolean proof = true;
    volatile String page = "<!doctype html><title>EmberDeck</title>";
    volatile int byes;
    /** Unfinished files that were made on the PC. */
    volatile int begun;
    volatile int proofs;
    /** The PC is not there: every connection is closed without a word. */
    volatile boolean away;

    FakePc(int port) throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getByAddress(new byte[] {127, 0, 0, 1}), port), 0);
        server.setExecutor(threads);
        server.createContext("/", this::handle);
        server.start();
    }

    String base() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/";
    }

    void pair(String device, String key) {
        devices.put(device, Macs.bytes(key, 32));
        notices.pair(device, key);
    }

    void remove(String device) {
        devices.remove(device);
        notices.remove(device);
    }

    /** Ends every session, as a lost link or a listener that was stopped does. */
    void endSessions() {
        for (Session s : new ArrayList<>(sessions.values())) {
            end(s);
        }
    }

    /** EmberDeck was closed and opened: no session, no unfinished file. */
    void restart() {
        endSessions();
        synchronized (this) {
            uploads.clear();
        }
        notices.restart();
    }

    @Override
    public void close() {
        endSessions();
        server.stop(0);
        threads.shutdownNow();
    }

    private void end(Session s) {
        s.closed = true;
        sessions.remove(s.id);
        OutputStream out = s.stream;
        if (out != null) {
            try {
                out.close();
            } catch (IOException e) {
                // the phone is gone already
            }
        }
    }

    private static String take(List<String> list) {
        synchronized (list) {
            return list.isEmpty() ? null : list.remove(0);
        }
    }

    /* ---------------- HTTP ---------------- */

    private void handle(HttpExchange x) {
        String path = x.getRequestURI().getPath();
        if (away) {
            x.close();
            return;
        }
        try {
            if ("HEAD".equals(x.getRequestMethod())) {
                x.sendResponseHeaders(200, -1);
                return;
            }
            if ("GET".equals(x.getRequestMethod())) {
                boolean root = "/".equals(path);
                x.getResponseHeaders().set("Content-Type", "text/html; charset=utf-8");
                answer(x, root ? 200 : 404, root ? page : "");
                return;
            }
            switch (path) {
                case "/api/app/notify" -> notify(x);
                case "/api/app/proof" -> proof(x);
                case "/api/session" -> session(x);
                case "/api/auth" -> auth(x);
                case "/api/stream" -> stream(x);
                case "/api/cmd" -> command(x);
                case "/api/upload" -> piece(x);
                default -> answer(x, 404, "");
            }
        } catch (IOException | RuntimeException e) {
            note(x, "broken " + e.getClass().getSimpleName());
        } finally {
            if (!"/api/stream".equals(path)) {
                x.close();
            }
        }
    }

    private void note(HttpExchange x, String what) {
        synchronized (requests) {
            requests.add(x.getRequestMethod() + " " + x.getRequestURI().getPath() + " " + what);
        }
    }

    private void answer(HttpExchange x, int status, String body) throws IOException {
        note(x, "" + status);
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        if (body.startsWith("{")) {
            x.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        }
        x.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
        if (bytes.length > 0) {
            x.getResponseBody().write(bytes);
        }
    }

    private static byte[] body(HttpExchange x) throws IOException {
        try (InputStream in = x.getRequestBody()) {
            return in.readAllBytes();
        }
    }

    /** /api/* of protocol v1: exactly one Origin, that of this address, and JSON. */
    private boolean refused(HttpExchange x, String type) throws IOException {
        List<String> origin = x.getRequestHeaders().get("Origin");
        String host = x.getRequestHeaders().getFirst("Host");
        if (origin == null || origin.size() != 1 || !origin.get(0).equals("http://" + host)) {
            body(x);
            answer(x, 403, "");
            return true;
        }
        if (!type.equals(x.getRequestHeaders().getFirst("Content-Type"))) {
            body(x);
            answer(x, 415, "");
            return true;
        }
        return false;
    }

    private void notify(HttpExchange x) throws IOException {
        String text = new String(body(x), StandardCharsets.UTF_8);
        if (x.getRequestHeaders().containsKey("Origin") || !"application/json".equals(x.getRequestHeaders().getFirst("Content-Type"))) {
            answer(x, 415, "");
            return;
        }
        ModelPc.Answer a = notices.take(text);
        answer(x, a.status(), a.body() == null ? "" : a.body());
    }

    private void proof(HttpExchange x) throws IOException {
        Map<String, Object> o = Json.object(new String(body(x), StandardCharsets.UTF_8));
        proofs++;
        byte[] key = o == null ? null : devices.get(String.valueOf(o.get("device")));
        if (key == null || !proof) {
            answer(x, 404, "");
            return;
        }
        answer(x, 200, "{\"mac\":\"" + Macs.text(Macs.hmac(key, "emberdeck-cable-proof", (String) o.get("nonce"))) + "\"}");
    }

    private void session(HttpExchange x) throws IOException {
        if (refused(x, "application/json")) {
            return;
        }
        String hello = new String(body(x), StandardCharsets.UTF_8);
        String fault = take(signInFaults);
        if ("503".equals(fault)) {
            answer(x, 503, "");
            return;
        }
        hellos.add(hello);
        String id = Macs.random(random, 16);
        String nonce = Macs.random(random, 16);
        pending.put(id, new String[] {nonce, fault == null ? "" : fault});
        answer(x, 200, "{\"t\":\"challenge\",\"v\":1,\"nonceS\":\"" + nonce + "\",\"session\":\"" + id + "\"}");
    }

    private void auth(HttpExchange x) throws IOException {
        if (refused(x, "application/json")) {
            return;
        }
        Map<String, Object> o = Json.object(new String(body(x), StandardCharsets.UTF_8));
        String[] open = pending.remove(String.valueOf(x.getRequestHeaders().getFirst("X-ED-Session")));
        String fault = open == null ? "4408" : open[1];
        if (fault.startsWith("4")) {
            int code = Integer.parseInt(fault);
            answer(x, code == 4403 ? 403 : code == 4429 ? 429 : 401, "{\"t\":\"close\",\"code\":" + code + "}");
            return;
        }
        String device = (String) o.get("device");
        String nonceC = (String) o.get("nonceC");
        byte[] key = devices.get(device);
        if (key == null) {
            answer(x, 403, "{\"t\":\"close\",\"code\":4403}");
            return;
        }
        if (!Macs.text(Macs.hmac(key, "auth", open[0], nonceC)).equals(o.get("mac"))) {
            answer(x, 401, "{\"t\":\"close\",\"code\":4401}");
            return;
        }
        String id = Macs.random(random, 16);
        Session s = new Session(id, device, Macs.hmac(key, "sess", open[0], nonceC));
        s.silent = "silent-stream".equals(fault);
        sessions.put(id, s);
        String mac = "bad-mac".equals(fault) ? Macs.random(random, 32) : Macs.text(Macs.hmac(key, "ready", open[0], nonceC));
        answer(x, 200, "{\"t\":\"ready\",\"tier\":\"" + tier + "\",\"scopes\":[],\"name\":\"Testger\\u00E4t\"" + (mayFiles ? ",\"files\":true" : "") + ",\"mac\":\"" + mac + "\",\"session\":\"" + id + "\"}");
    }

    private Session current(HttpExchange x) throws IOException {
        Session s = sessions.get(String.valueOf(x.getRequestHeaders().getFirst("X-ED-Session")));
        if (s == null) {
            body(x);
            answer(x, 401, "");
        }
        return s;
    }

    private void stream(HttpExchange x) throws IOException {
        Session s = refused(x, "application/json") ? null : current(x);
        if (s == null) {
            x.close();
            return;
        }
        body(x);
        if (s.silent) {
            return;
        }
        note(x, "200");
        x.getResponseHeaders().set("Content-Type", "text/event-stream; charset=utf-8");
        // The phone's first command may come before the first bytes are out: its answer waits here until they are.
        synchronized (s) {
            x.sendResponseHeaders(200, 0);
            OutputStream out = x.getResponseBody();
            s.stream = out;
            out.write((":" + " ".repeat(2048) + "\n\n").getBytes(StandardCharsets.UTF_8));
            // A dashboard's own frames: the app must pass them by.
            out.write(("data: {\"t\":\"state\",\"s\":\"" + "x".repeat(200_000) + "\"}\n\ndata: {\"id\":\"someone-else\",\"result\":{\"next\":7}}\n\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
        }
    }

    private void send(Session s, String json) throws IOException {
        synchronized (s) {
            OutputStream out = s.stream;
            if (out == null) {
                end(s);
                return;
            }
            out.write((":\n\ndata: " + json + "\n\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
        }
    }

    private void command(HttpExchange x) throws IOException {
        Session s = refused(x, "application/json") ? null : current(x);
        if (s == null) {
            return;
        }
        Map<String, Object> o = Json.object(new String(body(x), StandardCharsets.UTF_8));
        if ("bye".equals(o.get("t"))) {
            byes++;
            answer(x, 202, "");
            end(s);
            return;
        }
        long seq = (Long) o.get("seq");
        String method = (String) o.get("method");
        String a = (String) o.get("a");
        if (seq <= s.seq) {
            answer(x, 409, "");
            return;
        }
        if (!Macs.text(Macs.hmac(s.key, "" + seq, method, a)).equals(o.get("mac"))) {
            answer(x, 403, "");
            end(s);
            return;
        }
        s.seq = seq;
        String fault = null;
        synchronized (commandFaults) {
            if (!commandFaults.isEmpty() && commandFaults.get(0).startsWith(method + " ")) {
                fault = commandFaults.remove(0).substring(method.length() + 1);
            }
        }
        synchronized (commands) {
            commands.add(method + (fault == null ? "" : " " + fault));
        }
        if ("429".equals(fault) || "409".equals(fault)) {
            answer(x, Integer.parseInt(fault), "");
            return;
        }
        answer(x, 202, "");
        x.close();
        String id = "\"id\":\"" + o.get("id") + "\"";
        if ("error".equals(fault)) {
            send(s, "{" + id + ",\"error\":\"Nicht erlaubt.\"}");
            return;
        }
        String result = files(s, method, Json.object(a), fault);
        if ("drop".equals(fault)) {
            end(s);
            return;
        }
        send(s, "{" + id + ",\"result\":" + result + ",\"error\":null}");
    }

    /* ---------------- files ---------------- */

    private synchronized String files(Session s, String method, Map<String, Object> a, String fault) {
        if (fault != null && !"drop".equals(fault) && !"wrong-proof".equals(fault)) {
            if ("sum".equals(fault) || "write".equals(fault) || "unknown".equals(fault)) {
                uploads.remove(String.valueOf(a.get("upload")));
            }
            return "{\"error\":\"" + fault + "\"}";
        }
        if ("files.begin".equals(method)) {
            for (Upload u : uploads.values()) {
                if (u.once.equals(a.get("once")) && u.device.equals(s.device)) {
                    u.session = s.id;
                    return begun(u);
                }
            }
            Upload u = new Upload(Macs.random(random, 16), s.device, (String) a.get("once"), (String) a.get("name"), (Long) a.get("size"), s.id);
            uploads.put(u.id, u);
            begun++;
            return begun(u);
        }
        Upload u = uploads.get(String.valueOf(a.get("upload")));
        if ("files.cancel".equals(method)) {
            if (u != null && u.finished == null) {
                uploads.remove(u.id);
            }
            return "{}";
        }
        if (u == null || !u.device.equals(s.device)) {
            return "{\"error\":\"unknown\"}";
        }
        if ("files.status".equals(method)) {
            u.session = s.id;
            return "{\"next\":" + u.next + "}";
        }
        if (u.next != u.size) {
            return "{\"error\":\"incomplete\",\"next\":" + u.next + "}";
        }
        if (u.digest == null) {
            u.digest = Macs.text(u.sum.digest());
        }
        if (!u.digest.equals(a.get("sha256"))) {
            uploads.remove(u.id);
            return "{\"error\":\"sum\"}";
        }
        if (u.finished == null) {
            u.finished = files.containsKey(u.name) ? u.name + " (2)" : u.name;
            files.put(u.finished, u.bytes.toByteArray());
            if (folder != null) {
                try {
                    Files.write(folder.resolve(u.finished.replaceAll("[\\\\/:*?\"<>|]", "_")), u.bytes.toByteArray());
                } catch (IOException e) {
                    return "{\"error\":\"write\"}";
                }
            }
        }
        byte[] key = Macs.hmac(s.key, "upload", u.id);
        String proof = "wrong-proof".equals(fault) ? Macs.random(random, 32) : Macs.text(Macs.hmac(key, "saved", u.digest, u.finished));
        return "{\"name\":\"" + escaped(u.finished) + "\",\"folder\":" + (folderName == null ? "null" : "\"" + folderName + "\"") + ",\"proof\":\"" + proof + "\"}";
    }

    private static String begun(Upload u) {
        return "{\"upload\":\"" + u.id + "\",\"piece\":" + PIECE + ",\"next\":" + u.next + "}";
    }

    /** Like the host's writer: everything outside ASCII as a unicode escape. */
    private static String escaped(String text) {
        StringBuilder out = new StringBuilder();
        for (char c : text.toCharArray()) {
            out.append(c < 0x20 || c > 0x7e || c == '"' || c == '\\' ? String.format("\\u%04X", (int) c) : "" + c);
        }
        return out.toString();
    }

    private void piece(HttpExchange x) throws IOException {
        if (refused(x, "application/octet-stream")) {
            return;
        }
        String fault = take(pieceFaults);
        String id = x.getRequestHeaders().getFirst("X-ED-Upload");
        String offset = x.getRequestHeaders().getFirst("X-ED-Offset");
        String number = x.getRequestHeaders().getFirst("X-ED-Try");
        String sum = x.getRequestHeaders().getFirst("X-ED-Sum");
        String mac = x.getRequestHeaders().getFirst("X-ED-Mac");
        byte[] bytes = body(x);
        if ("drop".equals(fault)) {
            note(x, "dropped");
            return;
        }
        if ("503".equals(fault) || "500".equals(fault)) {
            answer(x, Integer.parseInt(fault), "");
            return;
        }
        int status;
        String said;
        synchronized (this) {
            Upload u = uploads.get(id);
            Session s = u == null ? null : sessions.get(u.session);
            if (fault != null && !"stored-drop".equals(fault) && !"end-session".equals(fault)) {
                if ("write".equals(fault) || "unknown".equals(fault) || "space".equals(fault) || "rights".equals(fault)) {
                    uploads.remove(id);
                }
                status = 400;
                said = "{\"error\":\"" + ("offset-far".equals(fault) ? "offset" : fault) + "\"" + ("offset".equals(fault) ? ",\"next\":" + (u == null ? 0 : u.next) : "offset-far".equals(fault) ? ",\"next\":524288" : "") + "}";
            } else if (u == null) {
                status = 404;
                said = "{\"error\":\"unknown\"}";
            } else if (s == null || s.closed) {
                status = 401;
                said = "{\"error\":\"session\"}";
            } else if (!Macs.text(Macs.hmac(Macs.hmac(s.key, "upload", id), "piece", offset, number, sum)).equals(mac) || !Macs.text(Macs.sha256().digest(bytes)).equals(sum)) {
                status = 403;
                said = "{\"error\":\"mac\"}";
            } else if (Long.parseLong(number) <= u.lastTry || Long.parseLong(offset) != u.next) {
                status = 409;
                said = "{\"error\":\"offset\",\"next\":" + u.next + "}";
            } else if (bytes.length != Math.min(PIECE, u.size - u.next)) {
                status = 400;
                said = "{\"error\":\"length\"}";
            } else {
                u.lastTry = Long.parseLong(number);
                u.bytes.writeBytes(bytes);
                u.sum.update(bytes);
                u.next += bytes.length;
                status = 200;
                said = "{\"next\":" + u.next + "}";
            }
            if ("end-session".equals(fault) && s != null) {
                end(s);
            }
        }
        if ("stored-drop".equals(fault) || "end-session".equals(fault)) {
            note(x, "stored, answer lost");
            return;
        }
        answer(x, status, said);
    }

    /* ---------------- as a program, for the emulator ---------------- */

    /** "name size sha256" of every finished file, separated by tabs. */
    private synchronized String received() {
        StringBuilder out = new StringBuilder();
        files.forEach((name, bytes) -> {
            out.append(name).append('\t').append(bytes.length).append('\t');
            for (byte b : Macs.sha256().digest(bytes)) {
                out.append(String.format("%02x", b));
            }
            out.append('\n');
        });
        return out.toString();
    }

    /** The bench's own small steering, on a second port of 127.0.0.1: GET /name?value. Prints nothing secret. */
    public static void main(String[] args) throws Exception {
        FakePc pc = new FakePc(Integer.parseInt(args[0]));
        pc.folder = Path.of(args[2]);
        pc.page = Files.readString(Path.of(args[3]));
        HttpServer steer = HttpServer.create(new InetSocketAddress(InetAddress.getByAddress(new byte[] {127, 0, 0, 1}), Integer.parseInt(args[1])), 0);
        steer.createContext("/", x -> {
            String value = x.getRequestURI().getQuery();
            String out = "ok";
            switch (x.getRequestURI().getPath()) {
                case "/pair" -> pc.pair(value.split(",")[0], value.split(",")[1]);
                case "/remove" -> pc.remove(value);
                case "/right" -> pc.notices.right(value.split(",")[0], Boolean.parseBoolean(value.split(",")[1]));
                case "/files" -> pc.mayFiles = Boolean.parseBoolean(value);
                case "/proof" -> pc.proof = Boolean.parseBoolean(value);
                case "/restart" -> pc.restart();
                case "/away" -> {
                    pc.away = Boolean.parseBoolean(value);
                    if (pc.away) {
                        pc.endSessions();
                    }
                }
                case "/received" -> out = pc.received();
                case "/fault" -> pc.pieceFaults.add(value);
                // Something that never finishes an answer, for the cable's port: answers with its own port. One byte a second,
                // because the app's shortest time-out for a single wait is two.
                case "/slow" -> out = Integer.toString(URI.create(new SlowPc(SlowPc.Way.HEAD, 1000).base()).getPort());
                case "/shown" -> out = String.join("\n", pc.notices.shown(value).values());
                case "/log" -> {
                    synchronized (pc.notices) {
                        out = String.join("\n", pc.notices.log);
                    }
                }
                case "/requests" -> {
                    synchronized (pc.requests) {
                        out = String.join("\n", pc.requests);
                    }
                }
                case "/hellos" -> out = String.join("\n", pc.hellos);
                case "/clear" -> {
                    synchronized (pc.requests) {
                        pc.requests.clear();
                    }
                    synchronized (pc.notices) {
                        pc.notices.log.clear();
                    }
                }
                default -> out = "?";
            }
            byte[] bytes = out.getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(200, bytes.length == 0 ? -1 : bytes.length);
            x.getResponseBody().write(bytes);
            x.close();
        });
        steer.start();
        System.out.println("fake pc on " + pc.server.getAddress().getPort());
    }
}
