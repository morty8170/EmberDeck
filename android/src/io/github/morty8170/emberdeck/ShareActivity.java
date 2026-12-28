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
 * permission to read lasts exactly as long. Android builds the window anew in the middle (light and dark, text size,
 * language): what is sent belongs to {@link Transfer}, which goes along to the new window. Without a window nothing is
 * sent.
 */
public final class ShareActivity extends Activity {
    /** More than anybody chooses by hand; an app that names more gets these. */
    private static final int MOST = 500;
    private static final int NAMED = 4;
    private static final long BACK_MS = 2000;
    private static final long CANCEL_MS = 3000;
    private static final int WIDEST = 480;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private CredentialStore store;
    private Transfer transfer;
    private long backAt;

    private TextView title;
    private LinearLayout content;
    private LinearLayout actions;
    private Button first;
    private Button second;
    private TextView name;
    private ProgressBar bar;
    private TextView status;

    /**
     * The files of one share and their way to the PC, for as long as there is a window: the one that is built anew takes it
     * over with everything (what goes, how far, how it ended) and can cancel it. Main thread, except where it says so.
     */
    private static final class Transfer implements PcLink.Phone {
        final Context app;
        final List<Shared> files = new ArrayList<>();
        private final Handler ui = new Handler(Looper.getMainLooper());
        private final Object waiting = new Object();
        private boolean woken;
        /** The window that shows it; null for the moment between two. */
        ShareActivity window;
        Shipment shipment;
        /** Names and sizes were asked for. */
        boolean asked;
        boolean sending;
        boolean cancelling;
        /** The last word of the run that is on or over; null: none yet. */
        Shipment.State last;
        boolean hidden;
        boolean wasHidden;

        Transfer(Context app) {
            this.app = app;
        }

        void askNames() {
            new Thread(() -> {
                for (Shared f : files) {
                    f.ask();
                }
                ui.post(() -> {
                    asked = true;
                    if (window != null) {
                        window.ask();
                    }
                });
            }, "shared-names").start();
        }

        void start(String[] pairing, Profile profile) {
            sending = true;
            last = null;
            if (shipment == null) {
                PcLink link = new PcLink(this, pairing, PcSession.hello(BuildInfo.BRIDGE_API, BuildInfo.VERSION_NAME, webView()));
                link.cable = Connection.cableUrl(profile.port());
                shipment = new Shipment(link, this, files, state -> ui.post(() -> at(state)));
            }
            new Thread(shipment::run, "to-the-pc").start();
        }

        private void at(Shipment.State state) {
            last = state;
            if (state.finished()) {
                sending = false;
            }
            if (window != null) {
                window.show(state);
            }
        }

        void stop() {
            if (shipment != null) {
                shipment.cancel();
            }
        }

        /* the sender's phone (its thread) */

        @Override
        public List<String> ways() {
            List<String> out = new ArrayList<>(3);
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

    /** One shared file; what the other app says about it is asked once, in the background. */
    private static final class Shared implements FileSender.Source {
        final ContentResolver resolver;
        final Uri uri;
        String name;
        String type;
        long size = -1;

        Shared(ContentResolver resolver, Uri uri) {
            this.resolver = resolver;
            this.uri = uri;
        }

        void ask() {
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
            InputStream in = resolver.openInputStream(uri);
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
        transfer = (Transfer) getLastNonConfigurationInstance();
        boolean fresh = transfer == null;
        if (fresh) {
            transfer = new Transfer(getApplicationContext());
            for (Uri uri : shared(getIntent())) {
                if (transfer.files.size() < MOST && FileRules.allowed(uri.getScheme(), uri.getAuthority(), getPackageName())) {
                    transfer.files.add(new Shared(transfer.app.getContentResolver(), uri));
                }
            }
        }
        transfer.window = this;
        if (transfer.sending) {
            // Built anew in the middle: the same transfer, where it is by now, and the button that ends it.
            sendingWindow();
            if (transfer.last != null) {
                show(transfer.last);
            }
            if (transfer.cancelling) {
                cancel();
            }
            return;
        }
        if (transfer.last != null) {
            sendingWindow();
            finished(transfer.last);
            return;
        }
        if (transfer.files.isEmpty()) {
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
        if (transfer.asked) {
            ask();
        } else if (fresh) {
            transfer.askNames();
        }
    }

    @Override
    public Object onRetainNonConfigurationInstance() {
        return transfer;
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
        ScrollView scroll = new ScrollView(this);
        // On a turned small phone the list may end between two files: the bar says that there is more (it shows only then).
        scroll.setScrollbarFadingEnabled(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        // The title scrolls along: with large text on a turned phone it would leave no room for the files.
        LinearLayout above = new LinearLayout(this);
        above.setOrientation(LinearLayout.VERTICAL);
        above.addView(title);
        above.addView(content, SheetViews.wide(this, 12));
        scroll.addView(above);
        column.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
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
        List<Shared> files = transfer.files;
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
        if (transfer.sending || pairing == null || profile == null) {
            return;
        }
        sendingWindow();
        transfer.start(pairing, profile);
    }

    private void sendingWindow() {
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
        transfer.cancelling = true;
        transfer.stop();
        // Another app whose file never ends or never comes must not hold the window open.
        ui.postDelayed(this::finish, CANCEL_MS);
    }

    private void show(Shipment.State s) {
        if (isFinishing() || isDestroyed()) {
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
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if ("cancelled".equals(s.stop())) {
            finish();
            return;
        }
        // Android froze the app while it was hidden: that is no answer of the PC, so it simply goes on.
        if ("away".equals(s.stop()) && transfer.wasHidden && !transfer.hidden) {
            transfer.wasHidden = false;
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
        if (transfer != null) {
            transfer.hidden = false;
            transfer.wake();
        }
    }

    @Override
    protected void onStop() {
        if (transfer != null && !isChangingConfigurations()) {
            transfer.hidden = true;
            transfer.wasHidden = true;
        }
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        if (transfer != null && transfer.window == this) {
            transfer.window = null;
            if (isFinishing() || !isChangingConfigurations()) {
                // No window will show it any more: nothing goes on unseen.
                transfer.stop();
            }
        }
        super.onDestroy();
    }

    /** While files are on their way one press is only a hint. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        long now = SystemClock.uptimeMillis();
        if (transfer == null || !transfer.sending) {
            finish();
        } else if (now - backAt < BACK_MS) {
            cancel();
        } else {
            backAt = now;
            Toast.makeText(this, R.string.share_back_again, Toast.LENGTH_SHORT).show();
        }
    }
}
