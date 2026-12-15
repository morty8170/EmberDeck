// The tools while a device layout is edited in the preview (useDeviceLayoutEditor.ts): undo and redo, "Verwerfen",
// adding widgets (the widget library, onto this layout only), pages and "Fertig", the same steps and words as the
// panel's layout editor (shell/Dock.tsx); plus the library and a widget's settings (opened by its gear in the preview)
// working on the device's own pages. Ctrl+Z and Ctrl+Y work here as in the panel's editor; in the preview the page
// sends them (remote/previewEdit.ts).
import "../locales/en-remote-pc";
import { useEffect, useRef, useState } from "react";
import { Check, LayoutDashboard, Plus, Redo2, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { useDeckActions, useHistory } from "../DeckContext";
import { maxDeviceLayoutPages } from "../deviceLayouts";
import { WidgetLibrary, WidgetSettings } from "../dialogs";
import { t } from "../i18n";
import type { DeviceEditor } from "./useDeviceLayoutEditor";

/** A second tap within 3.5 s confirms (as in the panel's editor). Another `page` disarms it: the second tap must mean the
 * page it was armed on. */
function useTwoStep(page: number): [boolean, (run: () => void) => void] {
  const [armed, setArmed] = useState<number | null>(null);
  useEffect(() => {
    if (armed === null) return;
    const timer = window.setTimeout(() => setArmed(null), 3500);
    return () => window.clearTimeout(timer);
  }, [armed]);
  const live = armed === page;
  return [live, (run) => { if (live) { setArmed(null); run(); } else setArmed(page); }];
}

export function DeviceEditTools({ editor }: { editor: DeviceEditor }) {
  const { undo, redo } = useDeckActions();
  const history = useHistory();
  const { target, pages, page } = editor;
  const [discarding, discard] = useTwoStep(page);
  const [removing, remove] = useTwoStep(page);
  const shown = pages[page];
  // Editing just began ("Anpassen", "In der Vorschau bearbeiten"): the focus moves to these tools.
  const toolbar = useRef<HTMLDivElement>(null);
  useEffect(() => { toolbar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || (event.target as Element | null)?.closest?.("input, textarea, [contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
      else if (key === "y" || (key === "z" && event.shiftKey)) { event.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
  const configuring = editor.configuring ? pages.flatMap((pg) => pg.widgets.map((w) => ({ page: pg, widget: w }))).find((x) => x.widget.id === editor.configuring) : undefined;
  return <>
    <div ref={toolbar} className="device-edit-tools" role="toolbar" aria-label={t("Layout bearbeiten")}>
      <button className="icon-button" aria-label={t("Rückgängig")} title={t("Rückgängig")} disabled={!history.past.length} onClick={undo}><Undo2 size={20} aria-hidden="true" /></button>
      <button className="icon-button" aria-label={t("Wiederholen")} title={t("Wiederholen")} disabled={!history.future.length} onClick={redo}><Redo2 size={20} aria-hidden="true" /></button>
      {/* Back to the pages as they were when this editing began. */}
      <button className={`secondary-button ${discarding ? "danger-action" : ""}`} disabled={!editor.changed}
        aria-label={discarding ? t("Alle Änderungen wirklich verwerfen") : t("Alle Änderungen dieser Bearbeitung verwerfen")}
        onClick={() => discard(editor.discard)}><RotateCcw size={18} aria-hidden="true" />{discarding ? t("Wirklich?") : t("Verwerfen")}</button>
      {/* Short words as in the panel's editor (the full name for screen readers), so the tools fit one row. */}
      <button className="secondary-button" aria-label={t("Widget hinzufügen")} onClick={() => editor.setLibrary(true)}><Plus size={18} aria-hidden="true" />{t("Widget")}</button>
      <button className="secondary-button" aria-label={t("Seite hinzufügen")} disabled={pages.length >= maxDeviceLayoutPages} onClick={editor.addPage}><LayoutDashboard size={18} aria-hidden="true" />{t("Seite")}</button>
      {pages.length > 1 && <button className={`secondary-button ${removing ? "danger-action" : ""}`} aria-label={removing ? t("Seite wirklich löschen") : t("Seite löschen")}
        onClick={() => shown?.widgets.length ? remove(editor.removePage) : editor.removePage()}>
        <Trash2 size={18} aria-hidden="true" />{removing ? t("Wirklich?") : t("Löschen")}</button>}
      <button className="primary-button" onClick={editor.end}><Check size={18} aria-hidden="true" />{t("Fertig")}</button>
    </div>
    {editor.library && target && shown && <WidgetLibrary target={target} pageId={shown.id} onClose={() => editor.setLibrary(false)} onPage={editor.showPage} />}
    {configuring && target && <WidgetSettings key={configuring.widget.id} target={target} pageId={configuring.page.id} widget={configuring.widget}
      onClose={() => editor.setConfiguring(null)} onPage={editor.showPage} />}
  </>;
}
