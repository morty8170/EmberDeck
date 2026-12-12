import type { Mode, Profile, Snapshot } from "./types";
import { triggerApplies, type ModeTriggers } from "./modeTriggers";
export interface ModeState {
  current: Mode;
  candidate: Mode;
  since: number;
}

/** Modes that can be entered automatically, in their default priority. */
export const autoModes = ["gaming", "development", "discord", "media", "standby"] as const;
export type AutoMode = (typeof autoModes)[number];
export interface ModeRules {
  /** Priority, highest first. Modes missing here are appended in default order. */
  order: AutoMode[];
  /** Modes switched off for automatic selection. */
  disabled: AutoMode[];
  developmentAgents: boolean;
  developmentEditors: boolean;
  /** Extra foreground programs (process names) that count as development. */
  developmentApps: string[];
  discordVoice: boolean;
  discordForeground: boolean;
  /** Library games (ids like steam:730) that do not switch to the Gaming view. */
  gamingExcluded: string[];
  /** View shown when no rule applies. */
  fallback: Mode;
  /** Standby also turns on OLED protection (only while nothing plays or runs full screen, see oled.ts). */
  standbyOled: boolean;
  /** Own triggers of each view: foreground programs and a time window (modeTriggers.ts). */
  triggers: ModeTriggers;
}
export const defaultModeRules: ModeRules = {
  order: [...autoModes],
  disabled: [],
  developmentAgents: true,
  developmentEditors: true,
  developmentApps: [],
  discordVoice: true,
  discordForeground: true,
  gamingExcluded: [],
  fallback: "standard",
  standbyOled: false,
  triggers: {},
};
export function modeRules(settings: Profile["settings"]): ModeRules {
  const rules = { ...defaultModeRules, ...settings.modeRules };
  const order = [...rules.order.filter((m) => autoModes.includes(m)), ...autoModes.filter((m) => !rules.order.includes(m))];
  return { ...rules, order: [...new Set(order)] };
}

export function nextMode(
  state: ModeState,
  snapshot: Snapshot,
  settings: Profile["settings"],
  now: number,
): ModeState {
  if (!settings.autoMode) return state;
  const candidate = detectMode(snapshot, settings, new Date(now));
  if (candidate !== state.candidate) return { ...state, candidate, since: now };
  return candidate !== state.current &&
    now - state.since >= settings.modeDelay * 1000
    ? { current: candidate, candidate, since: now }
    : state;
}
const normalize = (name: string) => name.trim().toLowerCase().replace(/\.exe$/, "");
/** Standby by its idle time alone (not by an own trigger): only this may start Standby's OLED protection. */
export const idleStandby = (snapshot: Snapshot, settings: Profile["settings"]) => (snapshot.activity?.idleSeconds ?? 0) >= settings.standbyAfter;
/** Which automatic modes currently apply (independent of priority and on/off): the fixed rules, and each view's own
 * programs and time window. */
export function activeModes(snapshot: Snapshot, settings: Profile["settings"], now: Date = new Date()): Record<AutoMode, boolean> {
  const active = fixedModes(snapshot, settings);
  const triggers = modeRules(settings).triggers ?? {};
  for (const mode of autoModes) if (!active[mode] && triggerApplies(triggers[mode], snapshot.activity?.foreground ?? "", now)) active[mode] = true;
  return active;
}
function fixedModes(snapshot: Snapshot, settings: Profile["settings"]): Record<AutoMode, boolean> {
  const rules = modeRules(settings);
  const foreground = normalize(snapshot.activity?.foreground ?? "");
  const games = settings.gameProcesses.map(normalize);
  const devApps = rules.developmentApps.map(normalize).filter(Boolean);
  const editor = /^(code|devenv|rider64|idea64|webstorm64|pycharm64|claude|codex)$/i.test(foreground);
  const agents = [...snapshot.codex.sessions, ...snapshot.claude.sessions].some(session => {
    const current = session.owned || (!!session.updatedAt && Date.now() - Date.parse(session.updatedAt) < 180_000);
    return current && ["running", "waiting", "starting"].includes(session.status);
  });
  return {
    gaming: (!!snapshot.game && !rules.gamingExcluded.includes(snapshot.game.id)) || games.some(game => snapshot.activity?.processes.some(x => normalize(x) === game)),
    development: (rules.developmentEditors && editor) || (rules.developmentAgents && agents) || devApps.includes(foreground),
    discord: (rules.discordVoice && !!snapshot.discord?.voice?.id) || (rules.discordForeground && /^discord(ptb|canary)?$/i.test(foreground)),
    media: !!snapshot.media?.playing,
    standby: idleStandby(snapshot, settings),
  };
}
export function detectMode(snapshot: Snapshot, settings: Profile["settings"], now: Date = new Date()): Mode {
  const rules = modeRules(settings);
  const active = activeModes(snapshot, settings, now);
  return rules.order.find((mode) => !rules.disabled.includes(mode) && active[mode]) ?? rules.fallback;
}
