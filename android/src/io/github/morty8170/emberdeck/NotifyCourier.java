package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Brings what is on the phone to the PC (POST /api/app/notify): when to send, what, over which way, and what an answer
 * means. Works like this:
 * <ul>
 * <li>There is no queue of texts. Every message is made from what is in Android's list at that moment.</li>
 * <li>The first message carries nothing. Content follows only after the PC proved itself and wants it.</li>
 * <li>Only an answer that opens is an answer. Everything else means: this way did not work, try the next one.</li>
 * <li>When content was sent and its answer is missing, the phone is <em>unsure</em>: until the PC took a whole list, every
 * message is a whole list, and one is due even if nothing differs.</li>
 * <li>When sharing ended, only the farewell (an empty list) is sent, tried for at most a day.</li>
 * </ul>
 * One thread calls everything here (the listener's own, never the main thread); tick() does at most one try and says when
 * it wants to be called again. No Android class: tested with a clock of its own against a model of the PC
 * (NotifyCourierTest). Nothing of a text, name or key is ever logged.
 */
final class NotifyCourier {
    /** Changes are collected for this long, then one message goes. */
    private static final long COLLECT_MS = 500;
    /** The next request starts this long after the last one started at the earliest (not the repeat after "again"). */
    private static final long GAP_MS = 2000;
    /** After a try without any answer: again after these pauses, then only with the next event. */
    private static final long[] RETRY_MS = {5000, 30_000, 120_000};
    /** At most one try in this time once those pauses are used up. */
    private static final long EVENT_MS = 120_000;
    /** The timer that runs only while a farewell is open or the phone is unsure; also how often "off" is asked again. */
    private static final long QUARTER_MS = 15 * 60_000;
    private static final long UNSURE_MS = 24 * 3_600_000L;
    /** An empty question because the app was opened, at most this often. */
    private static final long ASK_MS = 10_000;
    /** "again" at most twice in a row, then the try counts as failed. */
    private static final int AGAIN_LIMIT = 2;
    private static final long NEVER = Long.MAX_VALUE;

    /** What came back: whether a connection stood (then something may have been sent), the HTTP status, the body. */
    record Reply(boolean stood, int status, String body) {
    }

    /** The phone around the courier. */
    interface World {
        /** Milliseconds since the phone was started, sleep included. */
        long elapsed();

        /** The phone's clock. */
        long wall();

        /** The hand-over file as it is now, without a farewell this listener knows to be over; EMPTY: nothing to do. */
        Handover handover();

        /** What may go to the PC now (NotificationFilter), the newest first. */
        List<Notice> notices(Handover.On on);

        /** The addresses to try now, in order ("http://host:port/"). */
        List<String> ways(Handover.Ways ways);

        /** One request; never throws. */
        Reply send(String base, String body);

        /** The farewell with this number is over. */
        void byeOver(String number);

        /** For the app's own screen: ok, off (the PC does not want any), away (no way worked), bad (a fault in the app). */
        void state(String word);
    }

    /** What this phone knows about one PC it talks to: the one that is on, or the one that gets its farewell. */
    private static final class Line {
        final String device;
        final String key;
        /** The farewell's number; null: sharing is on. */
        final String number;
        final long since;
        /** What is on (null for a farewell), as the file had it when it was last read. */
        Handover.On on;
        Handover.Ways ways;

        String epoch;
        long next = 1;
        /** The PC answered at least once. */
        boolean known;
        /** It said that it does not want any. */
        boolean off;
        /** A whole list is due. */
        boolean whole = true;
        long unsureUntil;
        /** What the last "ok" confirmed. */
        Map<String, Notice> confirmed = new HashMap<>();

        /** The next try (NEVER: none planned), a pause the PC asked for, and an empty question that is wanted. */
        long at;
        long pauseUntil = Long.MIN_VALUE;
        boolean ask;
        long askedAt = Long.MIN_VALUE / 2;
        long triedAt = Long.MIN_VALUE / 2;
        int failures;
        int bad;
        boolean stopped;
        String good;

        Line(String device, String key, String number, long now) {
            this.device = device;
            this.key = key;
            this.number = number;
            since = now;
            at = now;
            unsureUntil = now + UNSURE_MS;
        }

        boolean unsure(long now) {
            return now < unsureUntil;
        }
    }

    /** A message and the list it was made from. */
    private record Message(String text, boolean content, boolean whole, List<Notice> list) {
    }

    private final World world;
    private final SecureRandom random = new SecureRandom();
    private Line sharing;
    private Line farewell;
    private final Set<String> over = new HashSet<>();
    private long startedAt = Long.MIN_VALUE / 2;

    NotifyCourier(World world) {
        this.world = world;
    }

    /** One request to the PC over real HTTP, with the contract's limits. */
    static Reply post(PcHttp.Call call, String base, String body) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        PcHttp.Answer answer = PcHttp.post(call, base, NotifyCrypto.PATH, new String[] {"Content-Type", "application/json"}, bytes, bytes.length, 2000, 5000, 1024);
        return new Reply(answer.stood(), answer.status(), answer.body());
    }

    /* ---------------- events ---------------- */

    /** The listener connected: everything it knows of an earlier one is worth nothing. */
    void connected() {
        sharing = null;
        farewell = null;
        sync();
    }

    /**
     * Every notification on the phone is a reason to try (a farewell is open, something is in doubt or could not be sent);
     * otherwise only those of the chosen apps matter.
     */
    boolean eager() {
        for (Line line : lines()) {
            if (line.number != null || line.failures > 0 || line.unsure(world.elapsed())) {
                return true;
            }
        }
        return false;
    }

    /** A notification came, changed or went. */
    void changed() {
        sync();
        long now = world.elapsed();
        for (Line line : lines()) {
            long at = now + COLLECT_MS;
            if (line.off) {
                at = Math.max(at, line.triedAt + QUARTER_MS);
                line.ask = true;
            } else if (line.failures > RETRY_MS.length) {
                at = Math.max(at, line.triedAt + EVENT_MS);
            } else if (line.failures > 0) {
                // The next try is planned already.
                continue;
            }
            line.at = Math.min(line.at, at);
        }
    }

    /** The app was opened, or its page signed in to the PC: a PC that was restarted has the list a moment later. */
    void opened() {
        sync();
        long now = world.elapsed();
        for (Line line : lines()) {
            line.ask = true;
            line.at = Math.min(line.at, Math.max(now, line.askedAt + ASK_MS));
        }
    }

    /** Another network: what is unsent goes at once, and the pauses begin anew. */
    void network() {
        sync();
        long now = world.elapsed();
        for (Line line : lines()) {
            if (!line.off || line.failures > 0) {
                line.failures = 0;
                line.at = now;
            }
        }
    }

    /** The hand-over file was written. */
    void handoverChanged() {
        sync();
    }

    private List<Line> lines() {
        List<Line> lines = new ArrayList<>(2);
        // The farewell first: a PC that should show nothing any more.
        if (farewell != null) {
            lines.add(farewell);
        }
        if (sharing != null) {
            lines.add(sharing);
        }
        return lines;
    }

    /** Brings the lines in step with the hand-over file; true when nothing about them changed. */
    private boolean sync() {
        Handover file = world.handover();
        long now = world.elapsed();
        boolean same = true;

        Handover.Bye bye = file.bye() == null || over.contains(file.bye().number()) ? null : file.bye();
        if (bye == null) {
            farewell = null;
        } else {
            if (farewell == null || !farewell.number.equals(bye.number())) {
                farewell = new Line(bye.device(), bye.key(), bye.number(), now);
                same = false;
            }
            farewell.ways = moved(farewell, bye.ways(), now);
            // After a day the PC has dropped everything by itself. A clock before the noted time ends nothing.
            if (world.wall() - bye.at() > Handover.BYE_MS || now - farewell.since > Handover.BYE_MS) {
                byeOver();
            }
        }

        Handover.On on = file.on();
        if (on == null) {
            same &= sharing == null;
            sharing = null;
        } else {
            if (sharing == null || !sharing.device.equals(on.device()) || !sharing.key.equals(on.key())) {
                sharing = new Line(on.device(), on.key(), null, now);
                same = false;
            } else if (!on.choice().equals(sharing.on.choice())) {
                sharing.whole = true;
                sharing.at = now;
                same = false;
            }
            sharing.on = on;
            sharing.ways = moved(sharing, on.ways(), now);
        }
        return same;
    }

    private static Handover.Ways moved(Line line, Handover.Ways ways, long now) {
        if (line.ways != null && !line.ways.equals(ways)) {
            line.failures = 0;
            line.at = now;
        }
        return ways;
    }

    private void byeOver() {
        over.add(farewell.number);
        world.byeOver(farewell.number);
        farewell = null;
    }

    /* ---------------- sending ---------------- */

    /** Does what is due, at most one try; the milliseconds until it wants to be called again, or -1: only with an event. */
    long tick() {
        sync();
        for (Line line : lines()) {
            if (dueAt(line) <= world.elapsed()) {
                attempt(line);
                break;
            }
        }
        long next = NEVER;
        for (Line line : lines()) {
            next = Math.min(next, dueAt(line));
        }
        return next == NEVER ? -1 : Math.max(0, next - world.elapsed());
    }

    private long dueAt(Line line) {
        return line.stopped || line.at == NEVER ? NEVER : Math.max(Math.max(line.at, line.pauseUntil), startedAt + GAP_MS);
    }

    private void attempt(Line line) {
        line.at = NEVER;
        for (int again = 0; ; ) {
            Exchange e = exchange(line);
            if (e == null) {
                // Nothing to say, or the file changed meanwhile (sync plans what follows from it).
                break;
            }
            long now = world.elapsed();
            if (e.answer == null) {
                failed(line, now);
                break;
            }
            String code = e.answer.code();
            line.known = true;
            line.failures = 0;
            if (!e.answer.epoch().equals(line.epoch)) {
                line.epoch = e.answer.epoch();
                // The clock, because a listener that was started again does not know which numbers the one before it used.
                line.next = Math.max(e.answer.next(), world.wall());
            } else {
                line.next = Math.max(line.next, e.answer.next());
            }
            if (line.number != null && ("ok".equals(code) || "off".equals(code))) {
                byeOver();
                return;
            }
            if ("again".equals(code)) {
                line.off = false;
                line.whole = true;
                if (++again > AGAIN_LIMIT) {
                    failed(line, now);
                    break;
                }
                continue;
            }
            answered(line, e, code, now);
            break;
        }
        if (line.number != null || line.unsure(world.elapsed())) {
            line.at = Math.min(line.at, Math.max(line.triedAt, line.since) + QUARTER_MS);
        }
    }

    private void answered(Line line, Exchange e, String code, long now) {
        if ("ok".equals(code)) {
            line.whole |= line.off;
            line.off = false;
            line.ask = false;
            if (e.message.content()) {
                line.bad = 0;
                Map<String, Notice> there = new HashMap<>();
                for (Notice n : e.message.list()) {
                    there.put(n.id(), n);
                }
                line.confirmed = there;
                if (e.message.whole()) {
                    line.whole = false;
                    line.unsureUntil = now;
                }
            }
            if (line.whole || line.unsure(now)) {
                line.at = now;
            }
            tell(line, "ok");
        } else if ("off".equals(code)) {
            line.confirmed = new HashMap<>();
            line.whole = true;
            line.unsureUntil = now;
            line.off = true;
            line.ask = false;
            tell(line, "off");
        } else if ("bad".equals(code)) {
            line.off = false;
            line.whole = true;
            line.stopped = ++line.bad >= 2;
            tell(line, line.stopped ? "bad" : "ok");
        } else {
            // "slow", or a word a newer EmberDeck uses: a pause, then what is true by then.
            long seconds = "slow".equals(code) ? Math.max(1, Math.min(300, e.answer.pause())) : 60;
            line.off = false;
            line.pauseUntil = now + seconds * 1000;
            line.at = line.pauseUntil;
            tell(line, "ok");
        }
    }

    private void failed(Line line, long now) {
        line.failures++;
        line.at = line.failures <= RETRY_MS.length ? now + RETRY_MS[line.failures - 1] : NEVER;
        tell(line, "away");
    }

    private void tell(Line line, String word) {
        if (line.number == null) {
            world.state(word);
        }
    }

    private static final class Exchange {
        final Message message;
        /** Null: no way worked. */
        final NotifyCrypto.Answer answer;

        Exchange(Message message, NotifyCrypto.Answer answer) {
            this.message = message;
            this.answer = answer;
        }
    }

    /** One message over the ways in order until an answer opens; null when there is nothing to say (any more). */
    private Exchange exchange(Line line) {
        List<String> ways = new ArrayList<>(world.ways(line.ways));
        if (line.good != null && ways.remove(line.good)) {
            ways.add(0, line.good);
        }
        Message message = null;
        for (String base : ways) {
            // Read before every request: nothing goes out any more once the person switched it off or changed it.
            if (!sync() || (line != sharing && line != farewell)) {
                return null;
            }
            message = message(line);
            if (message == null) {
                return null;
            }
            if (line.epoch == null || line.next > NotifyCrypto.MAX_SEQ) {
                line.epoch = NotifyCrypto.newEpoch(random);
                line.next = 1;
            }
            NotifyCrypto.Request request = NotifyCrypto.seal(line.key, line.device, line.epoch, line.next++, message.text(), random);
            startedAt = world.elapsed();
            line.triedAt = startedAt;
            if (!message.content()) {
                line.askedAt = startedAt;
            }
            Reply reply = world.send(base, request.body());
            NotifyCrypto.Answer answer = reply.status() == 200 ? NotifyCrypto.open(line.key, request, reply.body()) : null;
            if (answer != null) {
                line.good = base;
                return new Exchange(message, answer);
            }
            if (message.content() && reply.stood()) {
                // The PC may have taken it, or may still: from now on, the next way included, only whole lists.
                line.unsureUntil = world.elapsed() + UNSURE_MS;
            }
        }
        if (message == null) {
            line.triedAt = world.elapsed();
        }
        return new Exchange(message, null);
    }

    /** What is to be said now, or null. */
    private Message message(Line line) {
        if (line.number != null) {
            return new Message(NotifyMessage.FAREWELL, false, true, List.of());
        }
        if (!line.known) {
            return hello();
        }
        if (line.off) {
            return line.ask ? hello() : null;
        }
        List<Notice> list = newest(world.notices(line.on));
        if (line.whole || line.unsure(world.elapsed())) {
            return new Message(NotifyMessage.whole(list, world.wall()), true, true, list);
        }
        List<Notice> changed = new ArrayList<>();
        Set<String> there = new HashSet<>();
        for (Notice n : list) {
            there.add(n.id());
            if (!n.showsLike(line.confirmed.get(n.id()))) {
                changed.add(n);
            }
        }
        List<String> gone = new ArrayList<>();
        for (String id : line.confirmed.keySet()) {
            if (!there.contains(id)) {
                gone.add(id);
            }
        }
        if (changed.isEmpty() && gone.isEmpty()) {
            return line.ask ? hello() : null;
        }
        if (gone.size() > NotifyMessage.GONE) {
            return new Message(NotifyMessage.whole(list, world.wall()), true, true, list);
        }
        return new Message(NotifyMessage.change(changed, gone, world.wall()), true, false, list);
    }

    private static Message hello() {
        return new Message(NotifyMessage.HELLO, false, false, List.of());
    }

    private List<Notice> newest(List<Notice> all) {
        List<Notice> list = new ArrayList<>(NotifyMessage.NOTICES);
        long oldest = world.wall() - NotifyMessage.AGE_SECONDS * 1000L;
        for (Notice n : all) {
            if (n.postedAt() >= oldest && list.size() < NotifyMessage.NOTICES) {
                list.add(n);
            }
        }
        return list;
    }
}
