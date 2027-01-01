// One rule for how far Codex and Claude Code are set up, for every place that says so: the settings, the KI-Center, the
// first setup, Hilfe & Info, the presets, the limits and the cards on phones and tablets. Loads with the start, so only
// the words stand here; the sentences and buttons for each state are in agents/connection.ts.
import { msg, t } from "./i18n";
import type { AgentSetup, AgentState } from "./types";

export type AgentName = "codex" | "claude";
/** ok: works · busy: something is running · ask: waits for the person · todo: one step is missing · bad: failed · off. */
export type AgentTone = "ok" | "busy" | "ask" | "todo" | "bad" | "off";

/** Host status of a Codex app server that EmberDeck stopped while idle (CodexAdapter.PauseIdleAsync); compared as the
 *  host sends it, shown through t(). */
export const codexPaused = "Bereit (pausiert)";

/** The status text of a working Codex: its app server runs ("Verbunden"), or EmberDeck has paused the idle one to save
 * resources (the next task connects again by itself). */
export function codexConnected(status: string | undefined): boolean {
  return status === "Verbunden" || status === codexPaused;
}

/** The state in a word or two. The same words as the host's status texts, so a phone or tablet, which gets nothing but
 * that text, is understood as well (agentSetup). */
export const setupWords: Record<AgentSetup, string> = {
  off: msg("Ausgeschaltet"),
  checking: msg("Wird geprüft"),
  missing: msg("Nicht installiert"),
  installing: msg("Wird installiert"),
  signedOut: msg("Nicht angemeldet"),
  otherAccount: msg("Ohne ChatGPT-Anmeldung"),
  signingIn: msg("Anmeldung läuft"),
  failed: msg("Startet nicht"),
  ready: msg("Bereit"),
};
const tones: Record<AgentSetup, AgentTone> = {
  off: "off", checking: "busy", missing: "todo", installing: "busy", signedOut: "todo", otherAccount: "todo", signingIn: "busy", failed: "bad", ready: "ok",
};
/** What the host says of a Claude Code that works (ClaudeAdapter). */
const claudeReady = ["Lokale Hooks eingerichtet", "CLI angemeldet"];

/** How far the agent is set up: what the host says (`connection`, on the PC only), else read from the older fields. Null:
 * they do not say ("Nicht verbunden", for whatever reason). */
export function agentSetup(state: AgentState | undefined): AgentSetup | null {
  if (!state) return null;
  if (state.connection) return state.connection.setup;
  if (state.limitsBlocked === "agentsOff") return "off";
  if (state.installed === false) return "missing";
  if (state.auth?.loggedIn === false) return "signedOut";
  // Only the PC sends `connectionId` and the account; a device has the status alone, which says it all since 0.37.
  if (codexConnected(state.status)) return state.connectionId !== undefined && state.account?.type !== "chatgpt" ? "otherAccount" : "ready";
  if (state.auth?.loggedIn || claudeReady.includes(state.status)) return "ready";
  // Codex ran before and does not any more.
  if (state.connectionId && state.status === "Nicht verbunden") return "failed";
  return (Object.keys(setupWords) as AgentSetup[]).find((setup) => setupWords[setup] === state.status) ?? null;
}

/** Ready to take a task? The only place that decides it. */
export const agentReady = (state: AgentState | undefined): boolean => agentSetup(state) === "ready";

/** The state's word and tone, wherever an agent is named. The host's own text stands where it says more: a working agent on
 * a phone or tablet ("Verbunden"), one that ran and was lost ("Nicht verbunden", not "Startet nicht"), an unknown state. */
export function agentMark(state: AgentState): { tone: AgentTone; word: string } {
  const setup = agentSetup(state), own = !setup || (setup === "ready" && !state.connection) || agentLost(state);
  return { tone: setup ? tones[setup] : "off", word: t(own ? state.status : setupWords[setup]) };
}
/** Codex ran and does not any more, by itself. */
export const agentLost = (state: AgentState): boolean => agentSetup(state) === "failed" && state.status === "Nicht verbunden";
