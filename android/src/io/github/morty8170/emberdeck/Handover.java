package io.github.morty8170.emberdeck;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * What the app's main process hands to the notification listener (HandoverFile). Two parts, each may be missing:
 * {@code on} allows content for one PC, {@code bye} only the empty farewell to a PC whose sharing ended. Sharing belongs
 * to one pairing: both parts name the device and hold only the key for notifications (never the device key) and addresses
 * of their own, which a launch from another PC does not touch. Pure Java; every change gives a new value, only the main
 * process writes it.
 */
record Handover(On on, Bye bye) {
    static final Handover EMPTY = new Handover(null, null);
    /** So long a farewell is tried; after it the PC has dropped everything by itself. */
    static final long BYE_MS = 24 * 3_600_000L;

    /** The PC's addresses: the cable's port, the Wi-Fi address and the one for on the road (each may be null). */
    record Ways(int port, String lan, String vpn) {
        static Ways of(Profile p) {
            return new Ways(p.port(), p.lan(), p.vpn());
        }
    }

    record On(String device, String key, Ways ways, ShareChoice choice) {
        @Override
        public String toString() {
            return "on";
        }
    }

    /** {@code at}: the phone's clock when it began; {@code number}: tells this farewell from every other. */
    record Bye(String device, String key, Ways ways, long at, String number) {
        @Override
        public String toString() {
            return "bye";
        }
    }

    /** The file's text; anything that is not exactly such a file means: nothing is shared. */
    static Handover read(String text) {
        Map<String, Object> o = Json.object(text);
        if (o == null) {
            return EMPTY;
        }
        On on = null;
        if (o.get("on") != null) {
            Map<String, Object> part = part(o.get("on"));
            Ways ways = ways(part);
            ShareChoice choice = choice(part);
            if (ways == null || choice == null) {
                return EMPTY;
            }
            on = new On((String) part.get("device"), (String) part.get("key"), ways, choice);
        }
        Bye bye = null;
        if (o.get("bye") != null) {
            Map<String, Object> part = part(o.get("bye"));
            Ways ways = ways(part);
            if (ways == null || !(part.get("at") instanceof Long at) || !(part.get("number") instanceof String number)) {
                return EMPTY;
            }
            bye = new Bye((String) part.get("device"), (String) part.get("key"), ways, at, number);
        }
        return new Handover(on, bye);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> part(Object value) {
        return value instanceof Map ? (Map<String, Object>) value : Map.of();
    }

    /** The addresses of a part that also names a device and a key; null when one of them is not as the app writes it. */
    private static Ways ways(Map<String, Object> part) {
        if (!(part.get("device") instanceof String device) || !validDevice(device) || !(part.get("key") instanceof String key) || key.isEmpty()
                || !(part.get("port") instanceof Long port) || port < 1024 || port > 65535) {
            return null;
        }
        Object lan = part.get("lan");
        Object vpn = part.get("vpn");
        if ((lan != null && !(lan instanceof String a && Connection.validLan(a))) || (vpn != null && !(vpn instanceof String b && Connection.validVpn(b)))) {
            return null;
        }
        return new Ways(port.intValue(), (String) lan, (String) vpn);
    }

    private static ShareChoice choice(Map<String, Object> part) {
        if (!(part.get("apps") instanceof List<?> list) || !(part.get("texts") instanceof Boolean texts) || !(part.get("silent") instanceof Boolean silent)) {
            return null;
        }
        List<String> apps = new ArrayList<>();
        for (Object app : list) {
            if (!(app instanceof String name)) {
                return null;
            }
            apps.add(name);
        }
        return new ShareChoice(apps, texts, silent);
    }

    /** A device id as the PC takes it for notifications: 8 to 64 characters of A-Z a-z 0-9 - _. */
    static boolean validDevice(String device) {
        if (device == null || device.length() < 8 || device.length() > 64) {
            return false;
        }
        for (int i = 0; i < device.length(); i++) {
            char c = device.charAt(i);
            if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_')) {
                return false;
            }
        }
        return true;
    }

    String write() {
        StringBuilder out = new StringBuilder("{");
        if (on != null) {
            part(out.append("\"on\":{"), on.device, on.key, on.ways);
            out.append(",\"apps\":[");
            for (int i = 0; i < on.choice.apps().size(); i++) {
                Json.quote(i == 0 ? out : out.append(','), on.choice.apps().get(i));
            }
            out.append("],\"texts\":").append(on.choice.texts()).append(",\"silent\":").append(on.choice.silent()).append('}');
        }
        if (bye != null) {
            part(out.append(on == null ? "\"bye\":{" : ",\"bye\":{"), bye.device, bye.key, bye.ways);
            out.append(",\"at\":").append(bye.at);
            Json.quote(out.append(",\"number\":"), bye.number);
            out.append('}');
        }
        return out.append('}').toString();
    }

    private static void part(StringBuilder out, String device, String key, Ways ways) {
        Json.quote(out.append("\"device\":"), device);
        Json.quote(out.append(",\"key\":"), key);
        out.append(",\"port\":").append(ways.port);
        if (ways.lan != null) {
            Json.quote(out.append(",\"lan\":"), ways.lan);
        }
        if (ways.vpn != null) {
            Json.quote(out.append(",\"vpn\":"), ways.vpn);
        }
    }

    /** Sharing on: a farewell to the same PC goes (the whole list that follows puts it right), one to another stays. */
    Handover switchedOn(On next) {
        return new Handover(next, bye != null && bye.device.equals(next.device) ? null : bye);
    }

    /** Sharing ends: from now on only the farewell, to the addresses that stand here. The choice of apps is forgotten. */
    Handover ended(long now, String number) {
        return on == null ? this : new Handover(null, new Bye(on.device, on.key, on.ways, now, number));
    }

    /** Without the farewell of this number, which is over; any other one stays. */
    Handover without(String number) {
        return bye != null && bye.number.equals(number) ? new Handover(on, null) : this;
    }

    /** New addresses of the PC this device is paired with. */
    Handover moved(String device, Ways ways) {
        return new Handover(on != null && on.device.equals(device) ? new On(on.device, on.key, ways, on.choice) : on,
                bye != null && bye.device.equals(device) ? new Bye(bye.device, bye.key, ways, bye.at, bye.number) : bye);
    }

    /** Whether what is on belongs to this device and key (both null: not paired). Nothing on fits always. */
    boolean fits(String device, String key) {
        return on == null || (on.device.equals(device) && on.key.equals(key));
    }

    /** A phone clock that was set back behind the farewell's beginning: noted anew, so its 24 hours still end. */
    Handover noted(long now) {
        return bye == null || now >= bye.at ? this : new Handover(on, new Bye(bye.device, bye.key, bye.ways, now, bye.number));
    }
}
