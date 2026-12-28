// "Ganzes Widget": how its parts stand, and what goes beyond this one card: keep it as a template, save it as a file.
import "../../locales/en-editors";
import { ArrowLeft, Download, Save } from "lucide-react";
import type { CustomWidget } from "../../custom";
import { t } from "../../i18n";
import { linksToShorten } from "../../widgetShare";
import { Choices } from "../controls";

export const templateLimit = 40;
const bars = (n: number, down = false) => <span className="we-arrange" data-down={down || undefined}>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>;

export interface WidgetDetailProps {
  custom: CustomWidget;
  empty: boolean;
  templates: number;
  onLayout: (layout: CustomWidget["layout"], columns?: number) => void;
  onKeep: () => void;
  onExport: () => void;
  onBack: () => void;
}
export function WidgetDetail({ custom, empty, templates, onLayout, onKeep, onExport, onBack }: WidgetDetailProps) {
  const links = linksToShorten(custom), room = templates < templateLimit;
  return <div className="we-detail">
    <header><button type="button" className="we-icon we-back" aria-label={t("Zurück zur Auswahl")} title={t("Zurück zur Auswahl")} onClick={onBack}><ArrowLeft size={22} aria-hidden="true" /></button><h2>{t("Ganzes Widget")}</h2></header>
    <div className="we-body">
      <h3>{t("Anordnung")}</h3>
      <Choices label={t("Anordnung")} value={custom.layout} onChange={(layout) => onLayout(layout, custom.columns)} options={[{ id: "row", label: t("Nebeneinander"), picture: bars(3) }, { id: "column", label: t("Untereinander"), picture: bars(3, true) }, { id: "grid", label: t("Raster"), picture: <span className="we-arrange" data-grid=""><i /><i /><i /><i /></span> }]} />
      {custom.layout === "grid" && <><h3>{t("Spalten")}</h3><Choices label={t("Spalten")} value={custom.columns ?? 2} columns={5} onChange={(columns) => onLayout("grid", columns)} options={[1, 2, 3, 4, 6].map((n) => ({ id: n, label: String(n) }))} /></>}
      <p className="we-hint">{t("Passt es so nicht auf die Karte, ordnet EmberDeck die Teile von selbst.")}</p>
      <h3>{t("Wiederverwenden")}</h3>
      <button type="button" className="we-quiet" disabled={empty || !room} onClick={onKeep}><Save size={20} aria-hidden="true" />{t("Als Vorlage merken")}</button>
      {!room && <p className="we-hint">{t("Du hast schon {n} Vorlagen, mehr passen nicht. Lösche erst eine.", { n: templateLimit })}</p>}
      <button type="button" className="we-quiet" disabled={empty} onClick={onExport}><Download size={20} aria-hidden="true" />{t("Als Datei sichern")}</button>
      {links > 0 && <p className="we-hint">{t("In der Datei werden Webadressen gekürzt (betrifft {n}): Parameter nach „?“, Anker nach „#“ und Anmeldedaten fallen weg.", { n: links })}</p>}
    </div>
  </div>;
}
