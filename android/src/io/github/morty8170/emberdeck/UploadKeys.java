package io.github.morty8170.emberdeck;

import java.security.MessageDigest;

/**
 * Keys, MACs and names of protocol v1 and of files sent to the PC, exactly as the PC and the page make them
 * (upload-vectors.json). Every value has a name of its own, so none can be taken for another. Pure Java.
 */
final class UploadKeys {
    /** Bytes of one piece; only the last one of a file may be shorter. */
    static final int PIECE = 262_144;
    /** The largest file the PC takes (4 GB). */
    static final long LARGEST = 4_294_967_296L;
    /** The longest name sent, in UTF-16 units; the end of it counts, so the ending stays. */
    private static final int NAME = 1024;

    private UploadKeys() {
    }

    /** The session key (Ks) that follows from the device key and both random values of a sign-in. */
    static byte[] session(String deviceKey, String nonceS, String nonceC) {
        return Macs.hmac(device(deviceKey), "sess", nonceS, nonceC);
    }

    /** The phone's proof at the sign-in. */
    static String auth(String deviceKey, String nonceS, String nonceC) {
        return Macs.text(Macs.hmac(device(deviceKey), "auth", nonceS, nonceC));
    }

    /** What only the paired PC can answer to it. */
    static String ready(String deviceKey, String nonceS, String nonceC) {
        return Macs.text(Macs.hmac(device(deviceKey), "ready", nonceS, nonceC));
    }

    /** The MAC of a command; {@code args} is the JSON text of its arguments as it is sent. */
    static String command(byte[] sessionKey, long seq, String method, String args) {
        return Macs.text(Macs.hmac(sessionKey, Long.toString(seq), method, args));
    }

    /** The key of one upload in one session. */
    static byte[] upload(byte[] sessionKey, String upload) {
        return Macs.hmac(sessionKey, "upload", upload);
    }

    /** SHA-256 of the first {@code length} bytes. */
    static String sum(byte[] bytes, int length) {
        MessageDigest digest = Macs.sha256();
        digest.update(bytes, 0, length);
        return Macs.text(digest.digest());
    }

    /** The MAC of one piece: its place, the number of this request and the sum of its bytes. */
    static String piece(byte[] uploadKey, long offset, long number, String sum) {
        return Macs.text(Macs.hmac(uploadKey, "piece", Long.toString(offset), Long.toString(number), sum));
    }

    /** What proves that the PC really has the finished file; {@code sha256} of the whole file, {@code name} as it was kept. */
    static String saved(byte[] uploadKey, String sha256, String name) {
        return Macs.text(Macs.hmac(uploadKey, "saved", sha256, name));
    }

    /** A file's name as it is sent: the last 1024 units, whole characters only, never empty. The PC cleans it. */
    static String name(String name) {
        if (name == null || name.isEmpty()) {
            return "Datei";
        }
        String text = name;
        if (text.length() > NAME) {
            int from = text.length() - NAME;
            if (Character.isLowSurrogate(text.charAt(from)) && Character.isHighSurrogate(text.charAt(from - 1))) {
                from++;
            }
            text = text.substring(from);
        }
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isHighSurrogate(c) && i + 1 < text.length() && Character.isLowSurrogate(text.charAt(i + 1))) {
                out.append(c).append(text.charAt(++i));
            } else {
                out.append(Character.isSurrogate(c) ? '\uFFFD' : c);
            }
        }
        return out.toString();
    }

    private static byte[] device(String deviceKey) {
        byte[] key = Macs.bytes(deviceKey, 32);
        if (key == null) {
            throw new IllegalArgumentException("device key");
        }
        return key;
    }
}
