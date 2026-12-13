// One rule for whether Codex is there, for every place that says so (Hilfe & Info, the setup, the presets). The
// KI-Center shows the host's status text as it is.

/** Host status of a Codex app server that EmberDeck stopped while idle (CodexAdapter.PauseIdleAsync); compared as the
 *  host sends it, shown through t(). */
export const codexPaused = "Bereit (pausiert)";

/** Codex counts as connected while its app server runs ("Verbunden") and while EmberDeck has paused the idle app server
 * to save resources: the next task, check or KI-Center connects again by itself. Only "Verbunden" used to count, so
 * Hilfe & Info said "Nicht verbunden" right after the start check had paused a working Codex, while the KI-Center
 * showed it as ready. */
export function codexConnected(status: string | undefined): boolean {
  return status === "Verbunden" || status === codexPaused;
}
