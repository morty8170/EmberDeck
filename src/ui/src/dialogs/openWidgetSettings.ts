/** Window event: open the settings of one card on the Start pages and mark an option (the settings search, for options
 * each card keeps for itself). Detail: { id, focus }. In a file of its own: who only opens them does not load them. */
export const openWidgetSettingsEvent = "emberdeck:open-widget-settings";
export function openWidgetSettings(id: string, focus: string) {
  window.dispatchEvent(new CustomEvent<{ id: string; focus: string }>(openWidgetSettingsEvent, { detail: { id, focus } }));
}
