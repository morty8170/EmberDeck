// Approvals on the panel: what the dialog needs to show a request honestly. Invisible and direction-changing characters
// become visible markers (hiddenText.ts: a command can hide or reorder text with them), and approvals of Claude sessions started
// outside EmberDeck ("Freigaben hier beantworten", opt-in) need a second tap for tools that change something.
import type { PendingRequest } from "./types";

export { revealHidden } from "./hiddenText";

/** A PermissionRequest of a Claude session started outside EmberDeck (terminal, IDE), taken over by the opt-in hook. */
export function isExternalRequest(request: PendingRequest): boolean {
  return request.payload?.external === true && request.connectionId.startsWith("external:");
}

// Same list as ClaudeAdapter.ReadOnlyTools: tools that never change files or run commands.
const readOnlyTools = new Set(["Read", "Glob", "Grep", "LS", "NotebookRead", "TodoWrite", "TodoRead", "Task", "Agent", "ToolSearch",
  "TaskCreate", "TaskUpdate", "TaskList", "TaskGet", "TaskOutput"]);

/** External requests for tools that can change something (or are unknown) need a second, confirming tap on "Erlauben". */
export function needsSecondTap(request: PendingRequest): boolean {
  if (!isExternalRequest(request)) return false;
  const tool = request.payload.tool_name;
  return typeof tool !== "string" || !readOnlyTools.has(tool);
}

/** How long the second tap stays ready before "Erlauben" falls back to its first step. */
export const secondTapMs = 6000;
