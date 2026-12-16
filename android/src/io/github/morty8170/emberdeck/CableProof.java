package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * The cable proof: http://localhost:port is only EmberDeck while adb reverse holds that port on the phone. Without the
 * cable any app on the phone may listen there. So before a page on the cable origin gets a stored key, EmberDeck on
 * the PC proves that it knows this device's key: the app sends {"device","nonce"} (32 fresh random bytes, base64url) to
 * POST /api/app/proof and expects 200 {"mac"} = base64url(HMAC-SHA256(key bytes, "emberdeck-cable-proof\n" + nonce)).
 * The host answers it only on its loopback listener (a relay to the PC's LAN address fails). Compared in constant time.
 * Pure Java (no Android classes), tested on the PC (CableProofTest, vector shared with the host's tests).
 */
final class CableProof {
    static final String PATH = "/api/app/proof";
    private static final String LABEL = "emberdeck-cable-proof\n";
    // Both braces escaped: Android's ICU regex engine refuses a bare "}" that desktop Java accepts.
    private static final Pattern MAC = Pattern.compile("\\{\\s*\"mac\"\\s*:\\s*\"([A-Za-z0-9_-]{43})\"\\s*\\}");

    private CableProof() {
    }

    /** 32 random bytes as base64url without padding (43 characters). */
    static String newNonce(SecureRandom random) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** {"device":"…","nonce":"…"} with the device id escaped for JSON. */
    static String requestBody(String device, String nonce) {
        return "{\"device\":\"" + json(device) + "\",\"nonce\":\"" + json(nonce) + "\"}";
    }

    /** base64url(HMAC-SHA256(key, "emberdeck-cable-proof\n" + nonce)); the key is the device key in base64url. */
    static String expectedMac(String key, String nonce) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(Base64.getUrlDecoder().decode(key), "HmacSHA256"));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal((LABEL + nonce).getBytes(StandardCharsets.UTF_8)));
    }

    /** True only for status 200 with {"mac"} equal to the expected value (constant-time comparison of the bytes). */
    static boolean verify(String key, String nonce, int status, String body) {
        if (status != 200 || body == null || key == null || nonce == null) {
            return false;
        }
        Matcher m = MAC.matcher(body.trim());
        if (!m.matches()) {
            return false;
        }
        try {
            // The canonical text, not the decoded bytes: the last base64url character carries two unused bits, so other
            // spellings of the same bytes exist; only EmberDeck's exact spelling counts.
            byte[] expected = expectedMac(key, nonce).getBytes(StandardCharsets.US_ASCII);
            byte[] actual = m.group(1).getBytes(StandardCharsets.US_ASCII);
            return MessageDigest.isEqual(expected, actual);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }

    private static String json(String text) {
        StringBuilder out = new StringBuilder(text.length() + 8);
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '"' || c == '\\') {
                out.append('\\').append(c);
            } else if (c < 0x20) {
                out.append(String.format("\\u%04x", (int) c));
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }
}
