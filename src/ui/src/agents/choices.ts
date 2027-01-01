// What a task is started with, as values: the models an agent offers and how thorough each can be, in words. Only what the
// agent really offers is there (choices.test.ts). What was chosen last is kept in this browser (useStoredState), not in the
// profile: folders and models belong to this PC.
import "../locales/en-center";
import { t } from "../i18n";
import type { AgentState } from "../types";
import type { Agent, TaskSession } from "./tasks";

export interface Choice { id: string; label: string; detail?: string }
/** What was chosen last. An empty model or effort: the agent's own. */
export interface LastChoice { agent?: Agent; folder?: string; model?: Partial<Record<Agent, string>>; effort?: Partial<Record<Agent, string>>; terminal?: boolean }
export const lastChoiceKey = "emberdeck-ki-center";

type Model = NonNullable<AgentState["models"]>[number];
const offered = (state: AgentState): Model[] => (state.models ?? []).filter((model) => !model.hidden);

/** "" is the agent's own choice, for whoever does not want to think about it. */
export function modelChoices(agent: Agent, state: AgentState): Choice[] {
  const usual = { id: "", label: t("Standard") };
  if (agent === "claude") return [usual, { id: "opus", label: t("Opus") }, { id: "sonnet", label: t("Sonnet") }, { id: "haiku", label: t("Haiku") }];
  return [usual, ...offered(state).map((model) => ({ id: model.model, label: model.displayName || model.model, detail: model.description }))];
}

/** Agents name their levels in English ("low", "xhigh"); one nobody knows here is shown as it is. */
export function effortWord(level: string): string {
  switch (level) {
    case "none": return t("Ohne Nachdenken");
    case "minimal": return t("Sehr schnell");
    case "low": return t("Schnell");
    case "medium": return t("Normal");
    case "high": return t("Gründlich");
    case "xhigh": return t("Sehr gründlich");
    case "max": return t("Am gründlichsten");
    default: return level.slice(0, 1).toUpperCase() + level.slice(1, 40);
  }
}
export interface EffortChoices { options: Choice[]; /** What the agent takes by itself: chosen as long as nobody chose; "" where it does not say. */ usual: string }
/** How thorough the chosen model can be; null where there is nothing to choose. */
export function effortChoices(agent: Agent, state: AgentState, model: string): EffortChoices | null {
  const named = (levels: readonly { reasoningEffort: string; description?: string }[]) => levels.map((level) => ({ id: level.reasoningEffort, label: effortWord(level.reasoningEffort), detail: level.description }));
  if (agent === "claude") {
    const levels = state.efforts ?? [];
    return levels.length ? { options: [{ id: "", label: t("Standard") }, ...named(levels.map((reasoningEffort) => ({ reasoningEffort })))], usual: "" } : null;
  }
  const chosen = offered(state).find((one) => (model ? one.model === model : one.isDefault)), levels = chosen?.supportedReasoningEfforts ?? [];
  if (levels.length < 2) return null;
  const usual = levels.some((level) => level.reasoningEffort === chosen?.defaultReasoningEffort) ? chosen!.defaultReasoningEffort! : "";
  return { options: [...(usual ? [] : [{ id: "", label: t("Standard") }]), ...named(levels)], usual };
}

/** The choice as it holds for this agent now: a model or level it no longer offers falls back to its own. */
export function choiceFor(agent: Agent, state: AgentState, wanted: { model?: string; effort?: string }): { model: string; effort: string; efforts: EffortChoices | null } {
  const model = modelChoices(agent, state).some((one) => one.id === wanted.model) ? wanted.model! : "";
  const efforts = effortChoices(agent, state, model);
  return { model, efforts, effort: efforts?.options.some((one) => one.id === wanted.effort) ? wanted.effort! : efforts?.usual ?? "" };
}
/** What goes to the host: only what differs from the agent's own choice. */
export const askedFor = ({ model, effort, efforts }: ReturnType<typeof choiceFor>) => ({
  ...(model ? { model } : {}), ...(effort && effort !== efforts?.usual ? { effort } : {}),
});

/** A conversation goes on with the model and the thoroughness it had: the host would otherwise take the agent's own. */
export function keptChoice(session: TaskSession): { model?: string; effort?: string } {
  return { model: session.model || undefined, effort: session.effort || undefined };
}
