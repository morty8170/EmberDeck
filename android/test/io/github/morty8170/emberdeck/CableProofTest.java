package io.github.morty8170.emberdeck;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Objects;

/**
 * The cable proof (CableProof.java, contract with the host's /api/app/proof): before the app hands a stored key to a
 * page on http://localhost:port, EmberDeck on the PC must prove it knows that key. The vector is shared with the host's
 * tests: key = bytes 0..31, nonce = bytes 32..63 (both base64url without padding),
 * mac = base64url(HMAC-SHA256(key bytes, "emberdeck-cable-proof\n" + nonce)), computed independently with .NET.
 */
final class CableProofTest {
    /** The vector's key and nonce are byte runs, written as such (no key-like text in the repository). */
    private static final String KEY = run(0);
    private static final String NONCE = run(32);
    private static final String MAC = "_yysjUvi468ybelPB2VHvEkyEzSozw2k5b04xba6lXw";

    /** 32 bytes first, first+1, … as base64url without padding. */
    private static String run(int first) {
        byte[] bytes = new byte[32];
        for (int i = 0; i < bytes.length; i++) {
            bytes[i] = (byte) (first + i);
        }
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    void testMatchesTheSharedVector() throws Exception {
        equal(MAC, CableProof.expectedMac(KEY, NONCE));
    }

    void testVerifyAcceptsOnlyTheRightMacFromA200() {
        check(CableProof.verify(KEY, NONCE, 200, "{\"mac\":\"" + MAC + "\"}"), "right mac");
        check(CableProof.verify(KEY, NONCE, 200, "{ \"mac\" : \"" + MAC + "\" }"), "right mac with spaces");
        String wrong = MAC.substring(0, 42) + (MAC.endsWith("w") ? "x" : "w");
        check(!CableProof.verify(KEY, NONCE, 200, "{\"mac\":\"" + wrong + "\"}"), "wrong mac");
        check(!CableProof.verify(KEY, NONCE, 404, "{\"mac\":\"" + MAC + "\"}"), "not 200");
        check(!CableProof.verify(KEY, NONCE, 200, "{\"mac\":\"" + MAC.substring(1) + "\"}"), "too short");
        check(!CableProof.verify(KEY, NONCE, 200, "<html>EmberDeck</html>"), "no JSON");
        check(!CableProof.verify(KEY, NONCE, 200, null), "no body");
        check(!CableProof.verify(KEY, run(33), 200, "{\"mac\":\"" + MAC + "\"}"), "other nonce");
        check(!CableProof.verify("not a key", NONCE, 200, "{\"mac\":\"" + MAC + "\"}"), "unusable key");
    }

    void testNonceIs32FreshRandomBytes() {
        SecureRandom random = new SecureRandom();
        String a = CableProof.newNonce(random);
        String b = CableProof.newNonce(random);
        check(a.matches("[A-Za-z0-9_-]{43}"), "base64url, 43 characters");
        equal(32, Base64.getUrlDecoder().decode(a).length);
        check(!a.equals(b), "a new nonce each time");
    }

    void testRequestBodyIsEscapedJson() {
        equal("{\"device\":\"a\\\"b\\\\c\",\"nonce\":\"" + NONCE + "\"}", CableProof.requestBody("a\"b\\c", NONCE));
        equal("/api/app/proof", CableProof.PATH);
    }

    private static void check(boolean condition, String what) {
        if (!condition) {
            throw new AssertionError(what);
        }
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("expected <" + expected + "> but was <" + actual + ">");
        }
    }
}
