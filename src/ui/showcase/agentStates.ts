// Codex and Claude Code in every state of their connection, by a short name, for pictures and checks without a host:
// open(…, { ...demoBundle(), agents: connections["code"] }) of editorRig.ts, or later on __showcase.agent("codex", { setup: … })
// (shim.ts). `state`: other fields of the agent. The code is invented; nothing is installed or signed in.
import type { AgentConnection, AgentState } from "../src/types";

const since = new Date().toISOString();
export type Chosen = Partial<AgentConnection> & { state?: Partial<AgentState> };
export type Agents = { codex?: Chosen; claude?: Chosen };

/** Every state of the table, by a short name. */
export const connections: Record<string, Agents> = {
  "ready": {},
  "missing": { codex: { setup: "missing" }, claude: { setup: "missing" } },
  "missing-no-installer": { codex: { setup: "missing", canInstall: false }, claude: { setup: "missing", canInstall: false } },
  "installing": { codex: { setup: "installing" }, claude: { setup: "installing" } },
  "signed-out": { codex: { setup: "signedOut" }, claude: { setup: "signedOut" } },
  "browser": { codex: { setup: "signingIn", login: { way: "browser", since } }, claude: { setup: "signingIn", login: { way: "window", since } } },
  "code": { codex: { setup: "signingIn", login: { way: "code", code: "7KQM-4XRT", since } } },
  "other-account": { codex: { setup: "otherAccount" } },
  "failed": { codex: { setup: "failed", problem: "Codex antwortet nicht. Bitte noch einmal versuchen." }, claude: { setup: "failed", problem: "Claude Code startet nicht. Bitte Claude Code neu installieren oder aktualisieren." } },
  "checking": { codex: { setup: "checking" }, claude: { setup: "checking" } },
  "off": { codex: { setup: "off" }, claude: { setup: "off", state: { limitsBlocked: "agentsOff" } } },
  "codex-first": { codex: { setup: "signedOut" } },
};
