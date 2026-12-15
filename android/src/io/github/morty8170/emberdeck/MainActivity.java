package io.github.morty8170.emberdeck;

import android.app.Activity;
import android.content.ActivityNotFoundException;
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
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The app's only screen: EmberDeck's phone page from the PC in a full-screen WebView, or one of the app's own screens
 * (NativeScreen). EmberDeck opens it over the cable with an explicit intent (action OPEN, data = the cable address,
 * optionally extra "lan" = the PC's Wi-Fi address). The app loads the cable way when it answers, otherwise the Wi-Fi
 * way, checks the shown way every 5 seconds and switches back to the cable as soon as it answers again.
 */
public final class MainActivity extends Activity implements NativeScreen.Actions {
    static final String ACTION_OPEN = "io.github.morty8170.emberdeck.OPEN";
    static final String EXTRA_LAN = "lan";
    private static final long RETRY_MS = 5000;
    private static final int PROBE_TIMEOUT_MS = 2000;
    private static final int NONE = 0;
    private static final int SETUP = 1;
    private static final int UNREACHABLE = 2;
    private static final int WEBVIEW_OLD = 3;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService probes = Executors.newSingleThreadExecutor();
    private final Runnable tick = this::tick;
    private FrameLayout root;
    private WebView web;
    private View screen;
    private int screenKind = NONE;
    private CredentialStore store;
    private volatile Profile profile;
    /** Origin ("http://host:port") of the page in the WebView; null while none is shown. */
    private volatile String origin;
    private volatile String webViewVersion = "";
    /** The launch address with #pair=, loaded once when the cable answers. */
    private String pendingPair;
    private boolean needsConnect = true;
    private int generation;
    private int failures;
    private boolean resumed;
    private boolean unreachableNoted;
    private long lastBack;
    private ConnectivityManager.NetworkCallback networkCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // The app's only HttpURLConnection use is probe(): each probe must test a fresh connection.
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
            if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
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

    private void handleIntent(Intent intent) {
        if (intent != null && ACTION_OPEN.equals(intent.getAction())) {
            String url = intent.getDataString();
            Profile next = Connection.fromLaunch(url, intent.getStringExtra(EXTRA_LAN), profile);
            if (next != null && !next.equals(profile)) {
                profile = next;
                store.saveProfile(next);
            }
            if (Connection.validCableUrl(url) && url.contains("#pair=")) {
                pendingPair = url;
            }
        }
        needsConnect = true;
    }

    private void connectIfWanted() {
        if (screenKind == WEBVIEW_OLD || web == null) {
            return;
        }
        if (needsConnect || (origin == null && screenKind != SETUP)) {
            needsConnect = false;
            connect();
        } else {
            schedule();
        }
    }

    /** Chooses the way: the cable when it answers, else the Wi-Fi address; neither: the reconnect screen. */
    private void connect() {
        if (web == null || screenKind == WEBVIEW_OLD) {
            return;
        }
        Profile p = profile;
        if (p == null) {
            showSetup(null);
            return;
        }
        int gen = ++generation;
        probes.execute(() -> {
            boolean cable = probe(Connection.cableUrl(p.port()));
            String target = Connection.start(p, cable);
            boolean ok = cable || (target != null && probe(target));
            ui.post(() -> {
                if (gen == generation && !isFinishing() && !isDestroyed()) {
                    chosen(ok ? target : null, cable);
                }
            });
        });
    }

    private void chosen(String target, boolean cable) {
        if (target == null) {
            showUnreachable();
            schedule();
            return;
        }
        String url = target;
        if (cable && pendingPair != null) {
            url = pendingPair;
            pendingPair = null;
        }
        load(url);
        schedule();
    }

    private void load(String url) {
        origin = originOf(url);
        failures = 0;
        unreachableNoted = false;
        hideScreen();
        web.setVisibility(View.VISIBLE);
        web.loadUrl(url);
    }

    private void schedule() {
        ui.removeCallbacks(tick);
        if (resumed) {
            ui.postDelayed(tick, RETRY_MS);
        }
    }

    /** Every 5 seconds: on the reconnect screen try again; with a page check its way and prefer the cable. */
    private void tick() {
        if (!resumed || web == null || screenKind == SETUP || screenKind == WEBVIEW_OLD) {
            return;
        }
        Profile p = profile;
        String current = origin;
        if (screenKind == UNREACHABLE || current == null || p == null) {
            connect();
            return;
        }
        int gen = generation;
        boolean onCable = isCable(current);
        probes.execute(() -> {
            boolean cable = probe(Connection.cableUrl(p.port()));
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
            c = (HttpURLConnection) new URL(url).openConnection(Proxy.NO_PROXY);
            c.setRequestProperty("Connection", "close");
            c.setRequestMethod("HEAD");
            c.setConnectTimeout(PROBE_TIMEOUT_MS);
            c.setReadTimeout(PROBE_TIMEOUT_MS);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            return c.getResponseCode() == 200;
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            if (c != null) {
                c.disconnect();
            }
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

    private final class Client extends WebViewClient {
        /** Navigations go only to the profile's two origins; anything else (links, other sites, intents) opens nothing. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !Connection.allowedNavigation(profile, request.getUrl().toString());
        }

        /** No request of the page leaves the profile's two origins (data: and blob: stay local). */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String scheme = request.getUrl().getScheme();
            if (("http".equals(scheme) || "https".equals(scheme)) && !Connection.allowedNavigation(profile, request.getUrl().toString())) {
                return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            return null;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            // about:blank is only ever the app's own "stop the page" (origin is null already then); a late start of it
            // must not clear the origin of the page loaded after it.
            if (url != null && !url.startsWith("about:")) {
                origin = url.startsWith("http://") && Connection.allowedNavigation(profile, url) ? originOf(url) : null;
            }
        }

        /** The page itself could not load: the app's reconnect screen, never the WebView's error page. */
        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                ui.post(MainActivity.this::pageFailed);
            }
        }

        /** The WebView's renderer ended: a new WebView, the code noted for the PC. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            AppCodes.note(AppCodes.RENDERER, System.currentTimeMillis());
            if (view == web) {
                root.removeView(web);
                web.destroy();
                web = null;
                origin = null;
                createWebView();
                connect();
            }
            return true;
        }
    }

    private void pageFailed() {
        if (web == null) {
            return;
        }
        showUnreachable();
        schedule();
    }

    /* ---------------- screens ---------------- */

    private void showSetup(String error) {
        origin = null;
        show(NativeScreen.setup(this, this, error), SETUP);
    }

    private void showUnreachable() {
        if (!unreachableNoted) {
            unreachableNoted = true;
            AppCodes.note(AppCodes.UNREACHABLE, System.currentTimeMillis());
        }
        origin = null;
        if (screenKind != UNREACHABLE) {
            // The page behind the screen stops (no hidden page that reconnects on its own and talks to the bridge);
            // the next way found loads it fresh.
            if (web != null) {
                web.stopLoading();
                web.loadUrl("about:blank");
            }
            show(NativeScreen.unreachable(this, this), UNREACHABLE);
        }
    }

    private void webViewMissing() {
        AppCodes.note(AppCodes.WEBVIEW_OLD, System.currentTimeMillis());
        show(NativeScreen.webViewOld(this, this), WEBVIEW_OLD);
    }

    private void show(View view, int kind) {
        if (screen != null) {
            root.removeView(screen);
        }
        screen = view;
        screenKind = kind;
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
    }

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

    /* ---------------- window (bridge) ---------------- */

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
        return isCable(origin) ? "cable" : "wifi";
    }

    String origin() {
        return origin;
    }

    Profile profile() {
        return profile;
    }

    CredentialStore store() {
        return store;
    }

    String webViewVersion() {
        return webViewVersion;
    }

    private static boolean isCable(String origin) {
        return origin != null && (origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:"));
    }

    /** "http://host:port" of an http address. */
    private static String originOf(String url) {
        int slash = url.indexOf('/', "http://".length());
        return slash < 0 ? url : url.substring(0, slash);
    }
}
