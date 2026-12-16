package io.github.morty8170.emberdeck;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;

import java.util.List;

/**
 * Restarts the app's main process after a cable gap (MainActivity, ruling R23). The WebView keeps its connections to
 * http://127.0.0.1:port in pools that live as long as the main process; after a time in which another program on the
 * phone could hold that port, only a new process is sure to have none of them. This activity runs in its own
 * short-lived process (":restart", started by MainActivity without any extras): it ends the main process, waits until
 * Android has let it go, then opens MainActivity fresh in a new task without launch values. The gap mark and the profile
 * are in the app's prefs; a restart is never a launch from the PC and never carries a pairing code. Not exported.
 */
public final class Restart extends Activity {
    private static final long WAIT_MS = 3000;
    private static final long STEP_MS = 50;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private long started;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        started = SystemClock.uptimeMillis();
        List<ActivityManager.RunningAppProcessInfo> main = mainProcesses();
        trace("restart: ending the main process (" + main.size() + ")");
        for (ActivityManager.RunningAppProcessInfo p : main) {
            Process.killProcess(p.pid);
        }
        ui.post(this::relaunchWhenGone);
    }

    /** MainActivity in a new main process, once Android has let the old one go (at most WAIT_MS). */
    private void relaunchWhenGone() {
        if (!mainProcesses().isEmpty() && SystemClock.uptimeMillis() - started < WAIT_MS) {
            ui.postDelayed(this::relaunchWhenGone, STEP_MS);
            return;
        }
        trace("restart: main process gone after " + (SystemClock.uptimeMillis() - started) + " ms, opening the app");
        startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
        overridePendingTransitionCompat();
        ui.postDelayed(() -> Process.killProcess(Process.myPid()), 1000);
    }

    /** The app's main process(es) (named like the package; this one is ":restart"). */
    private List<ActivityManager.RunningAppProcessInfo> mainProcesses() {
        List<ActivityManager.RunningAppProcessInfo> found = new java.util.ArrayList<>();
        ActivityManager manager = getSystemService(ActivityManager.class);
        List<ActivityManager.RunningAppProcessInfo> all = manager == null ? null : manager.getRunningAppProcesses();
        if (all != null) {
            for (ActivityManager.RunningAppProcessInfo p : all) {
                if (getPackageName().equals(p.processName) && p.pid != Process.myPid()) {
                    found.add(p);
                }
            }
        }
        return found;
    }

    /** Debug builds only, like MainActivity's trace (logcat tag EmberDeckApp). */
    private void trace(String what) {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            android.util.Log.d("EmberDeckApp", what);
        }
    }

    @SuppressWarnings("deprecation")
    private void overridePendingTransitionCompat() {
        overridePendingTransition(0, 0);
    }
}
