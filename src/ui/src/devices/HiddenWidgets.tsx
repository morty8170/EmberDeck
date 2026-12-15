// "Ausblenden" for one device (decision A5): the widgets of the PC's Start dashboard, each with a switch whether this
// device shows it. The layout stays automatic, so a widget added on the PC appears on the device by itself. The same
// change is a tap in the preview ("Auf diesem Gerät ausblenden", DeviceCenter.tsx); this list is the way for the
// keyboard and screen readers, and the way back for a hidden widget.
import "../locales/en-remote-pc";
import { useId } from "react";
import { Toggle } from "../dialogs/controls";
import { t } from "../i18n";
import { widgetCatalog } from "../profile";
import { pcOnlyReasons } from "../remote/grants";
import { widgetAvailability } from "../remote/remoteSupport";
import type { Scope } from "../remote/scopes";
import type { Page, Widget } from "../types";

/** What the person calls a widget: its own title, else the name of its kind. */
export const widgetName = (widget: Widget) => widget.config.title?.trim() || t(widgetCatalog[widget.kind]?.name ?? widget.kind);

/** Why a widget shows a calm surface on this device instead of itself (remote/remoteSupport.ts), or nothing; a widget
 * that stays on the PC by design with the same short reason the device shows (remote/grants.ts). */
function availabilityNote(widget: Widget, scopes: readonly Scope[], launch: boolean, pcActions: boolean) {
  const shown = widgetAvailability(widget, scopes, launch, pcActions);
  if (shown === "pc-only") {
    const reason = pcOnlyReasons[widget.kind];
    return reason ? t("{reason}. {detail}", { reason: t("Auf dem PC verfügbar"), detail: t(reason) }) : t("Auf dem PC verfügbar");
  }
  return shown === "not-shared" ? t("Für dieses Gerät nicht freigegeben") : undefined;
}

export function HiddenWidgets({ pages, hidden, scopes, launch = false, pcActions = false, onToggle }: {
  /** The PC's Start pages (profile.layouts.standard). */
  pages: readonly Page[];
  hidden: readonly string[];
  scopes: readonly Scope[];
  /** The device has the tier "Programme starten" / the grant "PC-Aktionen" (with "Bedienen"). */
  launch?: boolean;
  pcActions?: boolean;
  onToggle: (widgetId: string, hide: boolean) => void;
}) {
  const listId = useId();
  const all = pages.flatMap((page) => page.widgets);
  const count = all.filter((widget) => hidden.includes(widget.id)).length;
  const summary = count === 0 ? t("Ausgeblendet: keine Widgets") : count === 1 ? t("Ausgeblendet: 1 Widget") : t("Ausgeblendet: {n} Widgets", { n: count });
  return <details className="mode-more device-hidden">
    <summary aria-controls={listId}>{summary}</summary>
    <p className="muted">{t("Was du hier ausschaltest, zeigt nur dieses Gerät nicht. Neue Widgets vom PC erscheinen von selbst.")}</p>
    <div id={listId} className="device-hidden-list" role="group" aria-label={t("Auf diesem Gerät zeigen")}>
      {all.length === 0 && <p className="muted">{t("Das Start-Dashboard hat noch keine Widgets.")}</p>}
      {pages.map((page, index) => page.widgets.length > 0 && <div key={page.id} className="device-hidden-page">
        {pages.length > 1 && <span className="field-label">{page.name || t("Seite {v}", { v: index + 1 })}</span>}
        {page.widgets.map((widget) => <Toggle key={widget.id} label={widgetName(widget)} detail={availabilityNote(widget, scopes, launch, pcActions)}
          checked={!hidden.includes(widget.id)} onChange={(show) => onToggle(widget.id, !show)} />)}
      </div>)}
    </div>
  </details>;
}
