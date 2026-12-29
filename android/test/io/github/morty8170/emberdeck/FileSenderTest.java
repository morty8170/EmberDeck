package io.github.morty8170.emberdeck;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

/**
 * Files to the PC over real HTTP (PcLink, PcSession, FileSender, Shipment) against a stand-in for EmberDeck (FakePc) that
 * loses answers, ends sessions and says every word of the contract. Pauses are noted, not waited for.
 */
final class FileSenderTest {
    private static final String DEVICE = "device-A";
    private static final String KEY = Macs.text(Macs.hmac(new byte[32], "files"));

    private static final class Bytes implements FileSender.Source {
        final String name;
        byte[] bytes;
        long says;
        int opened;
        int breaksAt = -1;

        Bytes(String name, byte[] bytes) {
            this.name = name;
            this.bytes = bytes;
            says = bytes.length;
        }

        @Override
        public String name() {
            return name;
        }

        @Override
        public String type() {
            return "image/jpeg";
        }

        @Override
        public long size() {
            return says;
        }

        @Override
        public InputStream open() throws IOException {
            opened++;
            if (bytes == null) {
                throw new IOException("gone");
            }
            return new ByteArrayInputStream(bytes) {
                @Override
                public synchronized int read(byte[] b, int off, int len) {
                    if (breaksAt >= 0 && pos >= breaksAt) {
                        throw new IllegalStateException("provider died");
                    }
                    // A provider may give less than asked for.
                    return super.read(b, off, Math.min(len, 100_000));
                }
            };
        }
    }

    /** The app's surroundings: the ways, and a clock whose pauses are only noted. */
    private static final class Phone implements PcLink.Phone {
        final List<String> ways = new ArrayList<>();
        final List<Long> pauses = new ArrayList<>();
        long now;
        Runnable onPause;

        @Override
        public List<String> ways() {
            return ways;
        }

        @Override
        public long now() {
            return now;
        }

        @Override
        public void pause(long ms) {
            pauses.add(ms);
            now += ms;
            if (onPause != null) {
                onPause.run();
            }
        }
    }

    private static final String HELLO = PcSession.hello(2, "1.2.0", "134");

    private static final class Setup implements AutoCloseable {
        final FakePc pc;
        final Phone phone = new Phone();
        final PcLink link;

        Setup() throws IOException {
            pc = new FakePc(0);
            pc.pair(DEVICE, KEY);
            phone.ways.add(pc.base());
            link = new PcLink(phone, new String[] {DEVICE, KEY}, HELLO);
        }

        FileSender.Result send(Bytes file) {
            return new FileSender(link, file, phone, (sent, size, waiting) -> { }).run();
        }

        @Override
        public void close() {
            link.close();
            pc.close();
        }
    }

    private static Bytes file(String name, int size) {
        return new Bytes(name, UploadKeysTest.content(0, size, 3));
    }

    private static void arrived(Setup s, FileSender.Result r, String name, byte[] bytes, String what) {
        Expect.equal("done", r.word(), what);
        Expect.equal(name, r.name(), what + ": name");
        Expect.that(Arrays.equals(bytes, s.pc.files.get(name)), what + ": the same bytes");
    }

    void testFilesOfAllSizesArrive() throws Exception {
        try (Setup s = new Setup()) {
            for (int size : new int[] {0, 1, FakePc.PIECE - 1, FakePc.PIECE, FakePc.PIECE + 1, 1_000_000}) {
                Bytes f = file("Bild " + size + " \u00FC\uD83D\uDCF7.jpg", size);
                FileSender.Result r = s.send(f);
                arrived(s, r, f.name, f.bytes, size + " bytes");
                Expect.equal("EmberDeck", r.folder(), "folder");
            }
            Expect.equal(1, s.pc.hellos.size(), "one sign-in for all of them");
            Expect.that(s.pc.hellos.get(0).contains("\"platform\":\"android\"") && s.pc.hellos.get(0).contains("\"webview\":\"134\"") && !s.pc.hellos.get(0).contains("\"w\""),
                    "says what it is, and no page size: " + s.pc.hellos.get(0));
            Expect.that(s.phone.pauses.isEmpty(), "nothing to wait for");
        }
    }

    void testTheLinkGoesAfterTheLastFile() throws Exception {
        try (Setup s = new Setup()) {
            s.send(file("a", 10));
            s.link.close();
            Expect.equal(1, s.pc.byes, "bye, so the device's place is free");
        }
    }

    void testLostAnswersAndLostLinks() throws Exception {
        for (String fault : new String[] {"drop", "stored-drop", "end-session", "500"}) {
            try (Setup s = new Setup()) {
                Bytes f = file("a.jpg", 900_000);
                s.pc.pieceFaults.add(fault);
                FileSender.Result r = s.send(f);
                arrived(s, r, "a.jpg", f.bytes, fault);
                Expect.equal(1, f.opened, fault + ": goes on, never from the start");
            }
        }
        for (String command : new String[] {"files.begin", "files.end"}) {
            try (Setup s = new Setup()) {
                Bytes f = file("a.jpg", 300_000);
                s.pc.commandFaults.add(command + " drop");
                FileSender.Result r = s.send(f);
                arrived(s, r, "a.jpg", f.bytes, command + " answered, but the answer was lost");
                Expect.equal(1, s.pc.files.size(), "and still one file");
                Expect.equal(1, s.pc.begun, "the same wish is one upload, also when it is asked twice");
            }
        }
    }

    void testEveryWordForAPiece() throws Exception {
        String[][] cases = {{"mac", "done"}, {"session", "done"}, {"offset", "done"}, {"unknown", "done"}, {"write", "done"}, {"space", "space"}, {"rights", "rights"}, {"header", "failed"},
            {"length", "failed"}, {"something-new", "failed"}};
        for (String[] c : cases) {
            try (Setup s = new Setup()) {
                Bytes f = file("a.jpg", 600_000);
                s.pc.pieceFaults.add(c[0]);
                FileSender.Result r = s.send(f);
                Expect.equal(c[1], r.word(), c[0]);
                if (c[1].equals("done")) {
                    arrived(s, r, "a.jpg", f.bytes, c[0]);
                }
                Expect.equal(c[0].equals("unknown") || c[0].equals("write") ? 2 : 1, f.opened, c[0] + ": read from the start");
            }
        }
        try (Setup s = new Setup()) {
            s.pc.pieceFaults.addAll(List.of("mac", "mac"));
            Expect.equal("failed", s.send(file("a", 10)).word(), "the wrong MAC twice in a row");
            Expect.that(s.pc.commands.contains("files.cancel"), "and nothing is left on the PC");
        }
    }

    void testAPlaceThatCannotBeStartsOver() throws Exception {
        try (Setup s = new Setup()) {
            Bytes f = file("a.jpg", 900_000);
            s.pc.pieceFaults.add("offset-far");
            arrived(s, s.send(f), "a.jpg", f.bytes, "two pieces further than was ever sent");
            Expect.equal(2, f.opened, "never with a hole: from the start");
        }
    }

    void testEveryWordForACommand() throws Exception {
        String[][] begin = {{"size", "size"}, {"space", "space"}, {"folder", "folder"}, {"error", "refused"}, {"busy", "done"}, {"429", "done"}, {"road", "done"}, {"something-new", "failed"}};
        for (String[] c : begin) {
            try (Setup s = new Setup()) {
                s.pc.commandFaults.add("files.begin " + c[0]);
                Expect.equal(c[1], s.send(file("a", 10)).word(), "begin: " + c[0]);
            }
        }
        String[][] end = {{"sum", "done"}, {"write", "done"}, {"unknown", "done"}, {"space", "space"}, {"folder", "folder"}, {"wrong-proof", "done"}, {"road", "done"}};
        for (String[] c : end) {
            try (Setup s = new Setup()) {
                s.pc.commandFaults.add("files.end " + c[0]);
                Expect.equal(c[1], s.send(file("a", 10)).word(), "end: " + c[0] + " " + s.pc.commands);
            }
        }
    }

    void testBusyIsAskedTwelveTimes() throws Exception {
        try (Setup s = new Setup()) {
            for (int i = 0; i < 20; i++) {
                s.pc.commandFaults.add("files.begin busy");
            }
            Expect.equal("failed", s.send(file("a", 10)).word(), "in the end");
            Expect.equal(12, (int) s.phone.pauses.stream().filter(p -> p == 5000).count(), "every five seconds, twelve times");
        }
    }

    private static int count(List<String> list, String what) {
        synchronized (list) {
            return (int) list.stream().filter(what::equals).count();
        }
    }

    /** Many small files are more commands than the PC takes at once: it drops some, and nothing is broken. */
    void testADroppedCommandGoesAgainWithoutAWord() throws Exception {
        for (String status : new String[] {"429", "409"}) {
            try (Setup s = new Setup()) {
                s.link.cable = s.pc.base();
                for (int i = 0; i < 8; i++) {
                    s.pc.commandFaults.add("files.begin " + status);
                }
                for (int i = 0; i < 8; i++) {
                    s.pc.commandFaults.add("files.end " + status);
                }
                List<Boolean> waiting = new ArrayList<>();
                Bytes f = file("a.jpg", 300_000);
                arrived(s, new FileSender(s.link, f, s.phone, (sent, size, waits) -> waiting.add(waits)).run(), "a.jpg", f.bytes, status + ": arrives, however often");
                Expect.that(!waiting.contains(true), status + ": the screen does not speak of a broken link");
                Expect.that(s.phone.pauses.size() == 16 && s.phone.pauses.stream().allMatch(ms -> ms == 1000), status + ": a second each time, no stumble: " + s.phone.pauses);
                Expect.equal(0, count(s.pc.commands, "files.status"), status + ": nobody asks where to go on");
                Expect.equal(1, s.pc.proofs, status + ": and nobody doubts the cable");
            }
        }
    }

    void testDroppedCommandsEndAfterAMinuteAndTryAgainGoesOn() throws Exception {
        for (String method : new String[] {"files.begin", "files.end"}) {
            try (Setup s = new Setup()) {
                for (int i = 0; i < 61; i++) {
                    s.pc.commandFaults.add(method + " 429");
                }
                Bytes f = file("a.jpg", 300_000);
                FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> { });
                Expect.equal("failed", sender.run().word(), method + ": never for ever");
                Expect.equal(60, s.phone.pauses.size(), method + ": sixty times");
                arrived(s, sender.run(), "a.jpg", f.bytes, method + ": try again");
                Expect.equal(2, stored(s), method + ": every piece once");
                Expect.equal(1, f.opened, method + ": from where it was");
            }
        }
    }

    void testAskingWhereToGoOnMayBeDroppedToo() throws Exception {
        try (Setup s = new Setup()) {
            s.pc.pieceFaults.add("end-session");
            s.pc.commandFaults.add("files.status 429");
            s.pc.commandFaults.add("files.status 429");
            Bytes f = file("a.jpg", 600_000);
            arrived(s, s.send(f), "a.jpg", f.bytes, "after a new session");
            Expect.equal(List.of(1000L, 1000L), s.phone.pauses, "a second each time");
        }
    }

    void testCancellingWhileCommandsAreDropped() throws Exception {
        try (Setup s = new Setup()) {
            for (int i = 0; i < 61; i++) {
                s.pc.commandFaults.add("files.end 429");
            }
            FileSender sender = new FileSender(s.link, file("a.jpg", 10), s.phone, (sent, size, waiting) -> { });
            s.phone.onPause = () -> {
                if (s.phone.pauses.size() == 3) {
                    synchronized (s.pc.commandFaults) {
                        s.pc.commandFaults.clear();
                        s.pc.commandFaults.add("files.cancel 429");
                    }
                    sender.cancel();
                }
            };
            Expect.equal("cancelled", sender.run().word(), "at once");
            Expect.equal(1, count(s.pc.commands, "files.cancel"), "the PC forgets the half file, although it dropped the first word: " + s.pc.commands);
            Expect.that(s.pc.files.isEmpty(), "nothing arrived");
        }
        try (Setup s = new Setup()) {
            for (int i = 0; i < 99; i++) {
                s.pc.commandFaults.add("files.cancel 429");
            }
            FileSender[] sender = {null};
            sender[0] = new FileSender(s.link, file("a.jpg", 600_000), s.phone, (sent, size, waiting) -> {
                if (sent > 0) {
                    sender[0].cancel();
                }
            });
            Expect.equal("cancelled", sender[0].run().word(), "in the end");
            Expect.that(s.phone.pauses.size() <= 5, "a few seconds at most: " + s.phone.pauses.size());
        }
    }

    void testDoneOnlyWithTheRightProof() throws Exception {
        try (Setup s = new Setup()) {
            for (int i = 0; i < 9; i++) {
                s.pc.commandFaults.add("files.end wrong-proof");
            }
            Expect.equal("failed", s.send(file("a", 10)).word(), "somebody who only says done is not believed");
        }
    }

    void testStumblesGrowAndTryAgainGoesOnWhereItWas() throws Exception {
        try (Setup s = new Setup()) {
            Bytes f = file("a.jpg", 600_000);
            for (int i = 0; i < 6; i++) {
                s.pc.pieceFaults.add("drop");
            }
            FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> { });
            Expect.equal("failed", sender.run().word(), "the sixth stumble");
            Expect.equal(List.of(1000L, 2000L, 4000L, 8000L, 16_000L), s.phone.pauses, "pauses");
            FileSender.Result r = sender.run();
            arrived(s, r, "a.jpg", f.bytes, "try again");
            Expect.equal(1, f.opened, "from where it was");
        }
    }

    private static int stored(Setup s) {
        synchronized (s.pc.requests) {
            return (int) s.pc.requests.stream().filter("POST /api/upload 200"::equals).count();
        }
    }

    void testTryAgainAfterTheUploadWasGivenUpSendsEveryPieceOnce() throws Exception {
        try (Setup s = new Setup()) {
            Bytes f = file("a.jpg", 900_000);
            s.pc.pieceFaults.addAll(List.of("mac", "mac"));
            FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> { });
            Expect.equal("failed", sender.run().word(), "the wrong MAC twice in a row");
            arrived(s, sender.run(), "a.jpg", f.bytes, "try again");
            Expect.equal(4, stored(s), "four pieces, none of them twice");
            Expect.equal(2, s.pc.begun, "one new upload");
        }
        // The PC dropped the upload in the middle, and at the very end.
        for (String where : new String[] {"piece", "files.end space", "files.end folder"}) {
            try (Setup s = new Setup()) {
                Bytes f = file("a.jpg", 900_000);
                boolean[] once = {false};
                if (!where.equals("piece")) {
                    s.pc.commandFaults.add(where);
                }
                FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> {
                    if (where.equals("piece") && sent > 300_000 && !once[0]) {
                        once[0] = true;
                        s.pc.pieceFaults.add("space");
                    }
                });
                String word = sender.run().word();
                Expect.that(word.equals("space") || word.equals("folder"), where + ": " + word);
                int before = stored(s);
                arrived(s, sender.run(), "a.jpg", f.bytes, where + ", try again");
                Expect.equal(4, stored(s) - before, where + ": four pieces");
                Expect.equal(2, s.pc.begun, where + ": one new upload, not two");
            }
        }
    }

    void testAFileWithoutAnEndIsNotReadForever() throws Exception {
        try (Setup s = new Setup()) {
            long[] read = {0};
            FileSender.Source endless = new FileSender.Source() {
                @Override
                public String name() {
                    return "endless";
                }

                @Override
                public String type() {
                    return null;
                }

                @Override
                public long size() {
                    return -1;
                }

                @Override
                public InputStream open() {
                    return new InputStream() {
                        @Override
                        public int read() {
                            return 0;
                        }

                        @Override
                        public int read(byte[] b, int off, int len) throws IOException {
                            read[0] += len;
                            if (read[0] > UploadKeys.LARGEST + 10L * UploadKeys.PIECE) {
                                throw new IOException("the test stops here");
                            }
                            return len;
                        }
                    };
                }
            };
            Expect.equal("size", new FileSender(s.link, endless, s.phone, (sent, size, waiting) -> { }).run().word(), "more than 4 GB is all that has to be known");
            Expect.that(s.pc.commands.isEmpty(), "the PC is not even asked");
        }
    }

    void testWhoeverDripsOnTheCableDoesNotHoldTheFilesUp() throws Exception {
        try (Setup s = new Setup(); SlowPc slow = new SlowPc(SlowPc.Way.HEAD, 1000)) {
            s.phone.ways.add(0, slow.base());
            s.link.cable = slow.base();
            Bytes f = file("a", 10);
            FileSender.Result[] r = new FileSender.Result[1];
            long ms = SlowPc.took(() -> r[0] = s.send(f), 10_000);
            Expect.that(ms < 7000, "over the Wi-Fi after a few seconds: " + ms);
            arrived(s, r[0], "a", f.bytes, "over the next way");
        }
    }

    void testAStreamThatNeverOpensIsGivenUpLikeEveryOtherRequest() throws Exception {
        try (Setup s = new Setup()) {
            s.pc.signInFaults.add("silent-stream");
            Bytes f = file("a", 10);
            FileSender.Result[] r = new FileSender.Result[1];
            long ms = SlowPc.took(() -> r[0] = s.send(f), 25_000);
            Expect.that(ms < 16_000, "the next try after twelve seconds: " + ms);
            arrived(s, r[0], "a", f.bytes, "with the next session");
        }
    }

    void testNotNowIsNoStumble() throws Exception {
        try (Setup s = new Setup()) {
            for (int i = 0; i < 40; i++) {
                s.pc.pieceFaults.add("503");
            }
            Bytes f = file("a.jpg", 300_000);
            arrived(s, s.send(f), "a.jpg", f.bytes, "forty times not now");
            Expect.equal(40, s.phone.pauses.size(), "every two seconds");
            for (int i = 0; i < 70; i++) {
                s.pc.pieceFaults.add("503");
            }
            Expect.equal("failed", s.send(file("b.jpg", 10)).word(), "after sixty in a row");
        }
    }

    void testThePcWasRestartedInTheMiddle() throws Exception {
        try (Setup s = new Setup()) {
            Bytes f = file("a.jpg", 1_000_000);
            boolean[] once = {false};
            FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> {
                if (sent > 300_000 && !once[0]) {
                    once[0] = true;
                    s.pc.restart();
                }
            });
            arrived(s, sender.run(), "a.jpg", f.bytes, "restarted");
            Expect.equal(2, f.opened, "from the start, by itself");
        }
    }

    void testALinkThatBreaksBetweenTwoPiecesIsSaidAtOnce() throws Exception {
        try (Setup s = new Setup()) {
            boolean[] waiting = {false};
            List<Boolean> said = new ArrayList<>();
            s.phone.onPause = () -> {
                said.add(waiting[0]);
                s.pc.away = false;
            };
            boolean[] once = {false};
            Bytes f = file("a.jpg", 900_000);
            FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waits) -> {
                waiting[0] = waits;
                if (sent > 300_000 && !once[0]) {
                    once[0] = true;
                    s.pc.away = true;
                    s.pc.endSessions();
                    try {
                        // Time for the app to notice it by the stream, before the next piece.
                        Thread.sleep(300);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                }
            });
            arrived(s, sender.run(), "a.jpg", f.bytes, "goes on by itself");
            Expect.that(!said.isEmpty() && said.get(0), "while it looks for the PC the screen says that it waits: " + said);
            Expect.that(!waiting[0], "and in the end no more");
        }
    }

    void testMoreThanTwoRestartsFail() throws Exception {
        try (Setup s = new Setup()) {
            s.pc.pieceFaults.addAll(List.of("write", "write", "write"));
            Expect.equal("failed", s.send(file("a", 10)).word(), "the third time");
        }
    }

    void testAFileWhoseSizeIsNotWhatItSays() throws Exception {
        try (Setup s = new Setup()) {
            for (long says : new long[] {-1, 5, 299_999, 300_001, 2_000_000}) {
                Bytes f = file("n" + says, 300_000);
                f.says = says;
                arrived(s, s.send(f), f.name, f.bytes, "says " + says);
            }
        }
    }

    void testAFileThatCannotBeReadOrIsTooLarge() throws Exception {
        try (Setup s = new Setup()) {
            Bytes gone = file("a", 10);
            gone.bytes = null;
            Expect.equal("read", s.send(gone).word(), "gone");
            Bytes breaks = file("b", 900_000);
            breaks.breaksAt = 400_000;
            Expect.equal("read", s.send(breaks).word(), "the provider died in the middle");
            Expect.that(s.pc.commands.get(s.pc.commands.size() - 1).equals("files.cancel"), "nothing half is left");
            Bytes huge = file("c", 10);
            huge.says = UploadKeys.LARGEST + 1;
            int before = s.pc.commands.size();
            Expect.equal("size", s.send(huge).word(), "too large");
            Expect.equal(before, s.pc.commands.size(), "the PC is not even asked");
        }
    }

    void testCancelled() throws Exception {
        try (Setup s = new Setup()) {
            Bytes f = file("a.jpg", 2_000_000);
            FileSender[] sender = new FileSender[1];
            sender[0] = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> {
                if (sent > 500_000) {
                    sender[0].cancel();
                }
            });
            Expect.equal("cancelled", sender[0].run().word(), "cancelled");
            Expect.equal("files.cancel", s.pc.commands.get(s.pc.commands.size() - 1), "the PC forgets the half file");
            Expect.that(s.pc.files.isEmpty(), "nothing arrived");
        }
    }

    void testLeavingNeverWaitsForAPcThatSaysNothing() throws Exception {
        try (Setup s = new Setup()) {
            s.send(file("a", 10));
            // No goodbye gets out, so the PC keeps its stream open and silent.
            s.link.stop();
            Thread leaving = new Thread(s.link::close);
            leaving.setDaemon(true);
            leaving.start();
            leaving.join(3000);
            boolean waits = leaving.isAlive();
            s.pc.endSessions();
            Expect.that(!waits, "closed within three seconds");
        }
    }

    void testSignInsThatFail() throws Exception {
        String[][] cases = {{"503", "done"}, {"4408", "done"}, {"4429", "done"}, {"4401", "not-paired"}, {"4403", "not-paired"}};
        for (String[] c : cases) {
            try (Setup s = new Setup()) {
                s.pc.signInFaults.add(c[0]);
                Expect.equal(c[1], s.send(file("a", 10)).word(), "sign-in " + c[0]);
            }
        }
        try (Setup s = new Setup()) {
            s.pc.mayFiles = false;
            Expect.equal("refused", s.send(file("a", 10)).word(), "no right, or an older EmberDeck");
            Expect.that(s.pc.commands.isEmpty(), "nothing was asked");
        }
        try (Setup s = new Setup()) {
            s.pc.tier = "view";
            Expect.equal("refused", s.send(file("a", 10)).word(), "view only");
        }
    }

    void testSomethingElseThatAnswersGetsNoFileAndNoName() throws Exception {
        try (Setup s = new Setup()) {
            for (int i = 0; i < 100; i++) {
                s.pc.signInFaults.add("bad-mac");
            }
            Expect.equal("away", s.send(file("geheim.jpg", 10)).word(), "it cannot prove to be the PC");
            Expect.that(s.pc.commands.isEmpty(), "no command, so no name of a file");
            Expect.that(s.phone.now >= 120_000 && s.phone.now < 140_000, "two minutes: " + s.phone.now);
        }
    }

    void testTheCableProvesItselfBeforeEveryUseOfTheKey() throws Exception {
        try (Setup s = new Setup()) {
            s.link.cable = s.pc.base();
            Bytes f = file("a.jpg", 600_000);
            s.pc.pieceFaults.add("drop");
            arrived(s, s.send(f), "a.jpg", f.bytes, "over the cable");
            Expect.equal(2, s.pc.proofs, "before the sign-in, and again after a request that failed");
        }
        try (Setup s = new Setup(); FakePc foreign = new FakePc(0)) {
            // Something on the cable's port that cannot prove itself: it gets no sign-in, the Wi-Fi address is taken.
            foreign.proof = false;
            s.phone.ways.add(0, foreign.base());
            s.link.cable = foreign.base();
            arrived(s, s.send(file("a", 10)), "a", UploadKeysTest.content(0, 10, 3), "over the next way");
            Expect.that(foreign.hellos.isEmpty(), "no word of protocol v1 for the foreign program");
        }
    }

    void testAWayThatIsGoneGivesWayToTheNext() throws Exception {
        try (Setup s = new Setup(); FakePc second = new FakePc(0)) {
            second.pair(DEVICE, KEY);
            Bytes f = file("a.jpg", 1_000_000);
            boolean[] once = {false};
            s.phone.ways.add(second.base());
            FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> {
                if (sent > 300_000 && !once[0]) {
                    once[0] = true;
                    s.pc.close();
                }
            });
            FileSender.Result r = sender.run();
            Expect.equal("done", r.word(), "over the other way");
            Expect.that(Arrays.equals(f.bytes, second.files.get("a.jpg")), "complete");
        }
    }

    void testSeveralFilesOneAfterTheOther() throws Exception {
        try (Setup s = new Setup()) {
            Bytes gone = file("b", 10);
            gone.bytes = null;
            Shipment ship = new Shipment(s.link, s.phone, List.of(file("a", 10), gone, file("c", 10)), state -> { });
            Shipment.State end = ship.run();
            Expect.equal(2, end.done(), "one that cannot be read does not stop the others");
            Expect.equal("read", end.problems().get(0).word(), "it is named");
            Expect.that(end.stop() == null && end.finished(), "finished");
            Expect.equal("EmberDeck", end.folder(), "folder");
        }
        try (Setup s = new Setup()) {
            s.pc.pieceFaults.add("space");
            Shipment ship = new Shipment(s.link, s.phone, List.of(file("a", 10), file("b", 10)), state -> { });
            Shipment.State end = ship.run();
            Expect.equal("space", end.stop(), "no room: all stop");
            Expect.equal(0, end.done(), "none");
            end = ship.run();
            Expect.equal(2, end.done(), "try again sends what is missing");
        }
    }

    /** Random faults: whatever happens on the way, a file the app calls done is there, once, byte by byte. */
    void testRandomFaults() throws Exception {
        String[] piece = {"drop", "stored-drop", "end-session", "503", "500", "mac", "session", "offset", "write", "unknown"};
        String[] command = {"files.begin drop", "files.begin 429", "files.begin busy", "files.begin road", "files.end drop", "files.end wrong-proof", "files.status drop"};
        int done = 0;
        for (int story = 0; story < 60; story++) {
            Random dice = new Random(story);
            try (Setup s = new Setup()) {
                Bytes f = file("f" + story, dice.nextInt(1_500_000));
                for (int i = 0; i < 6; i++) {
                    if (dice.nextBoolean()) {
                        s.pc.pieceFaults.add(piece[dice.nextInt(piece.length)]);
                    }
                }
                if (dice.nextInt(3) == 0) {
                    s.pc.commandFaults.add(command[dice.nextInt(command.length)]);
                }
                FileSender sender = new FileSender(s.link, f, s.phone, (sent, size, waiting) -> { });
                FileSender.Result r = sender.run();
                for (int again = 0; again < 3 && r.word().equals("failed"); again++) {
                    r = sender.run();
                }
                Expect.that(r.word().equals("done") || r.word().equals("failed"), "story " + story + ": " + r.word());
                if (r.word().equals("done")) {
                    done++;
                    Expect.equal(1, s.pc.files.size(), "story " + story + ": one file");
                    Expect.that(Arrays.equals(f.bytes, s.pc.files.get(r.name())), "story " + story + ": the same bytes");
                }
            }
        }
        Expect.that(done >= 55, "nearly all arrive: " + done);
    }
}
