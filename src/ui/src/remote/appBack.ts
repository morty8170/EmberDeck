// The Android app's back button (android/.../BackPress.java): before its own back (the hint, then closing the app) the
// app dispatches the cancelable window event APP_BACK_EVENT and does nothing else when someone called preventDefault.
// On the phone page back closes what is open on top, as a person expects (listenAppBack, RemoteApp.tsx): the top modal
// layer of the overlay stack – every Dialog (the placeholder sheet, a confirmation), the widget sheets, the device sheet,
// the approval card's whole text – gets Escape, which each of them answers by closing itself; with none open, the opened
// audio island closes. Nothing open: not handled, the app does its own back. A sheet and the whole text answer the event
// themselves as well; whoever comes first marks it handled and the other sees defaultPrevented. Browsers and the
// iPhone/iPad Home Screen app never send it; their back is the history (WidgetSheet.tsx).
import { topOverlay } from "../overlayStack";

/** The window event of the Android app's back button; handled = preventDefault. */
export const APP_BACK_EVENT = "emberdeck-back";

/** Closes what is open on top of the page for the app's back (see above). */
export function answerAppBack(event: Event): void {
  if (event.defaultPrevented) return;
  const top = topOverlay() ?? document.querySelector<HTMLElement>(".device-island.open");
  if (!top) return;
  event.preventDefault();
  top.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
}

/** Answers the app's back while the phone page runs; returns the removal. */
export function listenAppBack(): () => void {
  window.addEventListener(APP_BACK_EVENT, answerAppBack);
  return () => window.removeEventListener(APP_BACK_EVENT, answerAppBack);
}
