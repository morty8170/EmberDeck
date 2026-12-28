package io.github.morty8170.emberdeck;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Insets;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.widget.CheckedTextView;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;

import java.text.Collator;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * "Notifications on the PC": the person's own yes on the phone. Says what goes and what stays, asks Android for its own
 * permission, and lets the person choose the apps; nothing is chosen at first. Opened by the app only (a button in
 * EmberDeck's page asks for it, and the screen "PC not reachable" offers it while sharing is on, so taking the yes back
 * never needs the PC). Every change counts at once.
 */
public final class NoticeSetupActivity extends Activity {
    private static final String STATE_APPS = "apps";
    private static final String STATE_TEXTS = "texts";
    private static final String STATE_SILENT = "silent";
    private static final String STATE_ASKED = "asked";
    private static final int WIDEST = 600;
    /** Rows put on the screen in one go, so a phone with hundreds of apps stays smooth. */
    private static final int BATCH = 24;

    private record App(String pack, String name, boolean social, boolean keeps, Drawable icon) {
    }

    private record Row(App app, CheckedTextView view) {
    }

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable look = this::look;
    private final Set<String> chosen = new LinkedHashSet<>();
    private final List<Row> rows = new ArrayList<>();
    private CredentialStore store;
    private boolean texts;
    private boolean silent;
    /** The person switched it on, and Android's own page is open. */
    private boolean asked;
    private boolean denied;
    private boolean setting;
    /** Something could not be kept because the phone has no room: the sentence that says what became of it, or 0. */
    private int noRoom;

    private Switch on;
    private TextView state;
    private TextView left;
    private LinearLayout apps;
    private TextView social;
    private TextView more;
    private TextView none;
    private EditText search;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        store = new CredentialStore(this);
        Handover.On now = store.share().on();
        if (now != null) {
            chosen.addAll(now.choice().apps());
            texts = now.choice().texts();
            silent = now.choice().silent();
        } else if (saved != null) {
            chosen.addAll(saved.getStringArrayList(STATE_APPS));
            texts = saved.getBoolean(STATE_TEXTS);
            silent = saved.getBoolean(STATE_SILENT);
        }
        asked = saved != null && saved.getBoolean(STATE_ASKED);
        setTitle(R.string.notices_title);
        setContentView(screen());
        new Thread(this::load, "apps").start();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putStringArrayList(STATE_APPS, new ArrayList<>(chosen));
        out.putBoolean(STATE_TEXTS, texts);
        out.putBoolean(STATE_SILENT, silent);
        out.putBoolean(STATE_ASKED, asked);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (asked) {
            asked = false;
            if (NoticeShare.allowed(this)) {
                switchOn();
            } else {
                denied = true;
            }
        }
        Context app = getApplicationContext();
        CredentialStore pairing = store;
        // Access taken away in Android's settings: sharing ends, the farewell goes from the app.
        new Thread(() -> NoticeShare.opened(app, pairing), "notices-opened").start();
        look();
    }

    @Override
    protected void onPause() {
        ui.removeCallbacks(look);
        super.onPause();
    }

    /* ---------------- what is switched on ---------------- */

    private ShareChoice choice() {
        return new ShareChoice(new ArrayList<>(chosen), texts, silent);
    }

    private void switched(boolean wanted) {
        if (setting) {
            return;
        }
        denied = false;
        noRoom = 0;
        if (!wanted) {
            Sharing.Ended ended = store.shareOff();
            noRoom = ended == Sharing.Ended.SILENT ? R.string.notices_off_untold : ended == Sharing.Ended.STILL_ON ? R.string.notices_still_on : 0;
            NoticeShare.poke(this);
        } else if (NoticeShare.allowed(this)) {
            switchOn();
        } else {
            asked = true;
            openAndroid();
        }
        show();
    }

    private void switchOn() {
        // Without room for the new choice sharing is off: the old one may allow what was just taken back.
        boolean kept = store.shareOn(choice());
        noRoom = kept ? 0 : store.share().on() == null ? R.string.notices_no_room : R.string.notices_still_on;
        NoticeShare.poke(this);
    }

    /** Something about the choice changed; while sharing is on it counts at once. */
    private void changed() {
        if (store.share().on() != null) {
            switchOn();
        }
        show();
    }

    /** Android's own page for this one app (11 and newer), otherwise the list of all. */
    private void openAndroid() {
        Intent list = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, NoticeShare.listener(this).flattenToString()));
                return;
            }
        } catch (ActivityNotFoundException | SecurityException e) {
            // This maker has no such page.
        }
        try {
            startActivity(list);
        } catch (ActivityNotFoundException | SecurityException e) {
            asked = false;
            denied = true;
        }
    }

    private void look() {
        ui.removeCallbacks(look);
        show();
        // The listener notes how it goes in a file of its own; a look every second while the person watches is enough.
        ui.postDelayed(look, 1000);
    }

    /** The one sentence that says where things stand. */
    private void show() {
        boolean paired = store.hasKey();
        boolean can = NoticeShare.supported(this);
        Handover share = store.share();
        boolean sharing = share.on() != null;
        String word = new HandoverFile(this).note().state();
        String text;
        if (!can) {
            text = getString(R.string.notices_unsupported);
        } else if (!paired) {
            text = getString(R.string.notices_not_paired);
        } else if (noRoom != 0) {
            text = getString(noRoom);
        } else if (denied) {
            text = getString(R.string.notices_denied);
        } else if (!sharing) {
            text = getString(NoticeShare.allowed(this) ? R.string.notices_off : R.string.notices_off_ask);
        } else if (share.on().choice().apps().isEmpty()) {
            text = getString(R.string.notices_no_app);
        } else if ("off".equals(word)) {
            text = getString(R.string.notices_pc_off);
        } else if ("away".equals(word)) {
            text = getString(R.string.notices_away);
        } else if ("bad".equals(word)) {
            text = getString(R.string.notices_fault, AppCodes.NOTICE);
        } else {
            text = getString(R.string.notices_on);
        }
        if (!text.contentEquals(state.getText())) {
            state.setText(text);
        }
        left.setText(sharing ? R.string.notices_left_on : R.string.notices_left);
        left.setVisibility(sharing || share.bye() != null ? View.VISIBLE : View.GONE);
        setting = true;
        on.setEnabled(can && paired);
        on.setChecked(sharing || asked);
        setting = false;
    }

    /* ---------------- the screen ---------------- */

    private View screen() {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        int side = SheetViews.dp(this, 20);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        ImageButton back = new ImageButton(this);
        back.setImageResource(R.drawable.ic_back);
        back.setContentDescription(getString(R.string.back));
        back.setBackground(SheetViews.ripple(this, null));
        back.setOnClickListener(v -> finish());
        bar.addView(back, new LinearLayout.LayoutParams(SheetViews.dp(this, 48), SheetViews.dp(this, 48)));
        TextView title = SheetViews.title(this, getString(R.string.notices_title));
        title.setPadding(SheetViews.dp(this, 8), 0, 0, 0);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams barAt = SheetViews.wide(this, 8);
        barAt.leftMargin = barAt.rightMargin = SheetViews.dp(this, 6);
        column.addView(bar, barAt);

        add(column, SheetViews.body(this, getString(R.string.notices_intro)), 8, side);

        on = new Switch(this);
        on.setText(R.string.notices_switch);
        on.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        on.setTextColor(getColor(R.color.sheet_text));
        on.setMinHeight(SheetViews.dp(this, 56));
        on.setPadding(side, 0, side, 0);
        on.setBackground(SheetViews.row(this));
        on.setOnCheckedChangeListener((v, wanted) -> switched(wanted));
        column.addView(on, SheetViews.wide(this, 16));
        state = SheetViews.muted(this, "");
        state.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        // Two lines from the beginning, so the usual sentences do not move what is below.
        state.setMinLines(2);
        add(column, state, 0, side);
        left = SheetViews.muted(this, getString(R.string.notices_left));
        add(column, left, 8, side);

        add(column, SheetViews.heading(this, getString(R.string.notices_what)), 24, side);
        RadioGroup what = new RadioGroup(this);
        RadioButton nameOnly = radio(SheetViews.twoLines(this, getString(R.string.notices_name_only), getString(R.string.notices_name_only_more)));
        RadioButton withText = radio(SheetViews.twoLines(this, getString(R.string.notices_texts), getString(R.string.notices_texts_more)));
        what.addView(nameOnly);
        what.addView(withText);
        what.check((texts ? withText : nameOnly).getId());
        what.setOnCheckedChangeListener((group, id) -> {
            texts = id == withText.getId();
            changed();
        });
        column.addView(what, SheetViews.wide(this, 4));
        Switch quiet = new Switch(this);
        quiet.setText(R.string.notices_silent);
        quiet.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        quiet.setTextColor(getColor(R.color.sheet_text));
        quiet.setMinHeight(SheetViews.dp(this, 52));
        quiet.setPadding(side, 0, side, 0);
        quiet.setBackground(SheetViews.row(this));
        quiet.setChecked(silent);
        quiet.setOnCheckedChangeListener((v, wanted) -> {
            silent = wanted;
            changed();
        });
        column.addView(quiet, SheetViews.wide(this, 4));
        add(column, SheetViews.muted(this, getString(R.string.notices_stays)), 12, side);

        add(column, SheetViews.heading(this, getString(R.string.notices_apps)), 24, side);
        search = new EditText(this);
        search.setHint(R.string.notices_search);
        search.setSingleLine(true);
        search.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        search.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        search.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        search.setTextColor(getColor(R.color.sheet_text));
        search.setHintTextColor(getColor(R.color.sheet_muted));
        search.setMinHeight(SheetViews.dp(this, 52));
        search.setPadding(SheetViews.dp(this, 14), 0, SheetViews.dp(this, 14), 0);
        search.setBackground(SheetViews.shape(this, getColor(R.color.sheet_field), getColor(R.color.sheet_line)));
        search.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
            }

            @Override
            public void afterTextChanged(Editable s) {
                filter();
            }
        });
        add(column, search, 12, side);
        apps = new LinearLayout(this);
        apps.setOrientation(LinearLayout.VERTICAL);
        column.addView(apps, SheetViews.wide(this, 4));
        none = SheetViews.muted(this, getString(R.string.notices_loading));
        add(apps, none, 12, side);
        TextView android = SheetViews.body(this, getString(R.string.notices_android));
        android.setTextColor(getColor(R.color.sheet_accent));
        android.setMinHeight(SheetViews.dp(this, 52));
        android.setGravity(Gravity.CENTER_VERTICAL);
        android.setPadding(side, 0, side, 0);
        android.setBackground(SheetViews.row(this));
        android.setOnClickListener(v -> openAndroid());
        android.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override
            public void onInitializeAccessibilityNodeInfo(View host, android.view.accessibility.AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.setClassName(android.widget.Button.class.getName());
            }
        });
        column.addView(android, SheetViews.wide(this, 16));

        ScrollView scroll = new ScrollView(this);
        scroll.setId(R.id.notices_scroll);
        scroll.setClipToPadding(false);
        // A window of another app over this one must not catch a tap that allows something.
        scroll.setFilterTouchesWhenObscured(true);
        FrameLayout middle = new FrameLayout(this);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL);
        if (getResources().getConfiguration().screenWidthDp > WIDEST) {
            lp.width = SheetViews.dp(this, WIDEST);
        }
        middle.addView(column, lp);
        scroll.addView(middle);
        // The strip behind the clock belongs to the window, not to the list: nothing scrolls through under it.
        FrameLayout window = new FrameLayout(this);
        window.addView(scroll);
        window.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, 0);
                scroll.setPadding(0, 0, 0, bars.bottom + SheetViews.dp(this, 16));
            }
            return insets;
        });
        return window;
    }

    private void add(LinearLayout column, View view, int top, int side) {
        LinearLayout.LayoutParams lp = SheetViews.wide(this, top);
        lp.leftMargin = lp.rightMargin = side;
        column.addView(view, lp);
    }

    private RadioButton radio(CharSequence text) {
        RadioButton b = new RadioButton(this);
        b.setId(View.generateViewId());
        b.setText(text);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        b.setTextColor(getColor(R.color.sheet_text));
        b.setMinHeight(SheetViews.dp(this, 56));
        b.setPadding(SheetViews.dp(this, 8), SheetViews.dp(this, 6), SheetViews.dp(this, 20), SheetViews.dp(this, 6));
        RadioGroup.LayoutParams lp = new RadioGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.leftMargin = SheetViews.dp(this, 14);
        b.setLayoutParams(lp);
        return b;
    }

    /* ---------------- the apps ---------------- */

    /** Its own thread: every app with a symbol in the launcher, the messengers first. */
    private void load() {
        PackageManager packages = getPackageManager();
        List<App> found = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int size = SheetViews.dp(this, 36);
        for (ResolveInfo info : packages.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            ApplicationInfo app = info.activityInfo.applicationInfo;
            if (app.packageName.equals(getPackageName()) || !seen.add(app.packageName)) {
                continue;
            }
            String name = FileRules.shown(String.valueOf(packages.getApplicationLabel(app)), app.packageName);
            found.add(new App(app.packageName, name, app.category == ApplicationInfo.CATEGORY_SOCIAL, NotificationFilter.keepsToItself(app.packageName, name), small(app.loadIcon(packages), size)));
        }
        Collator order = Collator.getInstance();
        found.sort((a, b) -> order.compare(a.name, b.name));
        ui.post(() -> {
            if (!isDestroyed()) {
                loaded(found);
            }
        });
    }

    private Drawable small(Drawable icon, int size) {
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        icon.setBounds(0, 0, size, size);
        icon.draw(new Canvas(bitmap));
        Drawable small = new BitmapDrawable(getResources(), bitmap);
        small.setBounds(0, 0, size, size);
        return small;
    }

    private void loaded(List<App> found) {
        // An app that was removed from the phone is no choice any more.
        Set<String> there = new HashSet<>();
        List<App> ordered = new ArrayList<>();
        for (App app : found) {
            there.add(app.pack);
            if (app.social) {
                ordered.add(app);
            }
        }
        for (App app : found) {
            if (!app.social) {
                ordered.add(app);
            }
        }
        if (chosen.retainAll(there)) {
            changed();
        }
        none.setText(R.string.notices_none);
        none.setVisibility(View.GONE);
        int side = SheetViews.dp(this, 20);
        social = SheetViews.muted(this, getString(R.string.notices_social));
        social.setAccessibilityHeading(true);
        more = SheetViews.muted(this, getString(R.string.notices_more));
        more.setAccessibilityHeading(true);
        add(apps, social, 12, side);
        put(ordered, 0);
    }

    private void put(List<App> ordered, int from) {
        if (isDestroyed()) {
            return;
        }
        for (int i = from; i < Math.min(ordered.size(), from + BATCH); i++) {
            App app = ordered.get(i);
            if (!app.social && more.getParent() == null) {
                add(apps, more, 16, SheetViews.dp(this, 20));
            }
            Row row = new Row(app, row(app));
            rows.add(row);
            apps.addView(row.view);
        }
        filter();
        if (from + BATCH < ordered.size()) {
            ui.post(() -> put(ordered, from + BATCH));
        }
    }

    private CheckedTextView row(App app) {
        CheckedTextView v = new CheckedTextView(this);
        v.setText(app.keeps ? SheetViews.twoLines(this, app.name, getString(R.string.notices_keeps)) : app.name);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        v.setTextColor(getColor(R.color.sheet_text));
        v.setGravity(Gravity.CENTER_VERTICAL);
        v.setMinHeight(SheetViews.dp(this, 56));
        v.setPadding(SheetViews.dp(this, 20), SheetViews.dp(this, 6), SheetViews.dp(this, 20), SheetViews.dp(this, 6));
        v.setCompoundDrawablesRelative(app.icon, null, null, null);
        v.setCompoundDrawablePadding(SheetViews.dp(this, 14));
        v.setLayoutParams(SheetViews.wide(this, 0));
        if (app.keeps) {
            v.setEnabled(false);
            return v;
        }
        TypedValue mark = new TypedValue();
        getTheme().resolveAttribute(android.R.attr.listChoiceIndicatorMultiple, mark, true);
        v.setCheckMarkDrawable(mark.resourceId);
        v.setChecked(chosen.contains(app.pack));
        v.setBackground(SheetViews.row(this));
        v.setOnClickListener(view -> {
            v.toggle();
            if (v.isChecked()) {
                chosen.add(app.pack);
            } else {
                chosen.remove(app.pack);
            }
            changed();
        });
        return v;
    }

    private void filter() {
        if (social == null) {
            return;
        }
        String wanted = search.getText().toString().trim().toLowerCase(Locale.getDefault());
        boolean anySocial = false;
        boolean anyMore = false;
        for (Row row : rows) {
            boolean there = wanted.isEmpty() || row.app.name.toLowerCase(Locale.getDefault()).contains(wanted);
            row.view.setVisibility(there ? View.VISIBLE : View.GONE);
            anySocial |= there && row.app.social;
            anyMore |= there && !row.app.social;
        }
        social.setVisibility(anySocial ? View.VISIBLE : View.GONE);
        more.setVisibility(anyMore ? View.VISIBLE : View.GONE);
        none.setVisibility(anySocial || anyMore ? View.GONE : View.VISIBLE);
    }
}
