// "Neu vom PC": the widgets added on the PC since a device got its own pages, each offered once ("Hinzufügen" puts a copy
// on this device, "Ignorieren" remembers it). Nothing while there is none.
import "../locales/en-remote-pc";
import "./parts.css";
import { evenRow } from "../evenRow";
import { t } from "../i18n";
import type { Widget } from "../types";
import { WidgetIcon } from "../widgets";
import { widgetName } from "./HiddenWidgets";

export function NewFromPc({ widgets, onAdd, onIgnore }: { widgets: readonly Widget[]; onAdd: (widget: Widget) => void; onIgnore: (widget: Widget) => void }) {
  if (!widgets.length) return null;
  // How wide its two buttons have to be in this language (parts.css).
  const room = evenRow([t("Hinzufügen"), t("Ignorieren")]);
  return <div className="device-new-from-pc" role="group" aria-label={t("Neu vom PC")}>
    <strong>{t("Neu vom PC")}</strong>
    <small>{t("Am PC kamen Widgets dazu. Dieses Layout hat eigene Seiten und nimmt sie nur auf, wenn du willst.")}</small>
    <ul>
      {widgets.map((widget) => {
        const name = widgetName(widget);
        return <li key={widget.id} style={room}>
          <span className="device-new-name"><WidgetIcon kind={widget.kind} />{name}</span>
          <button className="secondary-button" aria-label={t("„{widget}“ hinzufügen", { widget: name })} onClick={() => onAdd(widget)}>{t("Hinzufügen")}</button>
          <button className="secondary-button" aria-label={t("„{widget}“ ignorieren", { widget: name })} onClick={() => onIgnore(widget)}>{t("Ignorieren")}</button>
        </li>;
      })}
    </ul>
  </div>;
}
