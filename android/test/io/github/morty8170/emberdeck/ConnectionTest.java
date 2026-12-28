package io.github.morty8170.emberdeck;

import java.util.Objects;

/**
 * Connection rules of the app (Connection.java): which addresses it loads, which way it chooses and where it may
 * navigate. Private addresses here are artificial test values (a LAN address is what the rule is about).
 */
final class ConnectionTest {
    /** The other tests take their sample addresses from here (the only place the address scanner knows them). */
    static final String LAN = "http://192.168.1.10:47823/";
    static final String NEIGHBOUR = "http://192.168.1.11:47823/";
    /** An artificial address for on the road (the tailnet's IPv4 range) and an artificial MagicDNS name. */
    static final String VPN = "http://100.101.102.103:47823/";
    private static final String VPN_NAME = "http://pc.example-tailnet.ts.net:47823/";

    void testTheSessionGivesAndTakesTheAddressForOnTheRoadOfTheSamePort() {
        Profile home = new Profile(47823, LAN);
        Profile road = Connection.withSessionVpn(home, VPN);
        check(VPN.equals(road.vpn()) && LAN.equals(road.lan()) && road.port() == 47823, "a session's VPN address becomes the profile's");
        check(Connection.withSessionVpn(road, VPN) == road, "the same address changes nothing");
        check(VPN_NAME.equals(Connection.withSessionVpn(road, VPN_NAME).vpn()), "a MagicDNS name of the same port");
        check(Connection.withSessionVpn(road, "").vpn() == null, "switched off: the address goes");
        check(Connection.withSessionVpn(home, "") == home, "nothing to remove");
        check(Connection.withSessionVpn(home, "http://100.101.102.103:47824/") == home, "another port is not this PC's");
        check(Connection.withSessionVpn(home, LAN) == home, "a Wi-Fi address is no address for on the road");
        check(Connection.withSessionVpn(home, "http://evil.example:47823/") == home, "another host");
        check(Connection.withSessionVpn(home, null) == home, "null");
        check(Connection.withSessionVpn(null, VPN) == null, "no PC known yet");
    }

    void testTheAddressForOnTheRoadIsOnlyATailnetAddressOrATsNetName() {
        check(Connection.validVpn(VPN), "tailnet IPv4");
        check(Connection.validVpn("http://100.64.0.1:1024/"), "first block of the range");
        check(Connection.validVpn("http://100.127.255.254:65535/"), "last block of the range");
        check(Connection.validVpn(VPN_NAME), "MagicDNS name");
        check(!Connection.validVpn("http://100.63.255.255:47823/"), "below the range");
        check(!Connection.validVpn("http://100.128.0.1:47823/"), "above the range");
        check(!Connection.validVpn(LAN), "a Wi-Fi address is not the VPN");
        check(!Connection.validVpn("http://127.0.0.1:47823/"), "loopback");
        check(!Connection.validVpn("http://8.8.8.8:47823/"), "public");
        check(!Connection.validVpn("https://100.101.102.103:47823/"), "https");
        check(!Connection.validVpn("http://100.101.102.103:47823/x"), "another path");
        check(!Connection.validVpn("http://100.101.102.103:80/"), "port below 1024");
        check(!Connection.validVpn("http://100.101.102.103:047823/"), "leading zero in the port");
        check(!Connection.validVpn("http://100.101.102.0103:47823/"), "leading zero in an octet");
        check(!Connection.validVpn("http://user@100.101.102.103:47823/"), "userinfo");
        check(!Connection.validVpn("http://PC.example-tailnet.ts.net:47823/"), "upper case");
        check(!Connection.validVpn("http://tailnet.ts.net:47823/"), "too few labels");
        check(!Connection.validVpn("http://pc.example-tailnet.ts.net.evil.example:47823/"), "another domain behind");
        check(!Connection.validVpn("http://-pc.example-tailnet.ts.net:47823/"), "label starting with -");
        check(!Connection.validVpn("http://[fd7a:115c:a1e0::1]:47823/"), "IPv6");
        check(!Connection.validVpn(null), "null");
    }

    void testTypedAddressForOnTheRoad() {
        equal(VPN, Connection.normalizeVpn("100.101.102.103", 47823));
        equal("http://100.101.102.103:47901/", Connection.normalizeVpn("100.101.102.103:47901", 47823));
        equal(VPN_NAME, Connection.normalizeVpn(" http://PC.Example-Tailnet.ts.net:47823/ ", 47823));
        equal(VPN_NAME, Connection.normalizeVpn("pc.example-tailnet.ts.net", 47823));
        equal(null, Connection.normalizeVpn("192.168.1.10", 47823));
        equal(null, Connection.normalizeVpn("evil.example", 47823));
        equal(null, Connection.normalizeVpn("", 47823));
        // Both fields of the set-up screen: each optional, not both empty; the cable uses the Wi-Fi address's port.
        equal(new Profile(47823, LAN, VPN), Connection.fromManual("192.168.1.10:47823", "100.101.102.103"));
        equal(new Profile(47823, null, VPN), Connection.fromManual("", "100.101.102.103"));
        equal(new Profile(47901, null, "http://100.101.102.103:47901/"), Connection.fromManual(null, "100.101.102.103:47901"));
        equal(new Profile(47823, LAN), Connection.fromManual("192.168.1.10", " "));
        equal(null, Connection.fromManual("", ""));
        equal(null, Connection.fromManual("192.168.1.10", "evil.example"));
        equal(null, Connection.fromManual("8.8.8.8", "100.101.102.103"));
    }

    void testTheLaunchCarriesTheAddressForOnTheRoad() {
        Profile old = new Profile(47823, LAN);
        check(Connection.launchAccepted("http://127.0.0.1:47823/#pair=AbCd", LAN, VPN), "cable, Wi-Fi and VPN");
        check(Connection.launchAccepted("http://127.0.0.1:47823/", null, VPN), "cable and VPN");
        check(!Connection.launchAccepted("http://127.0.0.1:47823/", LAN, "http://192.168.1.11:47823/"), "a Wi-Fi address as VPN");
        check(!Connection.launchAccepted("http://127.0.0.1:47823/", LAN, "http://evil.example:47823/"), "a foreign host as VPN");
        equal(new Profile(47823, LAN, VPN), Connection.fromLaunch("http://127.0.0.1:47823/", LAN, VPN, old));
        equal(old, Connection.fromLaunch("http://127.0.0.1:47823/", LAN, "http://8.8.8.8:47823/", old));
        // The PC's launch says what it has now: no VPN address given, none kept.
        equal(new Profile(47823, LAN, null), Connection.fromLaunch("http://127.0.0.1:47823/", LAN, null, new Profile(47823, LAN, VPN)));
        equal(new Profile(47823, LAN, null), Connection.fromLaunch("http://127.0.0.1:47823/", LAN, "", old));
    }

    void testTheOrderIsCableThenWifiThenVpn() {
        Profile all = new Profile(47823, LAN, VPN);
        equal("http://127.0.0.1:47823/", Connection.start(all, true));
        equal(java.util.List.of(LAN, VPN), Connection.networkWays(all));
        equal(java.util.List.of(VPN), Connection.networkWays(new Profile(47823, null, VPN)));
        equal(java.util.List.of(LAN), Connection.networkWays(new Profile(47823, LAN)));
        equal(java.util.List.of(), Connection.networkWays(new Profile(47823, null)));
        equal(java.util.List.of(), Connection.networkWays(null));
        // On the VPN the Wi-Fi address is tried again (the better way); on the Wi-Fi or the cable nothing to prefer.
        check(Connection.preferLan(all, "http://100.101.102.103:47823"), "on the VPN with a Wi-Fi address");
        check(!Connection.preferLan(new Profile(47823, null, VPN), "http://100.101.102.103:47823"), "on the VPN without a Wi-Fi address");
        check(!Connection.preferLan(all, "http://192.168.1.10:47823"), "on the Wi-Fi");
        check(!Connection.preferLan(all, "http://127.0.0.1:47823"), "on the cable");
        equal("vpn", Connection.via(all, "http://100.101.102.103:47823"));
        equal("wifi", Connection.via(all, "http://192.168.1.10:47823"));
        equal("cable", Connection.via(all, "http://127.0.0.1:47823"));
        // A VPN address alone is a way: no set-up screen without a key.
        check(!Connection.needsSetup(new Profile(47823, null, VPN), false, false), "the VPN way pairs with the short code");
        check(Connection.needsSetup(new Profile(47823, null, null), false, false), "no way at all");
    }

    void testNavigationIncludesTheVpnOriginAndNothingElse() {
        Profile p = new Profile(47823, LAN, VPN);
        check(Connection.allowedNavigation(p, "http://100.101.102.103:47823/assets/a.js"), "VPN origin");
        check(Connection.allowedNavigation(p, LAN), "LAN origin");
        check(!Connection.allowedNavigation(p, "http://100.101.102.104:47823/"), "another tailnet host");
        check(!Connection.allowedNavigation(p, "http://100.101.102.103:47824/"), "another port");
        check(!Connection.allowedNavigation(p, "http://100.101.102.103:47823@example.com/"), "userinfo trick");
        check(!Connection.allowedNavigation(new Profile(47823, LAN), "http://100.101.102.103:47823/"), "no VPN in the profile");
        check(!Connection.allowedNavigation(new Profile(47823, null), "http:///x"), "an empty authority never matches a missing address");
        Profile named = new Profile(47823, null, VPN_NAME);
        check(Connection.allowedNavigation(named, "http://pc.example-tailnet.ts.net:47823/"), "MagicDNS origin");
        check(!Connection.allowedNavigation(named, "http://pc.example-tailnet.ts.net.evil.example:47823/"), "look-alike");
    }

    void testTypedAddressesKeepTheKeyOnlyWhenTheyAreTheTrustedOnes() {
        Profile trusted = new Profile(47823, LAN, VPN);
        check(Connection.typedKeepsKey(trusted, Connection.fromManual("192.168.1.10:47823", "100.101.102.103")), "both trusted");
        check(Connection.typedKeepsKey(trusted, Connection.fromManual("", "100.101.102.103")), "only the trusted VPN address");
        check(!Connection.typedKeepsKey(trusted, Connection.fromManual("192.168.1.10:47823", "100.101.102.104")), "another VPN address");
        check(!Connection.typedKeepsKey(new Profile(47823, LAN), Connection.fromManual("", "100.101.102.103")), "no trusted VPN address");
    }

    void testAcceptsLocalhostWithPairFragment() {
        check(Connection.validCableUrl("http://localhost:47823/#pair=AbCdEfGhIjKlMnOpQrStUv"), "localhost with #pair=");
        check(Connection.validCableUrl("http://localhost:47823/#pair=a_-9"), "#pair= with - and _");
        check(Connection.validCableUrl("http://localhost:47823/"), "localhost without fragment");
        check(Connection.validCableUrl("http://127.0.0.1:49401/"), "127.0.0.1");
    }

    void testRejectsForeignHostAndUserinfo() {
        check(!Connection.validCableUrl("http://evil.example/"), "foreign host");
        check(!Connection.validCableUrl("http://a@localhost:47823/"), "userinfo");
        check(!Connection.validCableUrl("http://localhost:47823@example.com/"), "userinfo after the port");
        check(!Connection.validCableUrl("http://localhost.evil.example:47823/"), "look-alike host");
        check(!Connection.validCableUrl("https://localhost:47823/"), "https");
        check(!Connection.validCableUrl("http://localhost:47823/x"), "another path");
        check(!Connection.validCableUrl("http://localhost:47823/?a=1"), "query");
        check(!Connection.validCableUrl("http://localhost:47823/#pair="), "empty pair code");
        check(!Connection.validCableUrl("http://localhost:47823/#other=1"), "other fragment");
        check(!Connection.validCableUrl("http://localhost:80/"), "port below 1024");
        check(!Connection.validCableUrl("http://localhost:70000/"), "port above 65535");
        check(!Connection.validCableUrl(null), "null");
    }

    void testRejectsPublicLan() {
        check(!Connection.validLan("http://8.8.8.8:47823/"), "public address");
        check(Connection.validLan(LAN), "192.168.x.x");
        check(Connection.validLan("http://10.0.2.2:47823/"), "10.x.x.x");
        check(Connection.validLan("http://172.16.0.5:47823/"), "172.16.x.x");
        check(!Connection.validLan("http://172.32.0.5:47823/"), "172.32 is public");
        check(!Connection.validLan("http://127.0.0.1:47823/"), "loopback is not the Wi-Fi way");
        check(!Connection.validLan("http://192.168.1.10:80/"), "port below 1024");
        check(!Connection.validLan("http://192.168.1.10:47823/x"), "another path");
        check(!Connection.validLan("http://192.168.001.10:47823/"), "leading zero");
        check(!Connection.validLan("http://192.168.1.300:47823/"), "octet above 255");
        check(!Connection.validLan("http://user@192.168.1.10:47823/"), "userinfo");
        check(!Connection.validLan("https://192.168.1.10:47823/"), "https");
        check(!Connection.validLan(null), "null");
    }

    void testPrefersCableWhenReachable() {
        equal("http://127.0.0.1:47823/", Connection.start(new Profile(47823, LAN), true));
        equal("http://127.0.0.1:47823/", Connection.start(new Profile(47823, null), true));
    }

    void testTheCableOriginIsTheIpv4LoopbackAddress() {
        // Review FRA (loopback split): adb reverse may listen on IPv4 loopback only (older adbd), while the WebView resolves
        // "localhost" itself, ::1 first - another app on [::1]:port would get the pages while the proofs (127.0.0.1) reach
        // the PC. The app therefore uses http://127.0.0.1:port everywhere; the PC's launch may still say localhost.
        equal("http://127.0.0.1:47823/", Connection.cableUrl(47823));
        equal("http://127.0.0.1:47823/#pair=AbCd", Connection.canonicalCableUrl("http://localhost:47823/#pair=AbCd"));
        equal("http://127.0.0.1:47823/", Connection.canonicalCableUrl("http://localhost:47823/"));
        equal("http://127.0.0.1:49401/", Connection.canonicalCableUrl("http://127.0.0.1:49401/"));
        equal(null, Connection.canonicalCableUrl("http://evil.example/"));
        equal(null, Connection.canonicalCableUrl(null));
        check(!Connection.isCableOrigin("http://localhost:47823"), "localhost is never the app's cable origin");
        check(!Connection.allowedNavigation(new Profile(47823, LAN), "http://localhost:47823/"), "nor a profile origin");
        check(!Connection.allowedNavigation(new Profile(47823, LAN), "http://[::1]:47823/"), "nor ::1");
    }

    void testChoosesWifiWhenCableGone() {
        equal(LAN, Connection.start(new Profile(47823, LAN), false));
        // Without a Wi-Fi way the app shows its reconnect screen (no address).
        equal(null, Connection.start(new Profile(47823, null), false));
    }

    void testNoProfileGivesSetup() {
        equal(null, Connection.start(null, true));
        equal(null, Connection.start(null, false));
    }

    void testNavigationOnlyToProfileOrigins() {
        Profile p = new Profile(47823, LAN);
        check(Connection.allowedNavigation(p, "http://192.168.1.10:47823/x"), "LAN origin");
        check(Connection.allowedNavigation(p, "http://127.0.0.1:47823/assets/a.js"), "cable origin");
        check(!Connection.allowedNavigation(p, "http://localhost:47823/assets/a.js"), "the cable by name (resolved by the WebView)");
        check(!Connection.allowedNavigation(p, "http://192.168.1.11:47823/"), "other LAN host");
        check(!Connection.allowedNavigation(p, "https://example.com/"), "foreign site");
        check(!Connection.allowedNavigation(p, "http://127.0.0.1:47824/"), "other port");
        check(!Connection.allowedNavigation(p, "http://192.168.1.10:47823@example.com/"), "userinfo trick");
        check(!Connection.allowedNavigation(p, "http://127.0.0.1:47823.example.com/"), "look-alike host");
        check(!Connection.allowedNavigation(p, "https://127.0.0.1:47823/"), "other scheme");
        check(!Connection.allowedNavigation(p, "intent://x#Intent;end"), "intent");
        check(!Connection.allowedNavigation(null, "http://127.0.0.1:47823/"), "no profile");
        check(!Connection.allowedNavigation(new Profile(47823, null), LAN), "no LAN in the profile");
    }

    void testOldWebViewRejected() {
        check(!Connection.webViewRecentEnough("121.0.6167.0"), "121");
        check(Connection.webViewRecentEnough("124.0.1"), "124");
        check(Connection.webViewRecentEnough("122.0.6261.64"), "122");
        check(!Connection.webViewRecentEnough(""), "empty");
        check(!Connection.webViewRecentEnough(null), "null");
    }

    void testLaunchKeepsOldProfileOnInvalidValues() {
        Profile old = new Profile(47823, LAN);
        equal(old, Connection.fromLaunch("http://evil.example/", null, old));
        equal(old, Connection.fromLaunch("http://localhost:47823/", "http://8.8.8.8:47823/", old));
        equal(null, Connection.fromLaunch(null, null, null));
        equal(new Profile(49401, "http://10.0.2.2:49402/"),
                Connection.fromLaunch("http://localhost:49401/#pair=AbCd", "http://10.0.2.2:49402/", old));
        // No Wi-Fi address given: the cable way only (a stale Wi-Fi address is not kept).
        equal(new Profile(47823, null), Connection.fromLaunch("http://localhost:47823/", null, old));
        equal(new Profile(47823, null), Connection.fromLaunch("http://localhost:47823/", "", old));
    }

    void testRejectsPortsWithLeadingZero() {
        check(!Connection.validCableUrl("http://localhost:01024/"), "cable port 01024");
        check(!Connection.validCableUrl("http://localhost:047823/"), "cable port 047823");
        check(!Connection.validLan("http://192.168.1.10:04782/"), "LAN port 04782");
        check(Connection.validCableUrl("http://localhost:1024/"), "cable port 1024");
        check(Connection.validLan("http://192.168.1.10:65535/"), "LAN port 65535");
    }

    void testLaunchAcceptedOnlyWithValidValues() {
        check(Connection.launchAccepted("http://localhost:47823/#pair=AbCd", null), "cable with pairing code");
        check(Connection.launchAccepted("http://localhost:47823/", ""), "cable, no Wi-Fi");
        check(Connection.launchAccepted("http://localhost:47823/", LAN), "cable and Wi-Fi");
        check(!Connection.launchAccepted("http://localhost:47823/#pair=AbCd", "http://8.8.8.8:47823/"), "public Wi-Fi address");
        check(!Connection.launchAccepted("http://evil.example/#pair=AbCd", null), "foreign host");
        check(!Connection.launchAccepted(null, LAN), "no address");
    }

    void testOriginOfAnAddress() {
        equal("http://localhost:47823", Connection.originOf("http://localhost:47823/#pair=AbCd"));
        equal("http://192.168.1.10:47823", Connection.originOf("http://192.168.1.10:47823/assets/a.js?x=1"));
        equal(null, Connection.originOf("about:blank"));
        equal(null, Connection.originOf(null));
        check(Connection.isCableOrigin("http://127.0.0.1:47823"), "127.0.0.1 is the cable");
        check(!Connection.isCableOrigin("http://192.168.1.10:47823"), "LAN is not the cable");
        check(!Connection.isCableOrigin(null), "null");
    }

    void testManualWifiAddress() {
        equal(LAN, Connection.normalizeLan("192.168.1.10:47823"));
        equal(LAN, Connection.normalizeLan(" http://192.168.1.10:47823 "));
        equal(LAN, Connection.normalizeLan("http://192.168.1.10:47823/"));
        equal(LAN, Connection.normalizeLan("192.168.1.10"));
        equal(null, Connection.normalizeLan("8.8.8.8:47823"));
        equal(null, Connection.normalizeLan("example.com"));
        equal(null, Connection.normalizeLan(""));
        equal(new Profile(47823, LAN), Connection.fromManual("192.168.1.10:47823"));
        equal(null, Connection.fromManual("8.8.8.8"));
    }

    void testTypedAddressKeepsTheKeyOnlyForTheTrustedWifiAddress() {
        Profile trusted = new Profile(47823, LAN);
        check(Connection.typedKeepsKey(trusted, Connection.fromManual("192.168.1.10:47823")), "the trusted Wi-Fi address");
        check(!Connection.typedKeepsKey(trusted, Connection.fromManual("192.168.1.11:47823")), "another address");
        check(!Connection.typedKeepsKey(trusted, Connection.fromManual("192.168.1.10:47824")), "another port");
        check(!Connection.typedKeepsKey(new Profile(47823, null), Connection.fromManual("192.168.1.10:47823")), "no trusted Wi-Fi address");
        check(!Connection.typedKeepsKey(null, Connection.fromManual("192.168.1.10:47823")), "no profile");
    }

    void testAddressesALaunchBroughtAreNotProvenByATapOnConnect() {
        Profile trusted = new Profile(47823, LAN);
        check(Connection.typedProves(trusted, Connection.fromManual("192.168.1.10:47823"), false), "the PC's own address, typed by the person");
        check(!Connection.typedProves(trusted, Connection.fromManual("192.168.1.10:47823"), true), "a launch filled the field, and its PC has proved nothing");
        check(!Connection.typedProves(trusted, Connection.fromManual("192.168.1.11:47823"), false), "another PC");
    }

    void testWithoutAKeyTheCableIsOnlyForThePairingLaunch() {
        // Review RA I-1: any app on the phone may listen on localhost:<port>; a phone without a key cannot tell it apart.
        check(Connection.cableAllowed(true, false), "with a key the cable proof decides");
        check(Connection.cableAllowed(false, true), "EmberDeck's own pairing launch (the PC set the cable up)");
        check(Connection.cableAllowed(true, true), "a pairing launch while an older key is stored");
        check(!Connection.cableAllowed(false, false), "no key, no pairing launch: never the cable");
    }

    void testWithoutAKeyAndWithoutAWifiAddressTheAppShowsTheSetUpScreen() {
        Profile cableOnly = new Profile(47823, null);
        check(Connection.needsSetup(null, true, false), "no profile");
        check(Connection.needsSetup(cableOnly, false, false), "no key, no Wi-Fi address, no pairing launch");
        check(!Connection.needsSetup(cableOnly, true, false), "a key: the cable proof decides");
        check(!Connection.needsSetup(cableOnly, false, true), "a pairing launch uses the cable");
        check(!Connection.needsSetup(new Profile(47823, LAN), false, false), "the Wi-Fi way pairs with the short code");
    }

    void testWithoutAKeyOnlyThePairingPageMayAskTheCable() {
        check(Connection.cableRequestWithoutKey("http://127.0.0.1:47823", true), "the pairing launch's page");
        check(!Connection.cableRequestWithoutKey("http://127.0.0.1:47823", false), "any other page on the cable");
        check(!Connection.cableRequestWithoutKey("http://192.168.1.10:47823", true), "a page on the Wi-Fi way");
        check(!Connection.cableRequestWithoutKey(null, true), "no page bound");
    }

    void testAServiceWorkerScriptRequestIsRecognized() {
        // Review RA I-3: the script fetch of a service worker registration carries "Service-Worker: script" (spec).
        check(Connection.serviceWorkerScript(java.util.Map.of("Service-Worker", "script")), "the spec's header");
        check(Connection.serviceWorkerScript(java.util.Map.of("service-worker", "script")), "any case of the name");
        check(Connection.serviceWorkerScript(java.util.Map.of("Service-Worker", "")), "any value");
        check(!Connection.serviceWorkerScript(java.util.Map.of("Accept", "*/*")), "an ordinary request");
        check(!Connection.serviceWorkerScript(null), "no headers");
    }

    void testKeylessPairingTrustLastsOnlyThePcsPairingWindow() {
        // Review FRA-I1: without a key nothing proves the cable; the pairing page is trusted only while the PC's pairing can
        // still finish: the cable secret takes a pair frame for 120 s, the person at the PC has 2 minutes to confirm, and
        // the key is saved a few seconds later (AndroidBuildTests ties the value to the PC's constants).
        long launch = 50_000;
        check(Connection.PAIR_TRUST_MS >= 245_000 && Connection.PAIR_TRUST_MS <= 270_000, "120 s + 2 min and a short margin");
        check(Connection.pairTrustOpen(launch, launch), "right after the launch");
        check(Connection.pairTrustOpen(launch, launch + Connection.PAIR_TRUST_MS - 1), "until the end of the window");
        check(!Connection.pairTrustOpen(launch, launch + Connection.PAIR_TRUST_MS), "not after it");
        check(!Connection.pairTrustOpen(launch, launch + 8L * 60 * 60 * 1000), "never for a page left over from the evening");
        check(!Connection.pairTrustOpen(-1, launch), "no launch");
        check(!Connection.pairTrustOpen(launch, launch - 1), "a clock before the launch");
    }

    void testAPairingLaunchCarriedAcrossARestartCountsOnlyWhileFresh() {
        // Review FRA-M2: a launch that meets a cable gap in a used process is kept in the app's prefs across the restart;
        // the new process takes it only as EmberDeck's own pairing address and only within the launch's reach time.
        long at = 10_000;
        String pair = "http://127.0.0.1:47823/#pair=AbCd";
        check(Connection.carriedPairUsable(pair, at, at + 1000, 60_000), "fresh");
        check(!Connection.carriedPairUsable(pair, at, at + 60_000, 60_000), "too old");
        check(!Connection.carriedPairUsable(pair, at, at - 1, 60_000), "a clock before the launch");
        check(!Connection.carriedPairUsable("http://127.0.0.1:47823/", at, at, 60_000), "no pairing code");
        check(!Connection.carriedPairUsable("http://evil.example/#pair=AbCd", at, at, 60_000), "not EmberDeck's address");
        check(!Connection.carriedPairUsable(null, at, at, 60_000), "nothing carried");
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
