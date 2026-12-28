package io.github.morty8170.emberdeck;

import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.regex.Pattern;

/**
 * The page's bridge "EmberDeckApp" (src/ui/src/remote/appBridge.ts): keep awake, orientation, brightness, the pairing
 * key and what the app knows about itself. Methods run on the WebView's bridge thread; everything that touches the
 * window goes to the UI thread through the activity. Only pages of the profile's two origins are ever loaded
 * (Connection.allowedNavigation). The key goes only to a page the activity trusts for it (MainActivity.keyReadToken:
 * a profile origin, on the cable only after the cable proof or for EmberDeck's own pairing launch); storing, replacing
 * or clearing it needs the same trust - a first key too (review RA I-1: an unpaired phone never loads a page from the
 * cable except the pairing launch's). On the cable every key access proves the cable afresh on this thread
 * (MainActivity.provenForKey, at most 2 seconds): a read with the stored key, a replacement or a clear with the old key;
 * only a first key (pairing launch, the profile's Wi-Fi page) needs none.
 */
final class AppBridge {
    /** The key as credentials.ts checks it: 32 bytes as base64url without padding. */
    private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Pattern DEVICE = Pattern.compile("[\\x21-\\x7e]{1,128}");
    /** loadKey's answer for a key this page would get, but not right now (credentials.ts keyPendingAnswer). */
    static final String KEY_PENDING = "pending";

    private final MainActivity activity;

    AppBridge(MainActivity activity) {
        this.activity = activity;
    }

    /**
     * {api, version, code, webview, via, notices, codes:[{code, at}]} as JSON. notices (app 1.2): whether this phone shows
     * its notifications on the PC: "on", "off" or "none" (this phone cannot).
     */
    @JavascriptInterface
    public String info() {
        try {
            JSONObject o = new JSONObject();
            o.put("api", BuildInfo.BRIDGE_API);
            o.put("version", BuildInfo.VERSION_NAME);
            o.put("code", BuildInfo.VERSION_CODE);
            o.put("webview", activity.webViewVersion());
            o.put("via", activity.via());
            o.put("notices", activity.noticesWord());
            JSONArray codes = new JSONArray();
            for (AppCodes.Entry entry : AppCodes.recent()) {
                codes.put(new JSONObject().put("code", entry.code()).put("at", entry.at()));
            }
            o.put("codes", codes);
            return o.toString();
        } catch (JSONException e) {
            return "{}";
        }
    }

    /** The window calls count only while a page is shown, never from a page behind an own screen (FRA-I2). */
    @JavascriptInterface
    public void setKeepAwake(boolean on) {
        activity.runOnUiThread(() -> {
            if (activity.pageShown()) {
                activity.keepAwake(on);
            }
        });
    }

    /** "auto", "portrait" or "landscape"; anything else is ignored. */
    @JavascriptInterface
    public void setOrientation(String mode) {
        if ("auto".equals(mode) || "portrait".equals(mode) || "landscape".equals(mode)) {
            activity.runOnUiThread(() -> {
                if (activity.pageShown()) {
                    activity.orientation(mode);
                }
            });
        }
    }

    /** 0 to 1 for this window, -1 for the system's brightness. */
    @JavascriptInterface
    public void setBrightness(double level) {
        if (Double.isNaN(level)) {
            return;
        }
        float value = level < 0 ? -1f : (float) Math.min(1.0, level);
        activity.runOnUiThread(() -> {
            if (activity.pageShown()) {
                activity.brightness(value);
            }
        });
    }

    /**
     * {"device","key"} as JSON for this page; "pending" when a key is stored that this page would get, but not right now
     * (the cable is not proven, a gap, a doubted page: the app loads the page afresh, review RA M-4); otherwise "" (not
     * paired, or this page may not have it).
     */
    @JavascriptInterface
    public String loadKey() {
        int document = activity.keyReadToken();
        String[] stored = document < 0 ? null : activity.store().loadKey();
        if (stored == null || !activity.provenForKey(document, stored)) {
            return activity.keyPending() ? KEY_PENDING : "";
        }
        try {
            return new JSONObject().put("device", stored[0]).put("key", stored[1]).toString();
        } catch (JSONException e) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean saveKey(String json) {
        try {
            JSONObject o = new JSONObject(json);
            String device = o.optString("device", "");
            String key = o.optString("key", "");
            if (!DEVICE.matcher(device).matches() || !KEY.matcher(key).matches()) {
                return false;
            }
            // The permission and the "stored here" mark belong to the same document (navigation token); on the cable a
            // stored key is replaced only after a fresh proof with it.
            int document = activity.keyWriteToken();
            if (document < 0 || !activity.writeProven(document)) {
                return false;
            }
            boolean saved = activity.store().saveKey(device, key);
            if (saved) {
                activity.keySaved(document);
                NoticeShare.poke(activity);
            }
            return saved;
        } catch (JSONException | RuntimeException e) {
            return false;
        }
    }

    /**
     * App 1.1: the address for on the road the PC's signed-in session named (the page checked its MAC; "" when the PC
     * switched the remote access off). Kept only when it is one of the PC's private VPN with the profile's port
     * (Connection.withSessionVpn), and only from a page the activity trusts with the key (the same trust as saveKey), so
     * no other page can point the app elsewhere. An unchanged address needs no proof.
     */
    @JavascriptInterface
    public boolean setVpn(String url) {
        // The page calls this after its sign-in: the listener looks whether the PC has everything (NoticeShare.poke).
        NoticeShare.poke(activity);
        Profile current = activity.profile();
        Profile next = Connection.withSessionVpn(current, url);
        if (next == current) {
            return current != null && (url == null || url.isEmpty() ? current.vpn() == null : url.equals(current.vpn()));
        }
        int document = activity.keyWriteToken();
        if (document < 0 || !activity.writeProven(document)) {
            return false;
        }
        return activity.rememberProfile(current, next);
    }

    @JavascriptInterface
    public void clearKey() {
        int document = activity.keyWriteToken();
        if (document >= 0 && activity.writeProven(document)) {
            activity.store().clearKey();
            NoticeShare.poke(activity);
        }
    }

    /**
     * App 1.2: opens the app's own screen where the person chooses which notifications the PC shows. The page can ask for
     * the screen and nothing more: what is switched on there, and for which apps, only a tap on that screen decides.
     */
    @JavascriptInterface
    public void openNotificationSetup() {
        activity.runOnUiThread(() -> {
            if (activity.pageShown()) {
                activity.openNoticeSetup();
            }
        });
    }
}
