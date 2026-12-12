// File approvals show what changes in readable form instead of only in the raw JSON.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { changePreview } from "./approvalPreview";
import type { PendingRequest } from "./types";

const request = (method: string, payload: Record<string, unknown>): PendingRequest =>
  ({ key: "k", agent: "Claude Code", connectionId: "c", sessionId: "s", project: "", method, payload, choices: ["accept", "decline"], createdAt: "" }) as unknown as PendingRequest;

describe("approval change preview", () => {
  it("shows old and new text of a Claude edit", () => {
    const [file] = changePreview(request("PermissionRequest", { tool_name: "Edit", tool_input: { file_path: "C:\\p\\a.ts", old_string: "const a = 1;", new_string: "const a = 2;\nconst b = 3;" } }));
    expect(file.path).toBe("C:\\p\\a.ts");
    expect(file.lines).toEqual([{ kind: "del", text: "const a = 1;" }, { kind: "add", text: "const a = 2;" }, { kind: "add", text: "const b = 3;" }]);
  });
  it("shows the first lines of a Write and counts the rest", () => {
    const content = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
    const [file] = changePreview(request("PermissionRequest", { tool_name: "Write", tool_input: { file_path: "b.txt", content } }));
    expect(file.lines).toHaveLength(60);
    expect(file.more).toBe(40);
    expect(file.lines[0]).toEqual({ kind: "add", text: "line 0" });
  });
  it("shows Codex diffs per file", () => {
    const files = changePreview(request("item/fileChange/requestApproval", { affectedFiles: [{ path: "src/x.rs", diff: "--- a/src/x.rs\n+++ b/src/x.rs\n@@ -1,2 +1,2 @@\n keep\n-old\n+new" }] }));
    expect(files[0].path).toBe("src/x.rs");
    expect(files[0].lines.map((l) => l.kind)).toEqual(["hunk", "same", "del", "add"]);
    expect(files[0].lines[3].text).toBe("new");
  });
  it("shows nothing for requests without file changes, and the dialog keeps the raw details", () => {
    expect(changePreview(request("PermissionRequest", { tool_name: "Bash", tool_input: { command: "ls" } }))).toEqual([]);
    const dialogs = readFileSync(join(__dirname, "AgentDialogs.tsx"), "utf8");
    expect(dialogs).toContain("changePreview(request)");
    expect(dialogs).toContain("JSON.stringify(request.payload, null, 2)");
    // Codex context use no longer comes from the thread total.
    expect(dialogs).toContain("codexContextTokens(session.tokenUsage)");
    expect(dialogs).not.toMatch(/total\?\.totalTokens\?\.toLocaleString/);
  });
});
