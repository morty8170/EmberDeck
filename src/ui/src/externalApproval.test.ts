// Approvals of external Claude sessions (opt-in): hidden characters become visible, risky tools need a second tap, and
// the dialog and the AI Center show and switch the option.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isExternalRequest, needsSecondTap, revealHidden } from "./externalApproval";
import { mainWindowSource } from "./test/hostSource";
import type { PendingRequest } from "./types";

const request = (connectionId: string, payload: Record<string, unknown>): PendingRequest =>
  ({ key: "k", agent: "Claude Code", connectionId, sessionId: "s", project: "C:\\p", method: "PermissionRequest", payload, choices: ["accept", "decline"], createdAt: "" }) as unknown as PendingRequest;

describe("hidden characters in approvals", () => {
  it("marks bidirectional overrides, zero-width characters, control characters and tags", () => {
    // "rm -rf /tmp/x" shown as something harmless by a right-to-left override would hide what runs.
    const shown = revealHidden("echo safe\u202E# fr- mr\u200B\u0007\u{E0041}");
    expect(shown.hidden).toBe(true);
    expect(shown.text).toBe("echo safe⟦U+202E⟧# fr- mr⟦U+200B⟧⟦U+0007⟧⟦U+E0041⟧");
    expect(shown.text).not.toMatch(/[\u202E\u200B\u0007]/);
  });
  it("leaves ordinary text, line breaks, tabs and umlauts alone", () => {
    expect(revealHidden("git commit -m \"Größe\"\n\tfertig")).toEqual({ text: "git commit -m \"Größe\"\n\tfertig", hidden: false });
  });
});

describe("approvals of external Claude sessions", () => {
  it("are recognised only with the host's marker and connection, and changing tools need a second tap", () => {
    const bash = request("external:s", { external: true, tool_name: "Bash", tool_input: { command: "git push" } });
    expect(isExternalRequest(bash)).toBe(true);
    expect(needsSecondTap(bash)).toBe(true);
    expect(needsSecondTap(request("external:s", { external: true, tool_name: "Read" }))).toBe(false);
    expect(needsSecondTap(request("external:s", { external: true }))).toBe(true);
    // A request of EmberDeck's own session (or a payload that only claims to be external) is not one.
    expect(isExternalRequest(request("s", { external: true, tool_name: "Bash" }))).toBe(false);
    expect(needsSecondTap(request("s", { tool_name: "Bash" }))).toBe(false);
  });
  it("are wired into the approval dialog and the settings, where the KI-Center leads", () => {
    const dialogs = readFileSync(join(__dirname, "AgentDialogs.tsx"), "utf8");
    const setting = readFileSync(join(__dirname, "agents", "ClaudeOptions.tsx"), "utf8");
    expect(dialogs).toContain("revealHidden(summary.detail)");
    expect(dialogs).toContain("needsSecondTap(request) && !confirming");
    expect(dialogs).toContain("<ExternalApprovalNote request={request} />");
    // One switch, in Einstellungen → KI-Agenten; Claude's page in the KI-Center opens them there.
    expect(readFileSync(join(__dirname, "AgentSettings.tsx"), "utf8")).toContain("<ExternalApprovalsSetting />");
    expect(readFileSync(join(__dirname, "agents", "AgentPage.tsx"), "utf8")).toContain('openSettingsTab("agents")');
    expect(setting).toContain('run("claude.approvals", { enabled: on })');
    // Switching on asks first; switching off works at once.
    expect(setting).toMatch(/if \(on\) setAsking\(true\); else void apply\(false\)/);
    const host = mainWindowSource();
    expect(host).toContain('{ "claude.approvals", async args => await _claude.ConfigureApprovalsAsync(Arg.Bool(args, "enabled")) }');
  });
});
