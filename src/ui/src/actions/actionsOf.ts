// Every action a profile holds besides its shortcuts: buttons and long presses of built widgets, their templates, and the long
// press of any card, on every page and in every layout. One walk for marking, comparing and lifting (asking.ts).
import type { Action, CustomWidget } from "../custom";
import { allPages } from "../deviceLayouts";
import type { Profile } from "../types";
import type { StepFields } from "./stepCheck";

/** The id a button of a built widget runs by. One id runs once at a time, so it is the button's own: the second lamp never waits for
 * the first. The host builds the same for a device (RemoteCommands.Launch.cs, BlockEntry). */
export const buttonRun = (widget: string, block: string, long: boolean) => `builder-custom:${widget}/${block}/${long ? "long" : "tap"}`;
/** The same for the long press of a card. */
export const cardRun = (widget: string) => `builder-${widget}/long`;

/** An action with the id it runs by; a template runs nothing and has none. */
export interface Button { id?: string; action: Action & Pick<StepFields, "confirm" | "imported"> }

export function buttonsOf(profile: Profile): Button[] {
  const found: Button[] = [];
  const add = (action: Action | undefined, id?: string) => { if (action) found.push({ id, action }); };
  const blocks = (custom: CustomWidget, widget?: string) => {
    for (const { id, action, longAction } of custom.blocks) {
      add(action, widget === undefined ? undefined : buttonRun(widget, id, false));
      add(longAction, widget === undefined ? undefined : buttonRun(widget, id, true));
    }
  };
  for (const template of profile.settings.widgetTemplates ?? []) blocks(template.custom);
  for (const page of allPages(profile)) for (const { id, config } of page.widgets) {
    add(config.longPress, cardRun(id));
    if (config.custom) blocks(config.custom, id);
  }
  return found;
}
export const actionsOf = (profile: Profile): Action[] => buttonsOf(profile).map(({ action }) => action);
