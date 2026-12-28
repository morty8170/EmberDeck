package io.github.morty8170.emberdeck;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Encryption of the notifications for the PC, byte by byte against the vectors shared with the host (notify-vectors.json). */
final class NotifyCryptoTest {
    private final Map<String, Object> vectors;
    private final Map<String, Object> steps;
    private final String device;
    private final String key;

    NotifyCryptoTest() throws Exception {
        vectors = Expect.fixture("notify-vectors.json");
        steps = Expect.map(vectors.get("steps"));
        device = Expect.text(vectors, "device");
        key = NotifyCrypto.shareKey(Expect.text(steps, "K"));
    }

    private Map<String, Object> request(String name) {
        for (Object o : Expect.list(vectors.get("requests"))) {
            if (name.equals(Expect.map(o).get("name"))) {
                return Expect.map(o);
            }
        }
        throw new AssertionError("no request " + name);
    }

    private NotifyCrypto.Request sealed(String name) {
        Map<String, Object> r = request(name);
        Map<String, Object> body = Expect.map(r.get("body"));
        return NotifyCrypto.sealWith(key, device, Expect.text(body, "epoch"), Expect.number(body, "seq"), Expect.text(r, "plain"),
                Base64.getUrlDecoder().decode(Expect.text(body, "nonce")));
    }

    void testDerivesTheSharedKeysAndNames() {
        Expect.equal(Expect.text(steps, "Kn"), key, "Kn");
        for (Object o : Expect.list(vectors.get("ids"))) {
            Expect.equal(Expect.text(Expect.map(o), "id"), NotifyCrypto.id(key, Expect.text(Expect.map(o), "android")), "id");
        }
    }

    void testSealsEveryRequestByteByByte() {
        for (Object o : Expect.list(vectors.get("requests"))) {
            String name = Expect.text(Expect.map(o), "name");
            Map<String, Object> want = Expect.map(Expect.map(o).get("body"));
            NotifyCrypto.Request made = sealed(name);
            Expect.that(made != null, name);
            Map<String, Object> got = Json.object(made.body());
            Expect.equal(want, got, name);
        }
    }

    void testOpensEveryAnswerAndBelievesNoOther() {
        for (Object o : Expect.list(vectors.get("answers"))) {
            Map<String, Object> a = Expect.map(o);
            NotifyCrypto.Answer answer = NotifyCrypto.open(key, sealed(Expect.text(a, "to")), wire(Expect.map(a.get("body"))));
            Expect.that(answer != null, Expect.text(a, "name") + " opens");
            Expect.equal(Expect.text(a, "name"), answer.code(), "code");
            Expect.equal(Expect.text(steps, "epoch"), answer.epoch(), "epoch");
            Expect.equal("slow".equals(answer.code()) ? 10L : 0L, answer.pause(), "wait");
        }
        for (Object o : Expect.list(vectors.get("refusedAnswers"))) {
            Map<String, Object> a = Expect.map(o);
            Expect.that(NotifyCrypto.open(key, sealed(Expect.text(a, "to")), wire(Expect.map(a.get("body")))) == null, Expect.text(a, "what"));
        }
        for (String junk : new String[] {null, "", "{}", "<html>", "{\"v\":1,\"nonce\":\"\",\"data\":\"\"}", "{\"v\":2}"}) {
            Expect.that(NotifyCrypto.open(key, sealed("full"), junk) == null, "junk: " + junk);
        }
    }

    void testEveryRequestHasItsOwnNonceAndNamesNeverTheKey() {
        SecureRandom random = new SecureRandom();
        Set<String> nonces = new HashSet<>();
        String epoch = NotifyCrypto.newEpoch(random);
        Expect.that(epoch.matches("[A-Za-z0-9_-]{22}"), "16 bytes");
        for (int i = 0; i < 200; i++) {
            NotifyCrypto.Request r = NotifyCrypto.seal(key, device, epoch, 7, "{}", random);
            Expect.that(nonces.add(r.nonce()), "a nonce came twice for the same number and text");
        }
        NotifyCrypto.Request r = NotifyCrypto.seal(key, device, epoch, 7, "{\"list\":[]}", random);
        Expect.that(!r.toString().contains(key) && !r.toString().contains(r.nonce()) && !r.toString().contains(r.body()), "nothing of a request in a log line");
    }

    void testRefusesNumbersOutsideTheContract() {
        for (long seq : new long[] {0, -1, 9007199254740992L}) {
            boolean refused = false;
            try {
                NotifyCrypto.seal(key, device, "QEFCQ0RFRkdISUpLTE1OTw", seq, "{}", new SecureRandom());
            } catch (IllegalArgumentException e) {
                refused = true;
            }
            Expect.that(refused, "seq " + seq);
        }
    }

    private static String wire(Map<String, Object> body) {
        return "{\"v\":1,\"nonce\":\"" + body.get("nonce") + "\",\"data\":\"" + body.get("data") + "\"}";
    }
}
