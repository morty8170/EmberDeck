package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * When and what the listener sends (NotifyCourier) against a PC that follows the contract (ModelPc), with a clock of its
 * own: the PC away, answers lost, requests held back and let through later, another PC, switching off. The random
 * stories at the end compare what the PC shows with what is on the phone.
 */
final class NotifyCourierTest {
    private static final String KEY_A = Macs.text(new byte[32]);
    private static final String KEY_B = Macs.text(Macs.hmac(new byte[32], "b"));
    private static final String A = "device-A";
    private static final String B = "device-B";
    private static final String LAN_A = ConnectionTest.LAN;
    private static final String LAN_B = ConnectionTest.NEIGHBOUR;
    private static final String CABLE = "http://127.0.0.1:47823/";
    private static final long MINUTE = 60_000;
    private static final long HOUR = 60 * MINUTE;

    private enum Way { FINE, REFUSED, ANSWER_LOST, HELD, FOREIGN }

    /** The phone: its clock, its notifications, its hand-over file and the ways to one or two PCs. */
    private static final class Phone implements NotifyCourier.World {
        long now = 1_000_000;
        long wallOffset = 1_700_000_000_000L;
        Handover file = Handover.EMPTY;
        final Map<String, Notice> posted = new LinkedHashMap<>();
        final Map<String, ModelPc> pcs = new HashMap<>();
        final Map<String, Way> ways = new HashMap<>();
        final List<String> held = new ArrayList<>();
        final List<Long> starts = new ArrayList<>();
        final List<String> bases = new ArrayList<>();
        final List<String> over = new ArrayList<>();
        String state = "";
        NotifyCourier courier = new NotifyCourier(this);
        Runnable whileSending;

        @Override
        public long elapsed() {
            return now;
        }

        @Override
        public long wall() {
            return wallOffset + now;
        }

        @Override
        public Handover handover() {
            Handover h = file;
            for (String number : over) {
                h = h.without(number);
            }
            return h;
        }

        @Override
        public List<Notice> notices(Handover.On on) {
            List<Notice> list = new ArrayList<>();
            for (Notice n : posted.values()) {
                list.add(0, on.choice().texts() ? n : new Notice(n.id(), n.app(), n.kind(), null, null, n.postedAt(), n.quiet()));
            }
            return list;
        }

        @Override
        public List<String> ways(Handover.Ways ways) {
            List<String> out = new ArrayList<>();
            out.add(CABLE);
            if (ways.lan() != null) {
                out.add(ways.lan());
            }
            return out;
        }

        @Override
        public NotifyCourier.Reply send(String base, String body) {
            Way way = ways.getOrDefault(base, CABLE.equals(base) ? Way.REFUSED : Way.FINE);
            ModelPc pc = pcs.get(base);
            if (way == Way.REFUSED || pc == null) {
                return new NotifyCourier.Reply(false, 0, null);
            }
            starts.add(now);
            bases.add(base);
            if (whileSending != null) {
                Runnable act = whileSending;
                whileSending = null;
                act.run();
            }
            if (way == Way.FOREIGN) {
                return new NotifyCourier.Reply(true, 200, "{\"code\":\"off\"}");
            }
            if (way == Way.HELD) {
                held.add(body);
                now += 5000;
                return new NotifyCourier.Reply(true, 0, null);
            }
            ModelPc.Answer answer = pc.take(body);
            if (way == Way.ANSWER_LOST) {
                now += 5000;
                return new NotifyCourier.Reply(true, 0, null);
            }
            return new NotifyCourier.Reply(true, answer.status(), answer.body());
        }

        @Override
        public void byeOver(String number) {
            over.add(number);
        }

        @Override
        public void state(String word) {
            state = word;
        }

        void post(String name, String text) {
            post(name, text, false);
        }

        void post(String name, String text, boolean quiet) {
            posted.remove(name);
            posted.put(name, new Notice(NotifyCrypto.id(NotifyCrypto.shareKey(KEY_A), name), "Chat", "message", name, text, wall(), quiet));
            courier.changed();
        }

        void dismiss(String name) {
            posted.remove(name);
            courier.changed();
        }

        /** Lets time pass; the courier is called when it asked to be. */
        void pass(long ms) {
            long until = now + ms;
            while (true) {
                long wait = courier.tick();
                if (wait < 0 || now + wait > until) {
                    now = Math.max(now, until);
                    return;
                }
                now += Math.max(1, wait);
            }
        }

        void restartListener() {
            courier = new NotifyCourier(this);
            courier.connected();
        }

        Map<String, String> truth() {
            Map<String, String> out = new HashMap<>();
            for (Notice n : posted.values()) {
                out.put(n.id(), n.app() + "|" + n.title() + "|" + n.text());
            }
            return out;
        }
    }

    private static Handover.On on(String device, String key, String lan) {
        return new Handover.On(device, NotifyCrypto.shareKey(key), new Handover.Ways(47823, lan, null), new ShareChoice(List.of("com.example.chat"), true, false));
    }

    /** A phone that shares with a PC in its Wi-Fi; the listener was just connected. */
    private static Phone sharing(ModelPc pc) {
        Phone phone = new Phone();
        pc.pair(A, KEY_A);
        phone.pcs.put(LAN_A, pc);
        phone.pcs.put(CABLE, pc);
        phone.file = Handover.EMPTY.switchedOn(on(A, KEY_A, LAN_A));
        phone.courier.connected();
        return phone;
    }

    private static void same(Phone phone, ModelPc pc, String what) {
        Expect.equal(phone.truth(), new HashMap<>(pc.shown(A)), what);
    }

    private static boolean content(String logged) {
        return logged.contains("\"app\"");
    }

    void testFirstAnEmptyQuestionThenEverythingThenOnlyWhatChanges() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.posted.put("x", new Notice(NotifyCrypto.id(NotifyCrypto.shareKey(KEY_A), "x"), "Chat", "message", "x", "alt", phone.wall(), true));
        phone.pass(MINUTE);
        Expect.equal("again {}", pc.log.get(0), "the first message carries nothing");
        Expect.that(pc.log.get(1).startsWith("ok {\"all\":true"), "then the whole list");
        phone.post("y", "neu");
        phone.pass(MINUTE);
        Expect.that(pc.log.get(2).startsWith("ok {\"list\"") && pc.log.get(2).contains("neu") && !pc.log.get(2).contains("alt"), "then only the new one");
        phone.dismiss("x");
        phone.pass(MINUTE);
        Expect.that(pc.log.get(3).contains("\"gone\":[\""), "a removed one is named");
        same(phone, pc, "at the end");
        Expect.equal(-1L, phone.courier.tick(), "nothing open: no timer at all");
        phone.courier.changed();
        phone.pass(HOUR);
        Expect.equal(4, pc.requests, "nothing changed: nothing is sent");
        Expect.equal("ok", phone.state, "state");
    }

    void testBurstsAreCollectedAndRequestsKeepTheirDistance() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        int before = pc.requests;
        phone.starts.clear();
        for (int i = 0; i < 100; i++) {
            phone.post("n" + i % 7, "text " + i);
            phone.pass(100);
        }
        phone.pass(MINUTE);
        Expect.that(pc.requests - before <= 7, "10 seconds of changes: " + (pc.requests - before) + " requests");
        for (int i = 1; i < phone.starts.size(); i++) {
            Expect.that(phone.starts.get(i) - phone.starts.get(i - 1) >= 2000, "two seconds apart");
        }
        same(phone, pc, "after a burst");
    }

    void testOnlyTheNewest32() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        for (int i = 0; i < 150; i++) {
            phone.post("n" + i, "text");
        }
        phone.pass(MINUTE);
        Expect.equal(32, pc.shown(A).size(), "32");
        Expect.that(pc.shown(A).containsKey(phone.posted.get("n149").id()) && !pc.shown(A).containsKey(phone.posted.get("n10").id()), "the newest");
        phone.posted.clear();
        phone.courier.changed();
        phone.pass(MINUTE);
        Expect.equal(0, pc.shown(A).size(), "all gone");
    }

    void testThePcIsAwayThePausesGrowAndThenOnlyEventsTry() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.FOREIGN);
        phone.starts.clear();
        phone.post("a", "1");
        long at = phone.now;
        phone.pass(10 * MINUTE);
        // Only content whose answer is missing makes the phone unsure, so tries go on every 15 minutes here.
        Expect.equal(4, phone.starts.size(), "at once, after 5 s, 30 s and 2 min");
        Expect.that(phone.starts.get(1) - phone.starts.get(0) == 5000 && phone.starts.get(2) - phone.starts.get(1) == 30_000 && phone.starts.get(3) - phone.starts.get(2) == 120_000, "pauses " + phone.starts);
        Expect.equal("away", phone.state, "state");
        phone.ways.put(LAN_A, Way.FINE);
        phone.courier.network();
        phone.pass(1000);
        same(phone, pc, "a change of network tries at once (after " + (phone.now - at) + ")");
    }

    void testRefusedConnectionsLeaveNoDoubtAndNoTimer() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.post("a", "1");
        phone.pass(10 * MINUTE);
        Expect.equal(-1L, phone.courier.tick(), "nothing was sent, so nothing is in doubt: only events try");
        int before = pc.log.size();
        phone.ways.put(LAN_A, Way.FINE);
        phone.post("b", "2");
        phone.pass(10 * MINUTE);
        Expect.that(pc.log.get(before).startsWith("ok {\"list\""), "a difference is enough: " + pc.log.get(before));
        same(phone, pc, "the next event brings both");
    }

    void testABrokenAnswerMakesTheNextWayOfTheSameTrySendEverything() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.ways.put(CABLE, Way.ANSWER_LOST);
        phone.courier.network();
        phone.post("b", "2");
        // The way that worked last comes first; break it so that both ways are tried in one try.
        phone.ways.put(LAN_A, Way.ANSWER_LOST);
        phone.pass(3000);
        int first = pc.log.size();
        phone.ways.put(LAN_A, Way.FINE);
        phone.ways.put(CABLE, Way.REFUSED);
        phone.pass(MINUTE);
        Expect.that(pc.log.get(first - 2).startsWith("ok {\"list\""), "first a difference: " + pc.log.get(first - 2));
        Expect.that(pc.log.get(first - 1).startsWith("ok {\"all\":true"), "already the next way sends everything: " + pc.log.get(first - 1));
        same(phone, pc, "in the end");
        Expect.equal(-1L, phone.courier.tick(), "sure again");
    }

    void testAnAnswerLostAndDismissedLeavesNothingBehind() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.ANSWER_LOST);
        phone.post("a", "1");
        phone.pass(1000);
        Expect.equal(1, pc.shown(A).size(), "the PC has it, the phone does not know");
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.dismiss("a");
        phone.pass(10 * MINUTE);
        phone.ways.put(LAN_A, Way.FINE);
        phone.pass(16 * MINUTE);
        same(phone, pc, "gone within 15 minutes without any event on the phone");
    }

    void testAHeldBackRequestIsPutRightByTheNextList() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.HELD);
        phone.post("a", "1");
        phone.pass(1000);
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.dismiss("a");
        phone.pass(3 * MINUTE);
        pc.take(phone.held.get(0));
        Expect.equal(1, pc.shown(A).size(), "let through late");
        phone.ways.put(LAN_A, Way.FINE);
        phone.pass(16 * MINUTE);
        same(phone, pc, "taken away again");
        String late = phone.held.get(0);
        int size = pc.shown(A).size();
        pc.take(late);
        Expect.equal(size, pc.shown(A).size(), "worth nothing any more");
    }

    void testAnAgainUnderTheEpochInUseBringsTheWholeList() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.HELD);
        phone.courier.opened();
        phone.pass(100);
        phone.ways.put(LAN_A, Way.FINE);
        // Somebody lets requests through in another order: the number of the next one is used up already.
        for (int i = 0; i < 1; i++) {
            pc.take(phone.held.get(0));
        }
        phone.post("b", "2");
        phone.pass(MINUTE);
        same(phone, pc, "right again");
    }

    void testNumbersOfANewListenerAreAboveThoseBefore() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        for (int i = 0; i < 20; i++) {
            phone.post("a", "" + i);
            phone.pass(3000);
        }
        long before = pc.highest;
        phone.restartListener();
        phone.post("b", "x");
        phone.pass(MINUTE);
        Expect.that(pc.log.get(pc.log.size() - 1).startsWith("ok"), "taken");
        Expect.that(pc.highest > before, "higher");
        Expect.that(pc.highest >= phone.wallOffset, "starts with the clock");
    }

    void testThePcWasRestarted() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        pc.restart();
        phone.pass(HOUR);
        Expect.equal(0, pc.shown(A).size(), "the phone cannot know yet");
        phone.courier.opened();
        phone.pass(1000);
        same(phone, pc, "the app was opened: the list is there without a new notification");
        int before = pc.requests;
        for (int i = 0; i < 30; i++) {
            phone.courier.opened();
            phone.pass(1000);
        }
        Expect.that(pc.requests - before <= 4, "an empty question at most every 10 seconds: " + (pc.requests - before));
    }

    void testOffMeansNoContentUntilThePcSaysOtherwise() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        pc.right(A, false);
        phone.post("a", "geheim");
        phone.pass(MINUTE);
        for (int i = 0; i < 20; i++) {
            phone.post("a" + i, "geheim " + i);
            phone.pass(MINUTE);
        }
        for (String line : pc.log) {
            Expect.that(!content(line), "content although off: " + line);
        }
        Expect.that(pc.requests <= 4, "at most one question in 15 minutes: " + pc.requests);
        Expect.equal("off", phone.state, "state");
        pc.right(A, true);
        phone.courier.opened();
        phone.pass(MINUTE);
        same(phone, pc, "on again and the app opened");
        // Switched off and on again without a request in between: the next change hears "again".
        pc.right(A, false);
        pc.right(A, true);
        phone.post("z", "neu");
        phone.pass(MINUTE);
        same(phone, pc, "everything is back");
    }

    void testSlowWaitsAndThenSendsWhatIsTrueThen() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        pc.forced.add("slow");
        phone.starts.clear();
        phone.post("a", "1");
        phone.pass(3000);
        phone.dismiss("a");
        phone.post("b", "2");
        phone.courier.opened();
        phone.courier.network();
        phone.pass(5000);
        Expect.equal(1, phone.starts.size(), "nothing during the pause");
        phone.pass(MINUTE);
        same(phone, pc, "after it");
        Expect.that(!pc.log.get(pc.log.size() - 1).contains("\"1\""), "not what was true before");
        pc.forced.add("newer-word");
        phone.starts.clear();
        phone.post("c", "3");
        phone.pass(59_000);
        Expect.equal(1, phone.starts.size(), "an unknown word is a pause of a minute");
        phone.pass(5000);
        same(phone, pc, "then it goes on");
    }

    void testBadIsNotRepeatedAndTheSecondTimeItStops() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        pc.forced.addAll(List.of("bad", "bad"));
        int before = pc.requests;
        phone.post("a", "1");
        phone.pass(HOUR);
        Expect.equal(1, pc.requests - before, "not sent again by itself");
        phone.post("b", "2");
        phone.pass(HOUR);
        Expect.that(pc.log.get(pc.log.size() - 1).startsWith("bad {\"all\":true"), "one whole list");
        Expect.equal("bad", phone.state, "the app's code can be shown");
        phone.post("c", "3");
        phone.courier.opened();
        phone.pass(HOUR);
        Expect.equal(2, pc.requests - before, "silent until the listener starts again");
        phone.restartListener();
        phone.pass(MINUTE);
        same(phone, pc, "a new start tries again");
    }

    void testBadOnceIsPutRightByAWholeList() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        pc.forced.add("bad");
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.post("b", "2");
        phone.pass(MINUTE);
        same(phone, pc, "right again");
        phone.post("c", "3");
        phone.pass(MINUTE);
        Expect.that(pc.log.get(pc.log.size() - 1).startsWith("ok {\"list\""), "and differences again");
    }

    void testAFarewellReachesAPcThatWasAway() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.file = phone.file.ended(phone.wall(), "n1");
        phone.courier.handoverChanged();
        phone.post("b", "2");
        phone.pass(3 * HOUR);
        int before = pc.log.size();
        phone.ways.put(LAN_A, Way.FINE);
        phone.pass(16 * MINUTE);
        Expect.equal(0, pc.shown(A).size(), "gone without any event on the phone");
        for (String line : pc.log.subList(before, pc.log.size())) {
            Expect.that(!content(line), "content after switching off: " + line);
        }
        Expect.equal(List.of("n1"), phone.over, "over");
        int requests = pc.requests;
        phone.post("c", "3");
        phone.courier.opened();
        phone.pass(24 * HOUR);
        Expect.equal(requests, pc.requests, "and then silence");
    }

    void testAFarewellSurvivesANewListenerAndEndsAfterADay() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.file = phone.file.ended(phone.wall(), "n1");
        phone.courier.handoverChanged();
        phone.pass(HOUR);
        phone.restartListener();
        phone.pass(HOUR);
        phone.ways.put(LAN_A, Way.FINE);
        phone.pass(16 * MINUTE);
        Expect.equal(0, pc.shown(A).size(), "after a restart of the phone too");

        ModelPc never = new ModelPc();
        Phone late = sharing(never);
        late.post("a", "1");
        late.pass(MINUTE);
        late.ways.put(LAN_A, Way.REFUSED);
        late.file = late.file.ended(late.wall(), "n2");
        late.courier.handoverChanged();
        late.pass(25 * HOUR);
        late.ways.put(LAN_A, Way.FINE);
        int requests = never.requests;
        late.courier.opened();
        late.post("b", "2");
        late.pass(2 * HOUR);
        Expect.equal(requests, never.requests, "nothing after 24 hours");
        Expect.equal(-1L, late.courier.tick(), "no timer is left");
    }

    void testOnlyOkAndOffEndAFarewell() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        pc.forced.add("slow");
        phone.file = phone.file.ended(phone.wall(), "n1");
        // The phone's clock is set back a little: that ends nothing.
        phone.wallOffset -= 1000;
        phone.courier.handoverChanged();
        phone.pass(5000);
        Expect.that(phone.over.isEmpty(), "again and slow end nothing: " + pc.log);
        phone.pass(MINUTE);
        Expect.equal(List.of("n1"), phone.over, "ok does");
        Expect.equal(0, pc.shown(A).size(), "gone");

        ModelPc off = new ModelPc();
        Phone other = sharing(off);
        other.pass(MINUTE);
        off.right(A, false);
        other.file = other.file.ended(other.wall(), "n3");
        other.courier.handoverChanged();
        other.pass(MINUTE);
        Expect.equal(List.of("n3"), other.over, "off does too");
    }

    void testAnotherPcGetsNothingOfTheOldOneAndBothAreServed() {
        ModelPc old = new ModelPc();
        ModelPc fresh = new ModelPc();
        Phone phone = sharing(old);
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.ways.put(LAN_A, Way.REFUSED);
        fresh.pair(B, KEY_B);
        phone.pcs.put(LAN_B, fresh);
        // The cable leads to the new PC already: it cannot read the old one's farewell and answers 404.
        phone.pcs.put(CABLE, fresh);
        phone.ways.put(CABLE, Way.FINE);
        phone.file = phone.file.ended(phone.wall(), "n1");
        phone.courier.handoverChanged();
        phone.post("b", "2");
        phone.pass(HOUR);
        Expect.that(fresh.log.isEmpty(), "the new PC got nothing it can read, although its switch is on");
        phone.file = phone.file.switchedOn(on(B, KEY_B, LAN_B));
        phone.courier.handoverChanged();
        phone.pass(MINUTE);
        Expect.equal(2, fresh.shown(B).size(), "after a new yes the new PC has the list");
        Expect.equal(1, old.shown(A).size(), "the old one is still away");
        phone.ways.put(LAN_A, Way.FINE);
        phone.pass(16 * MINUTE);
        Expect.equal(0, old.shown(A).size(), "its farewell still arrives");
        phone.post("c", "3");
        phone.pass(MINUTE);
        Expect.equal(3, fresh.shown(B).size(), "and the new one goes on");
    }

    void testSwitchedOnAgainWhileTheFarewellIsAnswered() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "1");
        phone.pass(MINUTE);
        phone.file = phone.file.ended(phone.wall(), "n1");
        phone.whileSending = () -> phone.file = phone.file.switchedOn(on(A, KEY_A, LAN_A));
        phone.courier.handoverChanged();
        phone.pass(100);
        phone.courier.handoverChanged();
        phone.pass(MINUTE);
        Expect.that(phone.file.on() != null, "sharing stays on");
        same(phone, pc, "and the list is there");
    }

    void testAChangedChoiceSendsTheWholeListAtOnce() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.post("a", "vertraulich");
        phone.pass(MINUTE);
        Handover.On on = phone.file.on();
        phone.file = phone.file.switchedOn(new Handover.On(on.device(), on.key(), on.ways(), new ShareChoice(on.choice().apps(), false, false)));
        phone.courier.handoverChanged();
        phone.pass(100);
        Expect.equal("Chat|null|null", pc.shown(A).values().iterator().next(), "name only from now on");
        Expect.that(pc.log.get(pc.log.size() - 1).startsWith("ok {\"all\":true"), "as a whole list");
    }

    void testSwitchedOffInTheMiddleOfATry() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.whileSending = () -> phone.file = Handover.EMPTY;
        phone.post("a", "geheim");
        phone.pass(MINUTE);
        for (String line : pc.log) {
            Expect.that(!content(line), "the file is read before every request: " + line);
        }
    }

    void testItSaysWhenEveryEventMatters() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        Expect.that(phone.courier.eager(), "a new listener is unsure");
        phone.pass(MINUTE);
        Expect.that(!phone.courier.eager(), "all is well: only the chosen apps matter");
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.post("a", "1");
        phone.pass(MINUTE);
        Expect.that(phone.courier.eager(), "something is unsent");
        phone.ways.put(LAN_A, Way.FINE);
        phone.pass(10 * MINUTE);
        phone.file = phone.file.ended(phone.wall(), "n1");
        phone.ways.put(LAN_A, Way.REFUSED);
        phone.courier.handoverChanged();
        phone.pass(MINUTE);
        Expect.that(phone.courier.eager(), "a farewell is open");
    }

    void testARemovedDeviceNeverMakesThePhoneForget() {
        ModelPc pc = new ModelPc();
        Phone phone = sharing(pc);
        phone.pass(MINUTE);
        pc.remove(A);
        phone.post("a", "1");
        phone.pass(HOUR);
        Expect.equal("away", phone.state, "a 404 is only a way that did not work");
        pc.pair(A, KEY_A);
        phone.pass(16 * MINUTE);
        same(phone, pc, "and it goes on when the PC knows it again");
    }

    /** 3000 stories of 40 steps each: whatever was lost, held back or restarted, in the end the PC shows what is on the phone. */
    void testRandomStoriesEndRight() {
        for (int story = 0; story < 3000; story++) {
            Random dice = new Random(story);
            ModelPc pc = new ModelPc();
            Phone phone = sharing(pc);
            for (int step = 0; step < 40; step++) {
                switch (dice.nextInt(12)) {
                    case 0, 1, 2 -> phone.post("n" + dice.nextInt(5), "t" + dice.nextInt(3));
                    case 3, 4 -> phone.dismiss("n" + dice.nextInt(5));
                    case 5 -> phone.ways.put(LAN_A, Way.values()[dice.nextInt(5)]);
                    case 6 -> phone.ways.put(CABLE, Way.values()[dice.nextInt(5)]);
                    case 7 -> {
                        if (!phone.held.isEmpty()) {
                            pc.take(phone.held.get(dice.nextInt(phone.held.size())));
                        }
                    }
                    case 8 -> phone.restartListener();
                    case 9 -> pc.restart();
                    case 10 -> {
                        pc.right(A, false);
                        pc.right(A, true);
                    }
                    default -> phone.courier.opened();
                }
                phone.pass(dice.nextInt(4) == 0 ? dice.nextInt(20 * 60_000) : dice.nextInt(4000));
            }
            phone.ways.put(LAN_A, Way.FINE);
            phone.ways.put(CABLE, Way.REFUSED);
            for (String held : phone.held) {
                pc.take(held);
            }
            phone.pass(16 * MINUTE);
            phone.courier.opened();
            phone.pass(MINUTE);
            Expect.equal(phone.truth(), new HashMap<>(pc.shown(A)), "story " + story);
        }
    }
}
