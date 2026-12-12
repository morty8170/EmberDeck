// Readable preview of the file changes an approval asks for: old/new text of Claude's Edit/MultiEdit, the start of a
// Write, the diff per file of a Codex file change. The raw JSON stays available in the dialog as well.
import type { PendingRequest } from "./types";

export type PreviewLine = { kind: "add" | "del" | "hunk" | "same"; text: string };
export type PreviewFile = { path?: string; lines: PreviewLine[]; more: number };

const maxLines = 60;
const maxChars = 240;
const clip = (text: string) => (text.length > maxChars ? text.slice(0, maxChars) + " …" : text);
const split = (text: unknown) => (typeof text === "string" && text.length ? text.replace(/\r\n/g, "\n").split("\n") : []);
const str = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);

function file(path: string | undefined, lines: PreviewLine[]): PreviewFile {
  return { path, lines: lines.slice(0, maxLines).map((l) => ({ ...l, text: clip(l.text) })), more: Math.max(0, lines.length - maxLines) };
}
function oldNew(oldText: unknown, newText: unknown): PreviewLine[] {
  return [...split(oldText).map((text) => ({ kind: "del" as const, text })), ...split(newText).map((text) => ({ kind: "add" as const, text }))];
}
function unifiedDiff(diff: string): PreviewLine[] {
  return split(diff)
    .filter((line) => !line.startsWith("+++") && !line.startsWith("---") && !line.startsWith("diff ") && !line.startsWith("index "))
    .map((line) => ({
      kind: line.startsWith("@@") ? "hunk" as const : line.startsWith("+") ? "add" as const : line.startsWith("-") ? "del" as const : "same" as const,
      text: line.startsWith("@@") ? line : line.slice(1),
    }));
}

/** The files and lines to show, or an empty list when the request changes no files (or shows nothing readable). */
export function changePreview(request: PendingRequest): PreviewFile[] {
  const p = request.payload as Record<string, unknown>;
  if (typeof p.tool_name === "string") {
    const input = (p.tool_input ?? {}) as Record<string, unknown>;
    const path = str(input.file_path);
    switch (p.tool_name) {
      case "Edit": return [file(path, oldNew(input.old_string, input.new_string))].filter((f) => f.lines.length);
      case "MultiEdit": {
        const edits = Array.isArray(input.edits) ? (input.edits as Record<string, unknown>[]) : [];
        const lines = edits.flatMap((edit, i) => [...(i ? [{ kind: "hunk" as const, text: "…" }] : []), ...oldNew(edit?.old_string, edit?.new_string)]);
        return lines.length ? [file(path, lines)] : [];
      }
      case "Write": {
        const lines = split(input.content).map((text) => ({ kind: "add" as const, text }));
        return lines.length ? [file(path, lines)] : [];
      }
      default: return [];
    }
  }
  if (request.method.includes("fileChange") && Array.isArray(p.affectedFiles)) {
    return (p.affectedFiles as Record<string, unknown>[]).slice(0, 20).map((change) => {
      const kind = (change?.kind ?? {}) as Record<string, unknown>;
      const lines = typeof change?.diff === "string" ? unifiedDiff(change.diff)
        : typeof kind.content === "string" ? split(kind.content).map((text) => ({ kind: kind.type === "delete" ? "del" as const : "add" as const, text }))
        : [];
      return file(str(change?.path), lines);
    }).filter((f) => f.path || f.lines.length);
  }
  return [];
}
