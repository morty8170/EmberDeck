// The ways into the editors of the widgets people build themselves. Part of the start, so small: who may edit, and one window
// event that every way sends (App.tsx and the window "Handy & Tablet" listen). A phone or tablet never edits.
import type { HostRole } from "../transportTypes";
import type { WidgetKind } from "../types";

export type EditorKind = "custom" | "shortcuts";
/** The kinds with an editor of their own, both on the same shell. */
export const editorKind = (kind: WidgetKind): EditorKind | null => (kind === "custom" || kind === "shortcuts" ? kind : null);
/** The pencil on a card: only while the layout is arranged. In everyday use the dashboard stays clean; the ways there are a
 * long press or a right click on the card, and its settings. */
export const showsPencil = ({ kind, role, editing }: { kind: WidgetKind; role: HostRole; editing: boolean }) => editing && role === "panel" && !!editorKind(kind);

export interface EditRequest {
  id: string;
  /** Where it begins: with the ready-made widgets (a new one). */
  at?: "templates";
  /** A card of a phone or tablet, in the window "Handy & Tablet". */
  device?: boolean;
  /** What had the focus: it gets it back. */
  from?: Element | null;
}
export const editWidgetEvent = "emberdeck:edit-widget";
export function editWidget(request: EditRequest) {
  window.dispatchEvent(new CustomEvent<EditRequest>(editWidgetEvent, { detail: { from: document.activeElement, ...request } }));
}
