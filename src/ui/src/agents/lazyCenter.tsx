// The KI-Center's window: the frame is there at once, what stands in it loads when it is first needed (lazyPart.tsx), a moment
// after the start (shell/PanelDialogs.tsx). It is the PC's alone: a phone or tablet never loads it (notOnPhone.ts).
import { Bot } from "lucide-react";
import type { AgentName } from "../agentStatus";
import { Dialog } from "../dialogs/Dialog";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const Center = lazyPart(notOnPhone("agents/Center.tsx", () => import("./Center").then((m) => m.AgentCenter)));

export function AgentCenterDialog({ start, onClose, onRequest }: { /** The agent whose card opened it. */ start?: AgentName | null; onClose: () => void; onRequest: (key: string) => void }) {
  return <Dialog bare className="ki-dialog" icon={<Bot size={24} />} title={t("KI-Center")} onClose={onClose}><Center start={start} onRequest={onRequest} /></Dialog>;
}
AgentCenterDialog.preload = Center.preload;
