// What a task can be started with: only what the agent really offers, in words, and only what differs from its own choice
// goes to the host. Models are invented.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { askedFor, choiceFor, effortChoices, effortWord, modelChoices } from "./choices";
import { forgetAll, isBefore, sentFor, type Sent } from "./memory";
import { setLanguage } from "../i18n";
import type { AgentState } from "../types";

const levels = (...names: string[]) => names.map((reasoningEffort) => ({ reasoningEffort }));
const model = (name: string, more: object = {}) => ({ id: name, model: name, displayName: name.toUpperCase(), isDefault: false, ...more });
const codex = (models: AgentState["models"]): AgentState => ({ status: "Verbunden", sessions: [], models });
const two = codex([
  model("demo-large", { isDefault: true, supportedReasoningEfforts: levels("low", "medium", "high", "xhigh"), defaultReasoningEffort: "medium", description: "For hard tasks" }),
  model("demo-small", { supportedReasoningEfforts: levels("low", "high"), defaultReasoningEffort: "low" }),
  model("demo-secret", { hidden: true }),
  model("demo-plain"),
]);
const claude = (efforts?: string[]): AgentState => ({ status: "CLI angemeldet", sessions: [], efforts });
beforeEach(forgetAll);
afterEach(() => setLanguage("de"));

describe("models", () => {
  it("are the agent's own choice and the ones it shows", () => {
    expect(modelChoices("codex", two).map((one) => [one.id, one.label])).toEqual([["", "Standard"], ["demo-large", "DEMO-LARGE"], ["demo-small", "DEMO-SMALL"], ["demo-plain", "DEMO-PLAIN"]]);
    expect(modelChoices("codex", codex(undefined)).map((one) => one.id)).toEqual([""]);
    expect(modelChoices("claude", claude()).map((one) => one.label)).toEqual(["Standard", "Opus", "Sonnet", "Haiku"]);
  });
});

describe("thoroughness", () => {
  it("has words for the levels agents have, and shows an unknown one as it is", () => {
    expect(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"].map(effortWord)).toEqual(["Ohne Nachdenken", "Sehr schnell", "Schnell", "Normal", "Gründlich", "Sehr gründlich", "Am gründlichsten", "Ultra"]);
    setLanguage("en");
    expect(["low", "medium", "high", "xhigh"].map(effortWord)).toEqual(["Quick", "Normal", "Thorough", "Very thorough"]);
  });

  it("offers what the chosen model can, its own level chosen", () => {
    expect(effortChoices("codex", two, "")).toMatchObject({ usual: "medium", options: [{ id: "low" }, { id: "medium" }, { id: "high" }, { id: "xhigh" }] });
    expect(effortChoices("codex", two, "demo-small")).toMatchObject({ usual: "low", options: [{ label: "Schnell" }, { label: "Gründlich" }] });
  });

  it("is no question where there is nothing to choose", () => {
    expect(effortChoices("codex", two, "demo-plain")).toBeNull();
    expect(effortChoices("codex", codex([]), "")).toBeNull();
    expect(effortChoices("claude", claude(), "")).toBeNull();
    expect(effortChoices("claude", claude([]), "opus")).toBeNull();
  });

  it("starts with the agent's own where nobody says which one that is", () => {
    expect(effortChoices("claude", claude(["low", "high"]), "")).toMatchObject({ usual: "", options: [{ id: "", label: "Standard" }, { id: "low" }, { id: "high" }] });
    const silent = codex([model("demo", { isDefault: true, supportedReasoningEfforts: levels("low", "high") })]);
    expect(effortChoices("codex", silent, "")).toMatchObject({ usual: "", options: [{ id: "" }, { id: "low" }, { id: "high" }] });
  });
});

describe("the choice", () => {
  const asked = (agent: "codex" | "claude", state: AgentState, wanted: { model?: string; effort?: string }) => askedFor(choiceFor(agent, state, wanted));
  it("sends only what differs from the agent's own", () => {
    expect(asked("codex", two, {})).toEqual({});
    expect(asked("codex", two, { effort: "medium" })).toEqual({});
    expect(asked("codex", two, { model: "demo-small", effort: "high" })).toEqual({ model: "demo-small", effort: "high" });
    expect(asked("claude", claude(["low", "high"]), { model: "opus", effort: "high" })).toEqual({ model: "opus", effort: "high" });
    // A Claude Code that has no such option never gets one.
    expect(asked("claude", claude(), { model: "opus", effort: "high" })).toEqual({ model: "opus" });
  });
  it("falls back when a model or a level is gone", () => {
    expect(choiceFor("codex", two, { model: "demo-old", effort: "xhigh" })).toMatchObject({ model: "", effort: "xhigh" });
    expect(choiceFor("codex", two, { model: "demo-small", effort: "xhigh" })).toMatchObject({ model: "demo-small", effort: "low" });
    expect(choiceFor("codex", two, { model: "demo-secret" }).model).toBe("");
  });
});

describe("a task sent from here", () => {
  const sent: Sent = { text: "Los", at: "2026-12-31T13:00:00Z", asked: "2026-12-31T12:59:50Z", turns: 2 };
  it("counts until its turn is over, never for a later one", () => {
    expect(sentFor(sent, { turnCount: 2 }, true)).toBe(sent);
    expect(sentFor(sent, { turnCount: 3 }, false)).toBe(sent);
    // A phone or another window has sent the next one.
    expect(sentFor(sent, { turnCount: 3 }, true)).toBeNull();
    expect(sentFor(sent, { turnCount: 4 }, false)).toBeNull();
    expect(sentFor(sent, {}, true)).toBe(sent);
    expect(sentFor(undefined, {}, true)).toBeNull();
    expect(sentFor(sent, { turnStartedAt: "2026-12-31T12:59:55Z" }, true)).toBe(sent);
    expect(sentFor(sent, { turnStartedAt: "2026-12-31T13:20:00Z" }, true)).toBeNull();
  });
  it("counts before the host's list has it: what is listed is still the state from before", () => {
    expect(isBefore({ status: "completed", updatedAt: "2026-12-31T10:00:00Z" }, sent)).toBe(true);
    expect(isBefore({ status: "completed" }, sent)).toBe(true);
    expect(isBefore({ status: "running", updatedAt: "2026-12-31T10:00:00Z" }, sent)).toBe(false);
    // Over at once, with an error for example.
    expect(isBefore({ status: "error", updatedAt: "2026-12-31T12:59:52Z" }, sent)).toBe(false);
    expect(isBefore({ status: "completed" }, undefined)).toBe(false);
  });
});
