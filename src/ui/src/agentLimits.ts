// How current the account limits of an agent are, with one rule for the KI-Center and the limit widgets.
import { locale } from "./i18n";
import type { AgentSession, TokenBreakdown } from "./types";

/** Age after which limits count as old, per provider. Codex: renewed with every agent check (once a minute while
 * shown) and pushed by Codex itself. Claude: the probe runs every 15 minutes at most (automatic only when switched on),
 * plus every EmberDeck task and the status line; the threshold is that interval plus a buffer. */
export function limitsStaleAfterMs(provider: "codex" | "claude"): number {
  return provider === "codex" ? 5 * 60_000 : 20 * 60_000;
}

/** Whether limits are missing or older than their provider's threshold, and the time to show ("Stand 14:05"). */
export function limitsFreshness(provider: "codex" | "claude", limitsAt: string | undefined, now = Date.now()): { stale: boolean; at?: string } {
  const time = limitsAt ? Date.parse(limitsAt) : NaN;
  if (!Number.isFinite(time)) return { stale: true };
  const at = new Date(time).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return { stale: now - time > limitsStaleAfterMs(provider), at };
}

/** Context use of a Codex thread: the latest model call without its reasoning output (what stays in the window), never
 * the thread total, which adds up every call and grows past the window. Null when Codex did not report it. */
export function codexContextTokens(usage: AgentSession["tokenUsage"]): number | null {
  const last: TokenBreakdown | undefined = usage?.last;
  if (!last || !Number.isFinite(last.totalTokens)) return null;
  return Math.max(0, last.totalTokens - (Number.isFinite(last.reasoningOutputTokens) ? last.reasoningOutputTokens! : 0));
}
