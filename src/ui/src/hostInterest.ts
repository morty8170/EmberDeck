// What the interface needs from the host beyond what is on screen: the automatic views decide on Discord's voice state,
// so it stays checked while the Discord view can be chosen by itself (useDemand("discord") in App).
import { modeRules } from "./modes";
import type { Profile } from "./types";

/** True while the automatic views may switch to Discord because of a voice channel (its rule is on). */
export function discordForAutoMode(settings: Profile["settings"]): boolean {
  if (!settings.autoMode) return false;
  const rules = modeRules(settings);
  return rules.discordVoice && !rules.disabled.includes("discord");
}
