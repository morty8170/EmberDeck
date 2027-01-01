// A panel or a phone that is turned while a question is open: its buttons stand somewhere else then, and a finger on its way to one
// may come down on another. What was armed is armed anew, so nothing is ever allowed or deleted by the turn itself or the tap right
// after it (happy-dom, no host).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { RequestDialog } from "./AgentDialogs";
import { approvalArmMs } from "./approvalGuard";
import { useArmed } from "./armed";
import { cleanup, getByRole, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import { confirmArmMs } from "./twoStep";
import type { PendingRequest } from "./types";

const size = { width: window.innerWidth, height: window.innerHeight };
const turn = (width: number, height: number) => act(async () => { Object.assign(window, { innerWidth: width, innerHeight: height }); window.dispatchEvent(new Event("resize")); });
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const down = (button: Element) => act(async () => { button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
/** A finger's click: `detail` says that it came from a pointer. */
const up = (button: Element) => act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
const tap = async (button: Element) => { await down(button); await up(button); };
const answered = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "request.answer").map(([, args]) => (args as { choice: string }).choice);
const request = (more: Partial<PendingRequest> = {}) => ({ key: "a", agent: "Claude Code", connectionId: "c", sessionId: "s", project: "Demo", method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command: "npm test" } }, choices: ["accept", "decline"], stale: false, createdAt: "2026-12-31T12:00:00Z", ...more }) as unknown as PendingRequest;

beforeEach(() => { vi.useFakeTimers(); fakeDeck.reset(); Object.assign(window, { innerWidth: 1280, innerHeight: 800 }); });
afterEach(() => { cleanup(); vi.useRealTimers(); Object.assign(window, { innerWidth: size.width, innerHeight: size.height }); });

describe("an approval while the panel is turned", () => {
  const allow = () => getByRole("button", "Erlauben");
  it("is armed anew: the tap right after the turn allows nothing, one a moment later does", async () => {
    await render(<RequestDialog request={request()} onClose={() => undefined} />);
    await later(approvalArmMs);
    await turn(800, 1280);
    await tap(allow());
    expect(answered()).toEqual([]);
    expect(allow().getAttribute("aria-disabled")).toBe("true");
    await later(approvalArmMs);
    await tap(allow());
    expect(answered()).toEqual(["accept"]);
  });
  it("does not take a finger that was down before the turn", async () => {
    await render(<RequestDialog request={request()} onClose={() => undefined} />);
    await later(approvalArmMs);
    await down(allow());
    await turn(800, 1280);
    await later(approvalArmMs);
    await up(allow());
    expect(answered()).toEqual([]);
  });
  it("takes back the first of two taps", async () => {
    await render(<RequestDialog request={request({ connectionId: "external:1", payload: { tool_name: "Bash", tool_input: { command: "npm test" }, external: true } })} onClose={() => undefined} />);
    await later(approvalArmMs);
    await tap(allow());
    expect(getByRole("button", "Wirklich erlauben?")).toBeTruthy();
    await turn(800, 1280);
    await later(approvalArmMs);
    // Again the first tap.
    await tap(allow());
    expect(answered()).toEqual([]);
    await tap(getByRole("button", "Wirklich erlauben?"));
    expect(answered()).toEqual(["accept"]);
  });
  it("can be declined at once, as ever, and keeps being armed when nothing was turned", async () => {
    await render(<RequestDialog request={request()} onClose={() => undefined} />);
    await later(approvalArmMs);
    // A resize that changes nothing (a phone's address bar comes and goes by a few pixels).
    await turn(1280, 790);
    expect(allow().getAttribute("aria-disabled")).not.toBe("true");
    await turn(800, 1280);
    await tap(getByRole("button", "Ablehnen"));
    expect(answered()).toEqual(["decline"]);
  });
});

describe("any other question that is armed", () => {
  it("is armed anew, too", async () => {
    const run = vi.fn();
    const Ask = () => { const armed = useArmed(); return <button {...armed(run)}>Löschen</button>; };
    await render(<Ask />);
    await later(confirmArmMs);
    await turn(800, 1280);
    await tap(getByRole("button", "Löschen"));
    expect(run).not.toHaveBeenCalled();
    await later(confirmArmMs);
    await tap(getByRole("button", "Löschen"));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
