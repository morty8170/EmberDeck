// File approvals show what changes in readable form instead of only in the raw JSON.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { changePreview, omittedFiles } from "./approvalPreview";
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
  it("keeps hunk lines that look like file headers visible", () => {
    // A removed line "-- x" reads "--- x", an added "++ y" reads "+++ y": both are content inside the hunk.
    const diff = "diff --git a/s.sql b/s.sql\nindex 1..2 100644\n--- a/s.sql\n+++ b/s.sql\n@@ -1,3 +1,3 @@\n keep\n--- x\n+++ y\n-diff old\n+index new";
    const [file] = changePreview(request("item/fileChange/requestApproval", { affectedFiles: [{ path: "s.sql", diff }] }));
    expect(file.lines).toEqual([
      { kind: "hunk", text: "@@ -1,3 +1,3 @@" }, { kind: "same", text: "keep" },
      { kind: "del", text: "-- x" }, { kind: "add", text: "++ y" }, { kind: "del", text: "diff old" }, { kind: "add", text: "index new" },
    ]);
    // A second file in the same diff starts with its own headers again.
    const two = changePreview(request("item/fileChange/requestApproval", { affectedFiles: [{ path: "a", diff: "@@ -1 +1 @@\n-a\n+b\ndiff --git a/c b/c\n--- a/c\n+++ b/c\n@@ -1 +1 @@\n-c\n+d" }] }));
    expect(two[0].lines.map((l) => l.text)).toEqual(["@@ -1 +1 @@", "a", "b", "@@ -1 +1 @@", "c", "d"]);
  });
  it("never looks complete when it is not: files without preview are listed, files beyond 20 are counted", () => {
    const affectedFiles = [{ path: "bin/blob.dat", kind: { type: "update" } }, ...Array.from({ length: 24 }, (_, i) => ({ path: `f${i}.txt`, diff: "@@ -1 +1 @@\n-a\n+b" }))];
    const fileChange = request("item/fileChange/requestApproval", { affectedFiles });
    const files = changePreview(fileChange);
    expect(files).toHaveLength(20);
    expect(files[0]).toMatchObject({ path: "bin/blob.dat", noPreview: true, lines: [] });
    expect(omittedFiles(fileChange)).toBe(5);
    expect(omittedFiles(request("item/fileChange/requestApproval", { affectedFiles: affectedFiles.slice(0, 3) }))).toBe(0);
    const dialogs = readFileSync(join(__dirname, "AgentDialogs.tsx"), "utf8");
    expect(dialogs).toContain("omittedFiles(request)");
    expect(dialogs).toContain("f.noPreview");
    expect(dialogs).toContain('t("… {n} weitere Dateien, nur in den Details"');
  });
  it("shows nothing for requests without file changes, and the dialog keeps the raw details", () => {
    expect(changePreview(request("PermissionRequest", { tool_name: "Bash", tool_input: { command: "ls" } }))).toEqual([]);
    const dialogs = readFileSync(join(__dirname, "AgentDialogs.tsx"), "utf8");
    expect(dialogs).toContain("changePreview(request)");
    expect(dialogs).toContain("JSON.stringify(request.payload, null, 2)");
    // Codex context use no longer comes from the thread total.
    const details = readFileSync(join(__dirname, "agents", "Details.tsx"), "utf8");
    expect(details).toContain("used = codexContextTokens(session.tokenUsage)");
    expect(details).toMatch(/add\(t\("Kontext"\), used /);
  });
});
