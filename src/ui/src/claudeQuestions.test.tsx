// Component tests (happy-dom, no host): Claude's multiple-choice questions (AskUserQuestion) in the approval dialog.
// Until now the dialog only said "Werkzeug „AskUserQuestion“ verwenden" with Erlauben/Ablehnen; the options were
// missing. useDeck is replaced; the questions are invented.
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PendingRequest, Profile, Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({
  useDeck: () => deck.value,
  useDeckActions: () => deck.value,
  useProfile: () => deck.value.profile as Profile,
  useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(deck.value.snapshot as Snapshot),
}));

import { defaultProfile } from "./profile";
import { RequestDialog } from "./AgentDialogs";
import { emptySnapshot } from "./snapshotStore";
import { claudeQuestionsOf, selectionComplete, toggleOption } from "./claudeQuestions";

const questions = () => [
  { question: "Which framework?", header: "Framework", options: [{ label: "React", description: "Component library" }, { label: "Vue", description: "Progressive framework" }], multiSelect: false },
  { question: "Which checks should run?", header: "Checks", options: [{ label: "Lint", description: "Style rules" }, { label: "Tests", description: "Unit tests" }, { label: "Build", description: "Full build" }], multiSelect: true },
];
const request = (choices = ["answer", "decline"], tool_input: unknown = { questions: questions() }): PendingRequest => ({
  key: "k1", agent: "Claude Code", connectionId: "c1", sessionId: "s1", project: "C:\\Projekt", method: "PermissionRequest",
  payload: { hook_event_name: "PreToolUse", tool_name: "AskUserQuestion", tool_input }, choices, createdAt: "2026-12-13T08:00:00Z", stale: false,
});

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  run = vi.fn(async () => true);
  deck.value = { run, toast: vi.fn(), profile: defaultProfile(), snapshot: emptySnapshot };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
}
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')];
const button = (name: string) => buttons().find((b) => b.textContent?.trim() === name)!;
const option = (label: string) => buttons().find((b) => b.querySelector("strong")?.textContent === label && b.classList.contains("claude-option"))!;
const press = async (element: HTMLElement) => {
  await act(async () => {
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    element.click();
  });
};
/** Past the arming time of approving buttons (approvalGuard: 1000 ms). */
const arm = () => act(async () => { vi.advanceTimersByTime(1100); });

describe("Claude's multiple-choice questions", () => {
  it("show every question with all options, descriptions and whether one or several answers fit", async () => {
    await render(<RequestDialog request={request()} onClose={() => undefined} />);
    const text = document.querySelector('[role="dialog"]')!.textContent!;
    expect(document.querySelector('[role="dialog"] h2')!.textContent).toBe("Der Agent braucht deine Antwort");
    expect(text).toContain("Claude stellt eine Rückfrage");
    expect(text).not.toContain("Werkzeug");
    for (const q of questions()) {
      expect(text).toContain(q.question);
      expect(text).toContain(q.header);
      for (const o of q.options) { expect(text).toContain(o.label); expect(text).toContain(o.description); }
    }
    // Single choice: a radio group; multiple choice: checkboxes, named by the question and with a visible hint.
    const groups = [...document.querySelectorAll<HTMLElement>(".claude-question .question-options")];
    expect(groups.map((g) => g.getAttribute("role"))).toEqual(["radiogroup", "group"]);
    expect(groups.map((g) => document.getElementById(g.getAttribute("aria-labelledby")!)!.textContent)).toEqual(["Which framework?", "Which checks should run?"]);
    expect(groups.map((g) => document.getElementById(g.getAttribute("aria-describedby")!)!.textContent)).toEqual(["Eine Antwort wählen", "Mehrere Antworten möglich"]);
    expect([...groups[0].querySelectorAll("button")].map((b) => b.getAttribute("role"))).toEqual(["radio", "radio"]);
    expect([...groups[1].querySelectorAll("button")].map((b) => b.getAttribute("role"))).toEqual(["checkbox", "checkbox", "checkbox"]);
    // Headless task: no terminal, so declining is the way out.
    expect(button("Ablehnen")).toBeTruthy();
    expect(button("Im Terminal beantworten")).toBeUndefined();
  });

  it("lock 'Antwort senden' until every question has a choice and send the labels per question", async () => {
    await render(<RequestDialog request={request()} onClose={() => undefined} />);
    await arm();
    expect(button("Antwort senden").disabled).toBe(true);
    await press(option("Vue"));
    await press(option("React"));
    expect(option("React").getAttribute("aria-checked")).toBe("true");
    expect(option("Vue").getAttribute("aria-checked")).toBe("false");
    expect(button("Antwort senden").disabled).toBe(true);
    await press(option("Build"));
    await press(option("Lint"));
    await press(option("Tests"));
    await press(option("Tests"));
    expect(["Lint", "Tests", "Build"].map((l) => option(l).getAttribute("aria-checked"))).toEqual(["true", "false", "true"]);
    expect(button("Antwort senden").disabled).toBe(false);
    await press(button("Antwort senden"));
    expect(run).toHaveBeenCalledWith("request.answer", expect.objectContaining({ key: "k1", sessionId: "s1", connectionId: "c1", choice: "answer", selections: [["React"], ["Lint", "Build"]] }));
  });

  it("let terminal and IDE sessions be answered in the terminal instead", async () => {
    await render(<RequestDialog request={request(["answer", "terminal"])} onClose={() => undefined} />);
    expect(button("Ablehnen")).toBeUndefined();
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("Eine eigene Antwort ist nur im Terminal oder in der IDE möglich.");
    // Not an approving choice: it works at once and has the focus first.
    await act(async () => { vi.advanceTimersByTime(10); });
    expect(document.activeElement).toBe(button("Im Terminal beantworten"));
    await press(button("Im Terminal beantworten"));
    expect(run).toHaveBeenCalledWith("request.answer", expect.objectContaining({ choice: "terminal" }));
    expect(run.mock.calls[0][1]).not.toHaveProperty("selections");
  });

  it("move a single choice with the arrow keys", async () => {
    await render(<RequestDialog request={request()} onClose={() => undefined} />);
    const group = document.querySelector<HTMLElement>('.claude-question [role="radiogroup"]')!;
    option("React").focus();
    await act(async () => { group.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    expect(option("Vue").getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(option("Vue"));
  });

  it("never offer an answer for questions that cannot be shown", async () => {
    await render(<RequestDialog request={request(["answer", "decline"], { questions: [{ question: "Q?", options: [] }] })} onClose={() => undefined} />);
    await arm();
    expect(button("Antwort senden").disabled).toBe(true);
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("Diese Rückfrage lässt sich hier nicht vollständig anzeigen.");
  });
});

describe("claudeQuestions helpers", () => {
  it("read only AskUserQuestion requests with usable questions", () => {
    expect(claudeQuestionsOf(request())).toHaveLength(2);
    expect(claudeQuestionsOf({ ...request(), payload: { tool_name: "Bash", tool_input: { questions: questions() } } })).toBeNull();
    expect(claudeQuestionsOf(request(["accept", "decline"]))).toBeNull();
    expect(claudeQuestionsOf(request(undefined, { questions: [{ question: "Q?", options: [{ description: "no label" }] }] }))).toBeNull();
    expect(claudeQuestionsOf(request(undefined, "Q?"))).toBeNull();
  });

  it("keep multiple choices in the offered order", () => {
    const [single, multi] = claudeQuestionsOf(request())!;
    expect(toggleOption(single, ["React"], "Vue")).toEqual(["Vue"]);
    expect(toggleOption(multi, ["Build"], "Lint")).toEqual(["Lint", "Build"]);
    expect(toggleOption(multi, ["Lint", "Build"], "Lint")).toEqual(["Build"]);
    expect(selectionComplete([single, multi], [["Vue"], []])).toBe(false);
    expect(selectionComplete([single, multi], [["Vue"], ["Lint"]])).toBe(true);
  });
});
