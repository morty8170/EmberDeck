// The app's global stylesheets in cascade order. Later files override earlier rules of the same specificity, so the
// order is part of the design: the parts of the former single stylesheet (base … additions) keep the order in which
// their rules grew, followed by theme decoration, splash, media page, feature widgets, "Problem melden", the device
// center's live preview and the "Handy & Tablet" settings. Every literal colour in these
// files follows the active theme through the build step (themableColors.ts; themefx.css opts out). Tests read the
// files in this order (src/test/styles.ts).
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
import "./report.css";
import "./preview.css";
import "./remote-settings.css";
