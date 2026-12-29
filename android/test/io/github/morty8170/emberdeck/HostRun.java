package io.github.morty8170.emberdeck;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The app's own sending code as a program, for the host's tests: they start EmberDeck's real server on 127.0.0.1 and let
 * this one talk to it, so app and host cannot drift apart unnoticed behind the stand-in (FakePc). Reads the addresses, the
 * device and the key from the first line, then one wish per line, and says "done" (or what came of it) after each:
 * {@code files SIZE …} and {@code waits} (how often the screen said that it waits); {@code post NAME TEXT},
 * {@code many COUNT TEXT}, {@code drop NAME}, {@code look} (the app was opened) and {@code off} for notifications. Test
 * data only.
 */
final class HostRun implements NotifyCourier.World {
    private final String device;
    private final String key;
    private final List<String> bases;
    private final Map<String, Notice> posted = new LinkedHashMap<>();
    private final NotifyCourier courier = new NotifyCourier(this);
    private Handover file;
    private String state = "";
    /** How often the last files were said to wait. */
    private int waits;
    private boolean over;

    private HostRun(String device, String key, List<String> bases) {
        this.device = device;
        this.key = key;
        this.bases = bases;
        file = new Handover(new Handover.On(device, NotifyCrypto.shareKey(key), new Handover.Ways(47823, null, null), new ShareChoice(List.of("com.example.chat"), true, false)), null);
    }

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String[] who = in.readLine().split(" ");
        HostRun phone = new HostRun(who[0], who[1], List.of(who[2].split(",")));
        String line;
        while ((line = in.readLine()) != null) {
            String[] wish = line.split(" ", 3);
            System.out.println(wish[0].equals("files") ? phone.files(line.substring(6).split(" ")) : phone.notice(wish));
            System.out.flush();
        }
        System.exit(0);
    }

    /* ---------------- files ---------------- */

    /** The bytes the host's test expects: (p + p / 251 + 3) mod 256. */
    private record Made(String name, byte[] bytes) implements FileSender.Source {
        @Override
        public String type() {
            return "image/jpeg";
        }

        @Override
        public long size() {
            return bytes.length;
        }

        @Override
        public InputStream open() {
            return new ByteArrayInputStream(bytes);
        }
    }

    private String files(String[] sizes) {
        waits = 0;
        List<Made> files = new ArrayList<>();
        for (String size : sizes) {
            files.add(new Made("Bild \u00FC\uD83D\uDCF7 " + size + ".jpg", UploadKeysTest.content(0, Integer.parseInt(size), 3)));
        }
        PcLink.Phone around = new PcLink.Phone() {
            @Override
            public List<String> ways() {
                return bases;
            }

            @Override
            public long now() {
                return elapsed();
            }

            @Override
            public void pause(long ms) throws InterruptedException {
                Thread.sleep(ms);
            }
        };
        Shipment.State end = new Shipment(new PcLink(around, new String[] {device, key}, PcSession.hello(2, "1.2.0", "134")), around, files, state -> waits += state.waiting() ? 1 : 0).run();
        return end.stop() == null && end.problems().isEmpty() ? "done " + end.done() + " " + end.folder() : "stopped " + end.stop() + " " + end.problems();
    }

    /* ---------------- notifications ---------------- */

    private String notice(String[] wish) throws InterruptedException {
        switch (wish[0]) {
            case "waits" -> {
                return "done " + waits;
            }
            case "post" -> post(wish[1], wish[2]);
            case "many" -> {
                for (int i = 0; i < Integer.parseInt(wish[1]); i++) {
                    post("N" + i, wish[2]);
                }
            }
            case "drop" -> posted.remove(wish[1]);
            case "off" -> file = file.ended(wall(), "n1");
            case "look" -> courier.opened();
            default -> throw new IllegalArgumentException(wish[0]);
        }
        courier.handoverChanged();
        courier.changed();
        // Everything that is due soon; what only waits for the quarter of an hour is left alone.
        for (long wait = courier.tick(); wait >= 0 && wait < 4000; wait = courier.tick()) {
            Thread.sleep(wait);
        }
        return "done " + (over ? "over" : state);
    }

    private void post(String name, String text) {
        posted.put(name, new Notice(NotifyCrypto.id(NotifyCrypto.shareKey(key), name), "Chat", "message", name, text, wall(), false));
    }

    @Override
    public long elapsed() {
        return System.nanoTime() / 1_000_000;
    }

    @Override
    public long wall() {
        return System.currentTimeMillis();
    }

    @Override
    public Handover handover() {
        return over ? file.without("n1") : file;
    }

    @Override
    public List<Notice> notices(Handover.On on) {
        List<Notice> newest = new ArrayList<>();
        for (Notice n : posted.values()) {
            newest.add(0, n);
        }
        return newest;
    }

    @Override
    public List<String> ways(Handover.Ways ways) {
        return bases;
    }

    @Override
    public NotifyCourier.Reply send(String base, String body) {
        return NotifyCourier.post(new PcHttp.Call(), base, body);
    }

    @Override
    public void byeOver(String number) {
        over = true;
    }

    @Override
    public void state(String word) {
        state = word;
    }
}
