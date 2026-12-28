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
 *
 * <p>Sharing notifications (app 1.2) belongs to the key: whoever replaces or clears it here ends sharing first (Sharing),
 * so no caller can forget it.
 */
final class CredentialStore {
    private static final String FILE = "emberdeck";
    private static final String PORT = "profile.port";
    private static final String LAN = "profile.lan";
    /** The address for on the road (app 1.1, Connection.validVpn); an app before 1.1 never reads it. */
    private static final String VPN = "profile.vpn";
    private static final String DEVICE = "key.device";
    private static final String KEY = "key.key";
    /** The profile's network addresses come from a launch whose PC has not proved yet to be the paired one. */
    private static final String LAUNCH_OPEN = "profile.launch.open";
    private static final String PAIRING_USED = "pairing.used";
    /** A cable gap is marked (MainActivity, ruling R23); kept across the process restart that may follow it. */
    private static final String GAP = "cable.gap";
    /** The last process restart after a gap (SystemClock.elapsedRealtime) and the wait set then (RestartBackoff). */
    private static final String RESTART_AT = "restart.at";
    private static final String RESTART_WAIT = "restart.wait";
    /** A pairing launch that met a cable gap in a used process: its address and launch time, for the restarted process. */
    private static final String PENDING_PAIR = "pairing.pending";
    private static final String PENDING_PAIR_AT = "pairing.pending.at";

    /** A pairing launch kept across a restart: the address and when it was accepted (elapsedRealtime). */
    record PendingPair(String url, long at) {
    }

    private final SharedPreferences prefs;
    /** One for the whole process, so two activities never change the hand-over file at the same time. */
    private static Sharing sharing;

    CredentialStore(Context context) {
        prefs = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
        sharing(context.getApplicationContext());
    }

    private static synchronized Sharing sharing(Context context) {
        if (sharing == null) {
            sharing = new Sharing(new HandoverFile(context));
        }
        return sharing;
    }

    /**
     * The pairing as another process of the app sees it (":share" only reads it): {device, key} and the profile, read from
     * the file as it is now, not as this process found it when it started.
     */
    @SuppressWarnings("deprecation")
    static CredentialStore fromAnotherProcess(Context context) {
        context.getSharedPreferences(FILE, Context.MODE_MULTI_PROCESS);
        return new CredentialStore(context);
    }

    synchronized Profile loadProfile() {
        int port = prefs.getInt(PORT, 0);
        if (port < 1024 || port > 65535) {
            return null;
        }
        String lan = prefs.getString(LAN, null);
        String vpn = prefs.getString(VPN, null);
        return new Profile(port, Connection.validLan(lan) ? lan : null, Connection.validVpn(vpn) ? vpn : null);
    }

    synchronized void saveProfile(Profile p) {
        SharedPreferences.Editor e = prefs.edit();
        if (p == null) {
            e.remove(PORT).remove(LAN).remove(VPN);
        } else {
            e.putInt(PORT, p.port());
            if (p.lan() == null) {
                e.remove(LAN);
            } else {
                e.putString(LAN, p.lan());
            }
            if (p.vpn() == null) {
                e.remove(VPN);
            } else {
                e.putString(VPN, p.vpn());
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

    /** Another key than the stored one ends sharing first; false (and nothing stored) when that could not be written. */
    synchronized boolean saveKey(String device, String key) {
        if (!sharing.keyChanging(new String[] {device, key})) {
            return false;
        }
        return prefs.edit().putString(DEVICE, device).putString(KEY, key).commit();
    }

    /** The person forgets the PC: sharing ends first, if need be without a farewell, and the key goes in any case. */
    synchronized void clearKey() {
        sharing.keyChanging(null);
        prefs.edit().remove(DEVICE).remove(KEY).apply();
    }

    /* ---------------- sharing notifications (Sharing) ---------------- */

    synchronized boolean launchOpen() {
        return prefs.getBoolean(LAUNCH_OPEN, false);
    }

    /** A launch brought other addresses (true), or the person typed them (false). */
    synchronized void setLaunchOpen(boolean open) {
        prefs.edit().putBoolean(LAUNCH_OPEN, open).apply();
    }

    /** The cable proved with {@code key} that this profile's PC is the paired one, or the person typed its own addresses. */
    synchronized void addressesProven(String[] key, Profile p) {
        if (p != null && p.equals(loadProfile())) {
            setLaunchOpen(false);
            sharing.proven(key, p);
        }
    }

    /** The PC named its address for on the road to the page it signed in. */
    synchronized void roadNamed(String vpn) {
        sharing.road(loadKey(), vpn, !launchOpen());
    }

    Handover share() {
        return sharing.now();
    }

    /** The person's yes and choice on the app's own screen; false when it could not be kept (then nothing is shared). */
    synchronized boolean shareOn(ShareChoice choice) {
        return sharing.switchOn(loadKey(), loadProfile(), !launchOpen(), choice);
    }

    Sharing.Ended shareOff() {
        return sharing.switchOff();
    }

    /** See Sharing.opened: true when the app has to send the farewell itself. */
    synchronized boolean openedShare(boolean access) {
        return sharing.opened(loadKey(), access);
    }

    void farewellOver(String number) {
        sharing.farewellOver(number);
    }

    synchronized boolean gap() {
        return prefs.getBoolean(GAP, false);
    }

    synchronized void setGap(boolean on) {
        prefs.edit().putBoolean(GAP, on).apply();
    }

    synchronized long restartAt() {
        return prefs.getLong(RESTART_AT, 0);
    }

    synchronized long restartWait() {
        return prefs.getLong(RESTART_WAIT, 0);
    }

    /**
     * Right before the process ends for a restart after a gap: written to disk at once (commit, not apply), and with it
     * everything kept so far - the gap mark and a profile that a launch from the PC has just set included.
     */
    synchronized void noteRestart(long at, long wait) {
        prefs.edit().putLong(RESTART_AT, at).putLong(RESTART_WAIT, wait).putBoolean(GAP, true).commit();
    }

    /**
     * True when the pairing page of this address (with its one-time #pair code) was already loaded: a launch replayed by
     * Android (Recents, a restored task) or sent again then never starts a pairing a second time. A launch whose page
     * never loaded (its first cable check failed) stays unused, so the PC's one re-send can still pair (review RA M-3).
     * True as well when the address cannot be hashed (never a pairing then). Only a SHA-256 of the address is kept.
     */
    synchronized boolean pairingUsed(String url) {
        String hash = hash(url);
        return hash == null || hash.equals(prefs.getString(PAIRING_USED, null));
    }

    /**
     * Review FRA-M2: a pairing launch that meets a cable gap in a process that used the cable restarts the process first;
     * its address (only ever from the .OpenFromPc entrance) goes across the restart here, written to disk at once.
     */
    synchronized void savePendingPair(String url, long at) {
        prefs.edit().putString(PENDING_PAIR, url).putLong(PENDING_PAIR_AT, at).commit();
    }

    /** The pairing launch kept across a restart, or null; taken once (removed right away). */
    synchronized PendingPair takePendingPair() {
        String url = prefs.getString(PENDING_PAIR, null);
        long at = prefs.getLong(PENDING_PAIR_AT, -1);
        if (url != null) {
            prefs.edit().remove(PENDING_PAIR).remove(PENDING_PAIR_AT).commit();
        }
        return url == null ? null : new PendingPair(url, at);
    }

    /** The pairing page of this address is loading now (MainActivity.navigate): it is never loaded again. */
    synchronized void markPairingUsed(String url) {
        String hash = hash(url);
        if (hash != null) {
            prefs.edit().putString(PAIRING_USED, hash).commit();
        }
    }

    private static String hash(String url) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(url.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(64);
            for (byte b : digest) {
                hex.append(String.format("%02x", b & 0xff));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            return null;
        }
    }
}
