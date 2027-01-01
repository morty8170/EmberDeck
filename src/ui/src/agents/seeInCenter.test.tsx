// "Im KI-Center ansehen" in the approval dialog and its question form (happy-dom, no host): only for a conversation the KI-Center can
// show, never an answer, never beside the deciding buttons nor the first focus; opened again, the dialog arms from the beginning.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { RequestDialog } from "../AgentDialogs";
import { approvalArmMs } from "../approvalGuard";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { AgentSession, PendingRequest } from "../types";
import { openAgentsEvent } from "./open";

const base = { key: "a", connectionId: "c", sessionId: "s-1", project: "Demo", stale: false, createdAt: "2026-12-31T12:00:00Z" };
const requests: Record<string, PendingRequest> = {
  "Claude's command": { ...base, agent: "Claude Code", method: "PermissionRequest", payload: { tool_name: "Bash", tool_input: { command: "npm test" } }, choices: ["accept", "decline"] },
  "Claude's question": { ...base, agent: "Claude Code", method: "PermissionRequest", payload: { tool_name: "AskUserQuestion", tool_input: { questions: [{ question: "Wie sortieren?", header: "Sortierung", multiSelect: false, options: [{ label: "Name", description: "" }, { label: "Datum", description: "" }] }] } }, choices: ["answer", "decline"] },
  "a question of Codex": { ...base, agent: "Codex", method: "item/tool/requestUserInput", payload: { questions: [{ id: "q", header: "Name", question: "Wie heißt es?", options: [{ label: "Vorrat", description: "" }] }] }, choices: ["answer", "cancel"] },
  "one with nothing to decline": { ...base, agent: "Codex", method: "item/tool/requestUserInput", payload: { questions: [{ id: "q", header: "Name", question: "Wie heißt es?" }] }, choices: ["answer"] },
} as unknown as Record<string, PendingRequest>;
const see = () => queryByRole("button", "Im KI-Center ansehen"), onClose = vi.fn();
const session = (id: string) => ({ id, title: "Demo", status: "waiting" }) as unknown as AgentSession;
const known = (ids: string[]) => fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { ...emptySnapshot.codex, sessions: ids.map(session) }, claude: { ...emptySnapshot.claude, sessions: ids.map(session) } } });
const show = (request: PendingRequest) => render(<RequestDialog key={Math.random()} request={request} onClose={onClose} />);
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const answered = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "request.answer").length;

beforeEach(() => { vi.useFakeTimers(); onClose.mockClear(); known(["s-1"]); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe.each(Object.entries(requests))("%s", (_name, request) => {
  it("leads to exactly its conversation, and that is no answer", async () => {
    const asked: unknown[] = [], listen = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener(openAgentsEvent, listen);
    await show(request);
    // It works at once: nothing is allowed by it.
    try { await click(see()!); } finally { window.removeEventListener(openAgentsEvent, listen); }
    expect(asked).toEqual([{ agent: request.agent === "Codex" ? "codex" : "claude", session: "s-1" }]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(answered()).toBe(0);
  });
  it("stands in the heading, not with the answers, and never has the first focus", async () => {
    await show(request);
    await later(50);
    expect([!!see()!.closest(".approval-heading"), !!see()!.closest(".approval-answers")]).toEqual([true, false]);
    expect(document.activeElement).not.toBe(see());
    expect(document.activeElement).not.toBe(document.body);
  });
  it("is not there for a conversation the KI-Center does not have", async () => {
    known(["another"]);
    await show(request);
    expect(see()).toBeNull();
  });
});

it("never takes the dialog with it, whatever is wrong with it", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
  fakeDeck.reset({ snapshot: { ...emptySnapshot, claude: { status: "Verbunden" } } as unknown as typeof emptySnapshot });
  await show(requests["Claude's command"]);
  expect([see(), !!getByRole("button", "Ablehnen"), !!getByRole("button", "Erlauben")]).toEqual([null, true, true]);
  quiet.mockRestore();
});

describe("opened again", () => {
  const allow = () => getByRole("button", "Erlauben"), press = (button: Element) => act(async () => { button.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
  it("the dialog waits its moment and asks for both taps from the beginning", async () => {
    const external = { ...requests["Claude's command"], connectionId: "external:1", payload: { ...requests["Claude's command"].payload, external: true } } as unknown as PendingRequest;
    await show(external);
    await later(approvalArmMs);
    await press(allow());
    expect(getByRole("button", "Wirklich erlauben?")).toBeTruthy();
    await click(see()!);
    cleanup();
    await show(external);
    expect(allow().getAttribute("aria-disabled")).toBe("true");
    await press(allow());
    await later(approvalArmMs);
    await press(allow());
    expect(getByRole("button", "Wirklich erlauben?")).toBeTruthy();
    expect(answered()).toBe(0);
  });
});
