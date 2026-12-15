package io.github.morty8170.emberdeck;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * What the app keeps on the phone (app-private SharedPreferences, never backed up or transferred): the PC's profile and
 * the device's pairing key for that PC. The key is kept natively, not per page origin, so the cable way and the Wi-Fi
 * way are the same device (one pairing).
 *
 * <p>The key is bound to the addresses of the PC it was paired with (cable port and Wi-Fi address at the time it was
 * saved) and handed only to pages of those addresses. Another app on the phone can open this app with other
 * addresses (the activity is exported for adb); such addresses become the profile, but never get the key.
 */
final class CredentialStore {
    private static final String FILE = "emberdeck";
    private static final String PORT = "profile.port";
    private static final String LAN = "profile.lan";
    private static final String DEVICE = "key.device";
    private static final String KEY = "key.key";
    private static final String KEY_PORT = "key.port";
    private static final String KEY_LAN = "key.lan";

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

    /** The key ({device, key}) for a page of {@code origin} ("http://host:port"), or null when it is not bound to it. */
    synchronized String[] loadKey(String origin) {
        String device = prefs.getString(DEVICE, null);
        String key = prefs.getString(KEY, null);
        if (device == null || key == null || !boundTo(origin)) {
            return null;
        }
        return new String[] {device, key};
    }

    /**
     * Saves the key of a pairing. A new device or key is bound to the profile's addresses; saving the same key again
     * keeps its binding (so addresses that only came through a launch never gain access to an existing key).
     */
    synchronized boolean saveKey(String device, String key, Profile profile) {
        if (profile == null) {
            return false;
        }
        SharedPreferences.Editor e = prefs.edit();
        boolean same = device.equals(prefs.getString(DEVICE, null)) && key.equals(prefs.getString(KEY, null));
        if (!same) {
            e.putString(DEVICE, device).putString(KEY, key).putInt(KEY_PORT, profile.port());
            if (profile.lan() == null) {
                e.remove(KEY_LAN);
            } else {
                e.putString(KEY_LAN, profile.lan());
            }
        }
        return e.commit();
    }

    synchronized void clearKey() {
        prefs.edit().remove(DEVICE).remove(KEY).remove(KEY_PORT).remove(KEY_LAN).apply();
    }

    private boolean boundTo(String origin) {
        if (origin == null) {
            return false;
        }
        int port = prefs.getInt(KEY_PORT, 0);
        if (origin.equals("http://localhost:" + port) || origin.equals("http://127.0.0.1:" + port)) {
            return true;
        }
        String lan = prefs.getString(KEY_LAN, null);
        return lan != null && origin.equals(lan.substring(0, lan.length() - 1));
    }
}
