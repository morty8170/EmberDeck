package io.github.morty8170.emberdeck;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Where the app loads EmberDeck's phone page from, and where it may go. Two ways to the same PC: the cable way
 * (adb reverse makes the PC's server reachable on the phone's loopback; the app always uses http://127.0.0.1:port/) and
 * the PC's Wi-Fi address (http://private-IPv4:port/). The cable is preferred whenever it answers. Only these two origins
 * are ever loaded. Pure Java without Android classes, so scripts/android/Test-AndroidLogic.ps1 tests it on the PC.
 *
 * <p>Why 127.0.0.1 and never "localhost" (review FRA, loopback split): an older adbd lets adb reverse listen on IPv4
 * loopback only, while the WebView resolves "localhost" itself with ::1 first. Another app listening on [::1]:port would
 * then get the WebView's pages while every cable proof (HttpURLConnection, 127.0.0.1) reaches the PC. With the address
 * literal the WebView and the proofs always reach the same listener. Since ruling R44 the PC's launch says 127.0.0.1
 * itself (and its reverse rule listens on the phone's 127.0.0.1 only); an older EmberDeck may still say localhost, which
 * canonicalCableUrl rewrites.
 */
final class Connection {
    /** EmberDeck's default port for phones and tablets (RemoteConfig on the PC). */
    static final int DEFAULT_PORT = 47823;
    /** Oldest Android System WebView (major version) the phone page is tested with. */
    static final int MIN_WEBVIEW = 122;

    // Ports without leading zeros: one spelling per address (the origin is compared as text).
    private static final Pattern CABLE = Pattern.compile("http://(localhost|127\\.0\\.0\\.1):([1-9][0-9]{3,4})/(#pair=[A-Za-z0-9_-]{1,128})?");
    private static final Pattern LAN = Pattern.compile("http://([0-9]{1,3})\\.([0-9]{1,3})\\.([0-9]{1,3})\\.([0-9]{1,3}):([1-9][0-9]{3,4})/");
    private static final Pattern MANUAL = Pattern.compile("(?:http://)?([0-9]{1,3}(?:\\.[0-9]{1,3}){3})(?::([0-9]{1,5}))?/?");

    private Connection() {
    }

    /**
     * EmberDeck's own cable address: http://localhost:port/ or http://127.0.0.1:port/ (port 1024-65535), optionally
     * with the pairing fragment #pair=code; no user info, no other path, no query.
     */
    static boolean validCableUrl(String url) {
        if (url == null) {
            return false;
        }
        Matcher m = CABLE.matcher(url);
        return m.matches() && validPort(m.group(2));
    }

    /**
     * EmberDeck's cable address (validCableUrl) as the app uses it: http://127.0.0.1:port/ with the same fragment, also
     * when the PC's launch says localhost; null for anything else.
     */
    static String canonicalCableUrl(String url) {
        if (!validCableUrl(url)) {
            return null;
        }
        return url.startsWith("http://localhost:") ? "http://127.0.0.1:" + url.substring("http://localhost:".length()) : url;
    }

    /** A Wi-Fi address of the PC: http://a.b.c.d:port/ with a private (RFC 1918) IPv4 address and port 1024-65535. */
    static boolean validLan(String url) {
        if (url == null) {
            return false;
        }
        Matcher m = LAN.matcher(url);
        if (!m.matches() || !validPort(m.group(5))) {
            return false;
        }
        int[] octets = new int[4];
        for (int i = 0; i < 4; i++) {
            String part = m.group(i + 1);
            if (part.length() > 1 && part.charAt(0) == '0') {
                return false;
            }
            octets[i] = Integer.parseInt(part);
            if (octets[i] > 255) {
                return false;
            }
        }
        return octets[0] == 10
                || (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31)
                || (octets[0] == 192 && octets[1] == 168);
    }

    /**
     * What a person typed as "Wi-Fi address of the PC" (a.b.c.d, a.b.c.d:port or the whole address) as
     * http://a.b.c.d:port/ (default port 47823), or null when it is not a private address.
     */
    static String normalizeLan(String input) {
        if (input == null) {
            return null;
        }
        Matcher m = MANUAL.matcher(input.trim().toLowerCase(Locale.ROOT));
        if (!m.matches()) {
            return null;
        }
        String url = "http://" + m.group(1) + ":" + (m.group(2) == null ? DEFAULT_PORT : m.group(2)) + "/";
        return validLan(url) ? url : null;
    }

    /**
     * The profile after EmberDeck opened the app (explicit intent: the cable address, optionally the Wi-Fi address).
     * Any invalid value keeps {@code old}; a missing Wi-Fi address means the cable way only.
     */
    static Profile fromLaunch(String url, String lan, Profile old) {
        if (!validCableUrl(url)) {
            return old;
        }
        if (lan != null && !lan.isEmpty() && !validLan(lan)) {
            return old;
        }
        Matcher m = CABLE.matcher(url);
        if (!m.matches()) {
            return old;
        }
        return new Profile(Integer.parseInt(m.group(2)), lan == null || lan.isEmpty() ? null : lan);
    }

    /** The profile from the set-up screen's Wi-Fi address (the cable way uses the same port), or null. */
    static Profile fromManual(String input) {
        String lan = normalizeLan(input);
        if (lan == null) {
            return null;
        }
        Matcher m = LAN.matcher(lan);
        return m.matches() ? new Profile(Integer.parseInt(m.group(5)), lan) : null;
    }

    /** True when EmberDeck's launch values are all valid (only then does the app take them, a pairing code included). */
    static boolean launchAccepted(String url, String lan) {
        return validCableUrl(url) && (lan == null || lan.isEmpty() || validLan(lan));
    }

    /** "http://host:port" of an http address, or null for anything else (about:blank, null). */
    static String originOf(String url) {
        if (url == null || !url.startsWith("http://")) {
            return null;
        }
        for (int i = "http://".length(); i < url.length(); i++) {
            char c = url.charAt(i);
            if (c == '/' || c == '?' || c == '#') {
                return url.substring(0, i);
            }
        }
        return url;
    }

    /** True for the cable way's origin (http://127.0.0.1:port; never localhost, see the class comment). */
    static boolean isCableOrigin(String origin) {
        return origin != null && origin.startsWith("http://127.0.0.1:");
    }

    /**
     * Whether a typed Wi-Fi address keeps the stored key (ruling R22): only when it is exactly the trusted profile's own
     * Wi-Fi address (as EmberDeck sent it over the cable). Any other address is a new, unpaired PC.
     */
    static boolean typedKeepsKey(Profile trusted, Profile typed) {
        return trusted != null && typed != null && trusted.lan() != null && trusted.lan().equals(typed.lan()) && trusted.port() == typed.port();
    }

    /** The cable address of a port. */
    static String cableUrl(int port) {
        return "http://127.0.0.1:" + port + "/";
    }

    /**
     * The address to load: the cable way when it answers, otherwise the Wi-Fi address; null without a profile (set-up
     * screen) or without any way (reconnect screen).
     */
    static String start(Profile p, boolean cableReachable) {
        if (p == null) {
            return null;
        }
        if (cableReachable) {
            return cableUrl(p.port());
        }
        return p.lan();
    }

    /**
     * Whether the app may try the cable way at all (review RA I-1): with a stored key (the cable proof then decides) or
     * for EmberDeck's own pairing launch (the PC opens it only with its adb reverse rule in place). Without a key any app
     * on the phone could be listening on the loopback port and nothing tells it apart from the PC: such a phone takes the
     * Wi-Fi address (short-code pairing) and is never pulled over to the cable.
     */
    static boolean cableAllowed(boolean keyStored, boolean pairingLaunch) {
        return keyStored || pairingLaunch;
    }

    /**
     * True when no way is left to try: no profile, or neither the cable (cableAllowed) nor a Wi-Fi address. The set-up
     * screen then says how to connect (open the app through EmberDeck on the PC, or type the Wi-Fi address).
     */
    static boolean needsSetup(Profile p, boolean keyStored, boolean pairingLaunch) {
        return p == null || (!cableAllowed(keyStored, pairingLaunch) && p.lan() == null);
    }

    /**
     * Whether a pairing launch kept in the prefs across a restart after a cable gap (review FRA-M2) may be loaded by the
     * new process: EmberDeck's own pairing address (validCableUrl with #pair=), accepted at {@code at} (elapsedRealtime,
     * the same clock across processes) and younger than {@code validMs}.
     */
    static boolean carriedPairUsable(String url, long at, long now, long validMs) {
        return validCableUrl(url) && url.contains("#pair=") && at >= 0 && now >= at && now - at < validMs;
    }

    /**
     * How long the page of a pairing launch is trusted without a key of its own (review FRA-I1): as long as the PC's
     * pairing can still finish. The cable secret takes a pair frame for 120 s from before the launch
     * (RemotePairing.QrLifetime), the person at the PC then has up to 2 minutes to confirm
     * (RemoteServer.PairConfirmTimeout), and the page saves its key a few seconds after "paired": 250 s, so a slow
     * confirmation never leaves an orphan device. AndroidBuildTests ties the value to the PC's constants.
     */
    static final long PAIR_TRUST_MS = 250_000;

    /**
     * Whether the pairing page of the launch accepted at {@code launchAt} (elapsedRealtime) may still trust the cable
     * without a proof at {@code now}: only within PAIR_TRUST_MS. After it a bare HEAD answer counts for nothing - it
     * could come from any app that took the port once the PC's adb reverse rule went away.
     */
    static boolean pairTrustOpen(long launchAt, long now) {
        return launchAt >= 0 && now >= launchAt && now - launchAt < PAIR_TRUST_MS;
    }

    /**
     * Without a key of the page's own, whether a request to the cable may go out for the shown document: only for the
     * page of EmberDeck's own pairing launch within its window (pairTrustOpen), bound to the cable's origin (RA I-1).
     */
    static boolean cableRequestWithoutKey(String boundOrigin, boolean pairingPage) {
        return pairingPage && isCableOrigin(boundOrigin);
    }

    /**
     * True for the script fetch of a service worker registration or update: the Service Worker spec sends it with the
     * request header "Service-Worker: script" (review RA I-3: the app refuses every service worker).
     */
    static boolean serviceWorkerScript(java.util.Map<String, String> headers) {
        if (headers == null) {
            return false;
        }
        for (String name : headers.keySet()) {
            if ("service-worker".equalsIgnoreCase(name)) {
                return true;
            }
        }
        return false;
    }

    /** True only for http addresses of the profile's two origins (cable and Wi-Fi), compared exactly. */
    static boolean allowedNavigation(Profile p, String url) {
        if (p == null || url == null || !url.startsWith("http://")) {
            return false;
        }
        int end = url.length();
        for (int i = "http://".length(); i < url.length(); i++) {
            char c = url.charAt(i);
            if (c == '/' || c == '?' || c == '#') {
                end = i;
                break;
            }
        }
        String authority = url.substring("http://".length(), end);
        if (authority.equals("127.0.0.1:" + p.port())) {
            return true;
        }
        if (p.lan() == null) {
            return false;
        }
        String lanAuthority = p.lan().substring("http://".length(), p.lan().length() - 1);
        return authority.equals(lanAuthority);
    }

    /** True when the Android System WebView's major version (versionName "124.0.6367.82") is at least 122. */
    static boolean webViewRecentEnough(String versionName) {
        if (versionName == null) {
            return false;
        }
        int dot = versionName.indexOf('.');
        String major = dot < 0 ? versionName : versionName.substring(0, dot);
        if (major.isEmpty() || major.length() > 6) {
            return false;
        }
        for (int i = 0; i < major.length(); i++) {
            if (!Character.isDigit(major.charAt(i))) {
                return false;
            }
        }
        return Integer.parseInt(major) >= MIN_WEBVIEW;
    }

    private static boolean validPort(String port) {
        int value = Integer.parseInt(port);
        return value >= 1024 && value <= 65535;
    }
}
