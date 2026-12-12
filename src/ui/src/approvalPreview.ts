// Readable preview of the file changes an approval asks for: old/new text of Claude's Edit/MultiEdit, the start of a
// Write, the diff per file of a Codex file change. The raw JSON stays available in the dialog as well.
import type { PendingRequest } from "./types";

export type PreviewLine = { kind: "add" | "del" | "hunk" | "same"; text: string };
/** `noPreview`: the file is part of the change but has nothing readable to show (it is listed, never left out). */
export type PreviewFile = { path?: string; lines: PreviewLine[]; more: number; noPreview?: boolean };

const maxLines = 60;
const maxFiles = 20;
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
/** Lines of a unified diff. File headers ("diff", "index", "---", "+++" and the like) are only dropped before the first
 * "@@" of a file; inside a hunk only the first character decides, so a removed line "-- x" (shown as "--- x") or an added
 * "++ x" stays visible instead of being swallowed as a header. */
function unifiedDiff(diff: string): PreviewLine[] {
  const lines: PreviewLine[] = [];
  let header = true;
  for (const line of split(diff)) {
    // A hunk line always starts with " ", "+", "-" or "\": "diff " can only begin the next file.
    if (line.startsWith("diff ")) { header = true; continue; }
    if (line.startsWith("@@")) { header = false; lines.push({ kind: "hunk", text: line }); continue; }
    if (header) continue;
    const first = line[0];
    lines.push(first === "+" ? { kind: "add", text: line.slice(1) }
      : first === "-" ? { kind: "del", text: line.slice(1) }
        : first === " " ? { kind: "same", text: line.slice(1) }
          : { kind: "same", text: line });
  }
  return lines;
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
    // Every listed file appears: one without readable lines with "keine Vorschau", files beyond the first 20 as a count
    // (omittedFiles), so the preview never looks complete when it is not.
    return (p.affectedFiles as Record<string, unknown>[]).slice(0, maxFiles).map((change) => {
      const kind = (change?.kind ?? {}) as Record<string, unknown>;
      const lines = typeof change?.diff === "string" ? unifiedDiff(change.diff)
        : typeof kind.content === "string" ? split(kind.content).map((text) => ({ kind: kind.type === "delete" ? "del" as const : "add" as const, text }))
        : [];
      return { ...file(str(change?.path), lines), ...(lines.length ? {} : { noPreview: true }) };
    });
  }
  return [];
}

/** Files of a Codex file change beyond the ones the preview lists (shown as "… {n} weitere Dateien"). */
export function omittedFiles(request: PendingRequest): number {
  const p = request.payload as Record<string, unknown>;
  if (typeof p.tool_name === "string" || !request.method.includes("fileChange") || !Array.isArray(p.affectedFiles)) return 0;
  return Math.max(0, p.affectedFiles.length - maxFiles);
}
