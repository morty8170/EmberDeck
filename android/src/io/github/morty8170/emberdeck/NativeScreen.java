package io.github.morty8170.emberdeck;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.TypefaceSpan;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * The app's own screens, shown without the WebView (so a missing PC never shows the WebView's white error page):
 * set-up (no PC known yet), "PC not reachable" (with its code, tried again every 5 seconds) and "WebView too old".
 * Calm, dark like the phone page, touch targets of at least 48 dp, texts from res/values(-de)/strings.xml.
 */
final class NativeScreen {
    /** What the screens' buttons do (MainActivity). */
    interface Actions {
        /** The set-up screen's Wi-Fi address and address for on the road (app 1.1), each as typed (may be empty). */
        void connectManual(String lan, String vpn);

        void retryNow();

        void changeAddress();

        void openStore();

        /** The screen for notifications on the PC (NoticeSetupActivity). */
        void openNoticeSetup();
    }

    private NativeScreen() {
    }

    /**
     * The set-up screen: how to connect, the Wi-Fi address of the PC and (app 1.1) the optional address for on the road
     * of EmberDeck's remote access over a private VPN, each filled with {@code lan} and {@code vpn} when given.
     */
    static View setup(Context c, Actions actions, String error, String lan, String vpn) {
        LinearLayout column = column(c);
        column.addView(title(c, c.getString(R.string.setup_title)));
        column.addView(body(c, c.getString(R.string.setup_text)));
        EditText[] fields = new EditText[2];
        Runnable go = () -> actions.connectManual(fields[0].getText().toString(), fields[1].getText().toString());
        fields[0] = field(c, column, c.getString(R.string.setup_wifi_label), c.getString(R.string.setup_wifi_hint), lan, EditorInfo.IME_ACTION_NEXT, go);
        fields[1] = field(c, column, c.getString(R.string.setup_vpn_label), c.getString(R.string.setup_vpn_hint), vpn, EditorInfo.IME_ACTION_GO, go);
        column.addView(body(c, c.getString(R.string.setup_vpn_text)));
        if (error != null) {
            TextView problem = body(c, error);
            problem.setTextColor(c.getColor(R.color.accent));
            problem.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            column.addView(problem);
        }
        column.addView(button(c, c.getString(R.string.setup_connect), true, v -> go.run()));
        return frame(c, column);
    }

    /** A labelled address field of the set-up screen (its label read out with it); "Go" on the keyboard connects. */
    private static EditText field(Context c, LinearLayout column, String labelText, String hint, String value, int ime, Runnable go) {
        TextView label = body(c, labelText);
        label.setTextColor(c.getColor(R.color.text));
        label.setPadding(0, dp(c, 16), 0, dp(c, 6));
        column.addView(label);
        EditText field = new EditText(c);
        field.setId(View.generateViewId());
        label.setLabelFor(field.getId());
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        field.setImeOptions(ime);
        field.setHint(hint);
        if (value != null) {
            field.setText(value);
        }
        field.setTextColor(c.getColor(R.color.text));
        field.setHintTextColor(c.getColor(R.color.text_muted));
        field.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        field.setMinHeight(dp(c, 52));
        field.setPadding(dp(c, 14), dp(c, 10), dp(c, 14), dp(c, 10));
        field.setBackground(rounded(c, c.getColor(R.color.field), c.getColor(R.color.field_line)));
        field.setOnEditorActionListener((v, action, event) -> {
            if (action == EditorInfo.IME_ACTION_GO) {
                go.run();
                return true;
            }
            return false;
        });
        column.addView(field, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return field;
    }

    /**
     * The page is not shown: E-APP-UNREACHABLE (no way answers), E-APP-CABLE-PROOF (the cable's port answered, but not
     * as this PC) or E-APP-HTTP with the status EmberDeck answered. Tried again every 5 seconds. While notifications are
     * shared ({@code sharing}) their screen is reachable from here too: taking a yes back must not need the PC.
     */
    static View unreachable(Context c, Actions actions, String code, int status, boolean sharing) {
        LinearLayout column = column(c);
        boolean http = AppCodes.HTTP.equals(code);
        column.addView(title(c, c.getString(http ? R.string.http_error_title : R.string.unreachable_title)));
        String text = http ? c.getString(R.string.http_error_text, status)
                : AppCodes.CABLE_PROOF.equals(code) ? c.getString(R.string.cable_proof_text)
                : c.getString(R.string.unreachable_text);
        column.addView(body(c, text));
        column.addView(code(c, code));
        column.addView(button(c, c.getString(R.string.unreachable_retry), true, v -> actions.retryNow()));
        column.addView(button(c, c.getString(R.string.unreachable_change), false, v -> actions.changeAddress()));
        if (sharing) {
            column.addView(button(c, c.getString(R.string.notices_title), false, v -> actions.openNoticeSetup()));
        }
        return frame(c, column);
    }

    static View webViewOld(Context c, Actions actions) {
        LinearLayout column = column(c);
        column.addView(title(c, c.getString(R.string.webview_old_title)));
        column.addView(body(c, c.getString(R.string.webview_old_text)));
        column.addView(code(c, AppCodes.WEBVIEW_OLD));
        column.addView(button(c, c.getString(R.string.webview_old_store), true, v -> actions.openStore()));
        return frame(c, column);
    }

    /** A scrollable, centred column of at most 520 dp on the page background (keyboard and small screens). */
    private static View frame(Context c, LinearLayout column) {
        ScrollView scroll = new ScrollView(c);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(c.getColor(R.color.background));
        int max = dp(c, 520);
        // Measured anew with every width: the screen stays when the phone is turned (MainActivity handles that itself).
        FrameLayout centre = new FrameLayout(c) {
            @Override
            protected void onMeasure(int widthSpec, int heightSpec) {
                int width = View.MeasureSpec.getSize(widthSpec);
                column.getLayoutParams().width = width > max ? max : ViewGroup.LayoutParams.MATCH_PARENT;
                super.onMeasure(widthSpec, heightSpec);
            }
        };
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        centre.addView(column, lp);
        scroll.addView(centre, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return scroll;
    }

    private static LinearLayout column(Context c) {
        LinearLayout column = new LinearLayout(c);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(dp(c, 28), dp(c, 32), dp(c, 28), dp(c, 32));
        ImageView mark = new ImageView(c);
        mark.setImageResource(R.drawable.ic_launcher_foreground);
        mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        column.addView(mark, new LinearLayout.LayoutParams(dp(c, 112), dp(c, 112)));
        return column;
    }

    private static TextView title(Context c, String text) {
        TextView v = text(c, text, 24, R.color.text);
        v.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        v.setAccessibilityHeading(true);
        v.setPadding(0, dp(c, 4), 0, dp(c, 10));
        return v;
    }

    private static TextView body(Context c, String text) {
        TextView v = text(c, text, 17, R.color.text_muted);
        v.setLineSpacing(0, 1.2f);
        v.setPadding(0, 0, 0, dp(c, 8));
        return v;
    }

    /** "Code: E-APP-…", the code itself in a fixed-width font and selectable (to read it out or copy it). */
    private static TextView code(Context c, String code) {
        String line = c.getString(R.string.code_label, code);
        SpannableString text = new SpannableString(line);
        int at = line.indexOf(code);
        if (at >= 0) {
            text.setSpan(new TypefaceSpan("monospace"), at, at + code.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        TextView v = text(c, "", 15, R.color.text);
        v.setText(text);
        v.setTextIsSelectable(true);
        v.setPadding(0, dp(c, 8), 0, dp(c, 8));
        return v;
    }

    private static TextView text(Context c, String text, int sp, int color) {
        TextView v = new TextView(c);
        v.setText(text);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        v.setTextColor(c.getColor(color));
        v.setGravity(Gravity.CENTER_HORIZONTAL);
        v.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return v;
    }

    private static Button button(Context c, String text, boolean primary, View.OnClickListener click) {
        Button b = new Button(c);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        b.setMinHeight(dp(c, 52));
        b.setStateListAnimator(null);
        b.setTextColor(c.getColor(primary ? R.color.on_accent : R.color.text));
        b.setBackground(primary ? rounded(c, c.getColor(R.color.accent), 0) : rounded(c, 0, c.getColor(R.color.field_line)));
        b.setOnClickListener(click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(c, 14);
        b.setLayoutParams(lp);
        return b;
    }

    private static GradientDrawable rounded(Context c, int fill, int stroke) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(c, 12));
        d.setColor(fill);
        if (stroke != 0) {
            d.setStroke(dp(c, 1), stroke);
        }
        return d;
    }

    private static int dp(Context c, int value) {
        return Math.round(value * c.getResources().getDisplayMetrics().density);
    }
}
