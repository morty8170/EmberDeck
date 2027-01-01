// The view "Development" and the agents' cards with invented tasks, builds and one waiting request, for looking at them
// (development.showcase.ts). Three o'clock on the demo PC. Nothing is started anywhere, no host is needed.
import type { AgentSpan, AgentState, PendingRequest } from "../src/types";
import type { TaskSession } from "../src/agents/tasks";
import type { Chosen } from "./agentStates";
import { demoAgents } from "./demo-agents";
import { demoActivity, demoBundle, type DemoBundle } from "./demo-data";

type Both = [de: string, en: string];
type Spans = typeof demoActivity;
type Bundle = DemoBundle & { agents: Record<string, Record<string, unknown>>; requests: PendingRequest[]; activitySince: number };
/** The demo PC's time. */
export const THREE = new Date(2026, 11, 30, 15, 0, 20).getTime();
const minute = 60_000;

/** A task's stretches, in minutes ago, with the times it waited (`held`). */
function span(agent: "codex" | "claude", session: string, from: number, to: number | null, end?: AgentSpan["end"], held: [number, number | null][] = []): Spans {
  const spans: Spans = [];
  let at = from;
  for (const [start, stop] of held) {
    spans.push({ agent, session, state: "working", from: at, to: start }, { agent, session, state: "waiting", from: start, to: stop });
    if (stop === null) return spans;
    at = stop;
  }
  return [...spans, { agent, session, state: "working", from: at, to, ...(end ? { end } : {}) }];
}
/** One agent, both, at rest, none, just started, nothing yet, a session in a terminal, too much of everything, trouble, limits that run out;
 * both at rest while Claude's conversations elsewhere are not shown, and one alone; a session whose agents work in the background. */
export type CaseName = "one" | "both" | "rests" | "bothRest" | "nobody" | "start" | "quiet" | "terminal" | "worst" | "failed" | "signedOut" | "limits" | "elsewhere" | "elsewhereOne" | "helpers";

export function developmentCase(name: CaseName, lang: "de" | "en" = "de", now = THREE): Bundle {
  const say = ([de, en]: Both) => (lang === "de" ? de : en), at = (ago: number) => new Date(now - ago * minute).toISOString(), base = demoBundle(), data = demoAgents(lang, now), root = say(["C:\\Projekte\\", "C:\\Projects\\"]);
  const weather = root + say(["Wetterstation", "Weather-station"]), recipes = root + say(["Rezeptbuch", "Recipe-book"]), photos = root + say(["Fotoarchiv", "Photo-archive"]);
  const task = (id: string, title: Both, cwd: string, ago: number, more: Partial<TaskSession> = {}): TaskSession => ({ id, title: say(title), cwd, status: "completed", owned: true, headless: true, model: "demo", startedAt: at(ago + 20), updatedAt: at(ago), turnCount: 1, ...more });
  const thumbs = task("thumbs", ["Vorschaubilder kleiner machen", "Make the previews smaller"], photos, 48), power = task("power", ["Messwerte nach Stromausfall behalten", "Keep readings after a power cut"], weather, 27);
  const said = say(["Ich habe die Regale aus der Datenbank gelesen.\n\nDie Reihenfolge steht. Jetzt kommen die Tests dran.", "I read the shelves from the database.\n\nThe order is right. Now for the tests."]);
  const list = (more: Partial<TaskSession>) => task("list", ["Einkaufsliste nach Regal sortieren", "Sort the shopping list by shelf"], recipes, 0, { status: "running", step: "Edit", turnStartedAt: at(19), startedAt: at(19), output: said, ...more });
  const rain = { ...data.codex.sessions[0], updatedAt: at(0), startedAt: at(24), turnStartedAt: at(24) } as TaskSession;
  const doubles = task("photos", ["Doppelte Fotos finden", "Find duplicate photos"], photos, 39), start = task("start", ["Startseite schneller laden", "Load the start page faster"], recipes, 29, { status: "failed" });
  const reset = (hours: number) => Math.floor((now + hours * 3_600_000) / 1000), limits = (short: number, week: number) => ({ rateLimits: { primary: { usedPercent: short, windowDurationMins: 300, resetsAt: reset(1.9) }, secondary: { usedPercent: week, windowDurationMins: 10_080, resetsAt: reset(47.7) } } });
  let codex: AgentState = { ...data.codex, sessions: [rain, doubles, start], limits: limits(34, 12), limitsAt: at(1) }, claude: AgentState = { ...data.claude, sessions: [list({}), power, thumbs], limits: limits(21, 8), limitsAt: at(4) };
  const past = [...span("claude", "thumbs", 74, 48, "done"), ...span("claude", "power", 41, 27, "done", [[34, 31]])], codexPast = [...span("codex", "photos", 56, 39, "done"), ...span("codex", "start", 35, 29, "failed")];
  let activity: Spans = [...past, ...span("claude", "list", 19, null, undefined, [[13, 11]])], requests: PendingRequest[] = [], agents: Record<string, Chosen> = { codex: { setup: "missing" } }, activitySince = 120;
  const ask = (command: string): PendingRequest => ({ key: "demo-ask", agent: "Claude Code", connectionId: "demo", sessionId: "list", project: recipes, method: "claude/permission", stale: false, createdAt: at(4), payload: { tool_name: "Bash", tool_input: { command }, cwd: recipes }, choices: ["accept", "decline"] });
  switch (name) {
    case "one": break;
    case "both": case "limits":
      agents = {};
      claude.sessions[0] = list({ status: "waiting" });
      requests = [ask("npm test -- regale")];
      activity = [...past, ...span("claude", "list", 19, null, undefined, [[4, null]]), ...codexPast, ...span("codex", "rain", 24, null)];
      if (name === "limits") { codex.limits = limits(93, 78); claude.limitsAt = at(75); }
      break;
    case "rests":
      claude.sessions[0] = list({ status: "completed", updatedAt: at(7) });
      activity = [...past, ...span("claude", "list", 19, 7, "done")];
      break;
    case "bothRest":
      agents = {};
      claude.sessions[0] = list({ status: "completed", updatedAt: at(7) });
      codex.sessions = [{ ...rain, status: "completed", updatedAt: at(3), plan: undefined }, doubles, start];
      activity = [...past, ...codexPast, ...span("claude", "list", 19, 7, "done"), ...span("codex", "rain", 24, 3, "done")];
      break;
    case "elsewhere": case "elsewhereOne":
      claude = { ...claude, sessions: name === "elsewhere" ? [{ ...power, updatedAt: at(27) }, thumbs] : [], observationEnabled: false, statusLineEnabled: false, status: "CLI angemeldet" };
      if (name === "elsewhereOne") { activity = []; break; }
      agents = {};
      codex.sessions = [];
      activity = past;
      break;
    case "helpers":
      agents = {};
      claude.sessions = [list({ owned: false, headless: false, step: "Agent", background: true, updatedAt: at(8), turnStartedAt: at(41), startedAt: at(41), output: say(["Zwei Helfer prüfen jetzt die Tests. Danach fasse ich zusammen.", "Two helpers are checking the tests now. I will sum up afterwards."]) }), thumbs];
      codex.sessions = [];
      activity = [...span("claude", "thumbs", 74, 52, "done"), ...span("claude", "list", 41, null)];
      break;
    case "nobody": agents = { codex: { setup: "missing" }, claude: { setup: "missing" } }; activity = []; break;
    case "signedOut": agents = { codex: { setup: "missing" }, claude: { setup: "signedOut" } }; break;
    case "failed": agents = { codex: { setup: "failed", problem: say(["Codex antwortet nicht. Bitte noch einmal versuchen.", "Codex does not answer. Please try again."]) } }; break;
    case "start": claude.sessions = []; activity = []; activitySince = 4; break;
    case "quiet": claude.sessions = []; activity = []; break;
    case "terminal":
      agents = {};
      claude.sessions = [list({ owned: false, headless: false, updatedAt: at(22), turnStartedAt: at(41), startedAt: at(41) }), thumbs];
      codex.sessions[0] = { ...rain, plan: undefined, step: "commandExecution" };
      activity = [...span("claude", "thumbs", 74, 52, "done"), ...span("claude", "list", 41, null), ...codexPast, ...span("codex", "rain", 24, null)];
      break;
    case "worst": {
      const long = "Donaudampfschifffahrtsgesellschaftskapitän".repeat(4), wordy = say(["Die Einstellungen der neuen Version in Gruppen ordnen, jeden Link der Anleitung prüfen und alles auf Englisch übersetzen", "Sort the settings of the new version into groups, check every link of the guide and translate all of it into German"]);
      agents = {};
      codex = { ...codex, sessions: [{ ...rain, title: long, plan: Array.from({ length: 25 }, (_, i) => ({ step: i === 13 ? wordy : `${i}`, status: i < 13 ? "completed" : i === 13 ? "inProgress" : "pending" })) } as TaskSession, doubles, start], limits: limits(100, 92.4) };
      claude = { ...claude, sessions: [list({ status: "waiting", title: wordy }), task("more", ["Noch eine Aufgabe", "Another task"], weather, 0, { status: "running", turnStartedAt: at(9) }), power, thumbs] };
      requests = [ask(`npx playwright test --config playwright.showcase.config.ts --project webkit --grep "every size of the card" --workers 1 --reporter list --output ${long}`)];
      activity = [...past, ...span("claude", "list", 19, null, undefined, [[15, 14], [4, null]]), ...span("claude", "more", 9, null),
        ...Array.from({ length: 14 }, (_, i) => span("codex", `n${i}`, 58 - 2.3 * i, 57 - 2.3 * i, i % 3 ? "done" : "failed")).flat(), ...span("codex", "rain", 24, null)];
    }
  }
  const ago = (minutes: number) => now - minutes * minute, words = [say(["Start auf kleinen Displays schneller", "Faster start on small panels"]), say(["Einstellungen übersetzt", "Translate the settings"])];
  const github = structuredClone(base.features.github);
  github.repos[0].commits = words.map((message, i) => ({ sha: `a1b2c3${i}`, message, author: "demo-dev", date: ago(i ? 27 : 56), url: "https://example.com/c" }));
  const run = (when: number, conclusion: string | null, status = "completed") => ({ name: "Build", title: words[0], status, conclusion, branch: "main", evt: "push", number: 41, at: ago(when), url: "https://example.com/a" });
  const githubRuns = name === "worst" ? [run(1, null, "in_progress"), run(4, "failure"), run(5, "success"), run(26, "success"), run(27, "cancelled"), run(50, "success")] : [run(13, "success"), run(43, "failure")];
  return { ...base, snapshot: { ...base.snapshot, codex, claude, time: at(0) } as typeof base.snapshot, features: { ...base.features, github }, githubRuns, activity, activitySince, requests, agents: agents as Bundle["agents"] };
}
