package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** What never leaves the phone (NotificationFilter; contract-notify.md section 11), decided before anything is encrypted. */
final class NotificationFilterTest {
    private static final ShareChoice TEXTS = new ShareChoice(List.of("com.example.chat", "com.example.mail"), true, false);
    private static final ShareChoice NAMES = new ShareChoice(List.of("com.example.chat"), false, false);
    private static final ShareChoice QUIET_TOO = new ShareChoice(List.of("com.example.chat"), true, true);

    private static Posted chat(String title, String text) {
        Posted p = new Posted();
        p.key = "0|com.example.chat|7|family|10123";
        p.pack = "com.example.chat";
        p.app = "Chat";
        p.title = title;
        p.text = text;
        p.category = "msg";
        p.postedAt = 1000;
        p.ownUser = true;
        p.importance = Posted.IMPORTANCE_DEFAULT;
        return p;
    }

    private static boolean passes(Posted p) {
        return NotificationFilter.passes(p, TEXTS);
    }

    void testAnOrdinaryMessageOfAChosenAppPasses() {
        Posted p = chat("Familie", "Essen um sieben?");
        Expect.that(passes(p), "passes");
        Notice n = NotificationFilter.notice(p, TEXTS, "id");
        Expect.equal("Chat", n.app(), "app");
        Expect.equal("message", n.kind(), "kind");
        Expect.equal("Familie", n.title(), "title");
        Expect.equal("Essen um sieben?", n.text(), "text");
        Expect.that(!n.quiet(), "not quiet");
    }

    void testOnlyChosenApps() {
        Posted p = chat("a", "b");
        p.pack = "com.example.other";
        Expect.that(!passes(p), "an app nobody chose");
        Expect.that(!NotificationFilter.passes(chat("a", "b"), new ShareChoice(List.of(), true, true)), "nothing chosen");
    }

    void testOneTimeCodesStay() {
        String[][] codes = {
            {"Bank", "Dein Code lautet 123456"}, {"Bank", "Ihre TAN: 483 921"}, {"Shop", "Best\u00E4tigungscode 483-921"}, {"G-123456", "ist dein Best\u00E4tigungscode"},
            {"Anmeldung", "1234"}, {"mTAN", "f\u00FCr 20,00 EUR: 8374651"}, {"Your verification code", "998877"}, {"Shop", "PIN 0815"}, {"Shop", "One-time password: 55512"},
            {"Login", "Use 448811 to sign in"}, {"Einmalkennwort", "77 88 99"}, {"Shop", "Dein C\u00F3digo es 4455"}, {"Shop", "Code: 4F7K2Q"}, {"Shop", "Co\u200Bde 12\u200B3456"},
            {"Shop", "Code \u0661\u0662\u0663\u0664\u0665\u0666"}, {"", "123456"}, {"Shop", "123 456."},
        };
        for (String[] c : codes) {
            Expect.that(!passes(chat(c[0], c[1])), "stays: " + c[0] + " / " + c[1]);
        }
        String[][] fine = {
            {"Familie", "Essen um sieben?"}, {"Oma", "Wir kommen um 18 Uhr"}, {"Verein", "Treffen am 12.5., 30 Leute"}, {"Tristan", "Sind 2026 wieder da"}, {"Spinat", "kostet 1299 im Markt, Tanja"},
            {"Paket", "Sendung 00340434161094042557 kommt heute"}, {"Post", "Dein Code ist auf dem Weg"},
        };
        for (String[] c : fine) {
            Expect.that(passes(chat(c[0], c[1])), "goes: " + c[0] + " / " + c[1]);
        }
    }

    /** The list the host's tests read as well (contract-notify section 11: both sides hold back at least these). */
    void testEverySpellingOfTheSharedList() throws Exception {
        List<String> wrong = new ArrayList<>();
        List<Object> texts = Expect.list(Expect.fixture("one-time-codes.json").get("texts"));
        for (Object o : texts) {
            Map<String, Object> c = Expect.map(o);
            if (passes(chat(Expect.text(c, "title"), Expect.text(c, "text"))) == (Boolean) c.get("code")) {
                wrong.add((c.get("code") + ": " + c.get("title") + " / " + c.get("text")));
            }
        }
        Expect.that(texts.size() > 80 && wrong.isEmpty(), wrong.size() + " of " + texts.size() + " judged wrong: " + wrong);
        for (Object o : Expect.list(Expect.fixture("one-time-codes.json").get("apps"))) {
            Map<String, Object> a = Expect.map(o);
            Expect.equal(a.get("secret"), NotificationFilter.keepsToItself(Expect.text(a, "id"), Expect.text(a, "name")), a.get("id") + " / " + a.get("name"));
        }
    }

    void testBesideAWordMeansThreeWordsOnEitherSide() {
        Expect.that(!passes(chat("Bank", "Code eins zwei 123:456")), "the third word before");
        Expect.that(passes(chat("Bank", "Code eins zwei drei 123:456")), "the fourth");
        Expect.that(!passes(chat("Bank", "123:456 eins zwei Code")), "the third word behind");
        Expect.that(passes(chat("Bank", "123:456 eins zwei drei Code")), "the fourth");
        Expect.that(!passes(chat("Dein Code", "123:456 gilt kurz")), "title and text are read one after the other");
        Expect.that(!passes(chat("Code eins zwei drei vier", "123:456")), "a text without a letter");
    }

    void testDigitsNobodyElseKnowsAndHalvesOfCharacters() {
        // Beyond the shared list: digits outside the first 65,536 characters, and half a character between two groups.
        String adlam = new String(Character.toChars(0x1E951)) + new String(Character.toChars(0x1E952)) + new String(Character.toChars(0x1E953)) + new String(Character.toChars(0x1E954));
        Expect.that(!passes(chat("Bank", "Code " + adlam)), "another script");
        Expect.that(!passes(chat("Bank", "Code 12" + (char) 0xD83D + "34" + (char) 0xDE00 + "56")), "half a character shows nothing");
    }

    void testAVeryLongTextIsJudgedQuickly() {
        long from = System.nanoTime();
        Expect.that(passes(chat("Bank", "Code " + Expect.times("1 2-- ", 100_000))), "no code in there");
        Expect.that(passes(chat("Bank", "Code " + Expect.times("a1b2c3d4", 100_000))), "one endless word is no code");
        Expect.that(passes(chat("Bank", "Code " + Expect.times("12 / - ", 100_000))), "two signs between the groups");
        String far = "Code eins zwei drei vier ";
        Expect.that(passes(chat("Bank", far + Expect.times("1,2,3,4 x x x x ", 20_000))), "groups far from the word");
        Expect.that(passes(chat("Bank", far + Expect.times("12(", 60_000))), "one endless row of brackets");
        Expect.that(passes(chat("Bank", far + Expect.times("1", 300_000))), "one endless number");
        Expect.that(System.nanoTime() - from < 3_000_000_000L, "in proportion to its length");
    }

    void testDigitsOfTheSenderAreNoCodeOfTheText() {
        // As the host has it: only a text that looks like a code itself needs no word.
        Expect.that(passes(chat("0170 1234", "12")), "a phone number wrote a short number");
        Expect.that(passes(chat("Paket 123456", "5")), "digits in the title only");
        Expect.that(!passes(chat("0170 1234", "4711")), "the text is one");
        Posted p = chat("0170 1234", "12");
        p.longText = "445 566";
        Expect.that(!passes(p), "the long text is one");
    }

    void testACodeWhoseWordStandsFarBehindOrOnlyInTheLongTextStays() {
        Expect.that(!passes(chat("Bank", "123456 " + Expect.times("bla ", 90) + "Kennwort")), "the word after character 300");
        Posted p = chat("Bank", "123456 ist da");
        Expect.that(passes(p), "no word yet");
        p.longText = "123456 ist da\nNutze es als Passwort.";
        Expect.that(!passes(p), "the word only in the long text");
        p.longText = "etwas anderes";
        Notice n = NotificationFilter.notice(p, TEXTS, "id");
        Expect.that(!String.valueOf(n).contains("etwas anderes") && !"etwas anderes".equals(n.text()), "the long text itself never goes");
    }

    void testCodeAndPasswordAppsStayCompletely() {
        for (String pack : new String[] {"com.example.authenticator", "org.example.totp", "com.example.passwords", "de.example.passwortsafe", "com.example.mypass"}) {
            Expect.that(NotificationFilter.keepsToItself(pack, "X"), pack);
        }
        Expect.that(NotificationFilter.keepsToItself("com.example.x", "Mein Passwort-Safe"), "by its name");
        for (String pack : new String[] {"com.example.compass", "com.example.chat", "com.example.passage"}) {
            Expect.that(!NotificationFilter.keepsToItself(pack, "X"), pack);
        }
        Posted p = chat("Tresor", "offen");
        p.pack = "com.example.authenticator";
        Expect.that(!NotificationFilter.passes(p, new ShareChoice(List.of("com.example.authenticator"), true, true)), "even when it was chosen");
    }

    void testKindsThatNeverLeave() {
        Posted p = chat("a", "b");
        p.secret = true;
        Expect.that(!passes(p), "secret");
        p = chat("a", "b");
        p.ownUser = false;
        Expect.that(!passes(p), "work profile, private space, second user");
        p = chat("a", "b");
        p.ongoing = true;
        Expect.that(!passes(p), "ongoing");
        p = chat("a", "b");
        p.service = true;
        Expect.that(!passes(p), "foreground service");
        p = chat("a", "b");
        p.media = true;
        Expect.that(!passes(p), "media");
        p = chat("a", "b");
        p.progress = true;
        Expect.that(!passes(p), "progress");
        p = chat("a", "b");
        p.localOnly = true;
        Expect.that(!passes(p), "local only");
        p = chat("a", "b");
        p.groupSummary = true;
        Expect.that(!passes(p), "group summary");
        p = chat("a", "b");
        p.own = true;
        Expect.that(!passes(p), "EmberDeck's own");
        for (String category : new String[] {"transport", "service", "progress", "sys", "navigation", "call", "stopwatch", "location_sharing", "workout"}) {
            p = chat("a", "b");
            p.category = category;
            Expect.that(!passes(p), category);
        }
    }

    void testSilentOnesOnlyWhenAskedForAndThenQuiet() {
        Posted p = chat("a", "b");
        p.importance = Posted.IMPORTANCE_DEFAULT - 1;
        Expect.that(!passes(p), "silent stays");
        Expect.that(NotificationFilter.passes(p, QUIET_TOO), "asked for");
        Expect.that(NotificationFilter.notice(p, QUIET_TOO, "id").quiet(), "and no banner");
        p.importance = Posted.IMPORTANCE_UNKNOWN;
        Expect.that(!passes(p), "unknown counts as silent");
    }

    void testNameOnly() {
        Posted p = chat("Familie", "Essen");
        Notice n = NotificationFilter.notice(p, NAMES, "id");
        Expect.that(n.title() == null && n.text() == null, "name only is the start value");
        p.hidden = true;
        n = NotificationFilter.notice(p, TEXTS, "id");
        Expect.that(n.title() == null && n.text() == null, "what Android hides goes as name only");
        Expect.that(!NotificationFilter.passes(chat("Bank", "Code 123456"), NAMES), "a code does not even go as a name");
    }

    void testQuietAndKinds() {
        Posted p = chat("a", "b");
        p.before = true;
        Expect.that(NotificationFilter.notice(p, TEXTS, "id").quiet(), "was there before the listener");
        p = chat("a", "b");
        p.quietUpdate = true;
        Expect.that(NotificationFilter.notice(p, TEXTS, "id").quiet(), "an update without a sound");
        String[][] kinds = {{"msg", "message"}, {"email", "mail"}, {"missed_call", "missed"}, {"event", "calendar"}, {"reminder", "reminder"}, {"social", "social"}, {"promo", "other"}, {null, "other"}};
        for (String[] k : kinds) {
            p = chat("a", "b");
            p.category = k[0];
            Expect.equal(k[1], NotificationFilter.notice(p, TEXTS, "id").kind(), "kind of " + k[0]);
        }
    }
}
