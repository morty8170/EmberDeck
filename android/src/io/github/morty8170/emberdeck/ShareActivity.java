package io.github.morty8170.emberdeck;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.text.TextUtils;
import android.text.format.Formatter;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * "Share to EmberDeck": files another app offers go to the paired PC, after a tap on "Send". Runs in a process of its own
 * (":share"), so neither the WebView nor the restart after a cable gap can end a transfer, and only reads the pairing. Any
 * app on the phone can start it with anything: only content: addresses of others are read (FileRules), names and sizes are
 * shown but never trusted, nothing goes out without the tap. The window stays open while it sends: the other app's
 * permission to read lasts exactly as long.
 */
public final class ShareActivity extends Activity implements PcLink.Phone {
    /** More than anybody chooses by hand; an app that names more gets these. */
    private static final int MOST = 500;
    private static final int NAMED = 4;
    private static final long BACK_MS = 2000;
    private static final long CANCEL_MS = 3000;
    private static final int WIDEST = 480;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Object waiting = new Object();
    private final List<Shared> files = new ArrayList<>();
    private CredentialStore store;
    private Shipment shipment;
    private boolean sending;
    private boolean wasHidden;
    private boolean hidden;
    private long backAt;
    private boolean woken;

    private TextView title;
    private LinearLayout content;
    private LinearLayout actions;
    private Button first;
    private Button second;
    private TextView name;
    private ProgressBar bar;
    private TextView status;

    /** One shared file; what the other app says about it is asked once, in the background. */
    private final class Shared implements FileSender.Source {
        final Uri uri;
        String name;
        String type;
        long size = -1;

        Shared(Uri uri) {
            this.uri = uri;
        }

        void ask() {
            ContentResolver resolver = getContentResolver();
            try (Cursor c = resolver.query(uri, new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int s = c.getColumnIndex(OpenableColumns.SIZE);
                    name = n < 0 ? null : c.getString(n);
                    size = s < 0 || c.isNull(s) ? -1 : c.getLong(s);
                }
                type = resolver.getType(uri);
            } catch (RuntimeException e) {
                // Another app's provider may answer with anything; the file is still tried.
            }
        }

        @Override
        public String name() {
            return name;
        }

        @Override
        public String type() {
            return type;
        }

        @Override
        public long size() {
            return size;
        }

        @Override
        public InputStream open() throws IOException {
            InputStream in = getContentResolver().openInputStream(uri);
            if (in == null) {
                throw new FileNotFoundException();
            }
            return in;
        }
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        store = CredentialStore.fromAnotherProcess(this);
        // Reopened from Recents: the other app's permission to read is long gone.
        if ((getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            finish();
            return;
        }
        setContentView(frame());
        fitWidth();
        for (Uri uri : shared(getIntent())) {
            if (files.size() < MOST && FileRules.allowed(uri.getScheme(), uri.getAuthority(), getPackageName())) {
                files.add(new Shared(uri));
            }
        }
        if (files.isEmpty()) {
            say(R.string.share_not_sent, getString(R.string.share_nothing), false);
            return;
        }
        if (store.loadKey() == null || store.loadProfile() == null) {
            say(R.string.share_not_sent, getString(R.string.share_not_paired), false);
            return;
        }
        title.setText(R.string.share_title);
        buttons(R.string.share_cancel, v -> finish(), R.string.share_send, v -> send());
        second.setEnabled(false);
        new Thread(() -> {
            for (Shared f : files) {
                f.ask();
            }
            ui.post(this::ask);
        }, "shared-names").start();
    }

    @SuppressWarnings("deprecation")
    private static List<Uri> shared(Intent intent) {
        List<Uri> out = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND.equals(intent.getAction())) {
                out.add(intent.getParcelableExtra(Intent.EXTRA_STREAM));
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
                List<Uri> several = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (several != null) {
                    out.addAll(several);
                }
            }
            out.removeIf(uri -> uri == null);
        } catch (RuntimeException e) {
            // Extras that cannot be read, or a list of something else.
            out.clear();
        }
        return out;
    }

    /* ---------------- the window ---------------- */

    private View frame() {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        int side = SheetViews.dp(this, 24);
        column.setPadding(side, side, side, SheetViews.dp(this, 20));
        title = SheetViews.title(this, "");
        title.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        column.addView(title);
        ScrollView scroll = new ScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(content);
        LinearLayout.LayoutParams middle = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        middle.topMargin = SheetViews.dp(this, 12);
        column.addView(scroll, middle);
        actions = new LinearLayout(this);
        first = SheetViews.button(this, "", false, null);
        second = SheetViews.button(this, "", true, null);
        column.addView(actions, SheetViews.wide(this, 20));
        // A window of another app over this one must not catch the tap on "Send".
        column.setFilterTouchesWhenObscured(true);
        return column;
    }

    /** Nearly the whole width of a phone, a calm window on a tablet. */
    private int width() {
        int screen = getResources().getDisplayMetrics().widthPixels;
        return Math.min(screen - SheetViews.dp(this, 32), SheetViews.dp(this, WIDEST));
    }

    private void fitWidth() {
        getWindow().setLayout(width(), ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    @Override
    public void onConfigurationChanged(Configuration next) {
        super.onConfigurationChanged(next);
        fitWidth();
        arrange();
    }

    /**
     * Both buttons side by side and equally wide, or, when one of the texts would not fit there (long words, large text),
     * one above the other with the main one on top. Never a word broken in two.
     */
    private void arrange() {
        float half = (width() - SheetViews.dp(this, 2 * 24 + 12)) / 2f - first.getPaddingStart() - first.getPaddingEnd();
        boolean single = first.getVisibility() == View.GONE;
        boolean beside = first.getPaint().measureText(first.getText().toString()) <= half && second.getPaint().measureText(second.getText().toString()) <= half;
        actions.removeAllViews();
        actions.setOrientation(beside && !single ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        if (beside && !single) {
            LinearLayout.LayoutParams left = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1);
            left.setMarginEnd(SheetViews.dp(this, 12));
            actions.addView(first, left);
            actions.addView(second, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1));
        } else {
            actions.addView(second, SheetViews.wide(this, 0));
            actions.addView(first, SheetViews.wide(this, 12));
        }
    }

    /** {@code left} 0: only one button. */
    private void buttons(int left, View.OnClickListener onLeft, int right, View.OnClickListener onRight) {
        first.setVisibility(left == 0 ? View.GONE : View.VISIBLE);
        if (left != 0) {
            first.setText(left);
            first.setOnClickListener(onLeft);
        }
        second.setText(right);
        second.setOnClickListener(onRight);
        second.setEnabled(true);
        arrange();
    }

    /** What would go, and where to. */
    private void ask() {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        content.removeAllViews();
        int named = files.size() == NAMED + 1 ? NAMED + 1 : Math.min(files.size(), NAMED);
        for (int i = 0; i < named; i++) {
            Shared f = files.get(i);
            String shown = FileRules.shown(f.name, getString(R.string.share_file));
            TextView line = SheetViews.body(this, f.size < 0 ? shown : SheetViews.twoLines(this, shown, Formatter.formatShortFileSize(this, f.size)));
            content.addView(line, SheetViews.wide(this, i == 0 ? 0 : 8));
        }
        if (named < files.size()) {
            int rest = files.size() - named;
            content.addView(SheetViews.body(this, getResources().getQuantityString(R.plurals.share_and_more, rest, rest)), SheetViews.wide(this, 8));
        }
        content.addView(SheetViews.muted(this, getString(R.string.share_note)), SheetViews.wide(this, 16));
        second.setEnabled(true);
    }

    private void say(int titleText, String sentence, boolean retry) {
        title.setText(titleText);
        content.removeAllViews();
        content.addView(SheetViews.body(this, sentence));
        if (retry) {
            buttons(R.string.share_close, v -> finish(), R.string.share_again, v -> send());
        } else {
            buttons(0, null, R.string.share_close, v -> finish());
        }
    }

    /* ---------------- sending ---------------- */

    private void send() {
        String[] pairing = store.loadKey();
        Profile profile = store.loadProfile();
        if (sending || pairing == null || profile == null) {
            return;
        }
        sending = true;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        title.setText(R.string.share_sending);
        content.removeAllViews();
        name = SheetViews.body(this, "");
        name.setSingleLine(true);
        name.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        content.addView(name, SheetViews.wide(this, 0));
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setProgressTintList(ColorStateList.valueOf(getColor(R.color.sheet_fill)));
        content.addView(bar, SheetViews.wide(this, 12));
        status = SheetViews.muted(this, getString(R.string.share_connecting));
        status.setFontFeatureSettings("tnum");
        // Room for the longest sentence from the beginning: nothing jumps when the link breaks.
        status.setMinLines(2);
        content.addView(status, SheetViews.wide(this, 8));
        buttons(0, null, R.string.share_cancel, v -> cancel());
        second.setBackground(first.getBackground().getConstantState().newDrawable());
        second.setTextColor(first.getTextColors());
        if (shipment == null) {
            PcLink link = new PcLink(this, pairing, PcSession.hello(BuildInfo.BRIDGE_API, BuildInfo.VERSION_NAME, webView()));
            link.cable = Connection.cableUrl(profile.port());
            shipment = new Shipment(link, this, files, state -> ui.post(() -> show(state)));
        }
        Shipment job = shipment;
        new Thread(job::run, "to-the-pc").start();
    }

    private static String webView() {
        PackageInfo provider = WebView.getCurrentWebViewPackage();
        String version = provider == null || provider.versionName == null ? "" : provider.versionName;
        int dot = version.indexOf('.');
        String major = dot < 0 ? version : version.substring(0, dot);
        return major.isEmpty() ? "0" : major;
    }

    private void cancel() {
        second.setEnabled(false);
        shipment.cancel();
        // Another app whose file never ends or never comes must not hold the window open.
        ui.postDelayed(this::finish, CANCEL_MS);
    }

    private void show(Shipment.State s) {
        if (isFinishing() || isDestroyed() || !sending) {
            return;
        }
        if (s.finished()) {
            finished(s);
            return;
        }
        String shown = FileRules.shown(s.name(), getString(R.string.share_file));
        if (!shown.contentEquals(name.getText())) {
            name.setText(shown);
        }
        int percent = FileRules.percent(s.sent(), s.size());
        bar.setIndeterminate(false);
        bar.setProgress(percent);
        status.setText(s.waiting() ? getString(R.string.share_waiting)
                : s.count() == 1 ? getString(R.string.share_progress_one, percent) : getString(R.string.share_progress, s.index() + 1, s.count(), percent));
    }

    private void finished(Shipment.State s) {
        sending = false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if ("cancelled".equals(s.stop())) {
            finish();
            return;
        }
        // Android froze the app while it was hidden: that is no answer of the PC, so it simply goes on.
        if ("away".equals(s.stop()) && wasHidden && !hidden) {
            wasHidden = false;
            restoreSecond();
            send();
            return;
        }
        restoreSecond();
        boolean all = s.stop() == null && s.problems().isEmpty();
        title.setText(all ? R.string.share_arrived : s.done() > 0 ? R.string.share_partly : R.string.share_not_sent);
        content.removeAllViews();
        int top = 0;
        if (s.stop() != null) {
            content.addView(SheetViews.body(this, reason(s.stop(), s.name())), SheetViews.wide(this, top));
            top = 12;
        }
        int named = 0;
        for (Shipment.Problem p : s.problems()) {
            if (named++ == NAMED) {
                int rest = s.problems().size() - NAMED;
                content.addView(SheetViews.body(this, getResources().getQuantityString(R.plurals.share_and_more, rest, rest)), SheetViews.wide(this, 8));
                break;
            }
            content.addView(SheetViews.body(this, reason(p.word(), p.name())), SheetViews.wide(this, top));
            top = 8;
        }
        if (s.done() > 0) {
            String there = s.folder() == null ? getString(R.string.share_all)
                    : s.done() == 1 ? getString(R.string.share_one_in, FileRules.shown(s.last(), getString(R.string.share_file)), s.folder())
                    : getString(R.string.share_many_in, s.done(), s.folder());
            if (all || s.folder() != null) {
                content.addView(all ? SheetViews.body(this, there) : SheetViews.muted(this, there), SheetViews.wide(this, top));
            }
        }
        if (s.canRetry()) {
            buttons(R.string.share_close, v -> finish(), R.string.share_again, v -> send());
        } else {
            buttons(0, null, all ? R.string.share_ok : R.string.share_close, v -> finish());
        }
    }

    /** "Cancel" borrows the quiet look while it stands alone; afterwards the button is the main one again. */
    private void restoreSecond() {
        second.setBackground(SheetViews.button(this, "", true, null).getBackground());
        second.setTextColor(getColor(R.color.sheet_on_fill));
    }

    /** The sentences of the contract; the page says the same. */
    private String reason(String word, String file) {
        String shown = FileRules.shown(file, getString(R.string.share_file));
        switch (word) {
            case "refused":
            case "rights":
                return getString(R.string.share_refused);
            case "space":
                return getString(R.string.share_space);
            case "folder":
                return getString(R.string.share_folder);
            case "not-paired":
                return getString(R.string.share_not_paired);
            case "away":
                return getString(R.string.share_away);
            case "size":
                return getString(R.string.share_size, shown);
            case "read":
                return getString(R.string.share_read, shown);
            default:
                return getString(R.string.share_failed, shown);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        hidden = false;
        wake();
    }

    @Override
    protected void onStop() {
        hidden = true;
        wasHidden = true;
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        if (shipment != null && isFinishing()) {
            shipment.cancel();
        }
        super.onDestroy();
    }

    /** While files are on their way one press is only a hint. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        long now = SystemClock.uptimeMillis();
        if (!sending) {
            finish();
        } else if (now - backAt < BACK_MS) {
            cancel();
        } else {
            backAt = now;
            Toast.makeText(this, R.string.share_back_again, Toast.LENGTH_SHORT).show();
        }
    }

    /* ---------------- the sender's phone (its thread) ---------------- */

    @Override
    public List<String> ways() {
        List<String> out = new ArrayList<>(3);
        Context app = getApplicationContext();
        Profile p = CredentialStore.fromAnotherProcess(app).loadProfile();
        if (p != null) {
            out.add(Connection.cableUrl(p.port()));
            out.addAll(Connection.networkWays(p));
        }
        return out;
    }

    @Override
    public long now() {
        return SystemClock.elapsedRealtime();
    }

    @Override
    public void pause(long ms) throws InterruptedException {
        long until = SystemClock.elapsedRealtime() + ms;
        synchronized (waiting) {
            woken = false;
            long left;
            while (!woken && (left = until - SystemClock.elapsedRealtime()) > 0) {
                waiting.wait(left);
            }
        }
    }

    @Override
    public void wake() {
        synchronized (waiting) {
            woken = true;
            waiting.notifyAll();
        }
    }
}
