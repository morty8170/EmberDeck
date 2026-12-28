package io.github.morty8170.emberdeck;

import android.app.Notification;
import android.app.NotificationChannel;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Resources;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Process;
import android.os.SystemClock;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Android's notifications for the PC. The system starts and keeps this service from the moment the person allows it in
 * Android's settings; it runs in a process of its own (":listener"), so neither the page nor the restart after a cable gap
 * ever meets it. It only reads Android's list, lets NotificationFilter decide, and hands the rest to NotifyCourier on
 * one thread of its own. Without the hand-over file, or with sharing off, it reads and sends nothing. No foreground
 * service, no alarm, no wake lock. Nothing of a notification is stored or written to a log, also not in debug builds.
 */
public final class NoticeListener extends NotificationListenerService implements NotifyCourier.World {
    private static final int STAYING_FLAGS = Notification.FLAG_ONGOING_EVENT | Notification.FLAG_NO_CLEAR;

    private static volatile NoticeListener current;

    private final PcHttp.Call call = new PcHttp.Call();
    private final Runnable work = this::work;
    private final Set<String> before = ConcurrentHashMap.newKeySet();
    private final Set<String> seen = ConcurrentHashMap.newKeySet();
    private final Set<String> quietUpdates = ConcurrentHashMap.newKeySet();
    private final Map<String, String> names = new HashMap<>();
    private HandlerThread thread;
    private Handler worker;
    private NotifyCourier courier;
    private HandoverFile file;
    private HandoverFile.Note note;
    private ConnectivityManager.NetworkCallback networks;
    private List<Notice> last = List.of();
    private ShareChoice lastFor;
    private String hiddenText = "";
    private volatile boolean connected;

    /** The app changed something or was opened; a listener that Android let go is asked for again. */
    static void lookAgain(Context context) {
        NoticeListener listener = current;
        if (listener != null && listener.connected) {
            listener.post(() -> {
                listener.courier.handoverChanged();
                listener.courier.opened();
            });
        } else if (NoticeShare.allowed(context)) {
            try {
                requestRebind(NoticeShare.listener(context));
            } catch (RuntimeException e) {
                // Android binds it again by itself, too.
            }
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        file = new HandoverFile(this);
        note = file.note();
        hiddenText = hiddenText();
        thread = new HandlerThread("notices", Process.THREAD_PRIORITY_BACKGROUND);
        thread.start();
        worker = new Handler(thread.getLooper());
        courier = new NotifyCourier(this);
        networks = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                post(() -> courier.network());
            }
        };
        try {
            getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(networks);
        } catch (RuntimeException e) {
            networks = null;
        }
    }

    @Override
    public void onDestroy() {
        connected = false;
        current = null;
        call.cut();
        if (networks != null) {
            try {
                getSystemService(ConnectivityManager.class).unregisterNetworkCallback(networks);
            } catch (RuntimeException e) {
                // already gone
            }
        }
        thread.quit();
        super.onDestroy();
    }

    @Override
    public void onListenerConnected() {
        before.clear();
        seen.clear();
        quietUpdates.clear();
        for (StatusBarNotification n : active()) {
            before.add(n.getKey());
            seen.add(n.getKey());
        }
        current = this;
        connected = true;
        post(() -> courier.connected());
    }

    @Override
    public void onListenerDisconnected() {
        connected = false;
        worker.removeCallbacks(work);
        if (NoticeShare.allowed(this)) {
            requestRebind(NoticeShare.listener(this));
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification n, RankingMap ranking) {
        String key = n.getKey();
        before.remove(key);
        if (!seen.add(key) && (n.getNotification().flags & Notification.FLAG_ONLY_ALERT_ONCE) != 0) {
            quietUpdates.add(key);
        } else {
            quietUpdates.remove(key);
        }
        changed(n.getPackageName());
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification n, RankingMap ranking, int reason) {
        String key = n.getKey();
        before.remove(key);
        seen.remove(key);
        quietUpdates.remove(key);
        changed(n.getPackageName());
    }

    /** An app that updates its progress ten times a second is no reason to work, unless something waits to be sent. */
    private void changed(String pack) {
        post(() -> {
            Handover.On on = handover().on();
            if (courier.eager() || (on != null && on.choice().apps().contains(pack))) {
                courier.changed();
            }
        });
    }

    private void post(Runnable event) {
        worker.post(() -> {
            event.run();
            work();
        });
    }

    private void work() {
        worker.removeCallbacks(work);
        if (!connected) {
            return;
        }
        long wait = courier.tick();
        if (wait >= 0) {
            worker.postDelayed(work, wait);
        }
    }

    /* ---------------- the courier's world (its thread only) ---------------- */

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
        return file.handover().without(note.done());
    }

    @Override
    public List<String> ways(Handover.Ways ways) {
        return NoticeShare.ways(this, ways);
    }

    @Override
    public NotifyCourier.Reply send(String base, String body) {
        return NotifyCourier.post(call, base, body);
    }

    @Override
    public void byeOver(String number) {
        note(new HandoverFile.Note(number, note.state()));
    }

    @Override
    public void state(String word) {
        note(new HandoverFile.Note(note.done(), word));
    }

    private void note(HandoverFile.Note next) {
        if (!next.equals(note)) {
            note = next;
            file.note(next);
        }
    }

    @Override
    public List<Notice> notices(Handover.On on) {
        RankingMap rankings;
        List<StatusBarNotification> all;
        try {
            rankings = getCurrentRanking();
            StatusBarNotification[] active = getActiveNotifications();
            if (active == null) {
                return on.choice().equals(lastFor) ? last : List.of();
            }
            all = new ArrayList<>(List.of(active));
        } catch (RuntimeException e) {
            // Android let the listener go a moment ago: not a sign that everything was dismissed.
            return on.choice().equals(lastFor) ? last : List.of();
        }
        all.sort(Comparator.comparingLong(StatusBarNotification::getPostTime).reversed());
        List<Notice> out = new ArrayList<>();
        for (StatusBarNotification n : all) {
            if (!on.choice().apps().contains(n.getPackageName())) {
                continue;
            }
            try {
                Posted p = posted(n, rankings);
                if (NotificationFilter.passes(p, on.choice())) {
                    out.add(NotificationFilter.notice(p, on.choice(), NotifyCrypto.id(on.key(), p.key)));
                }
            } catch (RuntimeException e) {
                // An app put something unreadable into its notification: this one stays on the phone.
                continue;
            }
        }
        last = out;
        lastFor = on.choice();
        return out;
    }

    private StatusBarNotification[] active() {
        try {
            StatusBarNotification[] all = getActiveNotifications();
            return all == null ? new StatusBarNotification[0] : all;
        } catch (RuntimeException e) {
            return new StatusBarNotification[0];
        }
    }

    private Posted posted(StatusBarNotification n, RankingMap rankings) {
        Notification what = n.getNotification();
        Bundle extras = what.extras == null ? Bundle.EMPTY : what.extras;
        Posted p = new Posted();
        p.key = n.getKey();
        p.pack = n.getPackageName();
        p.app = name(p.pack);
        p.title = text(extras, Notification.EXTRA_TITLE);
        p.text = text(extras, Notification.EXTRA_TEXT);
        p.longText = text(extras, Notification.EXTRA_BIG_TEXT);
        p.category = what.category;
        p.postedAt = n.getPostTime();
        p.ownUser = Process.myUserHandle().equals(n.getUser());
        p.own = getPackageName().equals(p.pack);
        p.secret = what.visibility == Notification.VISIBILITY_SECRET;
        p.ongoing = (what.flags & STAYING_FLAGS) != 0 || !n.isClearable();
        p.service = (what.flags & Notification.FLAG_FOREGROUND_SERVICE) != 0;
        String style = String.valueOf(extras.getString(Notification.EXTRA_TEMPLATE));
        p.media = extras.containsKey(Notification.EXTRA_MEDIA_SESSION) || style.contains("MediaStyle") || style.contains("CallStyle");
        p.progress = extras.getInt(Notification.EXTRA_PROGRESS_MAX, 0) > 0 || extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE, false);
        p.localOnly = (what.flags & Notification.FLAG_LOCAL_ONLY) != 0;
        p.groupSummary = (what.flags & Notification.FLAG_GROUP_SUMMARY) != 0;
        p.hidden = !hiddenText.isEmpty() && (hiddenText.equals(p.text) || hiddenText.equals(p.title));
        p.before = before.contains(p.key);
        Ranking ranking = new Ranking();
        if (rankings != null && rankings.getRanking(p.key, ranking)) {
            p.importance = ranking.getImportance();
            // "Do not disturb" on the phone: listed at the PC, but without a banner there either.
            p.quietUpdate = !ranking.matchesInterruptionFilter();
            // The person hides this kind of notification of this app on the lock screen. Not getLockscreenVisibilityOverride:
            // that may also answer for the whole phone, when its lock screen shows no notifications at all.
            NotificationChannel channel = ranking.getChannel();
            p.secret |= channel != null && channel.getLockscreenVisibility() == Notification.VISIBILITY_SECRET;
        }
        p.quietUpdate |= quietUpdates.contains(p.key);
        return p;
    }

    private static String text(Bundle extras, String name) {
        CharSequence text = extras.getCharSequence(name);
        return text == null ? null : text.toString();
    }

    private String name(String pack) {
        return names.computeIfAbsent(pack, p -> {
            try {
                PackageManager packages = getPackageManager();
                ApplicationInfo info = packages.getApplicationInfo(p, 0);
                return packages.getApplicationLabel(info).toString();
            } catch (PackageManager.NameNotFoundException | RuntimeException e) {
                return "";
            }
        });
    }

    /** The sentence Android 15 and newer put in place of a sensitive text ("" on older ones). */
    private static String hiddenText() {
        try {
            Resources system = Resources.getSystem();
            int id = system.getIdentifier("redacted_notification_message", "string", "android");
            return id == 0 ? "" : system.getString(id);
        } catch (RuntimeException e) {
            return "";
        }
    }
}
