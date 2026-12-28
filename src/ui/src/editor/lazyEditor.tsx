// The editors load when they are first needed (lazyPart.tsx), never with the start and never on a phone or tablet.
import { useContext, createContext, type ComponentProps, type ReactNode } from "react";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { Dialog } from "../dialogs/Dialog";
import type { CardMenu as CardMenuPart } from "./CardWays";
import type { PanelEditor } from "./PanelEditor";

/** Where a card's menu opens. */
export interface MenuAt { id: string; name: string; x: number; y: number }

const Close = createContext<() => void>(() => undefined);
function Frame({ children }: { children: ReactNode }) {
  return <Dialog title={t("Eigenes Widget")} onClose={useContext(Close)}>{children}</Dialog>;
}
const Menu = lazyPart(notOnPhone("editor/CardWays.tsx", () => import("./CardWays").then((m) => m.CardMenu)), {
  frame: (content, state) => (state === "failed" ? <Frame>{content}</Frame> : null),
});
export function CardMenu(props: ComponentProps<typeof CardMenuPart>) {
  return <Close.Provider value={props.onClose}><Menu {...props} /></Close.Provider>;
}
/** An extra on the card while the layout is arranged; when its file is missing, the menu from the same file says so. */
export const CardPencil = lazyPart(notOnPhone("editor/CardWays.tsx", () => import("./CardWays").then((m) => m.CardPencil)), { frame: () => null });
const Part = lazyPart(notOnPhone("editor/PanelEditor.tsx", () => import("./PanelEditor").then((m) => m.PanelEditor)), {
  frame: (content, state) => (state === "waiting" ? null : <Frame>{content}</Frame>),
});
export function LazyPanelEditor(props: ComponentProps<typeof PanelEditor>) {
  return <Close.Provider value={props.onClose}><Part {...props} /></Close.Provider>;
}
/** The same over the window "Handy & Tablet" (devices/studio/Studio.tsx). */
export const LazyStudioEditor = lazyPart(notOnPhone("editor/StudioEditor.tsx", () => import("./StudioEditor").then((m) => m.StudioEditor)), { frame: (content, state) => (state === "waiting" ? null : content) });
/** The editor, ahead of its first use. */
export const preloadWidgetEditor = () => Part.preload();
