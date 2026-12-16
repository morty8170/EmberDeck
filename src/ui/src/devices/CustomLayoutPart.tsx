// The own layout of a device in the device centre's side panel (decision A5, task 19b), always reversible: "Anpassen"
// copies the arrangement shown (an automatic layout) into own pages and starts editing them in the preview; "In der
// Vorschau bearbeiten" edits them again; "Wieder automatisch" saves the profile as a profile slot first, then follows the
// Start dashboard again (and offers "Rückgängig"); "Neu vom PC" offers widgets added on the PC once ("hinzufügen" puts a
// copy on this layout, "ignorieren" remembers them); "Layout übernehmen von …" copies another layout's pages (new ids,
// "Rückgängig"). The panel's own pages never change; everything goes into the device layout (deviceLayoutEdit.ts).
import "../locales/en-remote-pc";
import { useEffect, useId, useRef, useState } from "react";
import { Copy, LayoutTemplate, PencilRuler, RotateCcw } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { maxDeviceLayoutPages, resolveDeviceLayout, shownDeviceLayout } from "../deviceLayouts";
import { locale, t } from "../i18n";
import { setupBackup } from "../shell/tourRuns";
import type { DeviceLayout, Profile, Widget } from "../types";
import { WidgetIcon } from "../widgets";
import { addPanelWidget, copyPages, customizedPages, makeCustom, newPanelWidgets, panelUnit, standardWidgetIds, withSeen } from "./customLayout";
import type { DeviceEdit } from "./deviceLayoutEdit";
import { widgetName } from "./HiddenWidgets";
import type { DeviceEditor } from "./useDeviceLayoutEditor";

/** What "Layout übernehmen" and "Wieder automatisch" change of a layout, to put back with "Rückgängig". */
type Own = Pick<DeviceLayout, "mode" | "pages" | "seenPanelWidgets" | "columns">;
const ownOf = (layout: DeviceLayout | null): Own | null => layout && structuredClone({ mode: layout.mode, pages: layout.pages, seenPanelWidgets: layout.seenPanelWidgets, columns: layout.columns });
function putBack(layout: DeviceLayout, own: Own | null) {
  layout.mode = own?.mode ?? "auto";
  for (const key of ["pages", "seenPanelWidgets", "columns"] as const) {
    const value = own?.[key];
    if (value === undefined) delete layout[key]; else (layout as unknown as Record<string, unknown>)[key] = structuredClone(value);
  }
}

/** "Anpassen": copies the arrangement shown into own pages of the device's layout and starts editing them in the preview. */
export function customizeLayout(profile: Profile, device: RemoteDeviceInfo, layout: DeviceLayout | null, edit: DeviceEdit, editor: DeviceEditor) {
  const shown = layout ?? shownDeviceLayout({ ...profile, deviceLayouts: [] }, device.form);
  const pages = customizedPages(profile, shown);
  const id = edit.changeLayout((l) => makeCustom(l, pages, standardWidgetIds(profile), profile.settings.columns));
  if (id) editor.begin(id, pages);
}

/** "Layout anpassen" in the settings: an own layout is edited at once ("In der Vorschau bearbeiten"), an automatic one is
 * copied first ("Anpassen"), so the panel's pages and the automatic arrangement never change by the editing. */
export function editDeviceLayout(profile: Profile, device: RemoteDeviceInfo, layout: DeviceLayout | null, edit: DeviceEdit, editor: DeviceEditor) {
  if (layout?.mode === "custom") editor.begin(layout.id);
  else customizeLayout(profile, device, layout, edit, editor);
}

export function CustomLayoutPart({ device, layout, edit, editor }: {
  device: RemoteDeviceInfo; layout: DeviceLayout | null; edit: DeviceEdit; editor: DeviceEditor;
}) {
  const profile = useProfile();
  const { run, toast } = useDeckActions();
  const [copying, setCopying] = useState(false);
  // "Wieder automatisch" runs once at a time: a second click while the backup is being saved makes no second one.
  const [backingUp, setBackingUp] = useState(false);
  const backup = useRef(false);
  const listId = useId();
  const custom = layout?.mode === "custom";
  const others = (profile.deviceLayouts ?? []).filter((l) => l.id !== layout?.id);
  const fresh = newPanelWidgets(profile, layout);
  const columns = profile.settings.columns;
  // After "Fertig" the focus goes back to where editing is started again.
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editor.editing);
  useEffect(() => {
    if (wasEditing.current && !editor.editing) editButton.current?.focus();
    wasEditing.current = editor.editing;
  }, [editor.editing]);

  const customize = () => customizeLayout(profile, device, layout, edit, editor);

  const backToAuto = async () => {
    if (!layout || !custom || backup.current) return;
    const { id, name } = layout;
    const kept = ownOf(layout);
    backup.current = true;
    setBackingUp(true);
    try {
      // The backup first, like before the setup runs again; without it nothing changes (run says why), the editing
      // included.
      const saved = await run("profiles.create", { name: t("{name}: eigene Seiten {value}", { name, value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }),
        profile: setupBackup(profile), auto: true });
      if (!saved) return;
      editor.end();
      edit.editLayout(id, (l) => { if (l.mode === "custom") putBack(l, { mode: "auto", columns: l.columns }); });
      // Automatic backups rotate (the newest five are kept), so the message does not promise more.
      toast(t("„{name}“ folgt wieder dem Start-Dashboard. Die eigenen Seiten liegen in einer automatischen Profil-Sicherung (die fünf neuesten bleiben).", { name }),
        { label: t("Rückgängig"), run: () => edit.editLayout(id, (l) => { if (l.mode === "auto") putBack(l, kept); }) });
    } finally {
      backup.current = false;
      setBackingUp(false);
    }
  };

  const copyOpener = useRef<HTMLButtonElement>(null);
  const copyFrom = (source: DeviceLayout) => {
    setCopying(false);
    // The list goes: the focus goes back to the button that opened it, never to the page's start.
    copyOpener.current?.focus({ preventScroll: true });
    const pages = copyPages(resolveDeviceLayout(profile, source));
    // The PC widgets the copied pages already took into account.
    const seen = source.mode === "custom" && source.seenPanelWidgets ? withSeen(profile, source.seenPanelWidgets, []) : standardWidgetIds(profile);
    const before = ownOf(layout);
    const id = edit.changeLayout((l) => makeCustom(l, pages, seen, columns));
    if (!id) return;
    if (editor.editing) editor.showPage(0);
    // "Rückgängig" only while the layout still holds what was copied: a later change (in the session or elsewhere) is
    // never dropped, the message then says so.
    const copied = JSON.stringify({ mode: "custom", pages, seen });
    toast(t("Seiten von „{name}“ übernommen.", { name: source.name }), { label: t("Rückgängig"), run: () => {
      let told = false;
      edit.editLayout(id, (l) => {
        if (JSON.stringify({ mode: l.mode, pages: l.pages, seen: l.seenPanelWidgets }) === copied) putBack(l, before);
        else if (!told) { told = true; queueMicrotask(() => toast(t("Seit dem Übernehmen wurde das Layout geändert. Damit nichts verloren geht, bleibt es so."))); }
      });
    } });
  };

  const addNew = (widget: Widget) => {
    if (!layout || !custom) return;
    const prefer = editor.editing ? editor.page : 0;
    const from = panelUnit(profile);
    const placed = addPanelWidget(resolveDeviceLayout(profile, layout), widget, editor.raster, prefer, from);
    if (!placed) { toast(t("Kein Platz: Alle {n} Seiten sind voll.", { n: maxDeviceLayoutPages })); return; }
    edit.editLayout(layout.id, (l) => {
      const again = l.mode === "custom" ? addPanelWidget(l.pages ?? [], widget, editor.raster, prefer, from) : null;
      if (!again) return;
      l.pages = again.pages;
      l.seenPanelWidgets = withSeen(profile, l.seenPanelWidgets, [widget.id]);
    });
    if (editor.editing && placed.page !== editor.page) editor.showPage(placed.page);
  };
  const ignoreNew = (widget: Widget) => {
    if (layout) edit.editLayout(layout.id, (l) => { l.seenPanelWidgets = withSeen(profile, l.seenPanelWidgets, [widget.id]); });
  };

  return <>
    {/* First, so it is seen: widgets added on the PC since, offered once. */}
    {fresh.length > 0 && <div className="device-new-from-pc" role="group" aria-label={t("Neu vom PC")}>
      <strong>{t("Neu vom PC")}</strong>
      <small>{t("Am PC kamen Widgets dazu. Dieses Layout hat eigene Seiten und nimmt sie nur auf, wenn du willst.")}</small>
      <ul>
        {fresh.map((widget) => {
          const name = widgetName(widget);
          return <li key={widget.id}>
            <span className="device-new-name"><WidgetIcon kind={widget.kind} />{name}</span>
            <button className="secondary-button" aria-label={t("„{widget}“ hinzufügen", { widget: name })} onClick={() => addNew(widget)}>{t("hinzufügen")}</button>
            <button className="secondary-button" aria-label={t("„{widget}“ ignorieren", { widget: name })} onClick={() => ignoreNew(widget)}>{t("ignorieren")}</button>
          </li>;
        })}
      </ul>
    </div>}
    {!custom
      ? <div className="device-custom-row">
        <button className="secondary-button" onClick={customize}><PencilRuler size={18} aria-hidden="true" />{t("Anpassen")}</button>
        <small>{t("Eigene Anordnung nur für dieses Layout, direkt in der Vorschau.")}</small>
      </div>
      : <div className="device-custom-row">
        {editor.editing
          ? <small role="status">{t("Du bearbeitest die Vorschau. „Fertig“ beendet das Bearbeiten.")}</small>
          : <button ref={editButton} className="secondary-button" onClick={() => editor.begin(layout!.id)}><PencilRuler size={18} aria-hidden="true" />{t("In der Vorschau bearbeiten")}</button>}
        <button className="secondary-button" disabled={backingUp} onClick={() => void backToAuto()}><RotateCcw size={18} aria-hidden="true" />{t("Wieder automatisch")}</button>
      </div>}
    {others.length > 0 && <div className="device-copy-from">
      <button ref={copyOpener} className="secondary-button" aria-expanded={copying} aria-controls={listId} onClick={() => setCopying(!copying)}>
        <Copy size={18} aria-hidden="true" />{t("Layout übernehmen von …")}</button>
      {copying && <div id={listId} className="device-copy-list" role="group" aria-label={t("Layout übernehmen von")}
        onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setCopying(false); copyOpener.current?.focus({ preventScroll: true }); } }}>
        <small>{t("Kopiert die Seiten in dieses Layout; gleich danach lässt es sich rückgängig machen.")}</small>
        {others.map((other) => {
          const mode = other.mode === "custom" ? t("Angepasst") : t("Automatisch");
          return <button key={other.id} className="secondary-button" aria-label={`${other.name}, ${mode}`} onClick={() => copyFrom(other)}>
            <LayoutTemplate size={18} aria-hidden="true" /><span><strong>{other.name}</strong><small>{mode}</small></span></button>;
        })}
      </div>}
    </div>}
  </>;
}
