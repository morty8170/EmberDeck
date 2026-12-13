// Claude's multiple-choice questions (the AskUserQuestion tool) on the panel. The host turns one into a request with
// the choices "answer" plus "decline" (headless tasks) or "terminal" (terminal and IDE sessions: Claude then asks there).
// The questions come unchanged in payload.tool_input (documented fields: question, header, options with label and
// description, multiSelect); the reply carries the chosen labels per question in "selections" (ClaudeAdapter.Questions).
import type { PendingRequest } from "./types";

export type ClaudeOption = { label: string; description?: string };
export type ClaudeQuestion = { question: string; header?: string; options: ClaudeOption[]; multiSelect: boolean };

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Whether the request is one of Claude's multiple-choice questions (even one that cannot be shown). */
export function isClaudeQuestion(request: PendingRequest): boolean {
  return request.payload?.tool_name === "AskUserQuestion" && request.choices.includes("answer");
}

/** The questions of such a request, or null when they are missing or malformed (then nothing can be answered here). */
export function claudeQuestionsOf(request: PendingRequest): ClaudeQuestion[] | null {
  if (!isClaudeQuestion(request)) return null;
  const input = request.payload.tool_input as { questions?: unknown } | undefined;
  if (!input || !Array.isArray(input.questions) || input.questions.length === 0) return null;
  const questions: ClaudeQuestion[] = [];
  for (const item of input.questions as unknown[]) {
    const q = (item ?? {}) as Record<string, unknown>;
    if (!text(q.question) || !Array.isArray(q.options) || q.options.length === 0) return null;
    const options: ClaudeOption[] = [];
    for (const raw of q.options as unknown[]) {
      const o = (raw ?? {}) as Record<string, unknown>;
      if (!text(o.label)) return null;
      options.push({ label: text(o.label), description: text(o.description) || undefined });
    }
    questions.push({ question: text(q.question), header: text(q.header) || undefined, options, multiSelect: q.multiSelect === true });
  }
  return questions;
}

/** The selection after tapping an option: a single choice replaces, a multiple choice adds or removes (offered order). */
export function toggleOption(question: ClaudeQuestion, chosen: readonly string[], label: string): string[] {
  if (!question.multiSelect) return [label];
  const next = chosen.includes(label) ? chosen.filter((x) => x !== label) : [...chosen, label];
  return question.options.map((o) => o.label).filter((x) => next.includes(x));
}

/** Every question has at least one chosen option. */
export function selectionComplete(questions: readonly ClaudeQuestion[], selections: readonly (readonly string[])[]): boolean {
  return questions.every((_, i) => (selections[i]?.length ?? 0) > 0);
}
