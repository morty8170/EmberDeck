// What the interface needs from the host beyond what is on screen (pure decisions; the hooks are in haInterest.ts).
// - Discord: the automatic views decide on Discord's voice state, so it stays checked while the Discord view can be
//   chosen by itself (useDemand("discord") in App).
// - Home Assistant: the host sends only the entities widgets show (home switches, built widgets with a Home Assistant
//   value) plus every calendar, instead of every controllable entity of the installation with each change ("ha.watch").
import type { DataSource } from "./custom";
import { modeRules } from "./modes";
import type { Profile } from "./types";

/** True while the automatic views may switch to Discord because of a voice channel (its rule is on). */
export function discordForAutoMode(settings: Profile["settings"]): boolean {
  if (!settings.autoMode) return false;
  const rules = modeRules(settings);
  return rules.discordVoice && !rules.disabled.includes("discord");
}

/** The Home Assistant entities whose state a widget shows, on every view and page: the chosen home switches and the
 * Home Assistant values of built widgets (also inside a formula), sorted. */
export function haEntitiesInUse(profile: Profile): string[] {
  const ids = new Set<string>();
  const visit = (source: DataSource | undefined): void => {
    if (!source) return;
    if (source.kind === "ha" && source.entity) ids.add(source.entity);
    if (source.kind === "formula") Object.values(source.vars ?? {}).forEach(visit);
  };
  for (const pages of Object.values(profile.layouts))
    for (const page of pages)
      for (const widget of page.widgets) {
        for (const id of widget.config.haEntities ?? []) ids.add(id);
        for (const block of widget.config.custom?.blocks ?? []) visit(block.source);
      }
  return [...ids].sort();
}
