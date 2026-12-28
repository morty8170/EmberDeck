package io.github.morty8170.emberdeck;

import java.security.SecureRandom;
import java.util.Objects;

/**
 * Whose notifications go where: the only place that changes the hand-over file (main process). Sharing belongs to one
 * pairing. Whenever the stored key changes or goes, for whatever reason, sharing ends with a farewell to the addresses
 * the file holds, and another PC needs a new yes on the phone. Addresses of a launch from a PC go into the file only
 * after the cable proved to be the PC this phone is paired with: a launch says what it likes, and the notifications of
 * one PC must not travel to another one's address. Pure Java, tested on the PC (SharingTest).
 */
final class Sharing {
    /** The two small files (HandoverFile): the one the app writes, and the listener's note about a farewell. */
    interface Disk {
        String read();

        /** Writes the file as a whole, or deletes it (null); false when that did not work. */
        boolean write(String text);

        /** The number of the farewell the listener brought to its end, or null. */
        String farewellDone();

        long wall();
    }

    /** How sharing ended. */
    enum Ended {
        /** Off, and the PC is told as soon as it can be reached (also when nothing was on). */
        FAREWELL,
        /** Off, but there was no room for the farewell: the PC forgets by itself after a day. */
        SILENT,
        /** The file could be neither written nor deleted: it is still on. */
        STILL_ON
    }

    private final Disk disk;
    private final SecureRandom random = new SecureRandom();

    Sharing(Disk disk) {
        this.disk = disk;
    }

    synchronized Handover now() {
        return Handover.read(disk.read());
    }

    private boolean write(Handover before, Handover next) {
        return next.equals(before) || disk.write(next.equals(Handover.EMPTY) ? null : next.write());
    }

    /**
     * The person's yes on the app's own screen. {@code key}: {device, key} of the pairing; {@code proven}: the profile's
     * network addresses are the paired PC's (otherwise only the cable, until a cable proof brings them).
     * False: it could not be kept (no room). Then nothing is shared at all: the choice before it may allow what the
     * person just took back.
     */
    synchronized boolean switchOn(String[] key, Profile profile, boolean proven, ShareChoice choice) {
        if (key == null || profile == null || !Handover.validDevice(key[0]) || Macs.bytes(key[1], 32) == null) {
            return false;
        }
        Handover before = now();
        Handover.Ways ways = proven ? Handover.Ways.of(profile) : new Handover.Ways(profile.port(), null, null);
        String shareKey = NotifyCrypto.shareKey(key[1]);
        if (!proven && before.on() != null && before.fits(key[0], shareKey)) {
            ways = before.on().ways();
        }
        if (write(before, before.switchedOn(new Handover.On(key[0], shareKey, ways, choice)))) {
            return true;
        }
        if (before.on() != null) {
            switchOff();
        }
        return false;
    }

    /**
     * Switched off, or no reason to share any more: from this write on nothing but the farewell can be sent. Without room
     * for the farewell the file goes, which needs none: without it nothing is sent at all.
     */
    synchronized Ended switchOff() {
        if (farewell()) {
            return Ended.FAREWELL;
        }
        return disk.write(null) ? Ended.SILENT : Ended.STILL_ON;
    }

    private boolean farewell() {
        Handover before = now();
        return write(before, before.ended(disk.wall(), Macs.random(random, 12)));
    }

    /** The app itself brought the farewell with this number to its end. */
    synchronized void farewellOver(String number) {
        Handover before = now();
        write(before, before.without(number));
    }

    /**
     * Called before another key is stored or the key goes ({@code next} null): first the file, then the key, so a new PC
     * never meets a yes meant for the old one. False with another key: the file could not be written, and then the key must
     * stay as it is. A key that goes goes in any case; then false means that only the next opening of the app ends sharing.
     */
    synchronized boolean keyChanging(String[] next) {
        return fits(next) || (next == null ? switchOff() != Ended.STILL_ON : farewell());
    }

    private boolean fits(String[] key) {
        return key == null || Macs.bytes(key[1], 32) == null ? now().on() == null : now().fits(key[0], NotifyCrypto.shareKey(key[1]));
    }

    /** The cable proved with {@code key} that the PC of {@code profile} is the paired one: its addresses are the PC's. */
    synchronized void proven(String[] key, Profile profile) {
        if (key != null && profile != null) {
            Handover before = now();
            write(before, before.moved(key[0], Handover.Ways.of(profile)));
        }
    }

    /**
     * The PC named its address for on the road (null: none any more) to the page it signed in. {@code proven} as in
     * switchOn: while a launch's addresses are open, the page may be another PC's.
     */
    synchronized void road(String[] key, String vpn, boolean proven) {
        if (key == null || !proven) {
            return;
        }
        Handover before = now();
        Handover.Ways ways = before.on() != null && before.on().device().equals(key[0]) ? before.on().ways()
                : before.bye() != null && before.bye().device().equals(key[0]) ? before.bye().ways() : null;
        if (ways != null && !Objects.equals(ways.vpn(), vpn)) {
            write(before, before.moved(key[0], new Handover.Ways(ways.port(), ways.lan(), vpn)));
        }
    }

    /**
     * The app was opened. Sharing that does not fit the stored key ends (the app was closed between file and key), so does
     * sharing without Android's notification access; a farewell that is over or older than a day goes. True: there is a
     * farewell and no listener that could send it, so the app sends it itself.
     */
    synchronized boolean opened(String[] key, boolean access) {
        if (!fits(key) || !access) {
            switchOff();
        }
        Handover before = now();
        Handover next = before.without(disk.farewellDone()).noted(disk.wall());
        if (next.bye() != null && disk.wall() - next.bye().at() > Handover.BYE_MS) {
            next = next.without(next.bye().number());
        }
        write(before, next);
        return !access && next.bye() != null;
    }
}
