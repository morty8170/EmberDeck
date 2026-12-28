package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** What every signed or encrypted message to the PC is made of: HMAC over parts, SHA-256, base64url in its one spelling. */
final class Macs {
    private Macs() {
    }

    /** HMAC-SHA256 over the UTF-8 of the parts joined with one line feed (the PC: RemoteCrypto.Hmac). */
    static byte[] hmac(byte[] key, String... parts) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(String.join("\n", parts).getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            // Every Android and every JDK has HmacSHA256; without it nothing may be sent at all.
            throw new IllegalStateException("HmacSHA256");
        }
    }

    static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256");
        }
    }

    static String text(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /**
     * The bytes of a base64url text without padding, only in its one exact spelling and only {@code length} bytes (-1:
     * any); anything else is null.
     */
    static byte[] bytes(String text, int length) {
        if (text == null) {
            return null;
        }
        try {
            byte[] bytes = Base64.getUrlDecoder().decode(text);
            return (length < 0 || bytes.length == length) && text(bytes).equals(text) ? bytes : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** {@code count} fresh random bytes as text. */
    static String random(SecureRandom random, int count) {
        byte[] bytes = new byte[count];
        random.nextBytes(bytes);
        return text(bytes);
    }

    /** Compared in constant time; false when one is missing. */
    static boolean same(String expected, String actual) {
        return expected != null && actual != null
                && MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), actual.getBytes(StandardCharsets.UTF_8));
    }
}
