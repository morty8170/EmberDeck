// The app's global stylesheets in cascade order. Later files override earlier rules of the same specificity, so the
// order is part of the design: the parts of the former single stylesheet (base … additions) keep the order in which
// their rules grew, followed by theme decoration, splash, media page, feature widgets and the "Handy & Tablet"
// settings, then the Classic and Glass layer (../design). What a component imports itself (clock.css, setup.css, …)
// stands before all of these in the build, because the entries import the interface first: such a file must not count
// on winning a tie, and a file of the design layer belongs here, not into a component. Every literal colour in these
// files follows the active theme through the build step (themableColors.ts; themefx.css and the design layer opt out).
// Tests read the files in this order (src/test/styles.ts, stylesheetLayers.test.ts). Seven files of this folder load with their part instead of at start (the
// start budget, bundleBudget.ts; test/styles.ts lazyStyleFiles), so they come after all of these: "Problem melden"
// (report.css, report/ProblemReportPanel.tsx), "Sicherheit & Kompatibilität" (security.css, SecurityPanel.tsx), the
// device center's live preview (preview.css, preview/PreviewFrame.tsx), the setup's steps (setup-steps.css,
// onboarding/Setup.tsx), the anonymous usage numbers (usage.css, usage/ConsentDialog.tsx and usage/UsageSection.tsx),
// "Neu in EmberDeck" over the deck (news.css, onboarding/NewsSpotlight.tsx)
// and the settings window's own rules (settings-window.css, dialogs/SettingsDialog.tsx). Their
// rules are scoped to their own classes; the last two were moved out of these files only where no later rule competes.
import "./base.css";
import "./shell.css";
import "./dashboard.css";
import "./widgets.css";
import "./dialogs.css";
import "./settings.css";
import "./agents.css";
import "./notifications.css";
import "./compact.css";
import "./cards.css";
import "./glass.css";
import "./touch-widgets.css";
import "./banners.css";
import "./editors.css";
import "./panels.css";
import "./new-widgets.css";
import "./spacing.css";
import "./tiles.css";
import "./limits.css";
import "./settings-panel.css";
import "./views.css";
import "./themes.css";
import "./builder.css";
import "./additions.css";
import "./themefx.css";
import "./splash.css";
import "./nowplaying.css";
import "./features.css";
// The PC-only remote settings styles load from main.tsx.

// Shared by the panel and the device page. Panel-only settings and catalog rules load with their dialogs.
import "../design/cardText.css";
import "../design/dashboard.css";
import "../design/panels.css";
import "../design/material.css";
import "../design/widgetLayout.css";
import "../design/details.css";
import "../design/refraction.css";
import "../design/controls.css";
import "../design/widgetFit.css";
import "../design/collectionFit.css";
import "../design/controlCards.css";
import "../design/gridEdit.css";
// Last: what a Windows contrast theme needs on top of everything above.
import "../design/contrast.css";
