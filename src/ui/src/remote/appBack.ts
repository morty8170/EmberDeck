// The Android app's back button (android/.../BackPress.java): before its own back (the hint, then closing the app) the
// app dispatches the cancelable window event APP_BACK_EVENT and does nothing else when someone called preventDefault.
// What is open on the phone page answers it by closing (the widget sheets, the approval card's whole text). Browsers and
// the iPhone/iPad Home Screen app never send it; their back is the history (WidgetSheet.tsx).

/** The window event of the Android app's back button; handled = preventDefault. */
export const APP_BACK_EVENT = "emberdeck-back";
