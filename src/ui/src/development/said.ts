// What an agent does and says, made short: where its plan is and the last thing it said. The PC's alone (a phone or tablet never gets
// a task's words). Pure (now.test.ts).
import { parseAnswer, parseInline, plainOf, type Block } from "../agents/markdown";
import { cleanLine } from "../agents/plainText";
import type { Task } from "../agents/tasks";

/** Where a plan is (Codex has one, Claude Code none): the running step, else the next one; `at` -1: all are done. */
export function planOf(task: Task | null): { at: number; all: number; step: string } | null {
  const plan = task?.session.plan ?? [];
  if (!plan.length) return null;
  const running = plan.findIndex((step) => step.status === "inProgress"), at = running >= 0 ? running : plan.findIndex((step) => step.status !== "completed");
  return { at, all: plan.length, step: at < 0 ? "" : cleanLine(plan[at].step) };
}

/** As much of an answer as is read at a glance. */
const shown = 220, tail = 4_000;
/** The text of the last part that is words: no code, no table, of a list its last entry. */
function words(blocks: readonly Block[]): string {
  for (const block of [...blocks].reverse()) {
    const said = block.kind === "text" || block.kind === "heading" || block.kind === "plain" ? plainOf(parseInline(block.text)) : block.kind === "quote" ? words(block.of) : block.kind === "list" ? words(block.items.at(-1)?.of ?? []) : "";
    if (said.trim()) return said.replace(/\s+/g, " ").trim();
  }
  return "";
}
/** The last thing an agent said, made short: its last paragraph without marks, of a long one the last whole sentences. */
export function lastWords(output: string | undefined): string {
  if (!output) return "";
  const from = Math.max(0, output.length - tail), fences = from ? output.slice(0, from).match(/^ {0,3}(```|~~~)/gm)?.length ?? 0 : 0;
  // (Its beginning may lie inside a piece of code.)
  const said = words(parseAnswer((fences % 2 ? "```\n" : "") + output.slice(from)));
  if (said.length <= shown) return said;
  const end = said.slice(-shown), begin = /[.!?:…]["“”»)]?\s+(?=\S)/.exec(end);
  if (begin) return end.slice(begin.index + begin[0].length);
  return `${said.slice(0, shown).replace(/\s+\S*$/, "")}…`;
}
