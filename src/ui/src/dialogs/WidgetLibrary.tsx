// The widget library: search, the templates from the widget builder, and what still fits on the page. It adds to a
// page of its layout target (layoutTarget.ts): the panel's pages of `mode` unless another target is given.
import { useEffect, useRef, useState } from "react";
import { FilePlus2, Plus, Trash2 } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { freePosition, minSize, newWidget, uid, widgetCatalog } from "../profile";
import { addToPage, fitsOnPage, largestFree, rasterSize, rasterStep, rasterUnit } from "../layoutEdit";
import { changePage, type LayoutTarget } from "../layoutTarget";
import type { Mode, Page, Profile, Widget, WidgetKind } from "../types";
import { WidgetIcon } from "../widgets";
import { searchItems } from "../search";
import { lastInputWasTouch } from "../inputKind";
import { locale, t } from "../i18n";
import { Dialog } from "./Dialog";
import { usePanelTarget } from "./raster";

export function WidgetLibrary({
  mode = "standard",
  target: given,
  pageId,
  onClose,
  onPage,
}: {
  /** The panel view whose pages the library adds to when no target is given. */
  mode?: Mode;
  /** The layout the library adds to (a device's own pages); default the panel's pages of `mode`. */
  target?: LayoutTarget;
  pageId: string;
  onClose: () => void;
  /** Shows the page with this index (after a widget was put on a new page). */
  onPage?: (index: number) => void;
}) {
  const { update, toast } = useDeckActions();
  const profile = useProfile();
  const panel = usePanelTarget(mode);
  const target = given ?? panel;
  const { raster } = target;
  const step = rasterStep(raster);
  const pageCount = target.pages.length;
  const canAddPage = pageCount < 12;
  /** A new page right after this one (named by its number when it is written). */
  // The raster of this target's pages (fine pages: 24 × 12, gridUnit.ts); new widgets and pages get it too.
  const unit = rasterUnit(raster);
  const insertPage = (at: number, widgets: Widget[]) => target.write((pages) => {
    const next: Page[] = [...pages];
    next.splice(at, 0, { id: uid(), name: t("Seite {v}", { v: pages.length + 1 }), widgets, ...(unit.fine ? { fine: true as const } : {}) });
    return next;
  });
  /** Full page: the widget goes onto a new page right after this one, which is then shown. */
  const addOnNewPage = (kind: WidgetKind, config?: Widget["config"]) => {
    if (!canAddPage) { toast(t("Höchstens 12 Seiten. Ein Widget verkleinern oder entfernen.")); return; }
    const widget = newWidget(kind, 0, 0, unit);
    if (config) widget.config = structuredClone(config);
    const spec = widgetCatalog[kind];
    const min = minSize(kind, unit);
    Object.assign(widget, freePosition([], widget.w, widget.h, min.w, min.h, step, unit) ?? { x: 0, y: 0 });
    const at = target.pages.findIndex((p) => p.id === pageId) + 1;
    insertPage(at, [widget]);
    onPage?.(at);
    toast(t("Neue Seite {v} mit „{name}“ angelegt. Wische zwischen den Seiten.", { v: at + 1, name: spec.name }));
    onClose();
  };
  const newEmptyPage = () => {
    if (!canAddPage) return;
    const at = target.pages.findIndex((p) => p.id === pageId) + 1;
    insertPage(at, []);
    onPage?.(at);
    onClose();
  };
  type Template = NonNullable<Profile["settings"]["widgetTemplates"]>[number];
  // A template can be taken back: it goes at once, and the message offers Undo (DESIGN_SYSTEM.md, "Bestätigungen").
  const removeTemplate = (template: Template) => {
    const index = (profile.settings.widgetTemplates ?? []).findIndex((x) => x.id === template.id);
    const copy = structuredClone(template);
    update((p) => { p.settings.widgetTemplates = (p.settings.widgetTemplates ?? []).filter((x) => x.id !== template.id); });
    toast(t("Vorlage „{name}“ gelöscht.", { name: template.name }), { label: t("Rückgängig"), run: () => update((p) => {
      const list = [...(p.settings.widgetTemplates ?? [])];
      if (list.some((x) => x.id === copy.id)) return;
      list.splice(Math.min(index, list.length), 0, copy);
      p.settings.widgetTemplates = list;
    }) });
  };
  const add = (kind: WidgetKind, config?: Widget["config"]) => {
    const page = target.pages.find((p) => p.id === pageId)!;
    const widget = newWidget(kind, 0, 0, unit);
    if (config) widget.config = structuredClone(config);
    // In portrait a widget that would be hidden there goes onto a new page as well, so it is seen right away.
    const widgets = addToPage(page.widgets, widget, raster, step);
    if (!widgets) { addOnNewPage(kind, config); return; }
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets })));
    onClose();
  };
  // Show up front what fits: the largest free area of the page, and per widget whether it fits there
  // (each widget is placed at the largest size that fits, down to its minimum).
  const current = target.pages.find((p) => p.id === pageId)!;
  // In cells of the raster shown (coarse: two profile columns are one; portrait: the computed portrait places).
  const largest = largestFree(current.widgets, raster);
  const fits = (kind: WidgetKind) => fitsOnPage(current.widgets, newWidget(kind, 0, 0, unit), raster, step);
  const [query, setQuery] = useState("");
  // The search takes the focus only when the library was opened with the mouse or the keyboard, not by touch. After the
  // Dialog's own focus (an autoFocus attribute lost against it), like the Cancel button of ConfirmActions.
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (lastInputWasTouch()) return;
    const timer = window.setTimeout(() => searchField.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  // Alphabetical in the interface language; the search also matches descriptions, typos and other words.
  const alphabetical = (Object.keys(widgetCatalog) as WidgetKind[]).sort((a, b) => widgetCatalog[a].name.localeCompare(widgetCatalog[b].name, locale()));
  const kinds = searchItems(alphabetical, query, (kind) => `${widgetCatalog[kind].name} ${widgetCatalog[kind].description} ${kind}`);
  return (
    <Dialog
      icon={<Plus size={24} />}
      title={t("Dein Dashboard erweitern")}
      subtitle={t("Jedes Widget lässt sich mehrfach hinzufügen und einzeln konfigurieren.")}
      onClose={onClose}
      wide
    >
      <label className="field library-search">
        <span className="sr-only">{t("Widgets durchsuchen")}</span>
        <input ref={searchField} type="search" value={query} placeholder={t("Widget suchen, z. B. Uhr, Lautstärke, Discord …")} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {/* Said once up here; a card that goes onto a new page only carries the same calm symbol. */}
      {largest ? <p className="library-free">{t("Größte freie Fläche:")}{" "}{largest.w} × {largest.h}{t(". Widgets passen sich an, soweit es geht. Was hier nicht mehr passt, kommt auf eine neue Seite.")} <FilePlus2 size={16} className="library-new-page" aria-hidden="true" /></p>
        : <div className="library-full">
          <p><strong>{t("Diese Seite ist voll.")}</strong> {" "}{t("Tippe ein Widget an, dann kommt es auf eine neue Seite. Zwischen den Seiten wischst du nach links und rechts.")} <FilePlus2 size={16} className="library-new-page" aria-hidden="true" /></p>
          <button className="secondary-button" disabled={!canAddPage} onClick={newEmptyPage}><Plus size={18} />{t("Leere Seite anlegen")}</button>
        </div>}
      {!!profile.settings.widgetTemplates?.length && <>
        <h3>{t("Deine Vorlagen aus dem Baukasten")}</h3>
        <div className="library-grid">
          {profile.settings.widgetTemplates.map((tpl) => <div key={tpl.id} className="library-card template-card">
            <button className="template-add" disabled={!fits("custom") && !canAddPage} onClick={() => add("custom", { title: tpl.name, custom: tpl.custom })}>
              <span className="library-icon"><WidgetIcon kind="custom" /></span><strong>{tpl.name}</strong><span>{t("{n} Bausteine", { n: tpl.custom.blocks.length })}</span><Plus size={18} />
            </button>
            <button className="icon-button small" aria-label={t("Vorlage {name} löschen", { name: tpl.name })} onClick={() => removeTemplate(tpl)}><Trash2 size={16} /></button>
          </div>)}
        </div>
        <h3>{t("Alle Widgets")}</h3>
      </>}
      {!kinds.length && <p className="muted">{t("Kein Widget passt zu „{query}“.", { query })}</p>}
      <div className="library-grid">
        {kinds.map((kind) => {
          const spec = widgetCatalog[kind];
          const ok = fits(kind);
          return (
            <button
              className="library-card"
              key={kind}
              disabled={!ok && !canAddPage}
              onClick={() => add(kind)}
            >
              <span className="library-icon">
                <WidgetIcon kind={kind} />
              </span>
              <strong>{spec.name}</strong>
              <span>{spec.description}</span>
              {spec.needs && <span className="library-needs">{t("Optional: {what}", { what: spec.needs })}</span>}
              {!ok && (canAddPage
                ? <span className="library-fit new-page" title={t("Kommt auf eine neue Seite")}><FilePlus2 size={18} aria-hidden="true" /><span className="sr-only">{t("Kommt auf eine neue Seite")}</span></span>
                : <span className="library-fit">{t("Braucht mindestens {minW} × {minH}", { minW: Math.ceil(spec.minW / rasterSize(raster).scale), minH: spec.minH })}</span>)}
              <Plus size={18} />
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
