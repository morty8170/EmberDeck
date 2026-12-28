package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;

/** Sharing belongs to one pairing (Sharing): what ends it, which addresses may go into the hand-over file, and when. */
final class SharingTest {
    private static final String[] A = {"device-A", Macs.text(new byte[32])};
    private static final String[] A_NEW_KEY = {"device-A", Macs.text(Macs.hmac(new byte[32], "new"))};
    private static final String[] B = {"device-B", Macs.text(Macs.hmac(new byte[32], "b"))};
    private static final Profile HOME = new Profile(47823, ConnectionTest.LAN, null);
    private static final Profile MOVED = new Profile(47823, ConnectionTest.NEIGHBOUR, ConnectionTest.VPN);
    private static final ShareChoice CHOICE = new ShareChoice(List.of("com.example.chat"), true, false);

    private static final class Disk implements Sharing.Disk {
        String file;
        String done;
        /** No room for a file; an old one can still be deleted. */
        boolean full;
        /** Not even that. */
        boolean stuck;
        long wall = 1000;
        final List<String> writes = new ArrayList<>();

        @Override
        public String read() {
            return file;
        }

        @Override
        public boolean write(String text) {
            if (stuck || (full && text != null)) {
                return false;
            }
            file = text;
            writes.add(String.valueOf(text));
            return true;
        }

        @Override
        public String farewellDone() {
            return done;
        }

        @Override
        public long wall() {
            return wall;
        }
    }

    private final Disk disk = new Disk();
    private final Sharing sharing = new Sharing(disk);

    void testSwitchingOnNeedsAPairingAndKeepsOnlyTheDerivedKey() {
        Expect.that(!sharing.switchOn(null, HOME, true, CHOICE), "not paired");
        Expect.that(!sharing.switchOn(A, null, true, CHOICE), "no PC");
        Expect.that(!sharing.switchOn(new String[] {"short", A[1]}, HOME, true, CHOICE), "a device id the PC would not take");
        Expect.that(disk.writes.isEmpty(), "nothing written");
        Expect.that(sharing.switchOn(A, HOME, true, CHOICE), "on");
        Expect.that(!disk.file.contains(A[1]) && disk.file.contains(NotifyCrypto.shareKey(A[1])), "never the device key");
        Expect.equal(CHOICE, sharing.now().on().choice(), "the choice");
    }

    void testAddressesOfALaunchThatProvedNothingStayOut() {
        sharing.switchOn(A, MOVED, false, CHOICE);
        Expect.equal(new Handover.Ways(47823, null, null), sharing.now().on().ways(), "the cable only");
        sharing.proven(A, MOVED);
        Expect.equal(Handover.Ways.of(MOVED), sharing.now().on().ways(), "after the cable proved to be this PC");
        int writes = disk.writes.size();
        sharing.proven(A, MOVED);
        Expect.equal(writes, disk.writes.size(), "nothing changed: nothing is written");
        sharing.proven(B, HOME);
        Expect.equal(Handover.Ways.of(MOVED), sharing.now().on().ways(), "another device's PC changes nothing");
    }

    void testTheAddressForOnTheRoadAlone() {
        sharing.switchOn(A, HOME, true, CHOICE);
        sharing.road(A, ConnectionTest.VPN, true);
        Expect.equal(new Handover.Ways(47823, HOME.lan(), ConnectionTest.VPN), sharing.now().on().ways(), "added");
        sharing.road(A, null, true);
        Expect.equal(Handover.Ways.of(HOME), sharing.now().on().ways(), "and taken away");
        sharing.road(null, ConnectionTest.VPN, true);
        Expect.equal(Handover.Ways.of(HOME), sharing.now().on().ways(), "not paired");
        sharing.road(A, ConnectionTest.VPN, false);
        Expect.equal(Handover.Ways.of(HOME), sharing.now().on().ways(), "another PC's launch is open: its page names its own address");
    }

    void testAnotherKeyOrNoneEndsSharingAndTheSameOneDoesNot() {
        sharing.switchOn(A, HOME, true, CHOICE);
        Expect.that(sharing.keyChanging(A), "the same two again");
        Expect.that(sharing.now().on() != null, "change nothing");
        for (String[] next : new String[][] {B, A_NEW_KEY, null}) {
            disk.file = null;
            sharing.switchOn(A, HOME, true, CHOICE);
            Expect.that(sharing.keyChanging(next), "may go on");
            Handover h = sharing.now();
            Expect.that(h.on() == null && h.bye() != null, "a farewell is left");
            Expect.equal("device-A", h.bye().device(), "for the old PC");
            Expect.equal(Handover.Ways.of(HOME), h.bye().ways(), "at its own addresses");
        }
    }

    void testWithoutTheFileTheKeyIsNotReplaced() {
        sharing.switchOn(A, HOME, true, CHOICE);
        disk.full = true;
        Expect.that(!sharing.keyChanging(B), "first the file, then the key: a new PC must never meet the old yes");
        Expect.that(sharing.now().on() != null, "the pairing stays, and what belongs to it");
        disk.full = false;
        Expect.that(sharing.keyChanging(B), "later");
    }

    void testAForgottenPairingSharesNothingAlsoWithoutRoomForTheFarewell() {
        sharing.switchOn(A, HOME, true, CHOICE);
        disk.full = true;
        Expect.that(sharing.keyChanging(null), "the key may go");
        Expect.equal(Handover.EMPTY, sharing.now(), "nothing is shared any more; the PC forgets by itself after a day");
    }

    void testSwitchingOffAlwaysStopsContent() {
        sharing.switchOn(A, HOME, true, CHOICE);
        Expect.equal(Sharing.Ended.FAREWELL, sharing.switchOff(), "the ordinary way");
        sharing.switchOn(A, HOME, true, CHOICE);
        disk.full = true;
        Expect.equal(Sharing.Ended.SILENT, sharing.switchOff(), "no room: off all the same, but the PC is not told");
        Expect.that(sharing.now().on() == null, "off");
        disk.full = false;
        sharing.switchOn(A, HOME, true, CHOICE);
        disk.stuck = true;
        Expect.equal(Sharing.Ended.STILL_ON, sharing.switchOff(), "nothing helps: the screen must say so");
        Expect.that(!sharing.keyChanging(null), "and nobody is told that it worked");
        disk.stuck = false;
        disk.full = true;
        sharing.opened(null, true);
        Expect.that(sharing.now().on() == null, "the next opening of the app puts it right, also without room");
    }

    void testAChoiceThatCannotBeKeptEndsSharing() {
        sharing.switchOn(A, HOME, true, CHOICE);
        disk.full = true;
        Expect.that(!sharing.switchOn(A, HOME, true, new ShareChoice(List.of(), false, false)), "an app was unticked, but there is no room");
        Expect.that(sharing.now().on() == null, "the old choice must not go on: the person took it back");
        Expect.that(!sharing.switchOn(A, HOME, true, CHOICE) && sharing.now().on() == null, "switching on without room: stays off");
    }

    void testOpeningTheAppPutsThingsRight() {
        sharing.switchOn(A, HOME, true, CHOICE);
        Expect.that(!sharing.opened(A, true), "all well: nothing to send from here");
        Expect.that(sharing.now().on() != null, "still on");
        Expect.that(!sharing.opened(B, true), "ended in between: the listener sends the farewell");
        Expect.that(sharing.now().on() == null && sharing.now().bye() != null, "off because the key does not fit");

        disk.file = null;
        sharing.switchOn(A, HOME, true, CHOICE);
        Expect.that(sharing.opened(A, false), "Android's access is gone: the app sends the farewell itself");
        Expect.that(sharing.now().on() == null, "off, and it stays off when the access comes back");
        Expect.that(!sharing.opened(A, true), "with access the listener does it");
    }

    void testAFarewellThatIsOverGoesWithTheNextOpening() {
        sharing.switchOn(A, HOME, true, CHOICE);
        sharing.switchOff();
        String number = sharing.now().bye().number();
        disk.done = "another";
        sharing.opened(A, true);
        Expect.that(sharing.now().bye() != null, "another number");
        disk.done = number;
        Expect.that(!sharing.opened(A, false), "nothing left to send");
        Expect.equal(Handover.EMPTY, sharing.now(), "gone");
        Expect.that(disk.file == null || !disk.file.contains("device-A"), "nothing of the pairing is left in the file: " + disk.file);
    }

    void testAFarewellOlderThanADayGoesAndAClockSetBackIsNoted() {
        sharing.switchOn(A, HOME, true, CHOICE);
        disk.wall = 5000;
        sharing.switchOff();
        disk.wall = 2000;
        sharing.opened(A, true);
        Expect.equal(2000L, sharing.now().bye().at(), "noted anew");
        disk.wall = 2000 + Handover.BYE_MS + 1;
        Expect.that(!sharing.opened(A, false), "too late to say goodbye");
        Expect.equal(Handover.EMPTY, sharing.now(), "gone");
    }

    void testAFarewellTheAppSentItselfGoesAtOnce() {
        sharing.switchOn(A, HOME, true, CHOICE);
        sharing.switchOff();
        sharing.farewellOver("another");
        Expect.that(sharing.now().bye() != null, "another number");
        sharing.farewellOver(sharing.now().bye().number());
        Expect.equal(null, disk.file, "the file is gone with it");
    }

    void testEveryFarewellHasItsOwnNumber() {
        sharing.switchOn(A, HOME, true, CHOICE);
        sharing.switchOff();
        String first = sharing.now().bye().number();
        sharing.switchOn(A, HOME, true, CHOICE);
        Expect.that(sharing.now().bye() == null, "the same PC: no farewell any more");
        sharing.switchOff();
        Expect.that(!first.equals(sharing.now().bye().number()), "a new one");
    }
}
