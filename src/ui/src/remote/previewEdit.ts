// Messages between the device centre and its live preview while an own device layout is edited there (task 19b). The
// panel (preview/previewHost.ts) tells the page with `{t:"edit"}` that editing is on and which page to show; the phone
// page in the frame then shows its grid in edit mode (GridStack at scale 1 inside the frame) and sends what happens
// there: a new arrangement after a move or a resize, the gear of a widget (its settings open on the panel), the page it
// shows, and Ctrl+Z/Ctrl+Y. Adding, removing, pages and the history itself stay on the panel, which checks every message
// (devices/customLayout.ts: only moves and sizes of the widgets that are there, inside the raster) before it writes.
// Plain data and shape checks, no host and no bridge. The page's own part lives in preview-edit/ and is loaded only in
// the preview role (remoteMain.tsx, rulings R35/R36): a phone or tablet never loads it. Device code imports only the
// types of this file.
import type { ComponentType } from "react";
import type { Page } from "../types";

/** What the page in the frame sends while editing. `pages` is the whole layout as the page has it after a move. */
export type PreviewEditEvent =
  | { t: "layout"; layoutId: string; pages: Page[] }
  | { t: "configure"; widgetId: string }
  | { t: "page"; index: number }
  | { t: "history"; step: "undo" | "redo" };

/** Whether the device centre edits, and the page it asked for (counted, so the same page can be asked for again). */
export interface PreviewEditState { on: boolean; page: { index: number; seq: number } | null }

/** What App renders while editing (preview-edit/previewEditing.tsx): it shows the page asked for, tells the page shown
 * and sends Ctrl+Z/Ctrl+Y. */
export interface PreviewEditBridgeProps {
  page: PreviewEditState["page"];
  index: number;
  count: number;
  goToPage(index: number): void;
  send(event: PreviewEditEvent): void;
}

/** The page's editing, as the preview-only module makes it (remoteMain.tsx hands it to RemoteApp). */
export interface PreviewEditing {
  get(): PreviewEditState;
  subscribe(listener: () => void): () => void;
  send(event: PreviewEditEvent): void;
  Bridge: ComponentType<PreviewEditBridgeProps>;
}

/** What App on the page gets (remote/RemoteApp.tsx). */
export interface PreviewEdit extends PreviewEditState {
  send(event: PreviewEditEvent): void;
  Bridge: ComponentType<PreviewEditBridgeProps>;
}

const record = (data: unknown): data is Record<string, unknown> => !!data && typeof data === "object" && !Array.isArray(data);
const text = (value: unknown, max: number): value is string => typeof value === "string" && value.length >= 1 && value.length <= max;
const index = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < 100;

/** The panel's side: one of the known messages with fields of the right type, else null. The pages themselves are
 * checked by the device centre against the layout (customLayout.ts, checkFrameLayout). The page's side of `{t:"edit"}`
 * is in preview-edit/previewEditing.tsx. */
export function parseEditEvent(data: unknown): PreviewEditEvent | null {
  if (!record(data)) return null;
  if (data.t === "layout" && text(data.layoutId, 64) && Array.isArray(data.pages)) return { t: "layout", layoutId: data.layoutId, pages: data.pages as Page[] };
  if (data.t === "configure" && text(data.widgetId, 64)) return { t: "configure", widgetId: data.widgetId };
  if (data.t === "page" && index(data.index)) return { t: "page", index: data.index };
  if (data.t === "history" && (data.step === "undo" || data.step === "redo")) return { t: "history", step: data.step };
  return null;
}
