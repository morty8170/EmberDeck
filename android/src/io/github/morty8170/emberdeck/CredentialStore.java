package io.github.morty8170.emberdeck;

import android.content.Context;
import android.content.SharedPreferences;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/**
 * What the app keeps on the phone (app-private SharedPreferences, never backed up or transferred): the PC's profile and
 * the device's pairing key for that PC. The key is kept natively, not per page origin, so the cable way and the Wi-Fi
 * way are the same device (one pairing).
 *
 * <p>Only trusted sources set the profile: EmberDeck's launch through the .OpenFromPc entrance (adb shell only) and the
 * address the person types on the set-up screen. The key belongs to the profile's addresses, so a new Wi-Fi address
 * that the PC sends over the cable takes the key along (no second device after the PC's address changed). Which page
 * may read or replace the key decides MainActivity (profile origin, cable proof, fresh pairing launch).
 */
final class CredentialStore {
    private static final String FILE = "emberdeck";
    private static final String PORT = "profile.port";
    private static final String LAN = "profile.lan";
    private static final String DEVICE = "key.device";
    private static final String KEY = "key.key";
    private static final String PAIRING_USED = "pairing.used";

    private final SharedPreferences prefs;

    CredentialStore(Context context) {
        prefs = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    synchronized Profile loadProfile() {
        int port = prefs.getInt(PORT, 0);
        if (port < 1024 || port > 65535) {
            return null;
        }
        String lan = prefs.getString(LAN, null);
        return new Profile(port, Connection.validLan(lan) ? lan : null);
    }

    synchronized void saveProfile(Profile p) {
        SharedPreferences.Editor e = prefs.edit();
        if (p == null) {
            e.remove(PORT).remove(LAN);
        } else {
            e.putInt(PORT, p.port());
            if (p.lan() == null) {
                e.remove(LAN);
            } else {
                e.putString(LAN, p.lan());
            }
        }
        e.apply();
    }

    synchronized boolean hasKey() {
        return prefs.getString(DEVICE, null) != null && prefs.getString(KEY, null) != null;
    }

    /** {device, key}, or null when this phone is not paired. */
    synchronized String[] loadKey() {
        String device = prefs.getString(DEVICE, null);
        String key = prefs.getString(KEY, null);
        return device == null || key == null ? null : new String[] {device, key};
    }

    synchronized boolean saveKey(String device, String key) {
        return prefs.edit().putString(DEVICE, device).putString(KEY, key).commit();
    }

    synchronized void clearKey() {
        prefs.edit().remove(DEVICE).remove(KEY).apply();
    }

    /**
     * True the first time this pairing address (with its one-time #pair code) comes in, false for any repeat: a launch
     * replayed by Android (Recents, a restored task) or sent again never starts a pairing a second time. Only a SHA-256
     * of the address is kept.
     */
    synchronized boolean firstUseOfPairing(String url) {
        String hash;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(url.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(64);
            for (byte b : digest) {
                hex.append(String.format("%02x", b & 0xff));
            }
            hash = hex.toString();
        } catch (NoSuchAlgorithmException e) {
            return false;
        }
        if (hash.equals(prefs.getString(PAIRING_USED, null))) {
            return false;
        }
        return prefs.edit().putString(PAIRING_USED, hash).commit();
    }
}
