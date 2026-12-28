package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;

/**
 * A request ends as a whole after its time (PcHttp), whoever answers: on the cable's port and in the Wi-Fi anybody may take
 * the PC's place, and one byte every now and then must not hold up what is meant for the real PC.
 */
final class PcHttpTest {
    private static PcHttp.Answer ask(String base, int bytes) {
        return PcHttp.post(new PcHttp.Call(), base, "/api/app/notify", new String[] {"Content-Type", "application/json"}, new byte[bytes], bytes, 300, 500, 1024);
    }

    void testAnAnswerThatDripsEndsInTime() throws Exception {
        for (SlowPc.Way way : new SlowPc.Way[] {SlowPc.Way.HEAD, SlowPc.Way.BODY}) {
            try (SlowPc slow = new SlowPc(way, 100)) {
                PcHttp.Answer[] got = new PcHttp.Answer[1];
                long ms = SlowPc.took(() -> got[0] = ask(slow.base(), 10), 5000);
                Expect.that(ms < 2500, way + ": 0.8 s at most were allowed, it took " + ms);
                Expect.that(got[0].status() == 0 && got[0].stood(), way + ": no answer, but something may have been sent");
            }
        }
    }

    void testWhoeverNeverReadsDoesNotHoldTheSenderUp() throws Exception {
        try (SlowPc slow = new SlowPc(SlowPc.Way.DEAF, 0)) {
            long ms = SlowPc.took(() -> ask(slow.base(), 30_000_000), 5000);
            Expect.that(ms < 2500, "writing has a limit too: " + ms);
        }
    }

    /** The listener's own numbers: the farewell reaches the PC over the next way although something sits on the cable's port. */
    void testTheFarewellGetsPastWhateverHoldsTheCable() throws Exception {
        List<Thread> all = new ArrayList<>();
        List<String> wrong = new ArrayList<>();
        for (SlowPc.Way way : new SlowPc.Way[] {SlowPc.Way.HEAD, SlowPc.Way.BODY}) {
            Thread t = new Thread(() -> {
                try (SlowPc slow = new SlowPc(way, 2000); FakePc pc = new FakePc(0)) {
                    String key = Macs.text(new byte[32]);
                    pc.pair("device-A", key);
                    NotifyCourier courier = new NotifyCourier(new Farewell(key, List.of(slow.base(), pc.base())));
                    long ms = SlowPc.took(() -> {
                        // "again" brings the right epoch, then the farewell itself.
                        courier.tick();
                    }, 12_000);
                    if (ms >= 9000 || !pc.notices.log.contains("ok {\"all\":true,\"list\":[]}")) {
                        note(wrong, way + ": " + ms + " ms, " + pc.notices.log);
                    }
                } catch (Exception e) {
                    note(wrong, way + ": " + e);
                }
            });
            t.start();
            all.add(t);
        }
        for (Thread t : all) {
            t.join();
        }
        Expect.that(wrong.isEmpty(), "7 s for the cable, then the next way: " + wrong);
    }

    private static void note(List<String> list, String what) {
        synchronized (list) {
            list.add(what);
        }
    }

    /** A phone whose sharing just ended, over real HTTP. */
    private record Farewell(String key, List<String> bases) implements NotifyCourier.World {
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
            return new Handover(null, new Handover.Bye("device-A", NotifyCrypto.shareKey(key), new Handover.Ways(47823, null, null), wall(), "n1"));
        }

        @Override
        public List<Notice> notices(Handover.On on) {
            return List.of();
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
            // the test looks at the PC
        }

        @Override
        public void state(String word) {
            // only for sharing that is on
        }
    }
}
