package io.github.morty8170.emberdeck;

import java.util.Objects;

/**
 * The cable's trust state (CableTrust.java) that four threads report on: the probe thread (connect, the 5-second check),
 * the WebView's request thread, the bridge thread (proof on every key access) and the UI thread (a failed cable request,
 * USB gone). A good proof counts only when no failure was recorded after it began (M-2); a document that lost the proof
 * while it protected a key stays doubted (I-A, M-3).
 */
final class CableTrustTest {
    void testStartsProvenAndAFailureCountsAtOnce() {
        CableTrust t = new CableTrust();
        check(t.proven(), "proven at start (nothing checked yet)");
        check(t.fail(t.begin(), 1, true), "a failure counts");
        check(!t.proven(), "not proven after a failure");
    }

    void testAGoodProofThatBeganBeforeTheLatestFailureIsIgnored() {
        CableTrust t = new CableTrust();
        long early = t.begin();
        t.fail(t.begin(), 1, true);
        check(!t.ok(early, 1000), "an older good proof does not count");
        check(!t.proven(), "still not proven");
        equal(0L, t.provenAt());
    }

    void testAGoodProofOverlappingALaterRecordedFailureIsIgnored() {
        CableTrust t = new CableTrust();
        long first = t.begin();
        long second = t.begin();
        // The first proof fails after the second began: the second's good answer may be older than that failure.
        t.fail(first, 1, true);
        check(!t.ok(second, 1000), "began before the failure was recorded");
        check(!t.proven(), "not proven");
        long third = t.begin();
        check(t.ok(third, 2000), "began after the failure");
        check(t.proven(), "proven again");
        equal(2000L, t.provenAt());
    }

    void testAFailureOfAProofThatBeganBeforeAnExemptionIsIgnored() {
        CableTrust t = new CableTrust();
        long before = t.begin();
        t.fail(t.begin(), 1, true);
        t.exempt();
        check(t.proven(), "an exempt document (EmberDeck's own pairing launch) counts as this PC");
        check(!t.fail(before, 2, false), "a result from before the exemption is outdated");
        check(t.proven(), "still proven");
        check(t.fail(t.begin(), 2, false), "a new failure counts");
        check(!t.proven(), "not proven");
    }

    void testOnlyADocumentThatProtectedAKeyIsDoubtedAndStaysSo() {
        CableTrust t = new CableTrust();
        check(!t.doubted(7), "nothing doubted at start");
        t.fail(t.begin(), 7, true);
        check(t.doubted(7), "document 7 lost the proof while it held a key");
        check(!t.doubted(8), "another document is not doubted");
        check(t.ok(t.begin(), 1000), "good again");
        check(t.doubted(7), "a good proof later does not clear the doubt of that document");
        t.fail(t.begin(), 9, false);
        check(!t.doubted(9), "a document without a key to protect is not doubted");
        check(t.doubted(7), "the earlier doubt stays");
    }

    void testAnIgnoredResultChangesNothing() {
        CableTrust t = new CableTrust();
        long old = t.begin();
        t.exempt();
        check(!t.fail(old, 3, true), "outdated failure");
        check(!t.doubted(3), "and no doubt from it");
        check(t.ok(t.begin(), 500), "fresh good proof");
        long stale = t.begin();
        t.fail(t.begin(), 3, false);
        check(!t.ok(stale, 900), "stale good proof");
        equal(500L, t.provenAt());
    }

    void testAnOlderDocumentNeverClearsTheDoubtOfANewerOne() {
        // Review FRA-M3: the doubt mark holds one document; a late report about an older page must not move it back.
        CableTrust t = new CableTrust();
        t.fail(t.begin(), 9, true);
        check(t.doubted(9), "page 9 doubted");
        t.fail(t.begin(), 8, true);
        check(t.doubted(9), "a late failure of page 8 leaves page 9 doubted");
        t.doubt(7);
        check(t.doubted(9), "a late doubt about page 7 too");
        t.doubt(10);
        check(t.doubted(10), "a newer page takes the mark");
    }

    void testADoubtWithoutAFailureLeavesTheCableProven() {
        // An overtaken good proof (M-4): the overtaking failure already took the proof away; the doubt adds no failure.
        CableTrust t = new CableTrust();
        check(t.ok(t.begin(), 700), "proven");
        t.doubt(4);
        check(t.doubted(4), "page 4 doubted");
        check(t.proven(), "still proven");
        equal(700L, t.provenAt());
    }

    private static void check(boolean condition, String what) {
        if (!condition) {
            throw new AssertionError(what);
        }
    }

    private static void equal(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("expected <" + expected + "> but was <" + actual + ">");
        }
    }
}
