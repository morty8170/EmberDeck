package io.github.morty8170.emberdeck;

/**
 * The PC this app talks to: the port of EmberDeck's phone page (the same on the cable way, http://localhost:port/
 * through adb reverse, and on the PC's Wi-Fi address) and the Wi-Fi address itself (http://private-IPv4:port/) or
 * null when there is no Wi-Fi way.
 */
record Profile(int port, String lan) {
}
