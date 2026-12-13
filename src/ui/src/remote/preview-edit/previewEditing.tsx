// The phone page's part of editing a device layout in the device centre's preview (task 19b). Loaded only in the
// preview role, by a dynamic import in remoteMain.tsx (rulings R35/R36: this folder is reserved for preview-only code,
// which the phone page's start budget leaves out): a phone or tablet never loads or runs it (previewOnly.test.tsx).
//
// It hears the panel's `{t:"edit", on, page?}` (from the parent window of this origin only, through the preview
// transport) before the interface starts, so a page that loads while editing is on edits at once. While editing, App
// renders the Bridge: it shows the page the panel asks for once that page is there, tells the panel the page shown (the
// library adds to it) and sends Ctrl+Z/Ctrl+Y as the panel's history. Moves come from App's grid (layout target). What
// the page sends goes to its parent, to its own origin only; the panel checks all of it (preview/previewHost.ts).
import { useEffect, useEffectEvent, useRef } from "react";
import type { HostTransport } from "../../transportTypes";
import type { PreviewEditBridgeProps, PreviewEditEvent, PreviewEditing, PreviewEditState } from "../previewEdit";

type Page = Pick<Window, "parent" | "location">;

/** The panel's `{t:"edit", on, page?}`, else null. */
export function parseEditFrame(data: unknown): { on: boolean; page?: number } | null {
  const frame = data as { t?: unknown; on?: unknown; page?: unknown } | null;
  if (!frame || typeof frame !== "object" || frame.t !== "edit" || typeof frame.on !== "boolean") return null;
  if (frame.page === undefined) return { on: frame.on };
  return Number.isInteger(frame.page) && (frame.page as number) >= 0 && (frame.page as number) < 100 ? { on: frame.on, page: frame.page as number } : null;
}

export function attachPreviewEditing(transport: Pick<HostTransport, "onMessage">, page: Page = window): PreviewEditing {
  let state: PreviewEditState = { on: false, page: null };
  const listeners = new Set<() => void>();
  transport.onMessage((data) => {
    const edit = parseEditFrame(data);
    if (!edit) return;
    state = { on: edit.on, page: edit.page === undefined ? state.page : { index: edit.page, seq: (state.page?.seq ?? 0) + 1 } };
    for (const listener of [...listeners]) listener();
  });
  // Not in a frame: nobody to tell (as the preview transport).
  const framed = page.parent !== (page as unknown);
  return {
    get: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    send: (event: PreviewEditEvent) => { if (framed) page.parent.postMessage(event, page.location.origin); },
    Bridge: PreviewEditBridge,
  };
}

export function PreviewEditBridge({ page, index, count, goToPage, send }: PreviewEditBridgeProps) {
  // The page asked for, kept until it is there (a page just added comes with the next profile).
  const asked = useRef<number | null>(null);
  const askedIndex = page?.index, askedSeq = page?.seq;
  useEffect(() => { if (askedIndex !== undefined) asked.current = askedIndex; }, [askedIndex, askedSeq]);
  const show = useEffectEvent(() => {
    if (asked.current !== null && asked.current < count) { const at = asked.current; asked.current = null; goToPage(at); }
  });
  useEffect(() => { show(); }, [askedSeq, count]);
  const tell = useEffectEvent(() => send({ t: "page", index }));
  useEffect(() => { tell(); }, [index]);
  const step = useEffectEvent((which: "undo" | "redo") => send({ t: "history", step: which }));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || (event.target as Element | null)?.closest?.("input, textarea, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      const which = key === "y" || (key === "z" && event.shiftKey) ? "redo" : key === "z" ? "undo" : null;
      if (!which) return;
      event.preventDefault();
      step(which);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
