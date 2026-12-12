// Approval dialog: approving needs an armed button and a press that started on it; banners never cover dialogs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { approvalArmMs, approvalClickAllowed } from "./approvalGuard";
import { readStyles } from "./test/styles";

describe("approval dialog guard", () => {
  it("ignores approving before it is armed, declining works at once", () => {
    expect(approvalArmMs).toBeGreaterThanOrEqual(900);
    expect(approvalClickAllowed("accept", false, "accept", true)).toBe(false);
    expect(approvalClickAllowed("acceptForSession", false, "acceptForSession", true)).toBe(false);
    expect(approvalClickAllowed("decline", false, null, true)).toBe(true);
    expect(approvalClickAllowed("cancel", false, null, true)).toBe(true);
  });
  it("only counts a press that began on the button after the dialog opened", () => {
    expect(approvalClickAllowed("accept", true, null, true)).toBe(false);
    expect(approvalClickAllowed("accept", true, "decline", true)).toBe(false);
    expect(approvalClickAllowed("accept", true, "accept", true)).toBe(true);
    // Keyboard (Tab to the button, then Enter): allowed once armed.
    expect(approvalClickAllowed("accept", true, null, false)).toBe(true);
  });
});

describe("layers", () => {
  const css = readStyles() + readFileSync(join(__dirname, "onboarding", "setup.css"), "utf8");
  const layer = (name: string) => Number(css.match(new RegExp(`--z-${name}:\\s*(\\d+)`))?.[1]);
  const rule = (selector: string) => css.slice(css.indexOf(selector)).split("}")[0];
  it("keeps banners and hint cards below dialogs and approvals above every other dialog", () => {
    expect(layer("banner")).toBeLessThan(layer("dialog"));
    expect(layer("hint")).toBeLessThan(layer("dialog"));
    expect(layer("dialog")).toBeLessThan(layer("approval"));
    expect(layer("approval")).toBeLessThan(layer("pending"));
    expect(layer("pending")).toBeLessThan(layer("toast"));
    expect(rule(".dialog-backdrop {")).toContain("var(--z-dialog)");
    expect(rule(".dialog-backdrop.approval-backdrop")).toContain("var(--z-approval)");
    expect(rule(".banner-layer {")).toContain("var(--z-banner)");
    expect(rule(".hint-card {")).toContain("var(--z-hint)");
  });
});
