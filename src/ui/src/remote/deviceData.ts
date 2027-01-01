// What a phone, a tablet or the preview gets from the host, taken as it is. The host projects the profile for the device
// (views left out without automatic views, widget configurations filtered, no keys for data areas that are off), so the
// page never runs the profile's checks, repairs or migrations on it: they would fill the gaps with default widgets. Only
// the shape the interface needs to draw anything is checked. The state of the agents arrives as status and counts.
import type { AgentState, Profile, Snapshot } from "../types";
import { learnHostTime } from "../hostClock";

/** The profile as received, or null when it cannot be one (not an object, no Start pages, no settings). The "profile"
 * event carries it with the id of its layout ({ profile, layout }, RemoteSession and the preview); init carries it bare. */
export function deviceProfile(value: unknown): Profile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const wrapped = (value as { profile?: unknown; layouts?: unknown }).layouts === undefined ? (value as { profile?: unknown }).profile : undefined;
  if (wrapped !== undefined) return deviceProfile(wrapped);
  const p = value as Partial<Profile>;
  const layouts = p.layouts as Partial<Profile["layouts"]> | undefined;
  if (!layouts || typeof layouts !== "object" || !Array.isArray(layouts.standard)) return null;
  if (!p.settings || typeof p.settings !== "object" || Array.isArray(p.settings)) return null;
  return value as Profile;
}

/** Status and counts of an agent on a device (RemoteProjection): no sessions, titles, prompts or folders. */
export interface AgentCounts { status: string; installed?: boolean; sessionCount?: number; activeCount?: number; waitingCount?: number }

const activeStates = new Set(["starting", "running", "waiting"]);
/** Counts of an agent: from the device's reduced state, or (in the preview) from the sessions the panel has. */
export function agentCounts(state: AgentState & Partial<AgentCounts>) {
  const sessions = state.sessions ?? [];
  return {
    sessions: state.sessionCount ?? sessions.length,
    active: state.activeCount ?? sessions.filter((s) => activeStates.has(s.status)).length,
    waiting: state.waitingCount ?? sessions.filter((s) => s.status === "waiting").length,
  };
}

/** The host's state for a device: the agents' counts get an empty session list, so the state checks keep them. Every one that
 * says what time it is on the PC sets the page's idea of that clock. */
export function deviceSnapshot(value: unknown): Partial<Snapshot> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  learnHostTime(out.time);
  for (const key of ["codex", "claude"]) {
    const agent = out[key];
    if (agent && typeof agent === "object" && !Array.isArray(agent) && !Array.isArray((agent as { sessions?: unknown }).sessions))
      out[key] = { ...(agent as object), sessions: [] };
  }
  return out as Partial<Snapshot>;
}
