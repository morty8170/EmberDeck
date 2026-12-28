package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.List;

/**
 * Finds the PC and keeps one session with it while files are sent: the cable first (only after it proved to be the PC,
 * and again after every request that failed), then the Wi-Fi address, then the one for on the road. Gives up after two
 * minutes without a session. Never forgets the pairing, whatever anybody answers.
 */
final class PcLink {
    /** The phone around it: which ways there are now, and time. */
    interface Phone {
        List<String> ways();

        long now();

        /** Waits; {@link #wake} ends it early. */
        void pause(long ms) throws InterruptedException;

        default void wake() {
        }
    }

    private static final long GIVE_UP_MS = 120_000;
    private static final long PAUSE_MS = 5000;

    private final Phone phone;
    private final String[] pairing;
    private final String hello;
    private final PcHttp.Call call = new PcHttp.Call();
    private final SecureRandom random = new SecureRandom();
    /** The address of the cable: only it needs the cable proof (null: there is none). */
    String cable;
    private PcSession session;
    private String way;
    private boolean doubted;
    private String why = "away";
    private volatile boolean stopped;

    /** {@code pairing}: {device, key}. */
    PcLink(Phone phone, String[] pairing, String hello) {
        this.phone = phone;
        this.pairing = pairing;
        this.hello = hello;
    }

    /** Why there was no session: "away", "not-paired" or "refused" (this phone may not send files). */
    String why() {
        return why;
    }

    /** There was a session and it is gone: the next one may take a while. */
    boolean lost() {
        return session != null && !session.isOpen();
    }

    /** The open session, or a new one; null when there is none (see why) or the person cancelled. */
    PcSession session() throws InterruptedException {
        PcSession open = usable();
        if (open != null) {
            return open;
        }
        why = "away";
        long until = phone.now() + GIVE_UP_MS;
        while (!stopped) {
            boolean unknown = false;
            for (String base : phone.ways()) {
                PcSession.SignIn result = over(base, until);
                if (result == PcSession.SignIn.OK) {
                    if (session.mayUpload()) {
                        return session;
                    }
                    close();
                    why = "refused";
                    return null;
                }
                unknown |= result == PcSession.SignIn.NOT_PAIRED;
            }
            if (unknown) {
                why = "not-paired";
                return null;
            }
            if (phone.now() >= until) {
                return null;
            }
            phone.pause(PAUSE_MS);
        }
        return null;
    }

    private PcSession.SignIn over(String base, long until) throws InterruptedException {
        boolean again = false;
        while (!stopped) {
            if (base.equals(cable) && !proves(base)) {
                return PcSession.SignIn.LOST;
            }
            PcSession next = new PcSession(call, base);
            PcSession.SignIn result = next.signIn(pairing[0], pairing[1], hello);
            if (result == PcSession.SignIn.OK) {
                session = next;
                way = base;
                doubted = false;
                return result;
            }
            next.close();
            if (result == PcSession.SignIn.BUSY && phone.now() < until) {
                phone.pause(PAUSE_MS);
            } else if (result == PcSession.SignIn.AGAIN && !again) {
                again = true;
            } else {
                return result;
            }
        }
        return PcSession.SignIn.LOST;
    }

    /** The session if it may be used: open, and on the cable proven again after a request that failed. */
    private PcSession usable() {
        if (session == null) {
            return null;
        }
        if (session.isOpen() && doubted && way.equals(cable) && !proves(way)) {
            session.close();
        }
        doubted = false;
        if (session.isOpen()) {
            return session;
        }
        session = null;
        return null;
    }

    /** A request got no answer although the session looks open: on the cable something else may have the port now. */
    void doubt() {
        doubted = true;
    }

    private boolean proves(String base) {
        String nonce = CableProof.newNonce(random);
        byte[] body = CableProof.requestBody(pairing[0], nonce).getBytes(StandardCharsets.UTF_8);
        PcHttp.Answer answer = PcHttp.post(call, base, CableProof.PATH, new String[] {"Content-Type", "application/json"}, body, body.length, 2000, 2000, 1024);
        return CableProof.verify(pairing[1], nonce, answer.status(), answer.body());
    }

    /** From another thread: cuts what is under way, ends every wait. Nothing is begun any more until {@link #allow}. */
    void stop() {
        stopped = true;
        call.cut();
        PcSession s = session;
        if (s != null) {
            s.stopWaiting();
        }
        phone.wake();
    }

    void allow() {
        stopped = false;
        call.allow();
    }

    /** Leaves the PC. */
    void close() {
        if (session != null) {
            session.bye();
            session = null;
        }
    }
}
