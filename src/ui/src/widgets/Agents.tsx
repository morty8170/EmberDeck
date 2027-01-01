// AI: the agent card (Codex or Claude: what it does, its limits, a request that waits) and the card with the usage limits. Both load
// with the first such card. A phone or tablet has an agent card of its own (remote/AgentOverview.tsx).
import type { Widget } from "../types";
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const AgentPanel = lazyPart(notOnPhone("widgets/AgentPanel.tsx", () => import("./AgentPanel").then((m) => m.AgentPanel)), inCard);
const LimitsCard = lazyPart(() => import("./LimitsCard").then((m) => m.LimitsCard), inCard);

export const AgentWidget = ({ widget }: { widget: Widget }) => <AgentPanel widget={widget} />;
export const LimitsWidget = ({ widget }: { widget: Widget }) => <LimitsCard widget={widget} />;
