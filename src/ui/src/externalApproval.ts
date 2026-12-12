// Approvals on the panel: what the dialog needs to show a request honestly. Invisible and direction-changing characters
// become visible markers (a command can hide or reorder text with them), and approvals of Claude sessions started
// outside EmberDeck ("Freigaben externer Claude-Sitzungen", opt-in) need a second tap for tools that change something.
import type { PendingRequest } from "./types";

// Control characters (except tab and line feed), soft hyphen, zero-width and joiner characters, bidirectional
// embeddings/overrides/isolates, invisible separators and fillers, the byte order mark, interlinear annotations and
// Unicode tag characters.
const hidden = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F­؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ￹-￻]|[\u{E0000}-\u{E007F}]/gu;

/** The text with every invisible or direction-changing character shown as ⟦U+XXXX⟧, and whether there was one. */
export function revealHidden(text: string): { text: string; hidden: boolean } {
  let found = false;
  const shown = text.replace(hidden, (c) => {
    found = true;
    return `⟦U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟧`;
  });
  return { text: shown, hidden: found };
}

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
