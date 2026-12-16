package io.github.morty8170.emberdeck;

/**
 * Whether the cable (http://localhost:port) is proven to be this PC right now, kept in order although four threads
 * report on it: the probe thread (connect, the 5-second check), the WebView's request thread (a main-frame load's own
 * proof), the bridge thread (every key access proves afresh) and the UI thread (a failed cable request, USB gone).
 *
 * <p>Every proof takes a ticket when it starts ({@link #begin}). A failure counts at once. A good result counts only when
 * no failure was recorded after its ticket was taken: a proof that began before the cable failed says nothing about the
 * cable now. {@link #exempt} starts a document whose cable needs no proof (EmberDeck's own pairing launch, a phone
 * without a key); results of proofs that began before it are outdated. The document shown when the cable failed while it
 * protected a key stays doubted for good: it never gets the key again, and the app replaces it with a fresh load once the
 * cable proves again (MainActivity). Pure Java (no Android classes), tested on the PC (CableTrustTest).
 */
final class CableTrust {
    private long clock;
    private long lastFailure;
    private long epoch;
    private boolean proven = true;
    private long provenAt;
    private boolean anyDoubted;
    private int doubted;

    /** The ticket of a proof that starts now. */
    synchronized long begin() {
        return ++clock;
    }

    /**
     * A good proof that began with {@code ticket} (or, for a document without a key to protect, a cable that answers):
     * true when it counts, false when a failure was recorded since it began or it is older than the latest exemption.
     */
    synchronized boolean ok(long ticket, long now) {
        if (ticket <= lastFailure || ticket <= epoch) {
            return false;
        }
        proven = true;
        provenAt = now;
        return true;
    }

    /**
     * Anything but a good proof (busy, wrong, timed out, gone, a failed cable request, USB gone) for {@code document}:
     * not proven from now on, and that document is doubted when it protected a key. False (nothing changes) for a proof
     * that began before the latest exemption.
     */
    synchronized boolean fail(long ticket, int document, boolean protects) {
        if (ticket <= epoch) {
            return false;
        }
        lastFailure = ++clock;
        proven = false;
        if (protects) {
            doubt(document);
        }
        return true;
    }

    /**
     * {@code document} did not get its key although it would have (an overtaken good proof, M-4): doubted like a document
     * that lived through a failure, without recording a failure (the overtaking one already took the proof away). The
     * mark only moves forward: a late report about an older document never clears a newer one's doubt (FRA-M3).
     */
    synchronized void doubt(int document) {
        if (!anyDoubted || document > doubted) {
            anyDoubted = true;
            doubted = document;
        }
    }

    /** A new document whose cable needs no proof: proven, and results of proofs that began before are outdated. */
    synchronized void exempt() {
        epoch = ++clock;
        proven = true;
    }

    synchronized boolean proven() {
        return proven;
    }

    /** When the latest good proof that counted arrived (elapsed milliseconds), 0 before the first. */
    synchronized long provenAt() {
        return provenAt;
    }

    /** True for the document that lost the proof while it protected a key (the latest such document). */
    synchronized boolean doubted(int document) {
        return anyDoubted && doubted == document;
    }
}
