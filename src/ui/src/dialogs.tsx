// The dialogs live in dialogs/ by topic: the frame and its touch controls, the widget library, the widget settings,
// the settings window and its sections. This file keeps the old import path for the shared parts. The settings window
// is not exported here: it loads when it opens (shell/PanelDialogs.tsx, bundleBudget.ts notOnPhoneParts), so a static
// path to it would put it back into the start; import it from "./dialogs/SettingsDialog" where it is really needed.
// The widget library loads the same way (0.34): `WidgetLibrary` here is its lazy loader (dialogs/lazyLibrary.tsx).
export { ConfirmActions, Dialog, useCompactScreen } from "./dialogs/Dialog";
export { ChoiceChips, ChoiceList, Stepper, Toggle } from "./dialogs/controls";
export { LazyWidgetLibrary as WidgetLibrary } from "./dialogs/lazyLibrary";
export { WidgetSettings } from "./dialogs/WidgetSettings";
export { backgroundPreviewEvent, type BackgroundPreview } from "./dialogs/BackgroundSlider";
export { DiscordApplicationFields, PlaceSearch, useWeatherSwitch, WeatherLocation } from "./dialogs/ConnectionSettings";
