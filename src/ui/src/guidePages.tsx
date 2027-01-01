// Which guide page is open: a widget or the settings ask for one from anywhere, App renders it above everything. The pages
// themselves (GuidePage.tsx) load the first time one opens; most starts never show one, a phone or tablet never does.
import { BookOpen } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { Dialog } from "./dialogs/Dialog";
import { t } from "./i18n";
import { lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";

export type GuidePageTopic = "discord" | "ha" | "steamgriddb";

export const openGuideEvent = "emberdeck:open-guide";
/** Opens a guide page from anywhere. */
export function openGuidePage(topic: GuidePageTopic) {
  window.dispatchEvent(new CustomEvent<GuidePageTopic>(openGuideEvent, { detail: topic }));
}

// A slow load or a missing file shows in a window that can be closed.
const Close = createContext<() => void>(() => undefined);
function Frame({ children }: { children: ReactNode }) {
  return <Dialog icon={<BookOpen size={24} />} title={t("Anleitung und Einrichtung")} onClose={useContext(Close)}>{children}</Dialog>;
}
const Page = lazyPart(notOnPhone("GuidePage.tsx", () => import("./GuidePage").then((m) => m.GuidePage)), {
  frame: (content, state) => (state === "waiting" ? null : <Frame>{content}</Frame>),
});
export function GuidePages({ topic, onClose }: { topic: GuidePageTopic; onClose: () => void }) {
  return <Close.Provider value={onClose}><Page topic={topic} onClose={onClose} /></Close.Provider>;
}
