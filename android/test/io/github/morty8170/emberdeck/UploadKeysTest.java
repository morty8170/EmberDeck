package io.github.morty8170.emberdeck;

import java.security.MessageDigest;
import java.util.Map;

/** Keys, MACs and names of an upload against the vectors shared with the PC and the page (upload-vectors.json). */
final class UploadKeysTest {
    private final Map<String, Object> vectors;
    private final byte[] sessionKey;

    UploadKeysTest() throws Exception {
        vectors = Expect.fixture("upload-vectors.json");
        Map<String, Object> s = Expect.map(vectors.get("session"));
        sessionKey = UploadKeys.session(Expect.text(s, "deviceKey"), Expect.text(s, "nonceS"), Expect.text(s, "nonceC"));
    }

    /** Byte p of a test file: (p + p / 251 + seed) mod 256. */
    static byte[] content(long offset, int length, long seed) {
        byte[] bytes = new byte[length];
        for (int i = 0; i < length; i++) {
            long p = offset + i;
            bytes[i] = (byte) (p + p / 251 + seed);
        }
        return bytes;
    }

    void testSizesAreTheSharedOnes() {
        Expect.equal(Expect.number(vectors, "pieceSize"), (long) UploadKeys.PIECE, "piece");
        Expect.equal(Expect.number(vectors, "maxFileSize"), UploadKeys.LARGEST, "largest file");
    }

    void testSignIn() {
        Map<String, Object> s = Expect.map(vectors.get("session"));
        Expect.equal(Expect.text(s, "authMac"), UploadKeys.auth(Expect.text(s, "deviceKey"), Expect.text(s, "nonceS"), Expect.text(s, "nonceC")), "auth");
        Expect.equal(Expect.text(s, "readyMac"), UploadKeys.ready(Expect.text(s, "deviceKey"), Expect.text(s, "nonceS"), Expect.text(s, "nonceC")), "ready");
        Expect.equal(Expect.text(s, "sessionKey"), Macs.text(sessionKey), "session key");
    }

    void testCommand() {
        Map<String, Object> c = Expect.map(vectors.get("command"));
        Expect.equal(Expect.text(c, "mac"), UploadKeys.command(sessionKey, Expect.number(c, "seq"), Expect.text(c, "method"), Expect.text(c, "a")), "mac");
    }

    void testUploadKeysPiecesAndFiles() {
        for (Object o : Expect.list(vectors.get("uploads"))) {
            Expect.equal(Expect.text(Expect.map(o), "uploadKey"), Macs.text(UploadKeys.upload(sessionKey, Expect.text(Expect.map(o), "upload"))), "upload key");
        }
        for (Object o : Expect.list(vectors.get("pieces"))) {
            Map<String, Object> p = Expect.map(o);
            byte[] bytes = content(Expect.number(p, "offset"), (int) Expect.number(p, "length"), Expect.number(p, "seed"));
            String sum = UploadKeys.sum(bytes, bytes.length);
            Expect.equal(Expect.text(p, "sum"), sum, Expect.text(p, "case"));
            Expect.equal(Expect.text(p, "mac"), UploadKeys.piece(UploadKeys.upload(sessionKey, Expect.text(p, "upload")), Expect.number(p, "offset"), Expect.number(p, "try"), sum), Expect.text(p, "case"));
        }
        for (Object o : Expect.list(vectors.get("files"))) {
            Map<String, Object> f = Expect.map(o);
            MessageDigest sum = Macs.sha256();
            sum.update(content(0, (int) Expect.number(f, "size"), Expect.number(f, "seed")));
            String sha = Macs.text(sum.digest());
            Expect.equal(Expect.text(f, "sha256"), sha, Expect.text(f, "case"));
            Expect.equal(Expect.text(f, "proof"), UploadKeys.saved(UploadKeys.upload(sessionKey, Expect.text(f, "upload")), sha, Expect.text(f, "name")), Expect.text(f, "case"));
        }
    }

    void testWhatThePcRefusesIsNeverWhatTheAppMakes() {
        for (Object o : Expect.list(vectors.get("refused"))) {
            Map<String, Object> p = Expect.map(o);
            byte[] bytes = content(Expect.number(p, "offset"), (int) Expect.number(p, "length"), Expect.number(p, "seed"));
            String mac = UploadKeys.piece(UploadKeys.upload(sessionKey, Expect.text(p, "upload")), Expect.number(p, "offset"), Expect.number(p, "try"), UploadKeys.sum(bytes, bytes.length));
            Expect.that(!mac.equals(p.get("mac")), Expect.text(p, "case"));
        }
    }

    void testNames() {
        for (Object o : Expect.list(vectors.get("names"))) {
            Map<String, Object> n = Expect.map(o);
            Expect.equal(name(Expect.map(n.get("sent"))), UploadKeys.name(name(Expect.map(n.get("name")))), Expect.text(n, "case"));
        }
        Expect.equal("Datei", UploadKeys.name(null), "no name known");
    }

    private static String name(Map<String, Object> n) {
        return units(Expect.text(n, "head")) + Expect.times("a", (int) Expect.number(n, "a")) + units(Expect.text(n, "tail"));
    }

    private static String units(String hex) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < hex.length(); i += 4) {
            out.append((char) Integer.parseInt(hex.substring(i, i + 4), 16));
        }
        return out.toString();
    }
}
