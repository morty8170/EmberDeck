// Opens the KI-Center from anywhere on the PC (a settings card, the first setup, the Development page); App listens for it
// (shell/useWindowEvents.ts). The counterpart of openSettingsTab in IntegrationGuide.tsx.
import type { AgentName } from "../agentStatus";
import { openSettingsTab } from "../IntegrationGuide";
import type { CenterPlace } from "./centerPlace";

export const openRequestEvent = "emberdeck:open-request";
/** Opens the approval dialog of a waiting request (its key), the only place where one is answered on the PC. */
export function openRequest(key: string) { window.dispatchEvent(new CustomEvent<string>(openRequestEvent, { detail: key })); }

/** For the button that opens exactly this request: while it can be pressed there is no other notice (shell/RequestNotice.tsx). */
export const showsRequest = (key: string) => ({ "data-shows-request": key });

let switchAsked = false;
/** Opens the settings at the switch "Gespräche hier zeigen" (Claude). */
export function openClaudeSwitch() { switchAsked = true; openSettingsTab("agents"); }
/** For the switch itself, once it is drawn: whether somebody was sent to it. Says so once. */
export function takeClaudeSwitch(): boolean { const asked = switchAsked; switchAsked = false; return asked; }

export const openAgentsEvent = "emberdeck:open-agents";
/** For an agent, or at exactly one place: a conversation, a new task, one that begins with a sentence. */
export function openAgentCenter(place: AgentName | CenterPlace) {
  window.dispatchEvent(new CustomEvent<AgentName | CenterPlace>(openAgentsEvent, { detail: place }));
}
