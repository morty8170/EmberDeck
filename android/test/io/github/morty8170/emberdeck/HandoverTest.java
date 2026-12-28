package io.github.morty8170.emberdeck;

import java.util.List;

/** The hand-over file between the app and its listener (contract-notify.md section 8). */
final class HandoverTest {
    private static final Handover.Ways HOME = new Handover.Ways(47823, ConnectionTest.LAN, null);
    private static final Handover.Ways OTHER = new Handover.Ways(47823, ConnectionTest.NEIGHBOUR, ConnectionTest.VPN);
    private static final ShareChoice CHOICE = new ShareChoice(List.of("com.example.chat"), true, false);
    private static final Handover.On A = new Handover.On("device-A", "kA", HOME, CHOICE);
    private static final Handover.On B = new Handover.On("device-B", "kB", OTHER, CHOICE);

    void testSurvivesTheFile() {
        Handover h = Handover.EMPTY.switchedOn(A).ended(5, "n1").switchedOn(B);
        Expect.equal(h, Handover.read(h.write()), "both parts");
        Expect.equal(Handover.EMPTY, Handover.read(Handover.EMPTY.write()), "none");
        for (String junk : new String[] {null, "", "{", "[]", "{\"on\":1}", "{\"on\":{\"device\":\"x\"}}"}) {
            Expect.equal(Handover.EMPTY, Handover.read(junk), "damaged means off: " + junk);
        }
        String foreign = Handover.EMPTY.switchedOn(new Handover.On("device-A", "kA", new Handover.Ways(80, "http://example.com/", null), CHOICE)).write();
        Expect.equal(Handover.EMPTY, Handover.read(foreign), "an address that is none of the app's never comes out of the file");
    }

    void testEndingKeepsTheAddressesOfTheFileAndForgetsTheApps() {
        Handover h = Handover.EMPTY.switchedOn(A).ended(7, "n1");
        Expect.that(h.on() == null, "off");
        Expect.equal(new Handover.Bye("device-A", "kA", HOME, 7, "n1"), h.bye(), "farewell to the addresses in the file");
        Expect.that(!h.write().contains("com.example.chat"), "no app is left");
        Expect.equal(h, h.ended(9, "n2"), "nothing on: nothing changes");
        Expect.equal("device-B", h.switchedOn(B).ended(9, "n2").bye().device(), "only the latest PC gets its farewell");
    }

    void testSwitchingOnTakesOnlyTheSamePcsFarewellAway() {
        Handover h = Handover.EMPTY.switchedOn(A).ended(7, "n1");
        Expect.that(h.switchedOn(A).bye() == null, "the same PC: the whole list puts it right");
        Expect.that(h.switchedOn(B).bye() != null, "another PC: the farewell stays");
    }

    void testAFarewellThatIsOverGoesByItsNumberOnly() {
        Handover h = Handover.EMPTY.switchedOn(A).ended(7, "n1").switchedOn(B);
        Expect.that(h.without("n0").bye() != null, "another number");
        Expect.that(h.without(null).bye() != null, "no number");
        Handover after = h.without("n1");
        Expect.that(after.bye() == null && B.equals(after.on()), "gone, and the other PC stays on");
    }

    void testAddressesFollowOnlyTheirOwnDevice() {
        Handover h = Handover.EMPTY.switchedOn(A).ended(7, "n1").switchedOn(B).moved("device-A", OTHER);
        Expect.equal(OTHER, h.bye().ways(), "the farewell of the stored device");
        Handover same = h.moved("device-C", HOME);
        Expect.equal(h, same, "a device that is not in it");
        Expect.equal(HOME, h.moved("device-B", HOME).on().ways(), "the one that is on");
    }

    void testFitsOnlyItsKeyAndAClockSetBackIsNotedAnew() {
        Handover h = Handover.EMPTY.switchedOn(A);
        Expect.that(h.fits("device-A", "kA"), "fits");
        Expect.that(!h.fits("device-A", "kB") && !h.fits("device-B", "kA") && !h.fits(null, null), "another key, another device, none");
        Expect.that(Handover.EMPTY.fits(null, null), "nothing on fits always");
        Handover bye = h.ended(1000, "n1");
        Expect.equal(1000L, bye.noted(2000).bye().at(), "an ordinary clock");
        Expect.equal(500L, bye.noted(500).bye().at(), "set back");
    }
}
