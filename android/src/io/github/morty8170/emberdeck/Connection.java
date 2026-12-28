package io.github.morty8170.emberdeck;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Where the app loads EmberDeck's phone page from, and where it may go. Up to three ways to the same PC: the cable way
 * (adb reverse makes the PC's server reachable on the phone's loopback; the app always uses http://127.0.0.1:port/), the
 * PC's Wi-Fi address (http://private-IPv4:port/) and, since app 1.1, the "address for on the road" of EmberDeck's
 * optional remote access over a private VPN (http://tailnet-IPv4:port/ in 100.64/10, or http://name.ts.net:port/). The
 * order is cable, then Wi-Fi, then VPN: the first that answers is taken, and the app goes back to a better way as soon as
 * it answers again. Only these origins are ever loaded. Pure Java without Android classes, so
 * scripts/android/Test-AndroidLogic.ps1 tests it on the PC.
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
    /** The address for on the road: a host of digits and dots or of lower-case DNS letters, a port without leading zeros. */
    private static final Pattern VPN = Pattern.compile("http://([a-z0-9.-]{1,253}):([1-9][0-9]{3,4})/");
    private static final Pattern MANUAL_VPN = Pattern.compile("(?:http://)?([a-z0-9.-]{1,253}?)(?::([0-9]{1,5}))?/?");
    /** The longest DNS name. */
    private static final int NAME_LIMIT = 253;

    private Connection() {
    }

    /**
     * The address for on the road of EmberDeck's remote access over a private VPN: http://a.b.c.d:port/ with an address in
     * 100.64/10 (the tailnet's IPv4 range, no leading zeros) or http://&lt;machine&gt;.&lt;tailnet&gt;.ts.net:port/ (lower case, each
     * label 1-63 letters, digits or "-", at least four labels), port 1024-65535; nothing else (no user info, path, query,
     * IPv6 or another domain). The same rule as the PC's AndroidApp.ValidVpn.
     */
    static boolean validVpn(String url) {
        if (url == null) {
            return false;
        }
        Matcher m = VPN.matcher(url);
        return m.matches() && validPort(m.group(2)) && validVpnHost(m.group(1));
    }

    /** A tailnet IPv4 address (100.64/10) or a MagicDNS name ending in ".ts.net" (see validVpn). */
    static boolean validVpnHost(String host) {
        if (host == null || host.isEmpty() || host.length() > NAME_LIMIT) {
            return false;
        }
        if (host.matches("[0-9.]+")) {
            String[] parts = host.split("\\.", -1);
            if (parts.length != 4) {
                return false;
            }
            int[] octets = new int[4];
            for (int i = 0; i < 4; i++) {
                String part = parts[i];
                if (part.isEmpty() || part.length() > 3 || (part.length() > 1 && part.charAt(0) == '0')) {
                    return false;
                }
                octets[i] = Integer.parseInt(part);
                if (octets[i] > 255) {
                    return false;
                }
            }
            return octets[0] == 100 && (octets[1] & 0xC0) == 64;
        }
        if (!host.endsWith(".ts.net")) {
            return false;
        }
        String[] labels = host.split("\\.", -1);
        if (labels.length < 4) {
            return false;
        }
        for (String label : labels) {
            if (label.isEmpty() || label.length() > 63 || label.charAt(0) == '-' || label.charAt(label.length() - 1) == '-') {
                return false;
            }
            for (int i = 0; i < label.length(); i++) {
                char c = label.charAt(i);
                if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-')) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * What a person typed as "address for on the road" (an address or name, with or without port, or the whole address)
     * as http://host:port/ (default port {@code defaultPort}), or null when it is not an address of a private VPN.
     */
    static String normalizeVpn(String input, int defaultPort) {
        if (input == null) {
            return null;
        }
        Matcher m = MANUAL_VPN.matcher(input.trim().toLowerCase(Locale.ROOT));
        if (!m.matches()) {
            return null;
        }
        String url = "http://" + m.group(1) + ":" + (m.group(2) == null ? defaultPort : m.group(2)) + "/";
        return validVpn(url) ? url : null;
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
        return fromLaunch(url, lan, null, old);
    }

    /**
     * The profile after EmberDeck opened the app with the cable address, optionally the Wi-Fi address and (app 1.1)
     * the address for on the road. Any invalid value keeps {@code old}; a missing address means that way is gone (the PC
     * says what it has now).
     */
    static Profile fromLaunch(String url, String lan, String vpn, Profile old) {
        if (!launchAccepted(url, lan, vpn)) {
            return old;
        }
        Matcher m = CABLE.matcher(url);
        if (!m.matches()) {
            return old;
        }
        return new Profile(Integer.parseInt(m.group(2)), emptyToNull(lan), emptyToNull(vpn));
    }

    /**
     * The profile after the PC's signed-in session named its address for on the road (app 1.1: the page checked the
     * session's MAC and passes it through AppBridge.setVpn): a valid address of the same port becomes the profile's
     * {@code vpn}, an empty one removes it (the PC switched it off). Anything else, or no profile, changes nothing
     * ({@code p} itself is answered, also when nothing differs).
     */
    static Profile withSessionVpn(Profile p, String url) {
        if (p == null || url == null) {
            return p;
        }
        if (url.isEmpty()) {
            return p.vpn() == null ? p : new Profile(p.port(), p.lan(), null);
        }
        Matcher m = VPN.matcher(url);
        if (!validVpn(url) || !m.matches() || Integer.parseInt(m.group(2)) != p.port()) {
            return p;
        }
        return url.equals(p.vpn()) ? p : new Profile(p.port(), p.lan(), url);
    }

    /** The profile from the set-up screen's Wi-Fi address (the cable way uses the same port), or null. */
    static Profile fromManual(String input) {
        return fromManual(input, null);
    }

    /**
     * The profile from the set-up screen: the Wi-Fi address and the address for on the road, each optional but not both
     * empty; null when one that was typed is not valid. The cable way uses the Wi-Fi address's port (without one, the
     * other's), and an address for on the road without a port takes it as well.
     */
    static Profile fromManual(String lanInput, String vpnInput) {
        boolean noLan = blank(lanInput);
        boolean noVpn = blank(vpnInput);
        if (noLan && noVpn) {
            return null;
        }
        String lan = noLan ? null : normalizeLan(lanInput);
        if (!noLan && lan == null) {
            return null;
        }
        int port = DEFAULT_PORT;
        if (lan != null) {
            Matcher m = LAN.matcher(lan);
            if (!m.matches()) {
                return null;
            }
            port = Integer.parseInt(m.group(5));
        }
        String vpn = noVpn ? null : normalizeVpn(vpnInput, port);
        if (!noVpn && vpn == null) {
            return null;
        }
        if (lan == null) {
            Matcher m = VPN.matcher(vpn);
            if (!m.matches()) {
                return null;
            }
            port = Integer.parseInt(m.group(2));
        }
        return new Profile(port, lan, vpn);
    }

    /** True when EmberDeck's launch values are all valid (only then does the app take them, a pairing code included). */
    static boolean launchAccepted(String url, String lan) {
        return launchAccepted(url, lan, null);
    }

    /** Like launchAccepted(url, lan), with the address for on the road (app 1.1; empty or missing: none). */
    static boolean launchAccepted(String url, String lan, String vpn) {
        return validCableUrl(url) && (blank(lan) || validLan(lan)) && (blank(vpn) || validVpn(vpn));
    }

    private static boolean blank(String text) {
        return text == null || text.trim().isEmpty();
    }

    private static String emptyToNull(String text) {
        return blank(text) ? null : text;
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
     * Whether typed addresses keep the stored key (ruling R22): only when every typed address is exactly the trusted
     * profile's own address of that kind (as EmberDeck sent it over the cable: the Wi-Fi address, the address for on the
     * road) on the same port. Any other address is a new, unpaired PC.
     */
    static boolean typedKeepsKey(Profile trusted, Profile typed) {
        if (trusted == null || typed == null || trusted.port() != typed.port() || (typed.lan() == null && typed.vpn() == null)) {
            return false;
        }
        boolean lan = typed.lan() == null || typed.lan().equals(trusted.lan());
        boolean vpn = typed.vpn() == null || typed.vpn().equals(trusted.vpn());
        return lan && vpn;
    }

    /**
     * Whether typed addresses are also proven to be the paired PC's, so the notifications may go there. Not while the
     * profile comes from a launch whose PC has proved nothing yet: then the launch filled the fields, not the person.
     */
    static boolean typedProves(Profile trusted, Profile typed, boolean launchOpen) {
        return !launchOpen && typedKeepsKey(trusted, typed);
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
     * The network ways to try, in order, when the cable does not answer: the Wi-Fi address, then the address for on the
     * road (each only when the profile has it). The first one that answers is loaded (MainActivity.connect).
     */
    static java.util.List<String> networkWays(Profile p) {
        java.util.List<String> ways = new java.util.ArrayList<>(2);
        if (p != null && p.lan() != null) {
            ways.add(p.lan());
        }
        if (p != null && p.vpn() != null) {
            ways.add(p.vpn());
        }
        return ways;
    }

    /** True for the origin of the profile's address for on the road (http://host:port of Profile.vpn). */
    static boolean isVpnOrigin(Profile p, String origin) {
        return p != null && p.vpn() != null && origin != null && origin.equals(originOf(p.vpn()));
    }

    /** The way the shown page came ("cable", "vpn" or "wifi"; the bridge's info and the PC's diagnosis read it). */
    static String via(Profile p, String origin) {
        return isCableOrigin(origin) ? "cable" : isVpnOrigin(p, origin) ? "vpn" : "wifi";
    }

    /**
     * While the address for on the road is shown, whether the Wi-Fi address should be tried again (it is the better way:
     * no VPN in between). Only when the profile has one.
     */
    static boolean preferLan(Profile p, String origin) {
        return isVpnOrigin(p, origin) && p.lan() != null;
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
        return p == null || (!cableAllowed(keyStored, pairingLaunch) && p.lan() == null && p.vpn() == null);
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

    /** True only for http addresses of the profile's origins (cable, Wi-Fi and the address for on the road), compared exactly. */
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
        if (authority.isEmpty()) {
            return false;
        }
        if (authority.equals("127.0.0.1:" + p.port())) {
            return true;
        }
        return authority.equals(authorityOf(p.lan())) || authority.equals(authorityOf(p.vpn()));
    }

    /** "host:port" of a profile address ("http://host:port/"), or "" for none (never equal to a real authority). */
    private static String authorityOf(String address) {
        return address == null ? "" : address.substring("http://".length(), address.length() - 1);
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
