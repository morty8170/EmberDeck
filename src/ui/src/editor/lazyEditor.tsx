// The editors load when they are first needed (lazyPart.tsx), never with the start and never on a phone or tablet.
import { useContext, createContext, type ComponentProps, type ReactNode } from "react";
import { t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { Dialog } from "../dialogs/Dialog";
import type { CardMenu as CardMenuPart } from "./CardWays";
import type { EditorKind } from "./entrances";
import type { PanelEditor } from "./PanelEditor";
import type { PanelShortcuts } from "./PanelShortcuts";

/** Where a card's menu opens. */
export interface MenuAt { id: string; kind: EditorKind; name: string; x: number; y: number }

export const Close = createContext<() => void>(() => undefined);
export function Frame({ children, title = t("Eigenes Widget") }: { children: ReactNode; title?: string }) {
  return <Dialog title={title} onClose={useContext(Close)}>{children}</Dialog>;
}
const Menu = lazyPart(notOnPhone("editor/CardWays.tsx", () => import("./CardWays").then((m) => m.CardMenu)), {
  frame: (content, state) => (state === "failed" ? <Frame title={t("Widget bearbeiten")}>{content}</Frame> : null),
});
export function CardMenu(props: ComponentProps<typeof CardMenuPart>) {
  return <Close.Provider value={props.onClose}><Menu {...props} /></Close.Provider>;
}
/** An extra on the card while the layout is arranged; when its file is missing, the menu from the same file says so. */
export const CardPlus = lazyPart(notOnPhone("editor/CardWays.tsx", () => import("./CardWays").then((m) => m.CardPlus)), { frame: () => null });
export const CardPencil = lazyPart(notOnPhone("editor/CardWays.tsx", () => import("./CardWays").then((m) => m.CardPencil)), { frame: () => null });
/** What stands on a card of these two kinds while it is empty, on the PC. */
export const EmptyCard = lazyPart(notOnPhone("editor/CardWays.tsx", () => import("./CardWays").then((m) => m.EmptyCard)), inCard);
const Part = lazyPart(notOnPhone("editor/PanelEditor.tsx", () => import("./PanelEditor").then((m) => m.PanelEditor)), {
  frame: (content, state) => (state === "waiting" ? null : <Frame>{content}</Frame>),
});
export function LazyPanelEditor(props: ComponentProps<typeof PanelEditor>) {
  return <Close.Provider value={props.onClose}><Part {...props} /></Close.Provider>;
}
const Shortcuts = lazyPart(notOnPhone("editor/PanelShortcuts.tsx", () => import("./PanelShortcuts").then((m) => m.PanelShortcuts)), {
  frame: (content, state) => (state === "waiting" ? null : <Frame title={t("Shortcuts")}>{content}</Frame>),
});
export function LazyPanelShortcuts(props: ComponentProps<typeof PanelShortcuts>) {
  return <Close.Provider value={props.onClose}><Shortcuts {...props} /></Close.Provider>;
}
export const LazyStudioShortcuts = lazyPart(notOnPhone("editor/StudioShortcuts.tsx", () => import("./StudioShortcuts").then((m) => m.StudioShortcuts)), { frame: (content, state) => (state === "waiting" ? null : content) });
/** The same over the window "Handy & Tablet" (devices/studio/Studio.tsx). */
export const LazyStudioEditor = lazyPart(notOnPhone("editor/StudioEditor.tsx", () => import("./StudioEditor").then((m) => m.StudioEditor)), { frame: (content, state) => (state === "waiting" ? null : content) });
/** The editor, ahead of its first use. */
export const preloadWidgetEditor = () => { void Part.preload(); void Shortcuts.preload(); };
