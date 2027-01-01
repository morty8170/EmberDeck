// A card's settings load the first time they open (lazyPart.tsx), like the widget library (lazyLibrary.tsx): with the options of every
// kind of card they are a large part that most starts never show, and a phone or tablet never does, because a card is set up on the
// PC (notOnPhone.ts; bundleBudget.ts notOnPhoneParts). On the panel they are fetched shortly after the start
// (shell/PanelDialogs.tsx), so they open at once. A slow load or a missing file shows in a frame that can be closed.
import { Settings2 } from "lucide-react";
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { Dialog } from "./Dialog";
import type { WidgetSettings } from "./WidgetSettings";

const SettingsClose = createContext<() => void>(() => undefined);
function SettingsFrame({ children }: { children: ReactNode }) {
  const close = useContext(SettingsClose);
  return <Dialog icon={<Settings2 size={24} />} title={t("Einstellungen")} onClose={close}>{children}</Dialog>;
}
const Part = lazyPart(notOnPhone("dialogs/widgetSettingsWindow.tsx", () => import("./widgetSettingsWindow").then((m) => m.WidgetSettingsWindow)), {
  frame: (content, state) => (state === "waiting" ? null : <SettingsFrame>{content}</SettingsFrame>),
});

export function LazyWidgetSettings(props: ComponentProps<typeof WidgetSettings>) {
  return <SettingsClose.Provider value={props.onClose}><Part {...props} /></SettingsClose.Provider>;
}
/** Starts loading them now (once). */
LazyWidgetSettings.preload = () => Part.preload();
