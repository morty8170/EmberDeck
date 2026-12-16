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
 * (Connection.allowedNavigation). The key goes only to a page the activity trusts for it (MainActivity.keyReadAllowed:
 * a profile origin, on the cable only after the cable proof or for EmberDeck's own pairing launch); replacing or
 * clearing it needs the same, or a phone that holds no key yet.
 */
final class AppBridge {
    /** The key as credentials.ts checks it: 32 bytes as base64url without padding. */
    private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Pattern DEVICE = Pattern.compile("[\\x21-\\x7e]{1,128}");

    private final MainActivity activity;

    AppBridge(MainActivity activity) {
        this.activity = activity;
    }

    /** {api, version, code, webview, via, codes:[{code, at}]} as JSON. */
    @JavascriptInterface
    public String info() {
        try {
            JSONObject o = new JSONObject();
            o.put("api", BuildInfo.BRIDGE_API);
            o.put("version", BuildInfo.VERSION_NAME);
            o.put("code", BuildInfo.VERSION_CODE);
            o.put("webview", activity.webViewVersion());
            o.put("via", activity.via());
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

    @JavascriptInterface
    public void setKeepAwake(boolean on) {
        activity.runOnUiThread(() -> activity.keepAwake(on));
    }

    /** "auto", "portrait" or "landscape"; anything else is ignored. */
    @JavascriptInterface
    public void setOrientation(String mode) {
        if ("auto".equals(mode) || "portrait".equals(mode) || "landscape".equals(mode)) {
            activity.runOnUiThread(() -> activity.orientation(mode));
        }
    }

    /** 0 to 1 for this window, -1 for the system's brightness. */
    @JavascriptInterface
    public void setBrightness(double level) {
        if (Double.isNaN(level)) {
            return;
        }
        float value = level < 0 ? -1f : (float) Math.min(1.0, level);
        activity.runOnUiThread(() -> activity.brightness(value));
    }

    /** {"device","key"} as JSON for this page, or "" (not paired, or this page may not have it). */
    @JavascriptInterface
    public String loadKey() {
        String[] stored = activity.keyReadAllowed() ? activity.store().loadKey() : null;
        if (stored == null) {
            return "";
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
            // The permission and the "stored here" mark belong to the same document (navigation token).
            int document = activity.keyWriteToken();
            if (document < 0) {
                return false;
            }
            boolean saved = activity.store().saveKey(device, key);
            if (saved) {
                activity.keySaved(document);
            }
            return saved;
        } catch (JSONException | RuntimeException e) {
            return false;
        }
    }

    @JavascriptInterface
    public void clearKey() {
        if (activity.keyWriteToken() >= 0) {
            activity.store().clearKey();
        }
    }
}
