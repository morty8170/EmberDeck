// Every action a profile holds besides its shortcuts: buttons and long presses of built widgets, their templates, and the long
// press of any card, on every page and in every layout. One walk for marking, comparing and lifting (asking.ts).
import type { Action } from "../custom";
import { allPages } from "../deviceLayouts";
import type { Profile } from "../types";

export function actionsOf(profile: Profile): Action[] {
  const customs = (profile.settings.widgetTemplates ?? []).map((template) => template.custom), found: (Action | undefined)[] = [];
  for (const page of allPages(profile)) for (const { config } of page.widgets) {
    found.push(config.longPress);
    if (config.custom) customs.push(config.custom);
  }
  for (const custom of customs) for (const block of custom.blocks) found.push(block.action, block.longAction);
  return found.filter((action) => !!action);
}
