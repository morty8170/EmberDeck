// The dialogs live in dialogs/ by topic: the frame and its touch controls, the widget library, the widget settings,
// the settings window and its sections. This file keeps the old import path: every name exported here before still
// is, so callers need no change.
export { ConfirmActions, Dialog, useCompactScreen } from "./dialogs/Dialog";
export { ChoiceChips, ChoiceList, Stepper, Toggle } from "./dialogs/controls";
export { WidgetLibrary } from "./dialogs/WidgetLibrary";
export { WidgetSettings } from "./dialogs/WidgetSettings";
export { SettingsDialog } from "./dialogs/SettingsDialog";
export { backgroundPreviewEvent, type BackgroundPreview } from "./dialogs/BackgroundSlider";
export { DiscordApplicationFields, PlaceSearch, useWeatherSwitch, WeatherLocation } from "./dialogs/ConnectionSettings";
