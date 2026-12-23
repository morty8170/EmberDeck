// "Ausblenden" for one device (decision A5): the widgets of the PC's Start dashboard, each with a switch whether this
// device shows it. The layout stays automatic, so a widget added on the PC appears on the device by itself. Arranging it
// ("Gestalten") gives the device pages of its own instead.
import "../locales/en-devices35";
import "../locales/en-remote-pc";
import "./parts.css";
import { useId } from "react";
import { Toggle } from "../dialogs/controls";
import { t } from "../i18n";
import { widgetCatalog } from "../profile";
import { pcOnlyReason } from "../remote/grants";
import { widgetAvailability, type DeviceGrants } from "../remote/remoteSupport";
import type { Scope } from "../remote/scopes";
import type { Page, Widget } from "../types";

/** What the person calls a widget: its own title, else the name of its kind. */
export const widgetName = (widget: Widget) => widget.config.title?.trim() || t(widgetCatalog[widget.kind]?.name ?? widget.kind);

/** Why a widget shows a calm surface on this device instead of itself (remote/remoteSupport.ts), or nothing; a part that
 * stays on the PC with the same short reason the device shows (remote/grants.ts). */
function availabilityNote(widget: Widget, scopes: readonly Scope[], grants: DeviceGrants) {
  const shown = widgetAvailability(widget, scopes, grants);
  if (shown === "pc-only") return t("{reason}. {detail}", { reason: t("Auf dem PC verfügbar"), detail: t(pcOnlyReason) });
  return shown === "not-shared" ? t("Für dieses Gerät nicht freigegeben") : undefined;
}

export function HiddenWidgets({ pages, hidden, scopes, grants = {}, pcShows = true, onToggle }: {
  /** The PC's Start pages (profile.layouts.standard). */
  pages: readonly Page[];
  hidden: readonly string[];
  scopes: readonly Scope[];
  /** The rights the device holds (the tier "Programme und Shortcuts starten" and each right of its own, from "Bedienen"
   * on). */
  grants?: DeviceGrants;
  /** Whether the PC shows a dashboard of its own (every usage but "nur Handy & Tablet"). */
  pcShows?: boolean;
  onToggle: (widgetId: string, hide: boolean) => void;
}) {
  const listId = useId();
  const all = pages.flatMap((page) => page.widgets);
  const count = all.filter((widget) => hidden.includes(widget.id)).length;
  const summary = count === 0 ? t("Ausgeblendet: keine Widgets") : count === 1 ? t("Ausgeblendet: 1 Widget") : t("Ausgeblendet: {n} Widgets", { n: count });
  return <details className="mode-more device-hidden">
    <summary aria-controls={listId}>{summary}</summary>
    <p className="muted">{pcShows ? t("Was du hier ausschaltest, zeigt nur dieses Gerät nicht. Neue Widgets vom PC erscheinen von selbst.") : t("Was du hier ausschaltest, zeigt nur dieses Gerät nicht.")}</p>
    <div id={listId} className="device-hidden-list" role="group" aria-label={t("Auf diesem Gerät zeigen")}>
      {all.length === 0 && <p className="muted">{pcShows ? t("Das Start-Dashboard hat noch keine Widgets.") : t("Hier gibt es noch keine Widgets.")}</p>}
      {pages.map((page, index) => page.widgets.length > 0 && <div key={page.id} className="device-hidden-page">
        {pages.length > 1 && <span className="field-label">{page.name || t("Seite {v}", { v: index + 1 })}</span>}
        {page.widgets.map((widget) => <Toggle key={widget.id} label={widgetName(widget)} detail={availabilityNote(widget, scopes, grants)}
          checked={!hidden.includes(widget.id)} onChange={(show) => onToggle(widget.id, !show)} />)}
      </div>)}
    </div>
  </details>;
}
