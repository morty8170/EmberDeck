// The sign of each agent, the same on every card, on the Development page and in the hour.
import { Bot, Rocket, type LucideIcon } from "lucide-react";
import type { AgentName } from "../agentStatus";

export const agentIcon: Record<AgentName, LucideIcon> = { codex: Bot, claude: Rocket };
