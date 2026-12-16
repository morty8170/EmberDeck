package io.github.morty8170.emberdeck;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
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
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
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
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The app's only screen: EmberDeck's phone page from the PC in a full-screen WebView, or one of the app's own screens
 * (NativeScreen). EmberDeck opens it over the cable through the entrance .OpenFromPc (adb shell only: action OPEN, data =
 * the cable address, optionally extra "lan" = the PC's Wi-Fi address); a start from the launcher ignores whatever it
 * carries. The app loads the cable way when it answers (and, once paired, proves to be this PC: CableProof), otherwise
 * the Wi-Fi way, checks the shown way every 5 seconds and switches back to the cable as soon as it answers again.
 */
public final class MainActivity extends Activity implements NativeScreen.Actions {
    static final String ACTION_OPEN = "io.github.morty8170.emberdeck.OPEN";
    static final String EXTRA_LAN = "lan";
    /** The only entrance whose launch values count (manifest: activity-alias with android.permission.DUMP). */
    static final String FROM_PC = "io.github.morty8170.emberdeck.OpenFromPc";
    private static final long RETRY_MS = 5000;
    private static final int PROBE_TIMEOUT_MS = 2000;
    /** A cable proof younger than this covers the page load that follows it. */
    private static final long PROOF_FRESH_MS = 3000;
    private static final int NONE = 0;
    private static final int SETUP = 1;
    private static final int UNREACHABLE = 2;
    private static final int WEBVIEW_OLD = 3;
    /** Trust of the shown document for the key: none, EmberDeck's own pairing launch, proven (cable proof or Wi-Fi). */
    private static final int TRUST_NONE = 0;
    private static final int TRUST_PAIR = 1;
    private static final int TRUST_PROVEN = 2;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService probes = Executors.newSingleThreadExecutor();
    private final SecureRandom random = new SecureRandom();
    private final Runnable tick = this::tick;
    private final Runnable blankFallback = this::continueAfterBlank;
    /** The first main-frame request after a fresh pairing launch needs no cable proof (EmberDeck just set the cable up). */
    private final AtomicBoolean exemptOnce = new AtomicBoolean();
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
    private volatile long provenAt;
    private volatile boolean proofRefused;
    private volatile String webViewVersion = "";
    /** The launch address with #pair=, loaded once when the cable answers. */
    private String pendingPair;
    /** The address to load once about:blank has replaced the previous document. */
    private String pendingLoad;
    private int pendingTrust;
    private boolean needsConnect = true;
    private int generation;
    private int failures;
    private String lastNoted;
    private boolean resumed;
    private long lastBack;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean debuggable;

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
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
        if (resumed) {
            connectIfWanted();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        immersive();
        if (web != null) {
            web.onResume();
        }
        connectIfWanted();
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
        ui.removeCallbacks(tick);
        ui.removeCallbacks(blankFallback);
        if (networkCallback != null) {
            try {
                getSystemService(ConnectivityManager.class).unregisterNetworkCallback(networkCallback);
            } catch (RuntimeException ignored) {
                // already gone
            }
        }
        probes.shutdownNow();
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

    /** First press: a short hint; a second press within 2 seconds closes the app. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        long now = SystemClock.uptimeMillis();
        if (now - lastBack < 2000) {
            finish();
            return;
        }
        lastBack = now;
        Toast.makeText(this, R.string.press_back_again, Toast.LENGTH_SHORT).show();
    }

    /* ---------------- connection ---------------- */

    /**
     * Launch values count only when EmberDeck opened the app through .OpenFromPc (adb shell) and all of them are valid;
     * then they become the profile (a new Wi-Fi address replaces the old one, so the key follows the PC) and a pairing
     * code is loaded once. Any other start (launcher, another app) only connects with the stored profile.
     */
    private void handleIntent(Intent intent) {
        if (intent != null && fromPc(intent) && ACTION_OPEN.equals(intent.getAction())) {
            String url = intent.getDataString();
            String lan = intent.getStringExtra(EXTRA_LAN);
            if (Connection.launchAccepted(url, lan)) {
                Profile next = Connection.fromLaunch(url, lan, profile);
                if (!next.equals(profile)) {
                    profile = next;
                    store.saveProfile(next);
                }
                pendingPair = url.contains("#pair=") ? url : null;
            }
        }
        needsConnect = true;
    }

    private boolean fromPc(Intent intent) {
        ComponentName component = intent.getComponent();
        return component != null && getPackageName().equals(component.getPackageName()) && FROM_PC.equals(component.getClassName());
    }

    private void connectIfWanted() {
        if (screenKind == WEBVIEW_OLD || web == null) {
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
     * Chooses the way: the cable when it answers (once paired: and proves to be this PC; not needed for EmberDeck's own
     * pairing launch), else the Wi-Fi address; neither: the reconnect screen.
     */
    private void connect() {
        if (web == null || screenKind == WEBVIEW_OLD) {
            return;
        }
        Profile p = profile;
        if (p == null) {
            showSetup(null);
            return;
        }
        String[] key = pendingPair == null ? store.loadKey() : null;
        int gen = ++generation;
        probes.execute(() -> {
            boolean answers = probe(Connection.cableUrl(p.port()));
            boolean proven = answers && key != null && prove(p.port(), key);
            boolean cable = answers && (key == null || proven);
            String target = Connection.start(p, cable);
            boolean ok = cable || (target != null && probe(target));
            boolean refused = answers && !cable;
            ui.post(() -> {
                if (gen == generation && !isFinishing() && !isDestroyed()) {
                    chosen(ok ? target : null, cable, proven, refused);
                }
            });
        });
    }

    private void chosen(String target, boolean cable, boolean proven, boolean refused) {
        trace("chosen target=" + target + " cable=" + cable + " proven=" + proven + " refused=" + refused);
        if (refused) {
            noteOnce(AppCodes.CABLE_PROOF);
        }
        if (target == null) {
            showUnreachable(refused ? AppCodes.CABLE_PROOF : AppCodes.UNREACHABLE, 0);
            schedule();
            return;
        }
        String url = target;
        int level = TRUST_PROVEN;
        if (cable) {
            if (pendingPair != null) {
                url = pendingPair;
                pendingPair = null;
                level = TRUST_PAIR;
            } else if (!proven) {
                // Not paired yet: nothing to protect, the page may only store a first key.
                level = TRUST_NONE;
            }
        }
        load(url, level);
        schedule();
    }

    /**
     * Shows a page. The previous document never meets the new origin's trust: it is replaced by about:blank first, and
     * only then is the new origin bound and its address loaded (continueAfterBlank).
     */
    private void load(String url, int level) {
        failures = 0;
        hideScreen();
        web.setVisibility(View.VISIBLE);
        origin = null;
        trust = TRUST_NONE;
        String current = web.getUrl();
        trace("load " + url + " trust=" + level + " current=" + current);
        if (current == null || current.startsWith("about:")) {
            navigate(url, level);
            return;
        }
        pendingLoad = url;
        pendingTrust = level;
        web.stopLoading();
        web.loadUrl("about:blank");
        ui.removeCallbacks(blankFallback);
        ui.postDelayed(blankFallback, 1500);
    }

    /** about:blank is shown (onPageFinished, or the fallback once the WebView reports it): load what waits. */
    private void continueAfterBlank() {
        ui.removeCallbacks(blankFallback);
        if (pendingLoad == null || web == null) {
            return;
        }
        String current = web.getUrl();
        if (current != null && !current.startsWith("about:")) {
            trace("still waiting for about:blank, current=" + current);
            ui.postDelayed(blankFallback, 500);
            return;
        }
        navigate(pendingLoad, pendingTrust);
    }

    private void navigate(String url, int level) {
        pendingLoad = null;
        lastNoted = null;
        origin = Connection.originOf(url);
        trust = level;
        exemptOnce.set(level == TRUST_PAIR);
        web.loadUrl(url);
    }

    private void schedule() {
        ui.removeCallbacks(tick);
        if (resumed) {
            ui.postDelayed(tick, RETRY_MS);
        }
    }

    /**
     * Every 5 seconds: on the reconnect screen try again; with a page check its way (on the cable once paired with the
     * cable proof, so a program that took the port over is noticed) and prefer the cable.
     */
    private void tick() {
        if (!resumed || web == null || screenKind == SETUP || screenKind == WEBVIEW_OLD || pendingLoad != null) {
            return;
        }
        Profile p = profile;
        String current = origin;
        if (screenKind == UNREACHABLE || current == null || p == null) {
            connect();
            return;
        }
        int gen = generation;
        boolean onCable = Connection.isCableOrigin(current);
        String[] key = trust == TRUST_PAIR ? null : store.loadKey();
        probes.execute(() -> {
            boolean cable = probe(Connection.cableUrl(p.port())) && (key == null || prove(p.port(), key));
            boolean shown = onCable ? cable : probe(current + "/");
            ui.post(() -> {
                if (gen != generation || isFinishing() || isDestroyed()) {
                    return;
                }
                if (!onCable && cable) {
                    connect();
                } else if (shown) {
                    failures = 0;
                    schedule();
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

    /** The cable proof (CableProof) against http://localhost:port; true only for EmberDeck holding this device's key. */
    private boolean prove(int port, String[] key) {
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
            String answer = status == 200 ? read(c.getInputStream(), 1024) : null;
            boolean ok = CableProof.verify(key[1], nonce, status, answer);
            if (ok) {
                provenAt = SystemClock.elapsedRealtime();
            }
            return ok;
        } catch (IOException | RuntimeException e) {
            return false;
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
        web.setVisibility(View.INVISIBLE);
        root.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private static WebResourceResponse forbidden() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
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
         * the cable once paired needs the cable proof first (a page reload included), except the first load of
         * EmberDeck's own pairing launch. Note: WebSocket connections (ws://) never pass through here; the phone page's
         * CSP limits them to ws: and its code to its own origin (and the bridge's key only goes to that origin).
         */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String scheme = request.getUrl().getScheme();
            String url = request.getUrl().toString();
            if (("http".equals(scheme) || "https".equals(scheme)) && !Connection.allowedNavigation(profile, url)) {
                return forbidden();
            }
            if (request.isForMainFrame() && Connection.isCableOrigin(Connection.originOf(url))) {
                if (exemptOnce.getAndSet(false)) {
                    return null;
                }
                String[] key = store.loadKey();
                Profile p = profile;
                if (key == null || p == null) {
                    return null;
                }
                boolean fresh = SystemClock.elapsedRealtime() - provenAt < PROOF_FRESH_MS;
                if (fresh || prove(p.port(), key)) {
                    if (trust == TRUST_NONE) {
                        trust = TRUST_PROVEN;
                    }
                    return null;
                }
                trust = TRUST_NONE;
                proofRefused = true;
                return forbidden();
            }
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
            }
        }

        /** The page itself could not load: the app's reconnect screen, never the WebView's error page. */
        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                trace("main frame error " + error.getErrorCode() + " " + error.getDescription() + " for " + request.getUrl());
                ui.post(() -> pageFailed(AppCodes.UNREACHABLE, 0));
            }
        }

        /** EmberDeck (or the cable proof) refused the page itself: the app's screen with a code, never an error page. */
        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) {
                boolean proof = proofRefused;
                proofRefused = false;
                int status = response.getStatusCode();
                ui.post(() -> pageFailed(proof ? AppCodes.CABLE_PROOF : AppCodes.HTTP, status));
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
                root.removeView(web);
                web.destroy();
                web = null;
                createWebView();
                connect();
            }
            return true;
        }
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
        origin = null;
        trust = TRUST_NONE;
        show(NativeScreen.setup(this, this, error), SETUP, null);
    }

    private void showUnreachable(String code, int status) {
        trace("screen " + code + " " + status);
        origin = null;
        trust = TRUST_NONE;
        pendingLoad = null;
        noteOnce(code);
        if (screenKind != UNREACHABLE || !code.equals(screenCode)) {
            // The page behind the screen stops (no hidden page that reconnects on its own and talks to the bridge);
            // the next way found loads it fresh.
            if (web != null) {
                web.stopLoading();
                web.loadUrl("about:blank");
            }
            show(NativeScreen.unreachable(this, this, code, status), UNREACHABLE, code);
        }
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
    }

    private void hideScreen() {
        if (screen != null) {
            root.removeView(screen);
            screen = null;
        }
        screenKind = NONE;
        screenCode = null;
    }

    /** The person typed the PC's Wi-Fi address: a trusted profile like EmberDeck's own launch (the key follows it). */
    @Override
    public void connectManual(String input) {
        Profile p = Connection.fromManual(input);
        if (p == null) {
            showSetup(getString(R.string.setup_wifi_invalid));
            return;
        }
        profile = p;
        store.saveProfile(p);
        hideScreen();
        connect();
    }

    @Override
    public void retryNow() {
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

    void brightness(float level) {
        WindowManager.LayoutParams attributes = getWindow().getAttributes();
        attributes.screenBrightness = level < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : level;
        getWindow().setAttributes(attributes);
    }

    String via() {
        return Connection.isCableOrigin(origin) ? "cable" : "wifi";
    }

    /** The shown page may read the key: one of the profile's origins and trusted (cable proof, pairing launch, Wi-Fi). */
    boolean keyReadAllowed() {
        String bound = origin;
        return bound != null && Connection.allowedNavigation(profile, bound + "/") && trust != TRUST_NONE;
    }

    /** The shown page may store or clear the key: as for reading, or any profile origin while the phone holds no key. */
    boolean keyWriteAllowed() {
        String bound = origin;
        return keyReadAllowed() || (bound != null && Connection.allowedNavigation(profile, bound + "/") && !store.hasKey());
    }

    CredentialStore store() {
        return store;
    }

    String webViewVersion() {
        return webViewVersion;
    }
}
