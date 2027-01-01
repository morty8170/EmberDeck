// The widget library loads the first time it opens (lazyPart.tsx), not with the start: with its live preview it is a
// larger part that most starts never show, and a phone or tablet never does (notOnPhone.ts; bundleBudget.ts
// notOnPhoneParts). On the panel it is fetched shortly after the start (shell/PanelDialogs.tsx), so it opens at once. A
// slow load or a missing file shows in a frame of the same name that can be closed.
import { Plus } from "lucide-react";
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { Dialog } from "./Dialog";
import type { WidgetLibrary } from "./WidgetLibrary";

const LibraryClose = createContext<() => void>(() => undefined);
function LibraryFrame({ children }: { children: ReactNode }) {
  const close = useContext(LibraryClose);
  return <Dialog wide icon={<Plus size={24} />} title={t("Widget hinzufügen")} onClose={close}>{children}</Dialog>;
}
const Part = lazyPart(notOnPhone("dialogs/WidgetLibrary.tsx", () => import("./WidgetLibrary").then((m) => m.WidgetLibrary)), {
  frame: (content, state) => (state === "waiting" ? null : <LibraryFrame>{content}</LibraryFrame>),
});

export function LazyWidgetLibrary(props: ComponentProps<typeof WidgetLibrary>) {
  return <LibraryClose.Provider value={props.onClose}><Part {...props} /></LibraryClose.Provider>;
}
/** Starts loading the library now (once). */
LazyWidgetLibrary.preload = () => Part.preload();
