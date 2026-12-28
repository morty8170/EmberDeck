package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Encryption of the notifications for the PC (POST /api/app/notify, version 1): AES-256-GCM with keys that follow from the
 * device key. The Wi-Fi way is plain HTTP, so nothing readable may leave the phone. Only an answer that opens is an
 * answer: it is sealed for exactly the request it belongs to. Every request gets fresh random bytes as its nonce; nobody
 * who sends can choose one (sealWith is for the tests). Nothing of a key, nonce or text ever goes into a log line or an
 * exception. Pure Java, tested byte by byte against the vectors shared with the PC (NotifyCryptoTest).
 */
final class NotifyCrypto {
    static final String PATH = "/api/app/notify";
    /** The largest number both sides can write exactly (2^53 - 1). */
    static final long MAX_SEQ = 9007199254740991L;
    private static final int NONCE = 12;
    private static final int TAG_BITS = 128;

    private NotifyCrypto() {
    }

    /** A sealed request and what its answer is bound to. Says nothing about itself in a log line. */
    record Request(String body, String device, String epoch, long seq, String nonce) {
        @Override
        public String toString() {
            return "request";
        }
    }

    /** An answer that opened: ok, again, slow (with its pause in seconds), off, bad or a word this version does not know. */
    record Answer(String code, String epoch, long next, long pause) {
    }

    /** The only key the listener gets (Kn): it can seal notifications, but never sign in or send a command. */
    static String shareKey(String deviceKey) {
        byte[] key = Macs.bytes(deviceKey, 32);
        if (key == null) {
            throw new IllegalArgumentException("device key");
        }
        return Macs.text(Macs.hmac(key, "emberdeck-notify-v1"));
    }

    /** A notification's name for the PC: says nothing (Android's own key holds the package name). */
    static String id(String shareKey, String androidKey) {
        return Macs.text(Arrays.copyOf(Macs.hmac(Macs.hmac(raw(shareKey), "id"), androidKey), 16));
    }

    /** An epoch the phone makes up while it does not know the PC's. */
    static String newEpoch(SecureRandom random) {
        return Macs.random(random, 16);
    }

    static Request seal(String shareKey, String device, String epoch, long seq, String plain, SecureRandom random) {
        byte[] nonce = new byte[NONCE];
        random.nextBytes(nonce);
        return sealWith(shareKey, device, epoch, seq, plain, nonce);
    }

    /** Only for seal and the tests with the shared vectors: a nonce that comes twice under one key breaks the encryption. */
    static Request sealWith(String shareKey, String device, String epoch, long seq, String plain, byte[] nonce) {
        if (seq < 1 || seq > MAX_SEQ || nonce.length != NONCE) {
            throw new IllegalArgumentException("number or nonce");
        }
        byte[] key = Macs.hmac(raw(shareKey), "request", epoch);
        String aad = "emberdeck-notify-request-v1\n" + device + "\n" + epoch + "\n" + seq;
        byte[] data;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG_BITS, nonce));
            cipher.updateAAD(aad.getBytes(StandardCharsets.UTF_8));
            data = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("AES-GCM");
        }
        String nonceText = Macs.text(nonce);
        StringBuilder body = new StringBuilder(data.length * 4 / 3 + 200);
        body.append("{\"v\":1,\"device\":");
        Json.quote(body, device);
        body.append(",\"epoch\":\"").append(epoch).append("\",\"seq\":").append(seq).append(",\"nonce\":\"").append(nonceText)
                .append("\",\"data\":\"").append(Macs.text(data)).append("\"}");
        return new Request(body.toString(), device, epoch, seq, nonceText);
    }

    /** The PC's answer to exactly this request, or null: no answer at all, whatever it says and whoever sent it. */
    static Answer open(String shareKey, Request request, String body) {
        Map<String, Object> outer = Json.object(body);
        if (outer == null || !Long.valueOf(1).equals(outer.get("v")) || !(outer.get("nonce") instanceof String nonceText) || !(outer.get("data") instanceof String dataText)) {
            return null;
        }
        byte[] nonce = Macs.bytes(nonceText, NONCE);
        byte[] data = Macs.bytes(dataText, -1);
        if (nonce == null || data == null || data.length < TAG_BITS / 8) {
            return null;
        }
        byte[] key = Macs.hmac(raw(shareKey), "answer", request.epoch());
        String aad = "emberdeck-notify-answer-v1\n" + request.device() + "\n" + request.epoch() + "\n" + request.seq() + "\n" + request.nonce();
        String plain;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG_BITS, nonce));
            cipher.updateAAD(aad.getBytes(StandardCharsets.UTF_8));
            plain = new String(cipher.doFinal(data), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException e) {
            return null;
        }
        Map<String, Object> inner = Json.object(plain);
        if (inner == null || !(inner.get("code") instanceof String code) || !(inner.get("epoch") instanceof String epoch) || Macs.bytes(epoch, 16) == null
                || !(inner.get("next") instanceof Long next) || next < 1) {
            return null;
        }
        return new Answer(code, epoch, next, inner.get("wait") instanceof Long pause ? pause : 0);
    }

    private static byte[] raw(String shareKey) {
        byte[] key = Macs.bytes(shareKey, 32);
        if (key == null) {
            throw new IllegalArgumentException("share key");
        }
        return key;
    }
}
