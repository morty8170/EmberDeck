package io.github.morty8170.shareprobe;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.Intent;
import android.media.session.MediaSession;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

import java.util.ArrayList;

/**
 * Test only: does what the string extra "do" says, then closes. "post NAME": a notification of that kind; "drop NAME";
 * "share URI URI …": offers files to EmberDeck like any app's share button ("|" separates). Every text of a notification
 * that must never leave the phone holds the word GEHEIM, so the bench can search everything the PC got for it.
 */
public final class Probe extends Activity {
    private static final String APP = "io.github.morty8170.emberdeck";
    private NotificationManager manager;
    /** It shared something and stays below EmberDeck's window until that is gone, like the app somebody shares from. */
    private boolean below;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("loud", "Loud", NotificationManager.IMPORTANCE_DEFAULT));
        manager.createNotificationChannel(new NotificationChannel("silent", "Silent", NotificationManager.IMPORTANCE_LOW));
        manager.createNotificationChannel(new NotificationChannel("hidden", "Hidden", NotificationManager.IMPORTANCE_DEFAULT));
        String[] what = String.valueOf(getIntent().getStringExtra("do")).split("\\|");
        try {
            if ("post".equals(what[0])) {
                for (int i = 1; i < what.length; i++) {
                    post(what[i]);
                }
            } else if ("drop".equals(what[0])) {
                for (int i = 1; i < what.length; i++) {
                    manager.cancel(what[i], 1);
                }
            } else if ("dropall".equals(what[0])) {
                manager.cancelAll();
            } else if ("share".equals(what[0])) {
                share(what);
            }
            Log.i("ShareProbe", what[0] + "=done");
        } catch (RuntimeException e) {
            Log.i("ShareProbe", what[0] + "=error " + e.getClass().getSimpleName());
        }
        if ("share".equals(what[0])) {
            setContentView(new android.widget.TextView(this));
        } else {
            finish();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (below) {
            finish();
        }
        below = true;
    }

    private Notification.Builder plain(String title, String text) {
        return new Notification.Builder(this, "loud").setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle(title).setContentText(text)
                .setCategory(Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE);
    }

    /** "NAME" or "NAME=text". */
    private void post(String what) {
        int at = what.indexOf('=');
        String name = at < 0 ? what : what.substring(0, at);
        String text = at < 0 ? "Essen um sieben?" : what.substring(at + 1);
        Notification.Builder b = plain(name, text);
        switch (name) {
            case "code":
                b = plain("Bank", "GEHEIM Dein Code lautet 123456");
                break;
            case "longcode":
                b = plain("Bank", "GEHEIM 123456 ist da").setStyle(new Notification.BigTextStyle().bigText("GEHEIM 123456 ist da. Nutze es als Passwort."));
                break;
            case "secret":
                b = plain("GEHEIM", "GEHEIM").setVisibility(Notification.VISIBILITY_SECRET);
                break;
            case "ongoing":
                b = plain("GEHEIM", "GEHEIM").setOngoing(true);
                break;
            case "progress":
                b = plain("GEHEIM", "GEHEIM").setProgress(100, 40, false);
                break;
            case "local":
                b = plain("GEHEIM", "GEHEIM").setLocalOnly(true);
                break;
            case "summary":
                b = plain("GEHEIM", "GEHEIM").setGroup("g").setGroupSummary(true);
                break;
            case "silent":
                b = new Notification.Builder(this, "silent").setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("GEHEIM").setContentText("GEHEIM");
                break;
            case "hidden":
                // The bench hides this channel on the lock screen, as a person does in Android's settings.
                b = new Notification.Builder(this, "hidden").setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("GEHEIM").setContentText("GEHEIM");
                break;
            case "call":
                b = plain("GEHEIM", "GEHEIM").setCategory(Notification.CATEGORY_CALL);
                break;
            case "media":
                MediaSession session = new MediaSession(this, "probe");
                b = plain("GEHEIM", "GEHEIM").setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()));
                break;
            case "long":
                b = plain("long", "Langer Text ").setStyle(new Notification.BigTextStyle().bigText("GEHEIM der lange Text geht nie"));
                break;
            default:
                break;
        }
        manager.notify(name, 1, b.build());
    }

    private void share(String[] what) {
        ArrayList<Uri> files = new ArrayList<>();
        for (int i = 1; i < what.length; i++) {
            files.add(Uri.parse(what[i]));
        }
        Intent send = new Intent(files.size() == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE);
        send.setClassName(APP, APP + ".ShareActivity").setType("image/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (files.size() == 1) {
            send.putExtra(Intent.EXTRA_STREAM, files.get(0));
        } else {
            send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, files);
        }
        ClipData clip = null;
        for (Uri uri : files) {
            // A path in the clip would stop this app itself (FileUriExposedException), not EmberDeck.
            if ("content".equals(uri.getScheme()) && uri.getAuthority().startsWith(getPackageName())) {
                if (clip == null) {
                    clip = ClipData.newRawUri("files", uri);
                } else {
                    clip.addItem(new ClipData.Item(uri));
                }
            }
        }
        send.setClipData(clip);
        android.os.StrictMode.setVmPolicy(new android.os.StrictMode.VmPolicy.Builder().build());
        startActivity(send);
    }
}
