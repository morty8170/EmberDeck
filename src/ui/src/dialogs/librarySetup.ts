// Integrations a widget of the library needs (0.34): which settings section sets them up ("Einrichten" opens it, the
// same way the widgets' own buttons do) and, where the interface knows it, whether they are connected right now. The
// live preview always shows the widget's real state; without the integration that is its own "not connected" state,
// never invented data. Pure functions, tested in widgetLibrary.test.tsx.
import { codexConnected } from "../agentStatus";
import { msg } from "../i18n";
import type { Profile, Snapshot, WidgetConfig, WidgetKind } from "../types";

/** Which integrations are there right now (from the live data and the settings). */
export interface Presence { ha: boolean; codex: boolean; claude: boolean; discord: boolean; weather: boolean }

/** The live data's part of Presence, as one short key (a selector that changes only when one of them changes). */
export const presenceKey = (snapshot: Pick<Snapshot, "haStatus" | "codex" | "claude" | "discord">) =>
  [snapshot.haStatus === "Verbunden", codexConnected(snapshot.codex?.status), !!snapshot.claude?.installed, !!snapshot.discord?.ready].map(Number).join("");
export function presenceFrom(key: string, settings: Pick<Profile["settings"], "weather">): Presence {
  const [ha, codex, claude, discord] = [...key].map((c) => c === "1");
  return { ha, codex, claude, discord, weather: !!settings.weather?.enabled };
}

export interface WidgetSetup {
  /** Settings section that sets it up (SettingsDialog section id). */
  tab: string;
  /** Whether it is connected for a widget with this configuration; missing: the interface cannot tell (an optional
   * extra or a key the host keeps), the library then only offers the way there. */
  connected?: (presence: Presence, config: WidgetConfig) => boolean;
  /** German sentence for the missing integration (msg()), shown through t(). */
  missing?: (config: WidgetConfig) => string;
}

const agentMissing = (agent: "codex" | "claude") => agent === "claude" ? msg("Claude Code ist auf diesem PC nicht eingerichtet.") : msg("Codex ist nicht verbunden.");

export const widgetSetups: Partial<Record<WidgetKind, WidgetSetup>> = {
  weather: { tab: "weather", connected: (p) => p.weather, missing: () => msg("Noch kein Wetterstandort eingerichtet.") },
  homecontrols: { tab: "ha", connected: (p) => p.ha, missing: () => msg("Home Assistant ist nicht verbunden.") },
  calendar: { tab: "ha", connected: (p) => p.ha, missing: () => msg("Home Assistant ist nicht verbunden.") },
  discord: { tab: "integrations", connected: (p) => p.discord, missing: () => msg("Discord ist nicht verbunden.") },
  agents: {
    tab: "agents",
    connected: (p, config) => config.agent === "claude" ? p.claude : p.codex,
    missing: (config) => agentMissing(config.agent === "claude" ? "claude" : "codex"),
  },
  limits: {
    tab: "agents",
    connected: (p, config) => config.limitsAgent ? p[config.limitsAgent] : p.codex || p.claude,
    missing: (config) => config.limitsAgent ? agentMissing(config.limitsAgent) : msg("Weder Codex noch Claude Code ist eingerichtet."),
  },
  // Kept by the host (a Steam key, a SteamGridDB key): the widget itself says whether it works; the way there is offered.
  friends: { tab: "integrations" },
  game: { tab: "integrations" },
};

/** The setup of `kind` with its state for this configuration: "missing" (known not to be connected), "unknown" (only
 * the way there) or null (nothing to set up, or connected). */
export function setupState(kind: WidgetKind, config: WidgetConfig, presence: Presence): { setup: WidgetSetup; state: "missing" | "unknown" } | null {
  const setup = widgetSetups[kind];
  if (!setup) return null;
  if (!setup.connected) return { setup, state: "unknown" };
  return setup.connected(presence, config) ? null : { setup, state: "missing" };
}
