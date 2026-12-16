package io.github.morty8170.emberdeck.probe;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

/**
 * Test only (scripts/android/Test-AndroidApp.ps1): what any app on the phone could try. 1. EmberDeck's entrance
 * .OpenFromPc with an address of its own and a pairing code: Android must refuse it (android.permission.DUMP). 2. The
 * launcher activity with the same values: it starts, but the app must ignore them. Results go to logcat
 * (tag EmberDeckProbe). 10.0.2.2 is the Android emulator's fixed address of the PC (a stand-in for another device).
 */
public final class Probe extends Activity {
    private static final String TAG = "EmberDeckProbe";
    private static final String APP = "io.github.morty8170.emberdeck";
    private static final String OPEN = APP + ".OPEN";
    private static final String LAN = "http://10.0.2.2:8080/";
    private static final String URL = "http://localhost:9999/#pair=probe";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent entrance = new Intent(OPEN);
        entrance.setClassName(APP, APP + ".OpenFromPc");
        entrance.putExtra("url", URL);
        entrance.putExtra("lan", LAN);
        try {
            startActivity(entrance);
            Log.i(TAG, "entrance=started");
        } catch (SecurityException e) {
            Log.i(TAG, "entrance=refused");
        } catch (RuntimeException e) {
            Log.i(TAG, "entrance=error " + e.getClass().getSimpleName());
        }
        Intent launcher = new Intent(Intent.ACTION_MAIN);
        launcher.addCategory(Intent.CATEGORY_LAUNCHER);
        launcher.setClassName(APP, APP + ".MainActivity");
        launcher.putExtra("url", URL);
        launcher.putExtra("lan", LAN);
        try {
            startActivity(launcher);
            Log.i(TAG, "launcher=started");
        } catch (RuntimeException e) {
            Log.i(TAG, "launcher=error " + e.getClass().getSimpleName());
        }
        finish();
    }
}
