package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * EmberDeck on the PC as the contract of /api/app/notify describes it, for the app's tests: opens a request with keys
 * worked out here (not with the app's code), checks epoch and number, answers sealed, keeps the notices. Used directly by
 * NotifyCourierTest and behind HTTP by FakePc. Test data only.
 */
final class ModelPc {
    /** What the PC answers over HTTP; body null: an empty one. */
    record Answer(int status, String body) {
    }

    private static final class Device {
        final byte[] share;
        boolean right = true;
        String epoch;
        long last;
        final Map<String, Map<String, Object>> notices = new LinkedHashMap<>();

        Device(byte[] key) {
            share = Macs.hmac(key, "emberdeck-notify-v1");
        }
    }

    private final Map<String, Device> devices = new LinkedHashMap<>();
    private final SecureRandom random = new SecureRandom();
    /** Every message that was taken or refused after it opened, in clear, with its answer: "ok {…}". */
    final List<String> log = new ArrayList<>();
    /** The next answers say this instead of taking the message ("slow", "bad"); empty: as the rules say. */
    final List<String> forced = new ArrayList<>();
    int requests;
    long highest;

    synchronized void pair(String device, String deviceKey) {
        devices.put(device, new Device(Macs.bytes(deviceKey, 32)));
    }

    synchronized void remove(String device) {
        devices.remove(device);
    }

    synchronized void right(String device, boolean on) {
        Device d = devices.get(device);
        d.right = on;
        if (!on) {
            d.notices.clear();
            d.epoch = null;
        }
    }

    /** EmberDeck was closed and opened: it knows its devices, but no epoch and no notice. */
    synchronized void restart() {
        for (Device d : devices.values()) {
            d.notices.clear();
            d.epoch = null;
        }
    }

    /** id -> "app|title|text" as the card would show it. */
    synchronized Map<String, String> shown(String device) {
        Map<String, String> out = new LinkedHashMap<>();
        Device d = devices.get(device);
        if (d != null) {
            d.notices.forEach((id, n) -> out.put(id, n.get("app") + "|" + n.get("title") + "|" + n.get("text")));
        }
        return out;
    }

    synchronized Answer take(String body) {
        requests++;
        Map<String, Object> o = Json.object(body);
        if (o == null || o.size() != 6 || !Long.valueOf(1).equals(o.get("v")) || !(o.get("device") instanceof String device) || !(o.get("epoch") instanceof String epoch)
                || !(o.get("seq") instanceof Long seq) || seq < 1 || seq > 9007199254740991L || !(o.get("nonce") instanceof String nonce) || !(o.get("data") instanceof String data)) {
            return new Answer(404, null);
        }
        Device d = devices.get(device);
        String plain = d == null ? null : crypt(Cipher.DECRYPT_MODE, Macs.hmac(d.share, "request", epoch), Macs.bytes(nonce, 12),
                "emberdeck-notify-request-v1\n" + device + "\n" + epoch + "\n" + seq, Macs.bytes(data, -1), true);
        if (plain == null) {
            return new Answer(404, null);
        }
        if (d.epoch == null) {
            d.epoch = Macs.random(random, 16);
            d.last = 0;
        }
        boolean fresh = d.epoch.equals(epoch) && seq > d.last;
        if (fresh) {
            d.last = seq;
        }
        highest = Math.max(highest, seq);
        String code;
        if (!d.right) {
            code = "off";
        } else if (!fresh) {
            code = "again";
        } else if (!forced.isEmpty()) {
            code = forced.remove(0);
        } else {
            code = apply(d, plain) ? "ok" : "bad";
        }
        log.add(code + " " + plain);
        String answer = "{\"code\":\"" + code + "\",\"epoch\":\"" + d.epoch + "\",\"next\":" + (d.last + 1) + ("slow".equals(code) ? ",\"wait\":10}" : "}");
        byte[] fromPc = new byte[12];
        random.nextBytes(fromPc);
        String sealed = crypt(Cipher.ENCRYPT_MODE, Macs.hmac(d.share, "answer", epoch), fromPc,
                "emberdeck-notify-answer-v1\n" + device + "\n" + epoch + "\n" + seq + "\n" + nonce, answer.getBytes(StandardCharsets.UTF_8), false);
        return new Answer(200, "{\"v\":1,\"nonce\":\"" + Macs.text(fromPc) + "\",\"data\":\"" + sealed + "\"}");
    }

    private static boolean apply(Device d, String plain) {
        Map<String, Object> o = Json.object(plain);
        if (o == null) {
            return false;
        }
        boolean all = Boolean.TRUE.equals(o.get("all"));
        List<Object> list = o.get("list") == null ? List.of() : Expect.list(o.get("list"));
        List<Object> gone = o.get("gone") == null ? List.of() : Expect.list(o.get("gone"));
        if ((all && (o.get("list") == null || o.containsKey("gone"))) || list.size() > 32 || gone.size() > 64) {
            return false;
        }
        for (Object n : list) {
            Map<String, Object> notice = Expect.map(n);
            if (Macs.bytes((String) notice.get("id"), 16) == null || !(notice.get("app") instanceof String app) || app.isEmpty() || !(notice.get("kind") instanceof String)
                    || !(notice.get("age") instanceof Long)) {
                return false;
            }
        }
        if (all) {
            d.notices.clear();
        }
        for (Object id : gone) {
            d.notices.remove(id);
        }
        for (Object n : list) {
            Map<String, Object> notice = Expect.map(n);
            d.notices.put((String) notice.get("id"), notice);
        }
        return true;
    }

    private static String crypt(int mode, byte[] key, byte[] nonce, String aad, byte[] data, boolean clear) {
        if (nonce == null || data == null) {
            return null;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
            cipher.updateAAD(aad.getBytes(StandardCharsets.UTF_8));
            byte[] out = cipher.doFinal(data);
            return clear ? new String(out, StandardCharsets.UTF_8) : Macs.text(out);
        } catch (GeneralSecurityException e) {
            return null;
        }
    }
}
