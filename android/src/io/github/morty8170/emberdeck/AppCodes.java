package io.github.morty8170.emberdeck;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * Codes the app itself produced (E-APP-UNREACHABLE, E-APP-CABLE-PROOF, E-APP-HTTP, E-APP-RENDERER, E-APP-WEBVIEW-OLD, E-APP-NOTICE),
 * at most the last five, each with its time only. The page reads them through info() and reports them to the PC like its
 * start codes. Kept for the app's process (in memory, nothing on disk). Pure Java.
 */
final class AppCodes {
    static final String UNREACHABLE = "E-APP-UNREACHABLE";
    /** Something answered on the cable's loopback port but could not prove to be this PC (CableProof). */
    static final String CABLE_PROOF = "E-APP-CABLE-PROOF";
    /** EmberDeck answered the page itself with an HTTP error (403, 421 …). */
    static final String HTTP = "E-APP-HTTP";
    static final String RENDERER = "E-APP-RENDERER";
    static final String WEBVIEW_OLD = "E-APP-WEBVIEW-OLD";
    /** The PC refused a message with notifications twice: a fault in the app, sharing pauses until it starts again. */
    static final String NOTICE = "E-APP-NOTICE";
    private static final int LIMIT = 5;
    private static final ArrayDeque<Entry> ENTRIES = new ArrayDeque<>();

    record Entry(String code, long at) {
    }

    private AppCodes() {
    }

    static synchronized void note(String code, long at) {
        if (ENTRIES.size() == LIMIT) {
            ENTRIES.removeFirst();
        }
        ENTRIES.addLast(new Entry(code, at));
    }

    static synchronized List<Entry> recent() {
        return new ArrayList<>(ENTRIES);
    }

    static synchronized void clear() {
        ENTRIES.clear();
    }
}
