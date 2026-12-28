package io.github.morty8170.emberdeck;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ServiceWorkerWebSettings;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The app's only screen: EmberDeck's phone page from the PC in a full-screen WebView, or one of the app's own screens
 * (NativeScreen). EmberDeck opens it over the cable through the entrance .OpenFromPc (adb shell only: action OPEN, string
 * extras "url" = the cable address, optionally "lan" = the PC's Wi-Fi address and, since app 1.1, "vpn" = the address for
 * on the road of EmberDeck's remote access over a private VPN); only a fresh start through that entrance counts, never
 * one replayed from Recents or after the process was killed. The app loads the cable way when it answers (and, once
 * paired, proves to be this PC: CableProof), otherwise the Wi-Fi way, otherwise the address for on the road, checks the
 * shown way every 5 seconds and switches back to the cable (or from the VPN to the Wi-Fi) as soon as it answers again. After a cable gap (the cable's port may have been
 * free for another program) a process that used the cable restarts (Restart) before it uses the cable again, so the
 * WebView never reuses a connection that such a program kept open (ruling R23).
 */
public final class MainActivity extends Activity implements NativeScreen.Actions {
    static final String ACTION_OPEN = "io.github.morty8170.emberdeck.OPEN";
    static final String EXTRA_URL = "url";
    static final String EXTRA_LAN = "lan";
    /** The address for on the road (app 1.1; EmberDeck's VPN listener, Connection.validVpn). */
    static final String EXTRA_VPN = "vpn";
    /** The only entrance whose launch values count (manifest: activity-alias with android.permission.DUMP). */
    static final String FROM_PC = "io.github.morty8170.emberdeck.OpenFromPc";
    /** Marks an intent this activity has already read (it is never read twice). */
    private static final String CONSUMED = "io.github.morty8170.emberdeck.consumed";
    private static final long RETRY_MS = 5000;
    private static final long BUSY_MAX_MS = 30000;
    /** A busy cable (proof 429, 503, timeout) is kept at most this long after the last good proof, or this many checks. */
    private static final long BUSY_CAP_MS = 20000;
    private static final int BUSY_CAP_CHECKS = 3;
    /** connect()'s proof covers the page load it starts only within this time. */
    private static final long PROOF_TOKEN_MS = 5000;
    /** A key access on the cable waits at most this long for its own cable proof (the bridge thread blocks meanwhile). */
    private static final long KEY_PROOF_MS = 2000;
    /** Sticky system broadcast with the extra "connected": the USB cable (and with it adb reverse) is there or not. */
    private static final String USB_STATE = "android.hardware.usb.action.USB_STATE";
    /** A pairing launch that has not reached the cable within this time is dropped. */
    private static final long PAIR_VALID_MS = 60000;
    /** Restart ends this process within about a second; still running after this, it was dropped (startRestart). */
    private static final long RESTART_STILL_MS = 2500;
    /** A launch from the PC reached this process while it restarts: Restart may have been dropped, checked sooner. */
    private static final long RESTART_RECHECK_MS = 1000;
    private static final int RESTART_TRIES = 3;
    /** Behind a slow Restart this process waits this long at most before it ends itself. */
    private static final long RESTART_GIVE_UP_MS = 10000;
    private static final int PROBE_TIMEOUT_MS = 2000;
    private static final int NONE = 0;
    private static final int SETUP = 1;
    private static final int UNREACHABLE = 2;
    private static final int WEBVIEW_OLD = 3;
    /** Trust of the shown document for the key: none, EmberDeck's own pairing launch, proven (cable proof or Wi-Fi). */
    private static final int TRUST_NONE = 0;
    private static final int TRUST_PAIR = 1;
    private static final int TRUST_PROVEN = 2;
    /** Cable proof results: this PC; PC busy (429, 503, timeout: retry, keep the cable); something else answers; gone. */
    private static final int PROOF_OK = 0;
    private static final int PROOF_BUSY = 1;
    private static final int PROOF_FOREIGN = 2;
    private static final int PROOF_GONE = 3;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService probes = Executors.newSingleThreadExecutor();
    /** The bridge's own cable proofs (never queued behind a slow 5-second check on the probe thread). */
    private final ExecutorService keyProofs = Executors.newSingleThreadExecutor();
    /**
     * The latest word on the cable (CableTrust: tickets keep the four reporting threads in order). While it is not proven
     * and a key is stored, no page gets the key and every cable request is answered 503 (shouldInterceptRequest).
     */
    private final CableTrust cableTrust = new CableTrust();
    private final SecureRandom random = new SecureRandom();
    private final Runnable tick = this::tick;
    private final Runnable blankRetry = this::blankRetry;
    private final Runnable releaseAwake = this::releaseAwake;
    /** When the reconnect screen appeared (elapsedRealtime): it keeps the display on only for a short while (I-2). */
    private long reconnectSince = ScreenAwake.NOT_STARTED;
    /** The page the app loaded last failed to load (main frame); such a load does not end the reconnect window (M-4). */
    private boolean mainFrameFailed;
    /** The first main-frame request after a fresh pairing launch needs no cable proof (EmberDeck just set the cable up). */
    private final AtomicBoolean exemptOnce = new AtomicBoolean();
    /** connect()'s own proof covers exactly the one page load it starts (its origin, a few seconds), then it is used up. */
    private final AtomicReference<ProofToken> provenLoad = new AtomicReference<>();

    private record ProofToken(String origin, long at) {
    }
    private FrameLayout root;
    private WebView web;
    private View screen;
    private int screenKind = NONE;
    private String screenCode;
    private CredentialStore store;
    private volatile Profile profile;
    /** Origin ("http://host:port") the shown document was loaded for; null while none or while switching. */
    private volatile String origin;
    private volatile int trust = TRUST_NONE;
    /** The shown document stored the key itself (a pairing launch's page may read only that key, never an older one). */
    private volatile boolean keySavedHere;
    /** Counts documents: a key access belongs to the document it was allowed for (keyReadToken/keyWriteToken/keySaved). */
    private volatile int navigation;
    private int busyChecks;
    /** Why the cable proof refused the last page load (PROOF_*), for the screen it leads to. */
    private volatile int proofRefusal = -1;
    private volatile String webViewVersion = "";
    /** The launch address with #pair=, loaded once when the cable answers soon after the launch. */
    private String pendingPair;
    private long pendingPairAt;
    /** The pairing launch's address the last choice loaded (null: the shown or loading page is no pairing page). */
    private String shownPair;
    /** The address to load once about:blank has replaced the previous document. */
    private String pendingLoad;
    private int pendingTrust;
    /** When the PC sent the launch whose pairing page is shown (elapsedRealtime; -1: none): its keyless trust window. */
    private volatile long pairLaunchAt = -1;
    private boolean needsConnect = true;
    private int generation;
    private int failures;
    private long delay = RETRY_MS;
    private String lastNoted;
    private boolean resumed;
    private final BackPress back = new BackPress();
    private Runnable backTimeout;
    private ConnectivityManager.NetworkCallback networkCallback;
    private BroadcastReceiver usbReceiver;
    private boolean usbConnected;
    private boolean debuggable;
    /**
     * The WebView let a request to the cable's origin through in this process. Its connection pools live as long as the
     * process (not this activity) and may then keep connections to whatever answered on the cable's port. Such a process
     * restarts before it uses the cable after a gap (R23) and before it loads a new pairing launch (F1, handleIntent).
     */
    private static volatile boolean cableUsed;
    /**
     * A cable gap (ruling R23): the cable's port may have been free for any program on the phone - USB gone, a cable
     * check that was not good, a failed cable page, a refused cable connection. Kept in the app's prefs (across the
     * restart too). While set, every cable request is answered 503 and no page on the cable gets the key; it ends with
     * the first good check: at once in a process that never used the cable, otherwise by restarting the process.
     */
    private volatile boolean gapped;
    /** The process is about to end for a restart after a gap: nothing is loaded or checked any more. */
    private boolean restarting;
    /** The pairing launch this process put in the prefs for the next one (restart first, F1 and FRA-M2); null: none. */
    private String carriedPair;
    /** How often Restart was started for the restart under way (startRestart), and since when it is under way. */
    private int restartTries;
    private long restartSince;
    private final Runnable restartStill = this::restartStill;
    /**
     * A pairing launch carried across a restart, taken from the prefs once by the first activity of this process: an
     * activity Android creates anew in the same process (Restart's own start replacing the one a launch opened) still
     * loads it, until its page loads (pairingUsed) or it is too old (carriedPairUsable).
     */
    private static volatile CredentialStore.PendingPair carriedInProcess;
    /** The page's file input that waits for an answer (Chrome.onShowFileChooser); answered exactly once (answerFiles). */
    private ValueCallback<Uri[]> fileInput;
    private static final int PICK_FILES = 1;
    /** E-APP-NOTICE is noted once per process (noticesOpened). */
    private static volatile boolean noticeFaultNoted;

    /** Debug builds only (logcat tag EmberDeckApp, read by Test-AndroidApp.ps1): the way decisions, pairing codes hidden. */
    private void trace(String what) {
        if (debuggable) {
            android.util.Log.d("EmberDeckApp", what.replaceAll("#pair=[A-Za-z0-9_-]+", "#pair=<secret>"));
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        // The app's own HttpURLConnection use is probe() and prove(): each must test a fresh connection.
        System.setProperty("http.keepAlive", "false");
        store = new CredentialStore(this);
        profile = store.loadProfile();
        gapped = store.gap();
        trace("start: cable gap " + gapped + ", cable used in this process " + cableUsed);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.background));
        setContentView(root);
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams attributes = window.getAttributes();
        attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        window.setAttributes(attributes);
        immersive();

        PackageInfo provider = WebView.getCurrentWebViewPackage();
        webViewVersion = provider != null && provider.versionName != null ? provider.versionName : "";
        if (!webViewVersion.isEmpty() && !Connection.webViewRecentEnough(webViewVersion)) {
            webViewMissing();
            return;
        }
        try {
            if (debuggable) {
                WebView.setWebContentsDebuggingEnabled(true);
            }
            createWebView();
        } catch (RuntimeException e) {
            // No usable WebView provider on this phone.
            webViewMissing();
            return;
        }
        watchNetwork();
        watchUsb();
        // A pairing launch that met a cable gap (FRA-M2) or a process that used the cable (F1) in the previous process:
        // taken from the prefs once, only while still fresh; kept for this process (carriedInProcess) until its page loads.
        CredentialStore.PendingPair taken = store.takePendingPair();
        if (taken != null) {
            carriedInProcess = taken;
        }
        CredentialStore.PendingPair carried = carriedInProcess;
        if (carried != null && Connection.carriedPairUsable(carried.url(), carried.at(), SystemClock.elapsedRealtime(), PAIR_VALID_MS)
                && !store.pairingUsed(carried.url())) {
            pendingPair = carried.url();
            pendingPairAt = carried.at();
            trace("pairing launch carried across the restart");
        }
        // A restored activity (process killed, task reopened from Recents) replays its old intent: never read again.
        handleIntent(getIntent(), state == null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        restartMayBeDropped();
        handleIntent(intent, true);
        if (resumed) {
            connectIfWanted();
        }
    }

    /**
     * A new start or this task back in front while the process restarts: Restart, started a moment ago in its own task,
     * may have been dropped before Android created it (startRestart) - checked again in RESTART_RECHECK_MS.
     */
    private void restartMayBeDropped() {
        if (restarting) {
            ui.removeCallbacks(restartStill);
            ui.postDelayed(restartStill, RESTART_RECHECK_MS);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        restartMayBeDropped();
        immersive();
        if (web != null) {
            web.onResume();
        }
        connectIfWanted();
        noticesOpened();
    }

    @Override
    protected void onPause() {
        resumed = false;
        ui.removeCallbacks(tick);
        if (web != null) {
            web.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopBrightnessWatch();
        ui.removeCallbacks(tick);
        ui.removeCallbacks(blankRetry);
        ui.removeCallbacks(releaseAwake);
        if (backTimeout != null) {
            ui.removeCallbacks(backTimeout);
        }
        if (networkCallback != null) {
            try {
                getSystemService(ConnectivityManager.class).unregisterNetworkCallback(networkCallback);
            } catch (RuntimeException ignored) {
                // already gone
            }
        }
        if (usbReceiver != null) {
            try {
                unregisterReceiver(usbReceiver);
            } catch (RuntimeException ignored) {
                // already gone
            }
        }
        probes.shutdownNow();
        keyProofs.shutdownNow();
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            immersive();
        }
    }

    /** A touch on the screen: the person uses the page, so it may answer back presses again (BackPress.interacted). */
    @Override
    public boolean dispatchTouchEvent(MotionEvent event) {
        if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            back.interacted();
        }
        return super.dispatchTouchEvent(event);
    }

    /** A key other than back (a keyboard on a tablet): the same as a touch. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN && event.getKeyCode() != KeyEvent.KEYCODE_BACK) {
            back.interacted();
        }
        return super.dispatchKeyEvent(event);
    }

    /**
     * The page first: what is open on top closes on back (BackPress.ASK_PAGE, the page's cancelable "emberdeck-back").
     * When the page does not take it, or does not answer within BackPress.ANSWER_MS: a short hint, and a second press
     * within 2 seconds closes the app; a page that keeps taking back without a touch in between is passed by (BackPress).
     */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        long now = SystemClock.uptimeMillis();
        WebView page = web;
        int question = page == null ? 0 : back.ask(now);
        if (question == 0) {
            onBack(back.unhandled(now));
            return;
        }
        if (backTimeout != null) {
            ui.removeCallbacks(backTimeout);
        }
        backTimeout = () -> onBack(back.answer(question, null, SystemClock.uptimeMillis()));
        ui.postDelayed(backTimeout, BackPress.ANSWER_MS);
        page.evaluateJavascript(BackPress.ASK_PAGE, result -> onBack(back.answer(question, result, SystemClock.uptimeMillis())));
    }

    private void onBack(BackPress.Step step) {
        if (step == BackPress.Step.EXIT) {
            finish();
        } else if (step == BackPress.Step.HINT && !isFinishing()) {
            Toast.makeText(this, R.string.press_back_again, Toast.LENGTH_SHORT).show();
        }
    }

    /* ---------------- connection ---------------- */

    /**
     * Launch values count only for a fresh start through .OpenFromPc (adb shell): not for a restored activity, not for a
     * start from Recents (FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY), never twice for the same intent, and only when all values
     * are valid (extras "url", "lan" and "vpn"; the intent's data is ignored). Then they become the profile (a new Wi-Fi
     * address or address for on the road replaces the old one, so the key follows the PC), and a pairing code that was
     * never used before is loaded once. Any other start only connects with the stored profile.
     */
    private void handleIntent(Intent intent, boolean fresh) {
        needsConnect = true;
        // Component and action first: the extras of any other start (another app's intent) are never even read.
        if (intent == null || !fromPc(intent) || !ACTION_OPEN.equals(intent.getAction())) {
            trace("start without launch values");
            return;
        }
        String url;
        String lan;
        String vpn;
        boolean consumed;
        try {
            consumed = intent.getBooleanExtra(CONSUMED, false);
            url = intent.getStringExtra(EXTRA_URL);
            lan = intent.getStringExtra(EXTRA_LAN);
            vpn = intent.getStringExtra(EXTRA_VPN);
        } catch (RuntimeException e) {
            trace("launch values unreadable");
            return;
        }
        if (!fresh || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 || consumed) {
            trace("launch replay ignored (entrance)");
            return;
        }
        try {
            intent.putExtra(CONSUMED, true);
        } catch (RuntimeException e) {
            return;
        }
        if (!Connection.launchAccepted(url, lan, vpn)) {
            trace("launch values refused");
            return;
        }
        // The app's cable is always http://127.0.0.1:port, also when the PC's launch says localhost (loopback split).
        url = Connection.canonicalCableUrl(url);
        Profile next = Connection.fromLaunch(url, lan, vpn, profile);
        if (!next.equals(profile)) {
            profile = next;
            store.saveProfile(next);
            // Whose addresses these are is open until the cable proves it (addressesProven): sharing keeps its own.
            store.setLaunchOpen(true);
        }
        // The PC sends a pairing launch once more when nothing reached it after 10 s (integration B5): a repeat of a
        // launch this process still waits to load, or whose pairing page is loading or shown, keeps that pairing.
        String waiting = pendingPair;
        long waitingAt = pendingPairAt;
        pendingPair = null;
        if (gapped && cableUsed) {
            // EmberDeck has set the cable up again, but this process may keep connections from the gap: it restarts
            // first. The profile is kept (prefs); a pairing code stays unused, so the PC can send the same launch again.
            // A restart never counts as a launch from the PC. A pairing launch goes across the restart in the prefs
            // (FRA-M2: the PC sends it once more at most, which may be this one): the new process loads it if it is
            // still fresh, bound to this launch's time (a repeat of the one already carried keeps the first time).
            if (url.equals(carriedPair)) {
                // The PC's resend while this process restarts for that launch (F1 marks a gap as well, review FX3 I-1).
                trace("launch repeated: the pairing still waits (across the restart)");
            } else if (url.contains("#pair=") && !store.pairingUsed(url)) {
                carriedPair = url;
                store.savePendingPair(url, url.equals(waiting) ? waitingAt : SystemClock.elapsedRealtime());
            }
            trace("launch during a cable gap: restart first, pairing code not used");
            restartAfterGap("launch from the PC");
            return;
        }
        if (restarting) {
            // This process ends for a restart: nothing is loaded here any more. A new pairing launch goes across in the
            // prefs (the same one again - the PC's resend - keeps the time of the first). Restart may have been dropped
            // meanwhile: onNewIntent (restartMayBeDropped) checks it again sooner.
            if (url.equals(carriedPair)) {
                trace("launch repeated: the pairing still waits (across the restart)");
            } else if (url.contains("#pair=") && !store.pairingUsed(url)) {
                carriedPair = url;
                store.savePendingPair(url, SystemClock.elapsedRealtime());
                trace("launch during the restart: the pairing goes across");
            }
            return;
        }
        // The address is marked used only when its pairing page loads (navigate): a first cable check that failed does not
        // spend the launch, the PC's re-send can still pair (review RA M-3).
        if (url.equals(shownPair) && (pendingLoad != null ? pendingTrust : trust) == TRUST_PAIR) {
            needsConnect = false;
            trace("launch repeated: the pairing page stays");
            return;
        }
        boolean repeat = url.equals(waiting);
        if (repeat || (url.contains("#pair=") && !store.pairingUsed(url))) {
            long at = repeat ? waitingAt : SystemClock.elapsedRealtime();
            if (cableUsed) {
                // F1 (CHKB): this process let cable requests through, and its WebView's connection pools may still hold
                // a connection to whatever answered on the cable's port then - a program's pairing page that keeps its
                // connections alive would get this launch's page request, and with it the real pairing code. The pairing
                // page must come from the PC through the current reverse rule: the process restarts first (no backoff:
                // the new process has not used the cable, so it never restarts again for this launch) and the launch
                // goes across in the prefs, bound to its own time (FRA-M2), so the new process loads it on a fresh
                // network stack. And like after any gap, the new process empties the WebView's HTTP cache and web
                // storage before its first cable load (review FX3 I-1): a page that program sent to be kept (Cache-Control
                // max-age) would otherwise be served from the disk cache - which a restart keeps - with the real code.
                // The gap mark goes to the prefs before the restart; the new process ends it without restarting again
                // (it has not used the cable: gapOver -> clearGap -> purgeCable). Gap first: savePendingPair commits, and
                // with it the gap mark that setGap only applies.
                markGap("pairing launch after cable use");
                carriedPair = url;
                store.savePendingPair(url, at);
                trace("pairing launch after cable use in this process: restart first, pairing code not used");
                restartNow("pairing launch after cable use");
                return;
            }
            pendingPair = url;
            pendingPairAt = at;
            if (repeat) {
                trace("launch repeated: the pairing still waits");
            }
        }
        trace("launch accepted, pairing " + (pendingPair != null));
    }

    private boolean fromPc(Intent intent) {
        ComponentName component = intent.getComponent();
        return component != null && getPackageName().equals(component.getPackageName()) && FROM_PC.equals(component.getClassName());
    }

    private void connectIfWanted() {
        if (screenKind == WEBVIEW_OLD || web == null || restarting) {
            return;
        }
        if (needsConnect || (origin == null && screenKind != SETUP && pendingLoad == null)) {
            needsConnect = false;
            connect();
        } else {
            schedule();
        }
    }

    /**
     * Chooses the way: the cable when it answers and proves to be this PC (not needed for EmberDeck's own pairing launch;
     * without a key and without a pairing launch the cable is never tried, review RA I-1), else the Wi-Fi address, else the
     * address for on the road (app 1.1), each only when it answers; none: the reconnect screen (no key and no network
     * address: the set-up screen).
     */
    private void connect() {
        if (web == null || screenKind == WEBVIEW_OLD || restarting) {
            return;
        }
        Profile p = profile;
        if (p == null) {
            showSetup(null);
            return;
        }
        if (pendingPair != null && SystemClock.elapsedRealtime() - pendingPairAt > PAIR_VALID_MS) {
            pendingPair = null;
        }
        String[] key = pendingPair == null ? store.loadKey() : null;
        boolean pairing = pendingPair != null;
        // Review RA I-1: without a key the cable is only for EmberDeck's own pairing launch; otherwise the Wi-Fi address.
        boolean tryCable = Connection.cableAllowed(key != null, pairing);
        // A new generation first: a choice still on its way from an earlier connect() never lands on the set-up screen.
        int gen = ++generation;
        if (Connection.needsSetup(p, key != null, pairing)) {
            trace("no key and no Wi-Fi address: the cable only for a pairing launch from the PC");
            showSetup(null);
            return;
        }
        probes.execute(() -> {
            // A good proof overtaken by a failure recorded meanwhile (another thread) does not count: asked once more.
            int result = PROOF_GONE;
            boolean counts = false;
            if (tryCable) {
                int attempts = 0;
                do {
                    long ticket = cableTrust.begin();
                    result = checkCable(p.port(), key);
                    counts = noteProof(ticket, key, result);
                } while (result == PROOF_OK && !counts && ++attempts < 2);
                if (result != PROOF_OK) {
                    markGap("connect: cable check " + result);
                }
            }
            boolean cable = result == PROOF_OK && counts;
            if (cable && key != null) {
                addressesProven(key, p);
            }
            // Still overtaken: the cable answered, but no proof counts yet - like a busy PC.
            int proof = result == PROOF_OK && !counts ? PROOF_BUSY : result;
            String found = cable ? Connection.cableUrl(p.port()) : null;
            if (!cable) {
                // Wi-Fi first, then the address for on the road: the first that answers.
                for (String way : Connection.networkWays(p)) {
                    if (probe(way)) {
                        found = way;
                        break;
                    }
                }
            }
            String target = found;
            boolean ok = target != null;
            ui.post(() -> {
                if (gen == generation && !isFinishing() && !isDestroyed()) {
                    chosen(ok ? target : null, cable, cable && key != null, proof);
                }
            });
        });
    }

    private void chosen(String target, boolean cable, boolean proven, int proof) {
        trace("chosen target=" + target + " cable=" + cable + " proven=" + proven + " proof=" + proof);
        if (cable && gapped && !gapOver("connect")) {
            // The process restarts (or waits for its turn); nothing is loaded meanwhile.
            return;
        }
        // The cable answered, but not with a good proof (a wrong one, or still busy after the busy limit): never the
        // general "unreachable", always the cable proof's own code.
        boolean refused = proof == PROOF_FOREIGN || proof == PROOF_BUSY;
        if (refused) {
            noteOnce(AppCodes.CABLE_PROOF);
        }
        String url = target;
        int level = TRUST_PROVEN;
        if (cable && pendingPair != null) {
            url = pendingPair;
            level = TRUST_PAIR;
        } else if (cable && !proven) {
            // Not reached (review RA I-1: without a key the cable is tried only for a pairing launch); never any trust.
            level = TRUST_NONE;
        }
        // A pairing launch is good for the first choice after it only; its page is trusted without a key only within the
        // window of that launch (FRA-I1).
        if (level == TRUST_PAIR) {
            pairLaunchAt = pendingPairAt;
        }
        pendingPair = null;
        shownPair = level == TRUST_PAIR ? url : null;
        if (target == null) {
            showUnreachable(refused ? AppCodes.CABLE_PROOF : AppCodes.UNREACHABLE, 0);
            delay = proof == PROOF_BUSY ? Math.min(delay * 2, BUSY_MAX_MS) : RETRY_MS;
            schedule();
            return;
        }
        delay = RETRY_MS;
        busyChecks = 0;
        provenLoad.set(cable && proven ? new ProofToken(Connection.originOf(url), SystemClock.elapsedRealtime()) : null);
        load(url, level);
        schedule();
    }

    /**
     * Records the result of a cable proof that began with {@code ticket} (any thread) and says whether it counts: a good
     * one marks the cable as this PC unless a failure was recorded since it began (CableTrust); anything else - busy,
     * wrong, timed out, gone - takes that mark away at once (no key for any page, every cable request 503) and doubts
     * the shown document if it protects a key. Without a key nothing was proven and nothing is recorded.
     */
    private boolean noteProof(long ticket, String[] key, int proof) {
        if (key == null) {
            return proof == PROOF_OK;
        }
        if (proof == PROOF_OK) {
            return cableTrust.ok(ticket, SystemClock.elapsedRealtime());
        }
        cableTrust.fail(ticket, navigation, protectsKey());
        return false;
    }

    private boolean cableProven() {
        return cableTrust.proven();
    }

    /**
     * Any thread: marks a cable gap (kept in the prefs) - the cable's port may have been free for another program. What
     * the WebView kept from the cable meanwhile is forgotten at once (purgeCable).
     */
    private void markGap(String why) {
        if (!gapped) {
            gapped = true;
            store.setGap(true);
            trace("cable gap: " + why);
            ui.post(() -> purgeCable("gap marked"));
        }
    }

    /**
     * UI thread: the gap ends without a restart (this process never let a cable request through). The first cable load
     * after it meets nothing from the time of the gap (purgeCable) - also in the new process after a restart, whose
     * WebView reads its cache from the disk.
     */
    private void clearGap() {
        gapped = false;
        store.setGap(false);
        purgeCable("first cable load after the gap");
        trace("cable gap over: the cable was not used in this process, no restart");
    }

    /**
     * UI thread: forgets what the WebView kept from the time the cable's port may have been someone else's (integration
     * I1, breaker ruling of L1 round 5): the whole HTTP cache - a response cached then (a chunk the page never asked the
     * PC for, sent with a long max-age) would otherwise be served to a later cable page without asking the PC, and a
     * process restart does not empty the disk cache - and the pages' web storage. WebStorage.deleteOrigin for the cable's
     * origin left its localStorage in place (emulator bench, review M-5), so all web storage goes (deleteAllData: the
     * Wi-Fi way's page loses its conveniences too, nothing more - the key lives in the app: CredentialStore). Called when
     * a gap is marked, before the first cable load after a gap and before a doubted page is loaded afresh.
     */
    private void purgeCable(String why) {
        if (web == null) {
            return;
        }
        web.clearCache(true);
        WebStorage.getInstance().deleteAllData();
        trace("cable cache and storage cleared (" + why + ")");
    }

    /**
     * UI thread: the cable is usable again while a gap is marked. A process that never let a cable request through holds
     * no connection to whatever had the port: the gap simply ends (true, go on). Any other process restarts first
     * (false): its WebView might reuse a connection that the program on the port kept open. That is one restart per gap
     * at most - the new process has not used the cable yet.
     */
    private boolean gapOver(String why) {
        if (!gapped) {
            return true;
        }
        trace("cable usable again after a gap (" + why + "), cable used in this process " + cableUsed);
        if (!cableUsed) {
            clearGap();
            return true;
        }
        restartAfterGap(why);
        return false;
    }

    /**
     * Restarts the app's process (Restart, in its own process; nothing is passed in the intent). A cable that keeps
     * failing spaces the restarts out (RestartBackoff): until it is time, the gap stays - no cable request, no key on the
     * cable - and the check that is then due tries again. The time of the restart goes to the prefs at once (commit),
     * with the gap mark and the profile.
     */
    private void restartAfterGap(String why) {
        if (restarting) {
            return;
        }
        long now = SystemClock.elapsedRealtime();
        long lastAt = store.restartAt();
        long lastWait = store.restartWait();
        long wait = RestartBackoff.waitFor(now, lastAt, lastWait);
        if (wait > 0) {
            trace("restart after the cable gap in " + wait + " ms (the cable keeps failing)");
            ui.removeCallbacks(tick);
            ui.postDelayed(tick, wait + 100);
            return;
        }
        store.noteRestart(now, RestartBackoff.nextWait(now, lastAt, lastWait));
        restartNow("after the cable gap: " + why);
    }

    /**
     * Restarts the app's process now (Restart, in its own process; nothing is passed in the intent): after a gap
     * (restartAfterGap, spaced out) or for a pairing launch in a process that used the cable (F1, handleIntent). What
     * the next process needs is in the prefs already (profile, gap mark, a carried pairing launch).
     */
    private void restartNow(String why) {
        if (restarting) {
            return;
        }
        restarting = true;
        trace("restart (" + why + ")");
        ui.removeCallbacks(tick);
        ui.removeCallbacks(blankRetry);
        pendingLoad = null;
        if (web != null) {
            web.stopLoading();
            web.loadUrl("about:blank");
        }
        restartTries = 0;
        restartSince = SystemClock.elapsedRealtime();
        if (!startRestart()) {
            restarting = false;
            // Never a blank page: the reconnect screen. After a gap the next check tries the restart again (RestartBackoff
            // spaces the tries out) and the gap stays meanwhile; a pairing launch is never loaded in this process - it
            // waits in the prefs for the next one (60 s), and the PC can send it again.
            showUnreachable(AppCodes.UNREACHABLE, 0);
            delay = RETRY_MS;
            schedule();
        }
    }

    /**
     * Starts Restart (its own task and process) and checks after RESTART_STILL_MS that it ended this process. A launch
     * from the PC that reaches this process meanwhile brings its task to the front before Restart came up, and Android
     * then drops Restart without ever creating it (seen on the emulator with the PC's resend right after its launch): the
     * check starts it again, RESTART_TRIES times at most, then this process ends itself (the app is then opened again by
     * hand). False when it could not be started at all.
     */
    private boolean startRestart() {
        restartTries++;
        try {
            startActivity(new Intent(this, Restart.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION));
        } catch (RuntimeException e) {
            trace("restart could not start: " + e.getClass().getSimpleName());
            return false;
        }
        ui.removeCallbacks(restartStill);
        ui.postDelayed(restartStill, RESTART_STILL_MS);
        return true;
    }

    /**
     * This process still runs a while after Restart was started. Shown in front again (resumed): Restart was dropped, it
     * is started again. Behind Restart (not resumed): Restart is only slow, so no second one is started from here - wait,
     * RESTART_GIVE_UP_MS at most. (A Restart that is slow while this task is in front can still get a second start; that
     * one finds the old process gone and leaves a new main process alone, Restart's PID check.) Then, or after
     * RESTART_TRIES starts, the last resort: this process ends itself.
     */
    private void restartStill() {
        if (resumed && restartTries < RESTART_TRIES) {
            trace("restart: this process is in front again, Restart started again");
            if (startRestart()) {
                return;
            }
        } else if (!resumed && SystemClock.elapsedRealtime() - restartSince < RESTART_GIVE_UP_MS) {
            ui.postDelayed(restartStill, RESTART_STILL_MS);
            return;
        }
        trace("restart: this process still runs, it ends itself");
        Process.killProcess(Process.myPid());
    }

    /** During a cable gap no page on the cable gets the key (the Wi-Fi way's page has nothing to do with the port). */
    private boolean gapBlocksKey() {
        return gapped && Connection.isCableOrigin(origin);
    }

    /**
     * The key the shown document's cable is proven with: none for a pairing launch's page before it stored its own key
     * (an older key may belong to a pairing the PC has forgotten) and none while the phone holds no key.
     */
    private String[] proofKey() {
        return trust == TRUST_PAIR && !keySavedHere ? null : store.loadKey();
    }

    /**
     * Review FRA-I1: the shown page is a pairing launch's page and still within that launch's window (pairTrustOpen,
     * 250 s, the PC's whole pairing): only then does a bare HEAD answer count for a page without a key of its own - no
     * proof is possible, and after the PC's pairing window anything could answer (the PC's adb reverse rule may have
     * gone without a USB event).
     */
    private boolean keylessPairTrust() {
        return trust == TRUST_PAIR && Connection.pairTrustOpen(pairLaunchAt, SystemClock.elapsedRealtime());
    }

    /** The shown document is on the cable and has a key to lose (only such a document is doubted when the cable fails). */
    private boolean protectsKey() {
        return Connection.isCableOrigin(origin) && proofKey() != null;
    }

    /**
     * HEAD on the cable, then (with a key) the cable proof. Something that answers HEAD but breaks the proof off (reset,
     * cut, refused; not a timeout) is something on the port that cannot prove: PROOF_FOREIGN, never "unreachable".
     */
    private int checkCable(int port, String[] key) {
        if (!probe(Connection.cableUrl(port))) {
            return PROOF_GONE;
        }
        if (key == null) {
            return PROOF_OK;
        }
        int proof = prove(port, key);
        return proof == PROOF_GONE ? PROOF_FOREIGN : proof;
    }

    /**
     * Shows a page. The previous document never meets the new origin's trust: it is replaced by about:blank first, and
     * only when about:blank has really finished loading (onPageFinished) is the new origin bound and its address loaded.
     */
    private void load(String url, int level) {
        failures = 0;
        hideScreen();
        web.setVisibility(View.VISIBLE);
        origin = null;
        trust = TRUST_NONE;
        keySavedHere = false;
        navigation++;
        trace("load " + url + " trust=" + level);
        pendingLoad = url;
        pendingTrust = level;
        web.stopLoading();
        web.loadUrl("about:blank");
        ui.removeCallbacks(blankRetry);
        ui.postDelayed(blankRetry, 3000);
    }

    /** about:blank has finished loading (onPageFinished): the previous document is gone, load what waits. */
    private void continueAfterBlank() {
        ui.removeCallbacks(blankRetry);
        if (pendingLoad != null && web != null) {
            navigate(pendingLoad, pendingTrust);
        }
    }

    /** about:blank did not report back in 3 seconds: ask for it again (never load without it). */
    private void blankRetry() {
        if (pendingLoad != null && web != null) {
            trace("about:blank again");
            web.stopLoading();
            web.loadUrl("about:blank");
            ui.postDelayed(blankRetry, 3000);
        }
    }

    private void navigate(String url, int level) {
        pendingLoad = null;
        lastNoted = null;
        origin = Connection.originOf(url);
        trust = level;
        keySavedHere = false;
        navigation++;
        exemptOnce.set(level == TRUST_PAIR);
        mainFrameFailed = false;
        if (level == TRUST_PAIR) {
            store.markPairingUsed(url);
        }
        // A page shows again: the display stays on, the page keeps it or lets it go through setKeepAwake (I-2) - but a
        // load attempt after the reconnect window is over does not light it again (only a page that really loaded,
        // onPageFinished), so "HEAD answers, page fails" lets the display sleep (FRA follow-up).
        if (ScreenAwake.takeOnLoad(reconnectSince, SystemClock.elapsedRealtime())) {
            keepAwake(true);
        }
        // A pairing launch's cable (EmberDeck just set it up) counts as this PC; a proven load was marked by its proof
        // (noteProof). An unpaired phone never loads the cable otherwise (review RA I-1).
        if (Connection.isCableOrigin(origin) && level == TRUST_PAIR) {
            cableTrust.exempt();
        }
        web.loadUrl(url);
    }

    private void schedule() {
        ui.removeCallbacks(tick);
        if (resumed) {
            ui.postDelayed(tick, delay);
        }
    }

    /**
     * Every 5 seconds: on the reconnect screen try again; with a page check its way (on the cable, once a key belongs to
     * the shown document or the phone, with the cable proof, so a program that took the port over is noticed) and prefer
     * the cable. A busy cable (proof answered 429/503 or timed out) keeps the page, but without the key and without any
     * cable request (noteProof), and only for BUSY_CAP_MS after the last good proof or BUSY_CAP_CHECKS checks; then it
     * counts as failed (connect(): E-APP-CABLE-PROOF or the Wi-Fi way). A cable page that went through a time without a
     * good proof (doubted: parts of it may have failed or come from whatever held the port) is loaded afresh as soon as
     * the cable proves again.
     */
    private void tick() {
        if (!resumed || web == null || screenKind == SETUP || screenKind == WEBVIEW_OLD || restarting) {
            return;
        }
        if (pendingLoad != null) {
            schedule();
            return;
        }
        Profile p = profile;
        String current = origin;
        if (screenKind == UNREACHABLE || current == null || p == null) {
            connect();
            return;
        }
        int gen = generation;
        int document = navigation;
        boolean onCable = Connection.isCableOrigin(current);
        // A pairing page proves the cable once it stored its own key (an older stored key may belong to a pairing the PC
        // has forgotten and would fail while the new pairing runs).
        String[] key = proofKey();
        // Review RA I-1: without a key only the pairing launch's page uses the cable; a page on the Wi-Fi address is
        // never pulled over to whatever answers on the loopback port.
        // FRA-I1: and only within its launch's window; after it the page is replaced (Wi-Fi way or set-up screen).
        boolean tryCable = Connection.cableAllowed(key != null, onCable && keylessPairTrust());
        probes.execute(() -> {
            int result = PROOF_GONE;
            boolean good = false;
            if (tryCable) {
                long ticket = cableTrust.begin();
                int proof = checkCable(p.port(), key);
                good = noteProof(ticket, key, proof);
                if (proof != PROOF_OK) {
                    markGap("check: cable " + proof);
                } else if (good) {
                    addressesProven(key, p);
                }
                // A page without a proof to lose (a pairing launch's page before it stored its own key) gets back what
                // navigate() gave it as soon as the cable answers: it is never left unproven for good.
                if (key == null && onCable && proof == PROOF_OK) {
                    cableTrust.ok(ticket, SystemClock.elapsedRealtime());
                }
                result = proof;
            }
            final int proof = result;
            final boolean counts = good;
            boolean cable = proof == PROOF_OK && counts;
            boolean shown = onCable ? cable : probe(current + "/");
            // On the address for on the road: back to the Wi-Fi address as soon as it answers (no VPN in between).
            boolean lanBack = !cable && Connection.preferLan(p, current) && probe(p.lan());
            trace("check cable=" + onCable + " proof=" + proof + " counts=" + counts + " lanBack=" + lanBack);
            ui.post(() -> {
                if (gen != generation || isFinishing() || isDestroyed()) {
                    return;
                }
                if (proof != PROOF_BUSY) {
                    busyChecks = 0;
                }
                if (gapped && cable) {
                    // Usable again after a gap: a process that used the cable restarts, a clean one loads it afresh.
                    if (gapOver("check")) {
                        connect();
                    }
                    return;
                }
                if (onCable && cable && document == navigation && cableTrust.doubted(document)) {
                    // The cable proves again, but this page lived through a time without a proof: never trusted again,
                    // a fresh load (it also brings back parts of the page that failed meanwhile).
                    trace("cable proven again: fresh load of the doubted page");
                    purgeCable("fresh load of a doubted page");
                    connect();
                } else if (!onCable && cable) {
                    connect();
                } else if (lanBack) {
                    trace("Wi-Fi answers again: leaving the address for on the road");
                    connect();
                } else if (shown) {
                    failures = 0;
                    delay = RETRY_MS;
                    schedule();
                } else if (onCable && proof == PROOF_BUSY) {
                    // No backoff here: the page waits without key and cable requests, so the limit comes in the
                    // regular 5-second rhythm (about 15 to 25 seconds after the last good proof).
                    busyChecks++;
                    if (busyChecks >= BUSY_CAP_CHECKS || SystemClock.elapsedRealtime() - cableTrust.provenAt() > BUSY_CAP_MS) {
                        trace("busy cable for too long");
                        busyChecks = 0;
                        connect();
                    } else {
                        delay = RETRY_MS;
                        schedule();
                    }
                } else if (++failures >= 2) {
                    connect();
                } else {
                    schedule();
                }
            });
        });
    }

    /**
     * A HEAD request to EmberDeck's page over a new connection: true for 200 within 2 seconds (never through a proxy).
     * Never a kept-alive connection: one opened through adb reverse outlives the cable rule and would still answer.
     */
    private static boolean probe(String url) {
        HttpURLConnection c = null;
        try {
            c = open(url);
            c.setRequestMethod("HEAD");
            return c.getResponseCode() == 200;
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            if (c != null) {
                c.disconnect();
            }
        }
    }

    /**
     * The cable proof (CableProof) against http://127.0.0.1:port: PROOF_OK only for EmberDeck holding this device's key;
     * PROOF_BUSY for 429, 503 or a timeout; PROOF_FOREIGN for a wrong MAC, 404 or any other answer; PROOF_GONE when
     * nothing answers.
     */
    private int prove(int port, String[] key) {
        String nonce = CableProof.newNonce(random);
        HttpURLConnection c = null;
        try {
            c = open(Connection.cableUrl(port) + CableProof.PATH.substring(1));
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            byte[] body = CableProof.requestBody(key[0], nonce).getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = c.getOutputStream()) {
                out.write(body);
            }
            int status = c.getResponseCode();
            if (status == 429 || status == 503) {
                return PROOF_BUSY;
            }
            String answer = status == 200 ? read(c.getInputStream(), 1024) : null;
            return CableProof.verify(key[1], nonce, status, answer) ? PROOF_OK : PROOF_FOREIGN;
        } catch (SocketTimeoutException e) {
            return PROOF_BUSY;
        } catch (IOException | RuntimeException e) {
            return PROOF_GONE;
        } finally {
            if (c != null) {
                c.disconnect();
            }
        }
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
        c.setRequestProperty("Connection", "close");
        c.setConnectTimeout(PROBE_TIMEOUT_MS);
        c.setReadTimeout(PROBE_TIMEOUT_MS);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        return c;
    }

    private static String read(InputStream in, int limit) throws IOException {
        try (InputStream stream = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[256];
            int n;
            while ((n = stream.read(buffer)) > 0) {
                if (out.size() + n > limit) {
                    return null;
                }
                out.write(buffer, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private void watchNetwork() {
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                ui.post(MainActivity.this::networkChanged);
            }

            @Override
            public void onLost(Network network) {
                ui.post(MainActivity.this::networkChanged);
            }
        };
        try {
            getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(networkCallback);
        } catch (RuntimeException e) {
            networkCallback = null;
        }
    }

    private void networkChanged() {
        if (resumed && web != null && (screenKind == NONE || screenKind == UNREACHABLE)) {
            ui.removeCallbacks(tick);
            ui.postDelayed(tick, 500);
        }
    }

    /** The next check of the way in 300 ms instead of the regular 5 seconds (any thread). */
    private void checkSoon() {
        ui.removeCallbacks(tick);
        ui.postDelayed(tick, 300);
    }

    /**
     * The USB cable going away ends adb reverse at once and frees the cable's port for any program on the phone: that
     * counts as a failed cable check right then, not only at the next 5-second check. Only a change from connected to
     * not connected counts (the sticky state at registration is the starting point); without the broadcast (no USB on
     * this device) nothing changes.
     */
    private void watchUsb() {
        usbReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                boolean connected = intent.getBooleanExtra("connected", false);
                boolean lost = usbConnected && !connected && !isInitialStickyBroadcast();
                usbConnected = connected;
                if (lost) {
                    usbLost();
                }
            }
        };
        try {
            IntentFilter filter = new IntentFilter(USB_STATE);
            Intent current = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? registerReceiver(usbReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
                    : registerReceiver(usbReceiver, filter);
            usbConnected = current != null && current.getBooleanExtra("connected", false);
            trace("usb " + (current == null ? "state unknown" : usbConnected ? "connected" : "not connected"));
        } catch (RuntimeException e) {
            usbReceiver = null;
        }
    }

    /** UI thread (the receiver's): the cable is gone, the shown cable page (with a key) is unproven and doubted. */
    private void usbLost() {
        trace("usb disconnected");
        markGap("usb disconnected");
        cableTrust.fail(cableTrust.begin(), navigation, protectsKey());
        if (resumed) {
            checkSoon();
        }
    }

    /* ---------------- WebView ---------------- */

    private void createWebView() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.background));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new AppBridge(this), "EmberDeckApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        refuseServiceWorkers();
        web.setVisibility(View.INVISIBLE);
        root.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private static WebResourceResponse refused(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private final class Client extends WebViewClient {
        /**
         * The page navigates only within the origin the app loaded it for; anything else (links, other sites, intents,
         * the other way to the PC) opens nothing. Only the app switches between cable and Wi-Fi (load()).
         */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            String bound = origin;
            return bound == null || !Connection.allowedNavigation(profile, url) || !bound.equals(Connection.originOf(url));
        }

        /**
         * No request of the page leaves the profile's two origins (403; data: and blob: stay local). A main-frame load on
         * the cable once paired needs a cable proof of its own (a page reload included): connect()'s proof covers
         * exactly the load it started (a token used up here, a few seconds old at most), and the first load of a fresh
         * pairing launch needs none. Every other cable request (scripts loaded later, pictures, fetch) is answered 503
         * while the latest proof is not good (cableProven()). A request decided here before the next check noticed a
         * takeover still reaches whatever holds the port, and what it serves runs in the page: that code never gets or
         * replaces the key, because every key access proves the cable afresh (provenForKey), and a page that went
         * through a failed check is never trusted again (doubted, loaded afresh). During a cable gap no cable request goes
         * out at all, and every request that does go out marks this process as having used the cable (cableUsed: after
         * the next gap it restarts before it uses the cable again). Note: WebSocket connections (ws://) never pass through
         * here; the phone page's CSP limits them to ws: and its code to its own origin.
         */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (Connection.serviceWorkerScript(request.getRequestHeaders())) {
                // Review RA I-3: no service worker is ever registered (refuseServiceWorkers).
                return refused(403, "Forbidden");
            }
            String scheme = request.getUrl().getScheme();
            String url = request.getUrl().toString();
            if (("http".equals(scheme) || "https".equals(scheme)) && !Connection.allowedNavigation(profile, url)) {
                return refused(403, "Forbidden");
            }
            String target = Connection.originOf(url);
            if (!Connection.isCableOrigin(target)) {
                return null;
            }
            if (gapped) {
                if (request.isForMainFrame()) {
                    proofRefusal = PROOF_BUSY;
                }
                return refused(503, "Busy");
            }
            if (request.isForMainFrame()) {
                ProofToken token = provenLoad.getAndSet(null);
                if (exemptOnce.getAndSet(false)) {
                    cableUsed = true;
                    return null;
                }
                String[] key = store.loadKey();
                Profile p = profile;
                if (key == null || p == null) {
                    // Review RA I-1: without a key only the pairing launch's page loads from the cable (a reload of it).
                    if (Connection.cableRequestWithoutKey(origin, keylessPairTrust())) {
                        cableUsed = true;
                        return null;
                    }
                    trust = TRUST_NONE;
                    proofRefusal = PROOF_FOREIGN;
                    return refused(403, "Forbidden");
                }
                if (token != null && target.equals(token.origin()) && SystemClock.elapsedRealtime() - token.at() < PROOF_TOKEN_MS) {
                    cableUsed = true;
                    return null;
                }
                long ticket = cableTrust.begin();
                int proof = prove(p.port(), key);
                if (noteProof(ticket, key, proof)) {
                    if (trust == TRUST_NONE) {
                        trust = TRUST_PROVEN;
                    }
                    cableUsed = true;
                    return null;
                }
                if (proof != PROOF_OK) {
                    markGap("page load: cable proof " + proof);
                }
                // A good proof overtaken by a failure recorded meanwhile counts as busy (the next check decides).
                int refusal = proof == PROOF_OK ? PROOF_BUSY : proof;
                trust = TRUST_NONE;
                proofRefusal = refusal;
                return refusal == PROOF_BUSY ? refused(503, "Busy") : refused(403, "Forbidden");
            }
            if (!cableProven() && store.hasKey()) {
                return refused(503, "Busy");
            }
            if (proofKey() == null && !Connection.cableRequestWithoutKey(origin, keylessPairTrust())) {
                // Review RA I-1, FRA-I1: no key to prove with (none stored, or a pairing page before its own) and no
                // pairing page within its launch's window: nothing proves who listens on the cable's port.
                return refused(503, "Busy");
            }
            cableUsed = true;
            return null;
        }

        /** A document the app did not load for its origin gets no trust (defensive; navigation rules prevent it). */
        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            if (url != null && !url.startsWith("about:") && !String.valueOf(origin).equals(Connection.originOf(url))) {
                origin = null;
                trust = TRUST_NONE;
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url != null && url.startsWith("about:") && pendingLoad != null) {
                ui.post(MainActivity.this::continueAfterBlank);
            } else if (url != null && !url.startsWith("about:") && !mainFrameFailed && String.valueOf(origin).equals(Connection.originOf(url))) {
                // A page really loaded: the next reconnect screen starts a new keep-on window (FRA-M4), and the display
                // stays on again (the page keeps it or lets it go through setKeepAwake).
                reconnectSince = ScreenAwake.NOT_STARTED;
                keepAwake(true);
            }
        }

        /** The page itself could not load: the app's reconnect screen, never the WebView's error page. */
        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            boolean cableRequest = Connection.isCableOrigin(Connection.originOf(request.getUrl().toString()));
            String description = String.valueOf(error.getDescription());
            if (request.isForMainFrame()) {
                mainFrameFailed = true;
                trace("main frame error " + error.getErrorCode() + " " + description + " for " + request.getUrl());
                if (cableRequest) {
                    // A cable page that failed: its port may be free for another program.
                    markGap("cable page failed (" + error.getErrorCode() + ")");
                }
                ui.post(() -> pageFailed(AppCodes.UNREACHABLE, 0));
                return;
            }
            if (!cableRequest) {
                return;
            }
            if (error.getErrorCode() == WebViewClient.ERROR_CONNECT || description.contains("net::ERR_CONNECTION_REFUSED")) {
                // Nothing listened on the cable's port at that moment: any program could have taken it.
                markGap("cable connection refused");
            }
            // Any failed cable request (refused, reset, cut off, empty answer, timed out; the cable may be gone and its port
            // free for another program): a document with a key to lose gets no key and no cable request until a new
            // proof, which is asked for at once. A document without one (a pairing launch's page before it stored its own
            // key, a phone without a key) keeps the cable: nothing could ever prove it again (it has no key the PC is sure
            // to know).
            if (protectsKey()) {
                trace("cable request failed (" + error.getErrorCode() + " " + description + "): unproven until the next proof");
                cableTrust.fail(cableTrust.begin(), navigation, true);
                checkSoon();
            } else {
                trace("cable request failed (" + error.getErrorCode() + " " + description + "): no key to lose, cable kept");
            }
        }

        /** EmberDeck (or the cable proof) refused the page itself: the app's screen with a code, never an error page. */
        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) {
                mainFrameFailed = true;
                int proof = proofRefusal;
                proofRefusal = -1;
                int status = response.getStatusCode();
                String code = proof == PROOF_FOREIGN || proof == PROOF_BUSY ? AppCodes.CABLE_PROOF : proof >= 0 ? AppCodes.UNREACHABLE : AppCodes.HTTP;
                ui.post(() -> pageFailed(code, status));
            }
        }

        /** The WebView's renderer ended: a new WebView, the code noted for the PC. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            AppCodes.note(AppCodes.RENDERER, System.currentTimeMillis());
            if (view == web) {
                origin = null;
                trust = TRUST_NONE;
                pendingLoad = null;
                answerFiles(null);
                root.removeView(web);
                web.destroy();
                web = null;
                createWebView();
                connect();
            }
            return true;
        }
    }

    /**
     * App 1.2: only for the page's file input. A page without a WebChromeClient never got a dialog of its own; setting one
     * must not give it any, so every one of them is refused here.
     */
    private final class Chrome extends WebChromeClient {
        /**
         * "Send files to the PC" in EmberDeck's page: Android's photo picker or its file dialog, chosen by the person there.
         * Only for a page this activity trusts with the key; the page gets nothing but what was chosen, for this one time.
         */
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            answerFiles(null);
            if (!pageShown() || keyReadToken() < 0) {
                callback.onReceiveValue(null);
                return true;
            }
            fileInput = callback;
            pickFiles(FileRules.types(params.getAcceptTypes()), params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            return true;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            result.cancel();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            result.cancel();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
            result.cancel();
            return true;
        }

        @Override
        public boolean onJsBeforeUnload(WebView view, String url, String message, JsResult result) {
            // The app itself leaves the page (another way, a restart): nothing may hold it back.
            result.confirm();
            return true;
        }
    }

    /** The page's file input hears this once: what was chosen, or null (nothing chosen, no picker, page or WebView gone). */
    private void answerFiles(Uri[] chosen) {
        ValueCallback<Uri[]> waiting = fileInput;
        fileInput = null;
        if (waiting != null) {
            waiting.onReceiveValue(chosen);
        }
    }

    private void pickFiles(List<String> types, boolean several) {
        Intent pick = FileRules.onlyMedia(types) ? photoPicker(types, several) : null;
        if (pick == null) {
            pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, several);
            pick.setType(types.size() == 1 ? types.get(0) : "*/*");
            if (types.size() > 1) {
                pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
            }
        }
        try {
            startActivityForResult(pick, PICK_FILES);
        } catch (ActivityNotFoundException e) {
            answerFiles(null);
        }
    }

    /** Android's photo picker (13 and newer; it needs no permission), or null: then the file dialog. */
    private Intent photoPicker(List<String> types, boolean several) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return null;
        }
        Intent pick = new Intent(MediaStore.ACTION_PICK_IMAGES);
        if (several) {
            pick.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit());
        }
        if (types.size() == 1) {
            pick.setType(types.get(0));
        }
        return pick.resolveActivity(getPackageManager()) == null ? null : pick;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILES) {
            return;
        }
        List<Uri> chosen = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            ClipData several = data.getClipData();
            for (int i = 0; several != null && i < several.getItemCount(); i++) {
                chosen.add(several.getItemAt(i).getUri());
            }
            if (several == null) {
                chosen.add(data.getData());
            }
        }
        // What a picker answers is as little to be trusted as any other app.
        chosen.removeIf(uri -> uri == null || !FileRules.allowed(uri.getScheme(), uri.getAuthority(), getPackageName()));
        trace("files chosen: " + chosen.size());
        answerFiles(chosen.isEmpty() ? null : chosen.toArray(new Uri[0]));
    }

    /**
     * Review RA I-3: a service worker answers navigations and requests of its origin itself, and in the WebView such
     * answers never reach Client.shouldInterceptRequest - no main-frame proof, no 503 during a gap, no 403 origin filter.
     * EmberDeck's page uses none (CSP worker-src 'none'); a foreign page on a profile origin must not leave one either.
     * Every request a service worker makes (its script, imports, fetches) is refused here and its network loads are
     * blocked, so no worker can be registered or update itself; the page's own client refuses a registration's script
     * fetch as well (Connection.serviceWorkerScript). Process-wide setting, set again with every new WebView.
     */
    private static void refuseServiceWorkers() {
        ServiceWorkerController controller = ServiceWorkerController.getInstance();
        controller.setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return refused(403, "Forbidden");
            }
        });
        ServiceWorkerWebSettings settings = controller.getServiceWorkerWebSettings();
        settings.setBlockNetworkLoads(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
    }

    private void pageFailed(String code, int status) {
        if (web == null) {
            return;
        }
        showUnreachable(code, status);
        schedule();
    }

    /* ---------------- screens ---------------- */

    private void showSetup(String error) {
        blankPage();
        Profile p = profile;
        show(NativeScreen.setup(this, this, error, p == null ? null : shortAddress(p.lan()), p == null ? null : shortAddress(p.vpn())), SETUP, null);
    }

    /** The set-up screen with its two fields filled (what the profile has, or what was just typed). */
    private void showSetup(String error, String lan, String vpn) {
        blankPage();
        show(NativeScreen.setup(this, this, error, lan, vpn), SETUP, null);
    }

    /** "host:port" of a profile address for a field ("http://host:port/" without scheme and slash), or null. */
    private static String shortAddress(String address) {
        return address == null ? null : address.substring("http://".length(), address.length() - 1);
    }

    private void showUnreachable(String code, int status) {
        trace("screen " + code + " " + status);
        blankPage();
        noteOnce(code);
        if (screenKind != UNREACHABLE || !code.equals(screenCode)) {
            show(NativeScreen.unreachable(this, this, code, status, store.share().on() != null), UNREACHABLE, code);
        }
    }

    /**
     * No page behind an own screen (review FRA-I2): the shown document ends - no hidden page that keeps a WebSocket to
     * the PC, finishes a pairing nobody sees or talks to the bridge - and nothing waits to be loaded; the next way found
     * loads the page afresh.
     */
    private void blankPage() {
        origin = null;
        trust = TRUST_NONE;
        navigation++;
        pendingLoad = null;
        provenLoad.set(null);
        if (web != null) {
            web.stopLoading();
            web.loadUrl("about:blank");
        }
    }

    /** A page of the app's own choice is shown (no own screen over it): only then do the bridge's window calls count. */
    boolean pageShown() {
        return origin != null && screenKind == NONE;
    }

    /** Notes a code for the PC once per outage (until a way is found again), not on every retry. */
    private void noteOnce(String code) {
        if (!code.equals(lastNoted)) {
            lastNoted = code;
            AppCodes.note(code, System.currentTimeMillis());
        }
    }

    private void webViewMissing() {
        AppCodes.note(AppCodes.WEBVIEW_OLD, System.currentTimeMillis());
        show(NativeScreen.webViewOld(this, this), WEBVIEW_OLD, AppCodes.WEBVIEW_OLD);
    }

    private void show(View view, int kind, String code) {
        if (screen != null) {
            root.removeView(screen);
        }
        screen = view;
        screenKind = kind;
        screenCode = code;
        root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (web != null) {
            web.setVisibility(View.INVISIBLE);
        }
        ownScreenAwake(kind);
    }

    /**
     * Review RA I-2: an own screen has no standby, saver or dimming of the page (they went with it, and React cleanups do
     * not run on unload). The page's window brightness goes back to the system's; the display stays on only on the
     * reconnect screen and only for ScreenAwake.RETRY_WINDOW_MS after it first appeared (set-up, WebView too old: not at
     * all). The window starts once and ends only with a page that really loaded (onPageFinished), not with each load in
     * between that fails again (FRA-M4). The next page takes the display again (navigate) and keeps it through
     * setKeepAwake.
     */
    private void ownScreenAwake(int kind) {
        ui.removeCallbacks(releaseAwake);
        brightness(-1);
        long now = SystemClock.elapsedRealtime();
        if (kind == UNREACHABLE) {
            reconnectSince = ScreenAwake.windowStart(reconnectSince, now);
        }
        long left = kind == UNREACHABLE ? ScreenAwake.retryLeft(reconnectSince, now) : 0;
        keepAwake(left > 0);
        if (left > 0) {
            ui.postDelayed(releaseAwake, left);
        }
    }

    /** The reconnect screen's retry window is over: the display may go off (the system's screen timeout). */
    private void releaseAwake() {
        if (screenKind != NONE) {
            trace("own screen: the display may go off");
            keepAwake(false);
        }
    }

    private void hideScreen() {
        if (screen != null) {
            root.removeView(screen);
            screen = null;
        }
        screenKind = NONE;
        screenCode = null;
    }

    /**
     * The person typed the PC's Wi-Fi address and/or the address for on the road (app 1.1). The trusted profile's own
     * addresses keep its key; any other address is a new, unpaired PC (ruling R22): the stored key is dropped and the
     * page pairs with the short code.
     */
    @Override
    public void connectManual(String lanInput, String vpnInput) {
        boolean lanTyped = lanInput != null && !lanInput.trim().isEmpty();
        boolean vpnTyped = vpnInput != null && !vpnInput.trim().isEmpty();
        Profile p = Connection.fromManual(lanInput, vpnInput);
        if (p == null) {
            boolean lanWrong = !lanTyped ? !vpnTyped : Connection.normalizeLan(lanInput) == null;
            showSetup(getString(lanWrong ? R.string.setup_wifi_invalid : R.string.setup_vpn_invalid), lanInput, vpnInput);
            return;
        }
        boolean samePc = Connection.typedKeepsKey(profile, p);
        if (!samePc) {
            store.clearKey();
        }
        profile = p;
        store.saveProfile(p);
        store.setLaunchOpen(false);
        if (samePc) {
            store.addressesProven(store.loadKey(), p);
        }
        NoticeShare.poke(this);
        hideScreen();
        connect();
    }

    @Override
    public void retryNow() {
        delay = RETRY_MS;
        connect();
    }

    @Override
    public void changeAddress() {
        showSetup(null);
    }

    @Override
    public void openStore() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview")));
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")));
            } catch (ActivityNotFoundException ignored) {
                // no store and no browser: the text says what to do
            }
        }
    }

    /* ---------------- sharing notifications (app 1.2) ---------------- */

    /** The cable proved with {@code key} that the PC of this profile is the paired one (any thread). */
    private void addressesProven(String[] key, Profile p) {
        if (key != null && store.launchOpen()) {
            store.addressesProven(key, p);
            NoticeShare.poke(this);
        }
    }

    /** The app is in front again: sharing is put in step, and the listener looks whether the PC has everything. */
    private void noticesOpened() {
        android.content.Context app = getApplicationContext();
        CredentialStore pairing = store;
        Thread opened = new Thread(() -> {
            NoticeShare.opened(app, pairing);
            if (!noticeFaultNoted && pairing.share().on() != null && "bad".equals(new HandoverFile(app).note().state())) {
                noticeFaultNoted = true;
                AppCodes.note(AppCodes.NOTICE, System.currentTimeMillis());
            }
        }, "notices-opened");
        opened.setDaemon(true);
        opened.start();
    }

    /** For the page (AppBridge.info): "on", "off", or "none" when this phone cannot share notifications. */
    String noticesWord() {
        return !NoticeShare.supported(this) ? "none" : store.share().on() != null && NoticeShare.allowed(this) ? "on" : "off";
    }

    /** Only from the front: a page that asks again and again opens it once. */
    @Override
    public void openNoticeSetup() {
        if (!resumed) {
            return;
        }
        startActivity(new Intent(this, NoticeSetupActivity.class));
    }

    /* ---------------- window and bridge ---------------- */

    private void immersive() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                drawBehindBars(window);
            }
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            legacyImmersive(window.getDecorView());
        }
    }

    /** Android 11 to 14 (from 15 on, edge to edge is the default and this call is deprecated). */
    @SuppressWarnings("deprecation")
    private static void drawBehindBars(Window window) {
        window.setDecorFitsSystemWindows(false);
    }

    @SuppressWarnings("deprecation")
    private static void legacyImmersive(View decor) {
        decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    void keepAwake(boolean on) {
        if (on) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    void orientation(String mode) {
        int value = "portrait".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                : "landscape".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
        setRequestedOrientation(value);
    }

    /** The page's night dimming (a ceiling, see BrightnessCap): the phone's own setting when it is darker, never more. */
    private float brightnessCap = BrightnessCap.SYSTEM;
    /** The phone's own raw setting as it was when the ceiling was applied; the user's slider moves it. */
    private int brightnessRaw = BrightnessCap.RAW_UNKNOWN;
    private android.database.ContentObserver brightnessWatch;

    void brightness(float level) {
        brightnessCap = level;
        brightnessRaw = rawBrightness();
        applyBrightness();
        // While dimmed, the phone's own brightness slider ends the dimming at once (it is the user's choice).
        if (level >= 0 && brightnessWatch == null) {
            brightnessWatch = new android.database.ContentObserver(ui) {
                @Override
                public void onChange(boolean selfChange) {
                    int now = rawBrightness();
                    if (brightnessCap >= 0 && BrightnessCap.userMoved(brightnessRaw, now)) {
                        brightnessCap = BrightnessCap.SYSTEM;
                    }
                    brightnessRaw = now;
                    applyBrightness();
                }
            };
            try {
                getContentResolver().registerContentObserver(android.provider.Settings.System.getUriFor(
                        android.provider.Settings.System.SCREEN_BRIGHTNESS), false, brightnessWatch);
            } catch (RuntimeException ignored) {
                brightnessWatch = null;
            }
        } else if (level < 0) {
            stopBrightnessWatch();
        }
    }

    private void applyBrightness() {
        WindowManager.LayoutParams attributes = getWindow().getAttributes();
        float window = BrightnessCap.window(brightnessCap, BrightnessCap.systemLevel(brightnessRaw));
        attributes.screenBrightness = window < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : window;
        getWindow().setAttributes(attributes);
    }

    /** Settings.System.SCREEN_BRIGHTNESS as stored (usually 0 to 255, wider on some phones); RAW_UNKNOWN if unreadable. */
    private int rawBrightness() {
        return android.provider.Settings.System.getInt(getContentResolver(),
                android.provider.Settings.System.SCREEN_BRIGHTNESS, BrightnessCap.RAW_UNKNOWN);
    }

    private void stopBrightnessWatch() {
        if (brightnessWatch != null) {
            try {
                getContentResolver().unregisterContentObserver(brightnessWatch);
            } catch (RuntimeException ignored) {
                // already gone
            }
            brightnessWatch = null;
        }
    }

    String via() {
        return Connection.via(profile, origin);
    }

    /** The profile as it is now (the bridge's setVpn reads it). */
    Profile profile() {
        return profile;
    }

    /**
     * App 1.1: the address for on the road the PC's session named (AppBridge.setVpn, after its trust check): stored when
     * the profile is still the one it was worked out from, so a launch or a typed address meanwhile is never undone.
     */
    boolean rememberProfile(Profile before, Profile next) {
        synchronized (this) {
            if (profile != before || next == null) {
                return false;
            }
            profile = next;
        }
        store.saveProfile(next);
        store.roadNamed(next.vpn());
        NoticeShare.poke(this);
        trace("profile: address for on the road " + (next.vpn() == null ? "removed" : "kept"));
        return true;
    }

    /** One of the profile's origins, and on the cable only while the latest cable check was good (cableProven()). */
    private boolean boundAndCurrent() {
        String bound = origin;
        return bound != null && Connection.allowedNavigation(profile, bound + "/") && (!Connection.isCableOrigin(bound) || cableProven());
    }

    /**
     * The document a key read belongs to, or -1 when the shown page may not read the key: one of the profile's origins
     * and proven (cable proof, or the trusted profile's Wi-Fi address); on the cable not while the latest proof is not
     * good and never for a page that lived through a time without one (doubted); a pairing launch's page only the key it
     * stored itself, never one stored before. The read itself still proves the cable (provenForKey).
     */
    int keyReadToken() {
        int document = navigation;
        int level = trust;
        return boundAndCurrent() && !gapBlocksKey() && !cableTrust.doubted(document) && (level == TRUST_PROVEN || (level == TRUST_PAIR && keySavedHere)) ? document : -1;
    }

    /**
     * The document a key write belongs to (a positive number), or -1 when the shown page may not store or clear the key:
     * allowed for a proven page (the profile's Wi-Fi page included, which pairs with the short code) and a pairing
     * launch's page; never for an untrusted page, not even a first key (review RA I-1), never for a doubted page, never on
     * the cable during a gap. The write itself still proves the cable with the old key (writeProven).
     */
    int keyWriteToken() {
        int document = navigation;
        return boundAndCurrent() && !gapBlocksKey() && !cableTrust.doubted(document) && trust != TRUST_NONE ? document : -1;
    }

    /**
     * Proof on access (bridge thread): on the cable, a key read, write or clear first proves the cable afresh with
     * {@code key} (at most KEY_PROOF_MS), so whatever took the port over since the last check never gets the key and
     * never plants its own. True only for a good proof that counts (CableTrust), while {@code document} is still shown and
     * not doubted; a failed proof is recorded like any other (no key, cable requests 503, the next check at once). On
     * the Wi-Fi way (the trusted profile's own address) there is no cable to prove: true while the document is shown.
     */
    boolean provenForKey(int document, String[] key) {
        String bound = origin;
        if (!Connection.isCableOrigin(bound)) {
            return bound != null && document == navigation;
        }
        Profile p = profile;
        if (p == null || key == null || gapped) {
            return false;
        }
        long ticket = cableTrust.begin();
        int proof = proveWithin(p.port(), key);
        if (!noteProof(ticket, key, proof)) {
            trace("key access refused: cable proof " + proof);
            if (proof != PROOF_OK) {
                markGap("key access: cable proof " + proof);
            } else {
                // A good proof overtaken by a failure: this page did not get its key either; like a failed proof it is
                // loaded afresh once the cable proves again, so a page waiting for its key never stays without (RA M-4).
                // Only the page still shown, and no new failure: the overtaking one already took the proof away, and a
                // late doubt about an older page must not clear a newer page's mark (FRA-M3).
                if (document == navigation) {
                    cableTrust.doubt(document);
                }
            }
            checkSoon();
            return false;
        }
        return document == navigation && bound.equals(origin) && !gapped && !cableTrust.doubted(document);
    }

    /**
     * Proof on access for a key write or clear: replacing or clearing a stored key on the cable needs a fresh proof with
     * that old key. A first key needs none (EmberDeck's own pairing launch before its page stored a key of its own - an
     * older key may belong to a pairing the PC has forgotten -, or the profile's Wi-Fi page); on the cable only within
     * the pairing launch's window (FRA-I1), never from a cable page whose key was cleared.
     */
    boolean writeProven(int document) {
        String[] old = proofKey();
        return old == null ? document == navigation && (!Connection.isCableOrigin(origin) || keylessPairTrust()) : provenForKey(document, old);
    }

    /** prove() with a deadline for the bridge thread: a proof that takes longer than KEY_PROOF_MS counts as busy. */
    private int proveWithin(int port, String[] key) {
        Future<Integer> pending;
        try {
            pending = keyProofs.submit(() -> prove(port, key));
        } catch (RejectedExecutionException e) {
            return PROOF_GONE;
        }
        try {
            return pending.get(KEY_PROOF_MS, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            pending.cancel(true);
            return PROOF_BUSY;
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            return PROOF_BUSY;
        } catch (ExecutionException e) {
            return PROOF_GONE;
        }
    }

    /**
     * Review RA M-4: a key is stored and the shown page would get it (one of the profile's origins; proven, or the pairing
     * launch's page with the key it stored itself), but a key read was refused right now - the cable is not proven, a
     * gap is marked or the page lived through a failed check. The app loads such a page afresh once the cable proves
     * again (or takes the Wi-Fi way); meanwhile the page waits ("pending") instead of offering a new pairing, which would
     * leave a second device on the PC whose key the app refuses.
     */
    boolean keyPending() {
        String bound = origin;
        int level = trust;
        return bound != null && Connection.allowedNavigation(profile, bound + "/") && store.hasKey()
                && (level == TRUST_PROVEN || (level == TRUST_PAIR && keySavedHere));
    }

    /** A key was stored for document {@code token} (AppBridge.saveKey); it counts only if that page is still shown. */
    void keySaved(int token) {
        if (token == navigation) {
            keySavedHere = true;
        }
    }

    CredentialStore store() {
        return store;
    }

    String webViewVersion() {
        return webViewVersion;
    }
}
