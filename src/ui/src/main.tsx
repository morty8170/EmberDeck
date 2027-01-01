import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { DeckProvider } from "./DeckContext";
import { RootBoundary } from "./ErrorBoundary";
import { call, nativeAvailable, setListenerErrorHandler } from "./bridge";
import { createReporter } from "./errorReport";
import "./inputKind";
import { watchKeyboardFocus } from "./keyboardFocus";
import { addBreadcrumb } from "./report/breadcrumbs";
import "./styles/index";
import "./styles/remote-settings.css";
import "./styles/panel-only.css";
import "./design/gridEdit.css";
import "./design/views.css";
// These overrides target the desktop panel only.
import "./styles/own-widget.css";
import "./design/widgets.css";
import "./design/panelCards.css";

document.documentElement.dataset.ultra = "classic";

// Interface errors are written to the host's log ("ui.error", throttled); without the host only to the console.
// "Problem melden" remembers only that one happened and its kind (render, error, promise, listener).
const report = createReporter((entry) => {
  addBreadcrumb("ui", "error", entry.kind);
  // A report that cannot be delivered cannot report itself either.
  if (nativeAvailable()) void call("ui.error", entry).catch(() => undefined);
  else console.error("EmberDeck", entry);
});
window.addEventListener("error", (event) => { report("error", event.error ?? event.message); });
window.addEventListener("unhandledrejection", (event) => { report("promise", event.reason); });
setListenerErrorHandler((error, name) => report("listener", error, name));
// Text field or dialog focused: the host lets the panel take the keyboard, otherwise the program in front keeps it.
// A failed hint only leaves the keyboard where it is (the host logs a failed command itself).
if (nativeAvailable()) watchKeyboardFocus((needed) => { void call("window.keyboard", { needed }).catch(() => undefined); });
// Rows that go on sideways get a way for the mouse with its first move; a touch panel never loads it.
const mouse = (event: PointerEvent) => { if (event.pointerType !== "mouse") return; window.removeEventListener("pointermove", mouse); void import("./mouseRows"); };
window.addEventListener("pointermove", mouse, { passive: true });

// StrictMode only acts in the dev build (and the component tests): effects run twice there so a missing clean-up
// shows up. The production build the host loads is unaffected.
createRoot(document.getElementById("root")!, {
  // Caught by a boundary (one widget, card or dialog shows a notice) or not caught at all.
  onCaughtError: (error, info) => { report("render", error, info.componentStack ?? ""); },
  onUncaughtError: (error, info) => { report("render", error, info.componentStack ?? ""); },
}).render(
  <StrictMode>
    <RootBoundary>
      <DeckProvider>
        <App />
      </DeckProvider>
    </RootBoundary>
  </StrictMode>,
);
