package io.github.morty8170.emberdeck;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The building blocks of the two screens that belong to Android itself (notifications on the PC, "Share to EmberDeck"):
 * platform views, light or dark like the phone (colours sheet_* in values and values-night), text in sp, everything that
 * can be tapped at least 48 dp high, a tap answered by a ripple that stays inside its rounded shape.
 */
final class SheetViews {
    private SheetViews() {
    }

    static int dp(Context c, int value) {
        return Math.round(value * c.getResources().getDisplayMetrics().density);
    }

    static LinearLayout.LayoutParams wide(Context c, int top) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(c, top);
        return lp;
    }

    static TextView title(Context c, CharSequence text) {
        TextView v = text(c, text, 22, R.color.sheet_text);
        v.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        v.setAccessibilityHeading(true);
        return v;
    }

    static TextView heading(Context c, CharSequence text) {
        TextView v = text(c, text, 17, R.color.sheet_text);
        v.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        v.setAccessibilityHeading(true);
        return v;
    }

    static TextView body(Context c, CharSequence text) {
        TextView v = text(c, text, 16, R.color.sheet_text);
        v.setLineSpacing(0, 1.15f);
        return v;
    }

    static TextView muted(Context c, CharSequence text) {
        TextView v = text(c, text, 15, R.color.sheet_muted);
        v.setLineSpacing(0, 1.15f);
        return v;
    }

    private static TextView text(Context c, CharSequence text, int sp, int color) {
        TextView v = new TextView(c);
        v.setText(text);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        v.setTextColor(c.getColor(color));
        v.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        return v;
    }

    /** A line and a quieter one below it, in one view (so a switch or a choice is read out as one thing). */
    static CharSequence twoLines(Context c, CharSequence first, CharSequence second) {
        SpannableStringBuilder text = new SpannableStringBuilder(first).append('\n');
        int from = text.length();
        text.append(second);
        text.setSpan(new ForegroundColorSpan(c.getColor(R.color.sheet_muted)), from, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        text.setSpan(new RelativeSizeSpan(0.88f), from, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return text;
    }

    /** What to do ({@code primary}), or the other way out. */
    static Button button(Context c, CharSequence text, boolean primary, View.OnClickListener click) {
        Button b = new Button(c);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        b.setMinHeight(dp(c, 52));
        b.setMinimumHeight(dp(c, 52));
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setPadding(dp(c, 12), dp(c, 8), dp(c, 12), dp(c, 8));
        b.setStateListAnimator(null);
        b.setTextColor(c.getColor(primary ? R.color.sheet_on_fill : R.color.sheet_text));
        GradientDrawable shape = shape(c, primary ? c.getColor(R.color.sheet_fill) : 0, primary ? 0 : c.getColor(R.color.sheet_line));
        b.setBackground(ripple(c, shape));
        b.setOnClickListener(click);
        return b;
    }

    static GradientDrawable shape(Context c, int fill, int line) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(c, 14));
        d.setColor(fill);
        if (line != 0) {
            d.setStroke(dp(c, 1), line);
        }
        return d;
    }

    /** {@code content} with the answer to a tap (and the mark of the keyboard's focus) inside its shape. */
    static Drawable ripple(Context c, Drawable content) {
        return new RippleDrawable(ColorStateList.valueOf(c.getColor(R.color.sheet_muted) & 0x00FFFFFF | 0x40000000), content, shape(c, 0xFFFFFFFF, 0));
    }

    /** The answer to a tap on a whole row. */
    static Drawable row(Context c) {
        TypedValue value = new TypedValue();
        c.getTheme().resolveAttribute(android.R.attr.selectableItemBackground, value, true);
        return c.getDrawable(value.resourceId);
    }
}
