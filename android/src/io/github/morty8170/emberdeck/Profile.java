package io.github.morty8170.emberdeck;

/**
 * The PC this app talks to: the port of EmberDeck's phone page (the same on the cable way, http://127.0.0.1:port/
 * through adb reverse, and on the PC's Wi-Fi address), the Wi-Fi address itself (http://private-IPv4:port/) or null when
 * there is no Wi-Fi way, and since app 1.1 the "address for on the road" of EmberDeck's optional remote access over a
 * private VPN (http://tailnet-IPv4:port/ or http://name.ts.net:port/, Connection.validVpn) or null.
 */
record Profile(int port, String lan, String vpn) {
    /** A profile without the address for on the road (the cable and, optionally, the Wi-Fi address). */
    Profile(int port, String lan) {
        this(port, lan, null);
    }
}
