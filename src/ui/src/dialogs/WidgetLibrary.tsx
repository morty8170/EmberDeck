// The widget library ("Dein Dashboard erweitern", rebuilt in 0.34). Left: search, categories and the list (symbols only,
// libraryCatalog.ts); right: the chosen widget live – the real card with the real data in the current theme, inert and
// scaled into the box at the size it gets here (LibraryPreview.tsx) – with size chips (librarySizes.ts), quick options
// (libraryOptions.ts) and, where an integration is missing, the way to set it up (librarySetup.ts). "Hinzufügen" places
// it with the rules as before: on this page where it fits, else on a new page that is then shown. On small and portrait
// screens the list comes first and a tap opens the preview as its own page with a back button.
// It adds to a page of its layout target (layoutTarget.ts): the panel's pages of `mode` unless another target is given.
// A phone or tablet layout (the device centre) gets the same list, sizes in its raster and options, but no live card:
// its cards look different on the device, and only the device centre's own preview draws them as there.
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronRight, FilePlus2, Plus, Settings2, Trash2 } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { newWidget, uid } from "../profile";
import { largestFree, rasterUnit } from "../layoutEdit";
import { changePage, type LayoutTarget } from "../layoutTarget";
import type { Mode, Page, Widget, WidgetConfig } from "../types";
import { WidgetIcon } from "../widgets";
import { lastInputWasTouch } from "../inputKind";
import { labels, msg, t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { useRadioGroup } from "../radioGroup";
import { ChoiceChips } from "./controls";
import { Dialog } from "./Dialog";
import { usePanelTarget } from "./raster";
import { categoryLabels, categoryOrder, filterEntries, groupEntries, libraryEntries, type CategoryId, type LibraryEntry, type Template } from "./libraryCatalog";
import { defaultSize, fitsAtAll, newPageWidget, placeNew, sizeOptions, type SizeId } from "./librarySizes";
import { choiceLabel, quickOptionsFor, withQuickOptions } from "./libraryOptions";
import { presenceFrom, presenceKey, setupState } from "./librarySetup";
import { LivePreview, PageMap, PreviewStandIn, useDashboardArea } from "./LibraryPreview";
import "./widgetLibrary.css";

const sizeLabels: Record<SizeId, string> = labels({ small: msg("Klein"), fit: msg("Passend"), medium: msg("Mittel"), large: msg("Groß") });
/** Time a choice has to stay before its live card is mounted (moving through the list with the arrow keys mounts none of
 * the widgets passed on the way). */
const settleMs = 180;
const previewId = "library-preview";

/** Two panes side by side: a landscape window with room for both; otherwise the list first and the preview as a page. */
const splitQuery = "(min-width: 900px) and (min-height: 560px) and (orientation: landscape)";
function useSplitLayout() {
  const [split, setSplit] = useState(() => window.matchMedia(splitQuery).matches);
  useEffect(() => {
    const list = window.matchMedia(splitQuery);
    const change = () => setSplit(list.matches);
    change();
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return split;
}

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
  const unit = rasterUnit(raster);
  const device = !!target.form;
  const pageCount = target.pages.length;
  // The Standby page is the only page of its target (maxPages 1): a widget without room there needs room made first.
  const singlePage = target.maxPages === 1;
  const canAddPage = pageCount < (target.maxPages ?? 12);
  const noRoomText = singlePage ? t("Auf dieser Seite ist dafür kein Platz. Ein Widget verkleinern oder entfernen.") : t("Höchstens 12 Seiten. Ein Widget verkleinern oder entfernen.");
  const current = target.pages.find((p) => p.id === pageId)!;
  const sizeTarget = useMemo(() => ({ widgets: current.widgets, raster, form: target.form }),
    // The raster is rebuilt with every render; its two values decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current.widgets, raster.portrait, raster.columns, target.form]);
  const split = useSplitLayout();
  const area = useDashboardArea(raster);
  const presence = presenceFrom(useSnapshot(presenceKey), profile.settings);

  /** A new page right after this one (named by its number when it is written), in this target's raster. */
  const insertPage = (at: number, widgets: Widget[]) => target.write((pages) => {
    const next: Page[] = [...pages];
    next.splice(at, 0, { id: uid(), name: t("Seite {v}", { v: pages.length + 1 }), widgets, ...(unit.fine ? { fine: true as const } : {}) });
    return next;
  });
  const newEmptyPage = () => {
    if (!canAddPage) return;
    const at = target.pages.findIndex((p) => p.id === pageId) + 1;
    insertPage(at, []);
    onPage?.(at);
    onClose();
  };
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

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryId | "all">("all");
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Small and portrait screens: the preview is a page of its own.
  const [detail, setDetail] = useState(false);
  const [chosenSizes, setChosenSizes] = useState<Record<string, SizeId>>({});
  const [chosenOptions, setChosenOptions] = useState<Record<string, Record<string, string>>>({});

  const entries = libraryEntries(profile.settings.widgetTemplates);
  const shown = filterEntries(entries, query, category);
  // The list's single Tab stop and the start of the arrow keys: the chosen entry while the list shows it, else the first.
  const active = shown.find((e) => e.id === chosenId) ?? shown[0];
  // Side by side the preview always shows the active entry; as a page, the one tapped.
  const entry: LibraryEntry | undefined = split ? active : detail ? entries.find((e) => e.id === chosenId) : undefined;
  const pageOpen = !split && detail && !!entry;

  // Which widgets still fit this page at their smallest size (the others carry the calm "new page" symbol).
  const fits = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const e of entries) if (!map.has(e.kind)) map.set(e.kind, fitsAtAll({ id: previewId, kind: e.kind, x: 0, y: 0, w: 1, h: 1, config: {} }, sizeTarget));
    return map;
    // The kinds never change; the page and its raster do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizeTarget]);

  // The widget as it would be added: its first configuration (a template's own), with the quick options chosen.
  const entryKey = entry?.id;
  const baseConfig = useMemo<WidgetConfig>(() => !entry ? {} : entry.config ? structuredClone(entry.config) : newWidget(entry.kind, 0, 0, unit).config,
    // A new entry or another unit makes a new widget; the entry object itself is rebuilt with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entryKey, unit.fine]);
  const optionValues = entry ? chosenOptions[entry.id] : undefined;
  const config = useMemo(() => entry && !entry.template ? withQuickOptions(entry.kind, baseConfig, optionValues) : baseConfig,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseConfig, optionValues]);
  const probe = useMemo<Widget | null>(() => entry ? { id: previewId, kind: entry.kind, x: 0, y: 0, w: 1, h: 1, config } : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entryKey, config]);
  const sizes = useMemo(() => probe ? sizeOptions(probe, sizeTarget) : [], [probe, sizeTarget]);
  const size = (entry && sizes.find((s) => s.id === chosenSizes[entry.id])) ?? (sizes.length ? defaultSize(sizes) : null);
  const shownWidget = useMemo(() => probe && size ? newPageWidget(probe, size, { raster }) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [probe, size, raster.portrait]);
  const placedWidget = size?.placed?.find((w) => w.id === previewId) ?? shownWidget;

  // The live card follows a choice only once it has settled (side by side); a page shows it at once.
  const [settled, setSettled] = useState<string | undefined>(entryKey);
  useEffect(() => {
    if (entryKey === settled) return;
    const timer = window.setTimeout(() => setSettled(entryKey), split ? settleMs : 0);
    return () => window.clearTimeout(timer);
  }, [entryKey, settled, split]);
  const live = !!entry && (settled === entryKey || !split);

  const add = () => {
    if (!entry || !size) return;
    const widget: Widget = { ...newWidget(entry.kind, 0, 0, unit), config: structuredClone(config) };
    const placed = placeNew(current.widgets, { ...widget, ...size.land }, size, sizeTarget);
    if (placed) { target.write(changePage(pageId, (pg) => ({ ...pg, widgets: placed }))); onClose(); return; }
    if (!canAddPage) { toast(noRoomText); return; }
    // No room for this size here: it goes onto a new page right after this one, which is then shown.
    const at = target.pages.findIndex((p) => p.id === pageId) + 1;
    insertPage(at, [newPageWidget(widget, size, { raster })]);
    onPage?.(at);
    toast(t("Neue Seite {v} mit „{name}“ angelegt. Wische zwischen den Seiten.", { v: at + 1, name: entry.name }));
    onClose();
  };

  // Focus: the search after a mouse or keyboard opening (not by touch, after the Dialog's own focus); the chosen entry
  // when the arrow keys move or the page closes; "Hinzufügen" when a page opens.
  const searchField = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (lastInputWasTouch()) return;
    const timer = window.setTimeout(() => searchField.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  /** Focuses the list's entry `id` when it is drawn; false when it is not (yet). */
  const focusEntry = (id: string) => {
    const option = [...(list.current?.querySelectorAll<HTMLElement>("[data-entry]") ?? [])].find((el) => el.dataset.entry === id);
    option?.focus();
    option?.scrollIntoView?.({ block: "nearest" });
    return !!option;
  };
  useLayoutEffect(() => {
    const wanted = focusNext.current;
    if (!wanted) return;
    focusNext.current = null;
    if (wanted === "add") addButton.current?.focus(); else focusEntry(wanted);
  });
  // An entry that is drawn takes the focus at once (also when it is the chosen one already: no new render then).
  const choose = (e: LibraryEntry, focus = false) => { setChosenId(e.id); if (focus && !focusEntry(e.id)) focusNext.current = e.id; };
  const open = (e: LibraryEntry) => { setChosenId(e.id); setDetail(true); focusNext.current = "add"; };
  const back = () => { setDetail(false); if (entry) focusNext.current = entry.id; };
  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || !shown.length) return;
    const at = Math.max(0, shown.indexOf(active!));
    const move = (to: number) => { event.preventDefault(); choose(shown[Math.max(0, Math.min(shown.length - 1, to))], true); };
    switch (event.key) {
      case "ArrowDown": case "ArrowRight": return move(at + 1);
      case "ArrowUp": case "ArrowLeft":
        if (at === 0 && event.key === "ArrowUp") { event.preventDefault(); searchField.current?.focus(); return; }
        return move(at - 1);
      case "Home": return move(0);
      case "End": return move(shown.length - 1);
      case "Enter": case " ":
        event.preventDefault();
        if (!split) open(shown[at]);
        else if (event.key === "Enter") add();
        else choose(shown[at]);
    }
  };
  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === "ArrowDown" || event.key === "Enter") && active) { event.preventDefault(); choose(active, true); }
  };

  const categories: (CategoryId | "all")[] = ["all", ...categoryOrder];
  const categoryRadios = useRadioGroup(categories, category);
  const sizeRadios = useRadioGroup(sizes.map((s) => s.id), size?.id);
  const listLabel = useId(), headingId = useId(), summaryId = useId(), sizeLabel = useId();

  /* ---------- list ---------- */
  const largest = largestFree(current.widgets, raster);
  const elsewhere = query && category !== "all" && !shown.length ? filterEntries(entries, query, "all").length : 0;
  // An entry's name is its title and, where it goes onto a new page, that; its description and needs are read after it.
  const option = (e: LibraryEntry) => {
    const ok = fits.get(e.kind) ?? true;
    const id = `${listLabel}-${shown.indexOf(e)}`;
    return <div key={e.id} role="option" data-entry={e.id} aria-selected={e.id === active?.id} tabIndex={e.id === active?.id ? 0 : -1}
      aria-labelledby={`${id}-name${ok ? "" : ` ${id}-fit`}`} aria-describedby={`${id}-desc${e.needs ? ` ${id}-needs` : ""}`}
      className={`library-option ${e.id === active?.id ? "selected" : ""}`} onClick={() => split ? choose(e) : open(e)}>
      <span className="library-icon" aria-hidden="true"><WidgetIcon kind={e.kind} /></span>
      <span className="library-option-text">
        <strong id={`${id}-name`}>{e.name}</strong>
        <span className="library-option-desc" id={`${id}-desc`}>{e.description}</span>
        {e.needs && <span className="library-needs" id={`${id}-needs`}>{t("Optional: {what}", { what: e.needs })}</span>}
      </span>
      {!ok && (canAddPage
        ? <span className="library-fit new-page" title={t("Kommt auf eine neue Seite")}><FilePlus2 size={18} aria-hidden="true" /><span className="sr-only" id={`${id}-fit`}>{t("Kommt auf eine neue Seite")}</span></span>
        : <span className="library-fit" id={`${id}-fit`}>{t("Kein Platz")}</span>)}
      {!split && <ChevronRight size={20} className="library-option-go" aria-hidden="true" />}
    </div>;
  };
  const listPane = <div className="library-browse">
    {/* Search and categories share a row where the list is wide (a small landscape panel), else one above the other. */}
    <div className="library-filters">
      <label className="field library-search">
        <span className="sr-only">{t("Widgets durchsuchen")}</span>
        <input ref={searchField} type="search" value={query} placeholder={t("Widget suchen, z. B. Uhr, Lautstärke, Discord …")}
          onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} />
      </label>
      <div className="library-cats" role="radiogroup" aria-label={t("Kategorie")} onKeyDown={categoryRadios.onKeyDown}>
        {categories.map((c, index) => <button key={c} role="radio" aria-checked={c === category} tabIndex={categoryRadios.tabIndex(index)}
          className={c === category ? "active" : ""} onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
          onClick={() => setCategory(c)}>{c === "all" ? t("Alle") : categoryLabels[c]}</button>)}
      </div>
    </div>
    {/* Said once up here; an entry that goes onto a new page only carries the same calm symbol. */}
    {largest ? <p className="library-free">{t("Größte freie Fläche: {w} × {h}", { w: largest.w, h: largest.h })}</p>
      : singlePage ? <div className="library-full"><p><strong>{t("Diese Seite ist voll.")}</strong>{" "}{t("Ein Widget verkleinern oder entfernen.")}</p></div>
      : <div className="library-full">
        <p><strong>{t("Diese Seite ist voll.")}</strong>{" "}{t("Was du hinzufügst, kommt auf eine neue Seite.")}{" "}
          <FilePlus2 size={16} className="library-new-page" aria-hidden="true" /></p>
        <button className="secondary-button" disabled={!canAddPage} onClick={newEmptyPage}><Plus size={18} />{t("Leere Seite anlegen")}</button>
      </div>}
    <span className="sr-only" id={listLabel}>{t("Widgets")}</span>
    {!shown.length ? <div className="library-empty">
      <p className="muted">{t("Kein Widget passt zu „{query}“.", { query })}</p>
      {elsewhere > 0 && <button className="secondary-button" onClick={() => setCategory("all")}>{t("In allen Kategorien suchen ({n})", { n: elsewhere })}</button>}
    </div>
      : <div ref={list} className="library-entries" role="listbox" aria-labelledby={listLabel} onKeyDown={onListKey}>
        {query ? shown.map(option) : groupEntries(shown).map((group) => <div key={group.category} role="group" aria-labelledby={`${listLabel}-${group.category}`} className="library-group">
          <div className="library-group-title" id={`${listLabel}-${group.category}`}>{categoryLabels[group.category]}</div>
          {group.entries.map(option)}
        </div>)}
      </div>}
  </div>;

  /* ---------- preview ---------- */
  const setup = entry && !entry.template ? setupState(entry.kind, config, presence) : null;
  const options = entry && !entry.template ? quickOptionsFor(entry.kind) : [];
  const fitText = size?.placed ? t("Passt auf diese Seite") : canAddPage ? t("Kommt auf eine neue Seite") : noRoomText;
  const summary = size ? `${sizeLabels[size.id]} · ${size.cells.w} × ${size.cells.h} · ${fitText}` : "";
  const mapArea = device ? (raster.portrait ? { w: 9, h: 16 } : { w: 16, h: 9 }) : area;
  // The way to the settings section that sets the integration up (as the widgets' own buttons do); the library closes.
  const setupBlock = setup && entry && <div className={`library-setup ${setup.state}`}>
    {setup.state === "missing" && setup.setup.missing
      ? <p><strong>{t(setup.setup.missing(config))}</strong>{" "}{t("Die Vorschau zeigt den echten Zustand. Nach dem Einrichten erscheinen hier deine Daten.")}</p>
      : entry.needs && <p>{t("Optional: {what}", { what: entry.needs })}</p>}
    <button className="secondary-button" onClick={() => { onClose(); openSettingsTab(setup.setup.tab); }}><Settings2 size={18} aria-hidden="true" />{t("Einrichten")}</button>
  </div>;
  const detailPane = entry && size && shownWidget && placedWidget && <section className="library-detail" aria-labelledby={split ? headingId : undefined}>
    {split && <header className="library-detail-head">
      <span className="library-icon big" aria-hidden="true"><WidgetIcon kind={entry.kind} /></span>
      <div className="library-detail-title">
        <h3 id={headingId}>{entry.name}</h3>
        <p>{entry.description}</p>
      </div>
      {entry.template && <button className="icon-button small" aria-label={t("Vorlage {name} löschen", { name: entry.name })} onClick={() => removeTemplate(entry.template!)}><Trash2 size={18} /></button>}
    </header>}
    {!split && entry.template && <div className="library-detail-tools">
      <button className="secondary-button" aria-label={t("Vorlage {name} löschen", { name: entry.name })} onClick={() => { removeTemplate(entry.template!); setDetail(false); }}>
        <Trash2 size={18} aria-hidden="true" />{t("Vorlage löschen")}</button>
    </div>}
    <div className="library-main">
      <div className="library-look">
        {device ? <PreviewStandIn widget={shownWidget} label={entry.name}>
          <p>{t("Wie es auf dem Gerät aussieht, zeigt die Vorschau der Gerätezentrale, sobald es hinzugefügt ist.")}</p>
        </PreviewStandIn>
          : live ? <LivePreview widget={shownWidget} raster={raster} gap={target.gap} area={area} label={entry.name} />
          : <PreviewStandIn widget={shownWidget} label={entry.name} />}
        <p className="library-summary" id={summaryId}>{summary}</p>
      </div>
      <div className="library-controls">
        {/* A missing integration comes first: it decides what the widget can show. */}
        {setup?.state === "missing" && setupBlock}
        {entry.needs && !setup && <p className="library-needs">{t("Optional: {what}", { what: entry.needs })}</p>}
        <div className="library-size-row">
          <div className="field library-size-field">
            <span className="field-label" id={sizeLabel}>{t("Größe")}</span>
            <div className="library-sizes" role="radiogroup" aria-labelledby={sizeLabel} onKeyDown={sizeRadios.onKeyDown}>
              {sizes.map((s, index) => <button key={s.id} role="radio" aria-checked={s.id === size.id} tabIndex={sizeRadios.tabIndex(index)}
                className={`${s.id === size.id ? "active" : ""} ${s.placed ? "" : "new-page"}`} onClick={() => setChosenSizes((all) => ({ ...all, [entry.id]: s.id }))}>
                <strong>{sizeLabels[s.id]}</strong>
                <small>{s.cells.w} × {s.cells.h}{!s.placed && !singlePage && <FilePlus2 size={14} className="library-size-new" aria-hidden="true" />}</small>
                {!s.placed && <span className="sr-only">{singlePage ? t("Kein Platz") : t("Kommt auf eine neue Seite")}</span>}
              </button>)}
            </div>
          </div>
          {(size.placed || !singlePage) && <PageMap widgets={current.widgets} placed={placedWidget} raster={raster} area={mapArea} newPage={!size.placed} />}
        </div>
        {options.map((o) => {
          const choose = (value: string) => setChosenOptions((all) => ({ ...all, [entry.id]: { ...all[entry.id], [o.id]: value } }));
          // An option may draw its choices itself (the clock's designs as small still clocks).
          return o.render ? <Fragment key={o.id}>{o.render({ label: t(o.label), value: o.value(config), config, choose })}</Fragment>
            : <ChoiceChips key={o.id} label={t(o.label)} value={o.value(config)}
              options={o.choices().map(([value, text]) => [value, choiceLabel(text)] as const)} onChange={choose} />;
        })}
        {setup?.state === "unknown" && setupBlock}
      </div>
    </div>
  </section>;
  const footer = entry && size && <div className="library-foot">
    <button ref={addButton} className="primary-button library-add-button" disabled={!size.placed && !canAddPage} aria-describedby={summaryId} onClick={add}>
      {size.placed || singlePage ? <Plus size={20} aria-hidden="true" /> : <FilePlus2 size={20} aria-hidden="true" />}
      {size.placed || singlePage ? t("Hinzufügen") : t("Auf neuer Seite hinzufügen")}<span className="sr-only">{`: ${entry.name}`}</span>
    </button>
  </div>;

  return (
    <Dialog
      icon={pageOpen ? <WidgetIcon kind={entry!.kind} /> : <Plus size={24} />}
      title={pageOpen ? entry!.name : t("Dein Dashboard erweitern")}
      subtitle={pageOpen ? entry!.description : t("Jedes Widget lässt sich mehrfach hinzufügen und einzeln konfigurieren.")}
      onClose={onClose}
      onBack={pageOpen ? back : undefined}
      wide
      className={`library-dialog ${split ? "split" : "stacked"}`}
    >
      {split ? <div className="library-layout">
        {listPane}
        <div className="library-side">{detailPane || <div className="library-side-empty">
          <Plus size={28} aria-hidden="true" /><p>{t("Wähle links ein Widget. Hier siehst du es dann mit deinen echten Daten.")}</p>
        </div>}{footer}</div>
      </div>
        : pageOpen ? <div className="library-page">{detailPane}{footer}</div> : listPane}
    </Dialog>
  );
}
