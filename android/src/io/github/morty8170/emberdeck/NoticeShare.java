package io.github.morty8170.emberdeck;

import android.app.ActivityManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.SystemClock;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * The Android side of sharing notifications that the main process and the listener both need: Android's own access, the
 * ways to the PC right now, one request, and the word to the listener that something changed.
 */
final class NoticeShare {
    private NoticeShare() {
    }

    static ComponentName listener(Context context) {
        return new ComponentName(context, NoticeListener.class);
    }

    /** Android 10 gives no app this access on phones with little memory. */
    static boolean supported(Context context) {
        ActivityManager manager = context.getSystemService(ActivityManager.class);
        return Build.VERSION.SDK_INT > Build.VERSION_CODES.Q || manager == null || !manager.isLowRamDevice();
    }

    /** The person allowed EmberDeck in Android's own settings to read notifications. */
    static boolean allowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        return manager != null && manager.isNotificationListenerAccessGranted(listener(context));
    }

    /**
     * Tells the listener's process that the hand-over file may have changed, or that the app was opened or its page signed
     * in. The word carries nothing, and all it can cause is that the listener looks again.
     */
    static void poke(Context context) {
        try {
            context.sendBroadcast(new Intent(context, NoticePoke.class));
        } catch (RuntimeException e) {
            // Nobody to tell: the listener reads the file before every request anyway.
        }
    }

    /**
     * The addresses to try now: the cable always (it costs nothing and never leaves the phone), the Wi-Fi address not on
     * mobile data, the one for on the road always.
     */
    static List<String> ways(Context context, Handover.Ways ways) {
        List<String> out = new ArrayList<>(3);
        out.add(Connection.cableUrl(ways.port()));
        if (ways.lan() != null && atHome(context)) {
            out.add(ways.lan());
        }
        if (ways.vpn() != null) {
            out.add(ways.vpn());
        }
        return out;
    }

    /** There is a network, and it is not mobile data alone. */
    private static boolean atHome(Context context) {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        Network network = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities can = network == null ? null : manager.getNetworkCapabilities(network);
        return can != null && (can.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || can.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                || !can.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR));
    }

    static NotifyCourier.Reply send(PcHttp.Call call, String base, String body) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        PcHttp.Answer answer = PcHttp.post(call, base, NotifyCrypto.PATH, new String[] {"Content-Type", "application/json"}, bytes, bytes.length, 2000, 5000, 1024);
        return new NotifyCourier.Reply(answer.stood(), answer.status(), answer.body());
    }

    /**
     * The app was opened (its own thread; may take a few seconds). Puts sharing in step with the pairing and with Android's
     * access (Sharing.opened) and tells the listener. Without access there is no listener any more: then the farewell goes
     * from here, and nothing else ever does.
     */
    static void opened(Context context, CredentialStore store) {
        boolean access = allowed(context);
        if (store.openedShare(access)) {
            farewell(context, store);
        } else if (access) {
            poke(context);
        }
    }

    private static void farewell(Context context, CredentialStore store) {
        HandoverFile file = new HandoverFile(context);
        PcHttp.Call call = new PcHttp.Call();
        boolean[] over = {false};
        NotifyCourier courier = new NotifyCourier(new NotifyCourier.World() {
            @Override
            public long elapsed() {
                return SystemClock.elapsedRealtime();
            }

            @Override
            public long wall() {
                return System.currentTimeMillis();
            }

            @Override
            public Handover handover() {
                // Only the farewell, whatever else may stand in the file by now.
                return new Handover(null, file.handover().bye());
            }

            @Override
            public List<Notice> notices(Handover.On on) {
                return List.of();
            }

            @Override
            public List<String> ways(Handover.Ways ways) {
                return NoticeShare.ways(context, ways);
            }

            @Override
            public NotifyCourier.Reply send(String base, String body) {
                return NoticeShare.send(call, base, body);
            }

            @Override
            public void byeOver(String number) {
                store.farewellOver(number);
                over[0] = true;
            }

            @Override
            public void state(String word) {
                // only for sharing that is on
            }
        });
        long until = SystemClock.elapsedRealtime() + 40_000;
        while (!over[0] && !allowed(context)) {
            long wait = courier.tick();
            if (wait < 0 || SystemClock.elapsedRealtime() + wait > until) {
                return;
            }
            SystemClock.sleep(wait);
        }
    }
}
