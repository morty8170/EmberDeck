// The catalog mounts inert miniatures near the viewport; they ask the host for nothing (a widget that would have to is
// only drawn, CatalogSketch.tsx). The detail pane uses the target raster and real data. Phones and tablets have a shelf of
// their own (devices/studio/Shelf.tsx).
import "../locales/en-remote-pc";
import "../locales/en-settings35";
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { FilePlus2, ListFilter, Plus, Search, Settings2, Trash2 } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { CatalogSketch, drawsSketch } from "./CatalogSketch";
import { newWidget, uid } from "../profile";
import { pageColumns } from "../gridUnit";
import { largestFree, rasterSize, rasterUnit } from "../layoutEdit";
import { changePage, type LayoutTarget } from "../layoutTarget";
import type { Mode, Page, Widget, WidgetConfig } from "../types";
import { WidgetIcon } from "../widgets";
import { lastInputWasTouch } from "../inputKind";
import { editorKind, editWidget } from "../editor/entrances";
import { labels, locale, msg, t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { evenRow } from "../evenRow";
import { useRadioGroup } from "../radioGroup";
import { ChoiceChips, Stepper } from "./controls";
import { Dialog } from "./Dialog";
import { usePanelTarget } from "./raster";
import { categoryLabels, categoryOrder, filterEntries, libraryEntries, type CategoryId, type LibraryEntry } from "./libraryCatalog";
import { customSize, defaultSize, fitsAtAll, newPageWidget, placeNew, sizeOptions, type Size, type SizeId } from "./librarySizes";
import { choiceLabel, quickOptionsFor, withQuickOptions } from "./libraryOptions";
import { presenceFrom, presenceKey, setupState } from "./librarySetup";
import { useRemoveTemplate } from "./removeTemplate";
import { LivePreview, PageMap, PreviewStandIn, useDashboardArea } from "./LibraryPreview";
import "./widgetLibrary.css";
import "../design/catalog.css";

const sizeLabels: Record<SizeId, string> = labels({ small: msg("Klein"), fit: msg("Passend"), medium: msg("Mittel"), large: msg("Groß"), custom: msg("Frei wählen") });
/** Time a choice has to stay before its live card is mounted (moving through the list with the arrow keys mounts none of
 * the widgets passed on the way). */
const settleMs = 180;
const previewId = "library-preview";

/** Mount real cards close to the visible rows only. Hidden inputs and actions never receive focus. */
function CatalogCard({ entry, phone }: { entry: LibraryEntry; phone: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const drawn = useSnapshot((s) => drawsSketch(entry.kind, s));
  const widget = useMemo(() => {
    const sample = newWidget(entry.kind);
    if (phone && entry.kind === "sensors") sample.config.display = "graph";
    if (entry.template) sample.config = { title: entry.template.name, custom: structuredClone(entry.template.custom) };
    return { ...sample, id: "catalog-" + entry.id };
  }, [entry.id, entry.kind, entry.template, phone]);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new IntersectionObserver(([hit]) => setVisible(hit.isIntersecting), {
      root: node.closest(".library-entries"), rootMargin: "80px 0px",
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div ref={box} className="catalog-card" inert aria-hidden="true">
    {visible && (drawn ? <CatalogSketch kind={entry.kind} label={entry.name} /> : <LivePreview widget={widget} raster={{ columns: 12, portrait: false }}
      area={{ w: 1320, h: 576 }} gap={8} label={entry.name} miniature />)}
  </div>;
}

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
  /** The layout the library adds to; default the panel's pages of `mode`. */
  target?: LayoutTarget;
  pageId: string;
  onClose: () => void;
  /** Shows the page with this index (after a widget was put on a new page). */
  onPage?: (index: number) => void;
}) {
  const { toast } = useDeckActions();
  const profile = useProfile();
  const panel = usePanelTarget(mode);
  const target = given ?? panel;
  const current = target.pages.find((p) => p.id === pageId)!;
  // Match WidgetGrid: an imported device page can have a different unit from the panel.
  const raster = { ...target.raster, columns: pageColumns(current, target.raster.columns) };
  const unit = rasterUnit(raster);
  const device = !!target.form;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const pageCount = target.pages.length;
  // The Standby page is the only page of its target (maxPages 1): a widget without room there needs room made first.
  const singlePage = target.maxPages === 1;
  const canAddPage = pageCount < (target.maxPages ?? 12);
  const noRoomText = singlePage ? t("Auf dieser Seite ist dafür kein Platz. Ein Widget verkleinern oder entfernen.") : t("Höchstens 12 Seiten. Ein Widget verkleinern oder entfernen.");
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
  }, { adding: true });
  const newEmptyPage = () => {
    if (!canAddPage) return;
    const at = target.pages.findIndex((p) => p.id === pageId) + 1;
    insertPage(at, []);
    onPage?.(at);
    onClose();
  };
  const removeTemplate = useRemoveTemplate();

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryId | "all">("all");
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Small and portrait screens: the preview is a page of its own.
  const [detail, setDetail] = useState(false);
  const [chosenSizes, setChosenSizes] = useState<Record<string, SizeId>>({});
  const [custom, setCustom] = useState<Record<string, Size>>({});
  const [chosenOptions, setChosenOptions] = useState<Record<string, Record<string, string>>>({});

  const entries = libraryEntries(profile.settings.widgetTemplates);
  // Keep the user's templates in saved order above the alphabetised built-in widgets.
  entries.sort((a, b) => a.template || b.template
    ? Number(!!b.template) - Number(!!a.template)
    : a.name.localeCompare(b.name, locale()));
  const shown = filterEntries(entries, query, category);
  // The list's single Tab stop and the start of the arrow keys: the chosen entry while the list shows it, else the first.
  const active = shown.find((e) => e.id === chosenId) ?? shown[0];
  // Side by side the preview always shows the active entry; as a page, the one tapped.
  const entry: LibraryEntry | undefined = split ? active : detail ? entries.find((e) => e.id === chosenId) : undefined;
  const pageOpen = !split && detail && !!entry;

  // Which widgets still fit this page at their smallest size (the others carry the calm "new page" symbol).
  const fits = useMemo(() => {
    const map = new Map<string, boolean>(), known = new Map<string, boolean>();
    for (const e of entries) if (!map.has(e.kind)) map.set(e.kind, fitsAtAll({ id: previewId, kind: e.kind, x: 0, y: 0, w: 1, h: 1, config: {} }, sizeTarget, known));
    return map;
    // The kinds never change; the page and its raster do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizeTarget]);

  // The widget as it would be added: its first configuration (a template's own), with the quick options chosen.
  const entryKey = entry?.id;
  const previewScroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (previewScroll.current) previewScroll.current.scrollTop = 0;
  }, [entryKey]);
  const baseConfig = useMemo<WidgetConfig>(() => !entry ? {} : entry.config ? structuredClone(entry.config)
    : entry.kind === "sensors" && target.form === "phone" ? { display: "graph", showVram: true } : newWidget(entry.kind, 0, 0, unit).config,
    // A new entry or another unit makes a new widget; the entry object itself is rebuilt with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entryKey, unit.fine, target.form]);
  const optionValues = entry ? chosenOptions[entry.id] : undefined;
  const config = useMemo(() => entry && !entry.template ? withQuickOptions(entry.kind, baseConfig, optionValues) : baseConfig,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseConfig, optionValues]);
  const probe = useMemo<Widget | null>(() => entry ? { id: previewId, kind: entry.kind, x: 0, y: 0, w: 1, h: 1, config } : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entryKey, config]);
  const presets = useMemo(() => probe ? sizeOptions(probe, sizeTarget) : [], [probe, sizeTarget]);
  const preferred = presets.length ? defaultSize(presets) : null;
  const chosen = entry ? chosenSizes[entry.id] : undefined;
  const preset = presets.find((option) => option.id === chosen);
  const requested = entry ? custom[entry.id] : undefined;
  const manual = requested ?? preset?.cells;
  const free = useMemo(() => probe && preferred ? customSize(probe, sizeTarget, presets, manual ?? preferred.cells) : null,
    [probe, sizeTarget, presets, preferred, manual]);
  // Smallest area first, so "Passend" stands between the sizes it lies between; the free size last.
  const sizes = [...presets].sort((a, b) => a.cells.w * a.cells.h - b.cells.w * b.cells.h);
  if (free) sizes.push(free);
  const size = chosen === "custom" ? free : preset ?? preferred;
  const rearranged = size?.rearranged;
  const smallerHere = size && !size.placed && !rearranged && probe
    ? preferred?.placed || preferred?.rearranged ? preferred : presets.find((option) => option.placed || option.rearranged)
    : null;
  const bounds = rasterSize(raster);
  const resize = (change: Partial<Size>) => {
    if (!entry || !size) return;
    setCustom((all) => ({ ...all, [entry.id]: { ...size.cells, ...change } }));
    setChosenSizes((all) => ({ ...all, [entry.id]: "custom" }));
  };
  const shownWidget = useMemo(() => probe && size ? newPageWidget(probe, size, { raster }) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [probe, size, raster.portrait]);
  const placedWidget = (size?.placed ?? rearranged)?.find((w) => w.id === previewId) ?? shownWidget;

  // The live card follows a choice only once it has settled (side by side); a page shows it at once.
  const [settled, setSettled] = useState<string | undefined>(entryKey);
  useEffect(() => {
    if (entryKey === settled) return;
    const timer = window.setTimeout(() => setSettled(entryKey), split ? settleMs : 0);
    return () => window.clearTimeout(timer);
  }, [entryKey, settled, split]);
  const live = !!entry && (settled === entryKey || !split);

  // One that is put together by hand opens its editor at once, with the ready-made ones first.
  const edit = (id: string) => { if (entry && editorKind(entry.kind) && !entry.template && !device) window.setTimeout(() => editWidget({ id, at: "templates" })); };
  // The separate button explicitly opts into changing the other orientation, which is not in view: the message says so
  // and brings every card back to its place.
  const fitHere = () => {
    if (!rearranged || !entry) return;
    const id = uid();
    const placed = rearranged.map((w) => w.id === previewId ? { ...w, id, config: structuredClone(config) } : w);
    let before: Widget[] = [];
    target.write(changePage(pageId, (pg) => { before = structuredClone(pg.widgets); return { ...pg, widgets: placed }; }), { adding: true });
    const undo = () => {
      let told = false;
      target.write(changePage(pageId, (pg) => {
        const now = new Map(pg.widgets.map((w) => [w.id, w]));
        // Cards came or went since: putting the others back could cover them.
        if (before.some((w) => !now.has(w.id)) || pg.widgets.some((w) => w.id !== id && !before.some((o) => o.id === w.id))) {
          if (!told) { told = true; queueMicrotask(() => toast(t("Die Seite wurde inzwischen geändert. Bitte dort anpassen."))); }
          return pg;
        }
        return { ...pg, widgets: before.map((w) => ({ ...w, config: now.get(w.id)!.config })) };
      }));
    };
    toast(raster.portrait ? t("„{name}“ hinzugefügt. Karten im Querformat wurden neu angeordnet.", { name: entry.name })
      : t("„{name}“ hinzugefügt. Karten im Hochformat wurden neu angeordnet.", { name: entry.name }), { label: t("Rückgängig"), run: undo });
    onClose();
    edit(id);
  };
  const add = () => {
    if (!entry || !size) return;
    const widget: Widget = { ...newWidget(entry.kind, 0, 0, unit), config: structuredClone(config) };
    const placed = placeNew(current.widgets, { ...widget, ...size.land }, size, sizeTarget);
    if (placed) { target.write(changePage(pageId, (pg) => ({ ...pg, widgets: placed })), { adding: true }); onClose(); edit(widget.id); return; }
    if (!canAddPage) { toast(noRoomText); return; }
    // No room for this size here: it goes onto a new page right after this one, which is then shown.
    const at = target.pages.findIndex((p) => p.id === pageId) + 1;
    insertPage(at, [newPageWidget(widget, size, { raster })]);
    onPage?.(at);
    toast(t("Neue Seite {v} mit „{name}“ angelegt. Wische zwischen den Seiten.", { v: at + 1, name: entry.name }));
    onClose();
    edit(widget.id);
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
  const choose = (e: LibraryEntry, focus = false) => {
    setChosenId(e.id);
    if (focus && !focusEntry(e.id)) focusNext.current = e.id;
  };
  const open = (e: LibraryEntry) => { setChosenId(e.id); setDetail(true); focusNext.current = "add"; };
  const back = () => { setDetail(false); if (entry) focusNext.current = entry.id; };
  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || !shown.length) return;
    const at = Math.max(0, shown.indexOf(active!));
    const move = (to: number) => { event.preventDefault(); choose(shown[Math.max(0, Math.min(shown.length - 1, to))], true); };
    switch (event.key) {
      case "ArrowDown": case "ArrowUp": {
        const columns = list.current ? getComputedStyle(list.current).gridTemplateColumns.split(" ").length : 1;
        if (at < columns && event.key === "ArrowUp") { event.preventDefault(); searchField.current?.focus(); return; }
        return move(at + (event.key === "ArrowDown" ? columns : -columns));
      }
      case "ArrowRight": return move(at + 1);
      case "ArrowLeft": return move(at - 1);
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
      aria-labelledby={`${id}-name${ok || !largest ? "" : ` ${id}-fit`}`} aria-describedby={`${id}-desc${e.needs ? ` ${id}-needs` : ""}`}
      className={`library-option ${e.id === active?.id ? "selected" : ""}`} onClick={() => split ? choose(e) : open(e)}>
      <CatalogCard entry={e} phone={target.form === "phone"} />
      <span className="library-option-text">
        <strong id={`${id}-name`}>{e.name}</strong>
        <span className="library-option-desc" id={`${id}-desc`}>{e.description}</span>
        {e.needs && <span className="library-needs" id={`${id}-needs`}>{t("Optional: {what}", { what: e.needs })}</span>}
      </span>
      {!ok && largest && (canAddPage
        ? <span className="library-fit new-page" title={t("Kommt auf eine neue Seite")}><FilePlus2 size={18} aria-hidden="true" /><span className="sr-only" id={`${id}-fit`}>{t("Kommt auf eine neue Seite")}</span></span>
        : <span className="library-fit" id={`${id}-fit`}>{t("Kein Platz")}</span>)}
    </div>;
  };
  const listPane = <div className="library-browse">
    <div className="library-filters">
      <label className="field library-search">
        <span className="sr-only">{t("Widgets durchsuchen")}</span>
        <Search aria-hidden="true" size={19} />
        <input ref={searchField} type="search" value={query} placeholder={t("Widget suchen …")}
          onChange={(e) => { setQuery(e.target.value); if (list.current) list.current.scrollTop = 0; }} onKeyDown={onSearchKey} />
      </label>
      <div className="catalog-actions">
        <span className="catalog-count" role="status">{shown.length} / {entries.length}</span>
        <button type="button" className="icon-button" aria-expanded={filtersOpen}
          aria-label={category === "all" ? t("Kategorie") : t("Kategorie") + " · " + categoryLabels[category]}
          aria-pressed={category !== "all"} onClick={() => setFiltersOpen(!filtersOpen)}>
          <ListFilter aria-hidden="true" size={20} />
        </button>
      </div>
    </div>
    {filtersOpen && <div className="library-cats" role="radiogroup" aria-label={t("Kategorie")} onKeyDown={categoryRadios.onKeyDown}>
      {categories.map((c, index) => <button key={c} role="radio" aria-checked={c === category} tabIndex={categoryRadios.tabIndex(index)}
        className={c === category ? "active" : ""} onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
        onClick={() => { setCategory(c); if (list.current) list.current.scrollTop = 0; }}>{c === "all" ? t("Alle") : categoryLabels[c]}</button>)}
    </div>}
    {/* Said once up here; an entry that goes onto a new page only carries the same calm symbol. */}
    {largest ? <p className="library-free">{t("Größte freie Fläche: {w} × {h} Felder", { w: largest.w, h: largest.h })}</p>
      : !canAddPage ? <div className="library-full"><p><strong>{t("Diese Seite ist voll.")}</strong>{" "}{singlePage ? t("Ein Widget verkleinern oder entfernen.") : noRoomText}</p></div>
      : <div className="library-full">
        <p><strong>{t("Diese Seite ist voll.")}</strong>{" "}{t("Was du hinzufügst, kommt auf eine neue Seite.")}{" "}
          <FilePlus2 size={16} className="library-new-page" aria-hidden="true" /></p>
        <button className="secondary-button" onClick={newEmptyPage}><Plus size={18} />{t("Leere Seite anlegen")}</button>
      </div>}
    <span className="sr-only" id={listLabel}>{t("Widgets")}</span>
    {!shown.length ? <div className="library-empty">
      <p className="muted">{t("Kein Widget passt zu „{query}“.", { query })}</p>
      {elsewhere > 0 && <button className="secondary-button" onClick={() => setCategory("all")}>{t("In allen Kategorien suchen ({n})", { n: elsewhere })}</button>}
    </div>
      : <div ref={list} className="library-entries" role="listbox" aria-labelledby={listLabel} onKeyDown={onListKey}>
        {shown.map(option)}
      </div>}
  </div>;

  /* ---------- preview ---------- */
  const setup = entry && !entry.template ? setupState(entry.kind, config, presence) : null;
  const options = entry && !entry.template ? quickOptionsFor(entry.kind) : [];
  const fitText = size?.placed ? t("Passt auf diese Seite") : rearranged ? (raster.portrait ? t("Hier mit angepasstem Querformat") : t("Hier mit angepasstem Hochformat")) : canAddPage ? t("Kommt auf eine neue Seite") : noRoomText;
  const summary = size ? `${sizeLabels[size.id]} · ${t("{w} × {h} Felder", size.cells)} · ${fitText}` : "";
  const upright = target.form === "tablet" ? { w: 820, h: 1180 } : { w: 390, h: 844 };
  const mapArea = device ? (raster.portrait ? upright : { w: upright.h, h: upright.w }) : area;
  // The way to the settings section that sets the integration up (as the widgets' own buttons do); the library closes.
  const setupBlock = setup && entry && <div className={`library-setup ${setup.state}`}>
    {setup.state === "missing" && setup.setup.missing
      ? <p><strong>{t(setup.setup.missing(config))}</strong>{" "}{t("Die Vorschau zeigt den echten Zustand. Nach dem Einrichten erscheinen hier deine Daten.")}</p>
      : entry.needs && <p>{t("Optional: {what}", { what: entry.needs })}</p>}
    <button className="secondary-button" onClick={() => { onClose(); openSettingsTab(setup.setup.tab); }}><Settings2 size={18} aria-hidden="true" />{t("Einrichten")}</button>
  </div>;
  const steppers = size && <div className="library-custom-size" role="group" aria-label={t("Freie Größe")}>
          <strong>{t("Freie Größe")}</strong>
          <Stepper label={t("Breite")} min={presets[0].cells.w} max={bounds.cols} value={size.cells.w} onChange={(w) => { if (w !== undefined) resize({ w }); }} />
          <Stepper label={t("Höhe")} min={presets[0].cells.h} max={bounds.rows} value={size.cells.h} onChange={(h) => { if (h !== undefined) resize({ h }); }} />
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
    <div className="library-main" ref={previewScroll}>
      <div className="library-look">
        {live ? <LivePreview widget={shownWidget} raster={raster} gap={target.gap} area={mapArea} label={entry.name} />
          : <PreviewStandIn widget={shownWidget} label={entry.name} />}
        <p className="library-summary" id={summaryId}>{summary}</p>
      </div>
      <div className="library-controls" key={entry.id}>
        <div className="library-size-row">
          <div className="field library-size-field">
            <span className="field-label" id={sizeLabel}>{t("Größe in Feldern (Breite × Höhe)")}</span>
            <div className="library-sizes even-row" role="radiogroup" aria-labelledby={sizeLabel} onKeyDown={sizeRadios.onKeyDown} style={evenRow(sizes.map((s) => sizeLabels[s.id]))}>
              {sizes.map((s, index) => <button key={s.id} role="radio" aria-checked={s.id === size.id} tabIndex={sizeRadios.tabIndex(index)}
                className={`${s.id === size.id ? "active" : ""} ${s.placed || s.rearranged || !canAddPage ? "" : "new-page"}`} onClick={() => {
                  if (s.id === "custom" && !requested) resize({});
                  else setChosenSizes((all) => ({ ...all, [entry.id]: s.id }));
                }}>
                <strong>{sizeLabels[s.id]}</strong>
                <small>{s.cells.w} × {s.cells.h}{!s.placed && !s.rearranged && canAddPage && <FilePlus2 size={14} className="library-size-new" aria-hidden="true" />}</small>
                {!s.placed && !s.rearranged && <span className="sr-only">{!canAddPage ? t("Kein Platz") : t("Kommt auf eine neue Seite")}</span>}
              </button>)}
            </div>
          </div>
          {(size.placed || rearranged || canAddPage) && <div className="library-map-slot"><PageMap widgets={current.widgets} placed={placedWidget} raster={raster} area={mapArea} newPage={!size.placed && !rearranged} /></div>}
        </div>
        {steppers}
        {smallerHere && <button className="secondary-button library-fit-here"
          onClick={() => setChosenSizes((all) => ({ ...all, [entry.id]: smallerHere.id }))}>
          {t("Hier einpassen ({w} × {h} Felder)", smallerHere.cells)}</button>}
        {!device && !config.powerAction && entry.kind === "power" && size.cells.w === 2 && size.cells.h === 2 && !unit.fine &&
          <p className="library-touch-note">{t("Für sechs Aktionen auf einem 7″-Touchdisplay bietet 4 × 2 größere Tasten.")}</p>}
        {setup?.state === "missing" && setupBlock}
        {entry.needs && !setup && <p className="library-needs">{t("Optional: {what}", { what: entry.needs })}</p>}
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
    {rearranged && <button className="primary-button library-add-button" onClick={fitHere}>
      <span><strong>{t("Hier hinzufügen")}</strong>{" "}<small>{raster.portrait ? t("Karten im Querformat werden verschoben oder verkleinert") : t("Karten im Hochformat werden verschoben oder verkleinert")}</small></span></button>}
    <button ref={addButton} className={rearranged ? "secondary-button library-add-button" : "primary-button library-add-button"} disabled={!size.placed && !canAddPage} aria-describedby={summaryId} onClick={add}>
      {size.placed || !canAddPage ? <Plus size={20} aria-hidden="true" /> : <FilePlus2 size={20} aria-hidden="true" />}
      {size.placed || !canAddPage ? t("Hinzufügen") : t("Auf neuer Seite hinzufügen")}<span className="sr-only">{`: ${entry.name}`}</span>
    </button>
  </div>;

  return (
    <Dialog
      icon={pageOpen ? <WidgetIcon kind={entry!.kind} /> : <Plus size={24} />}
      title={pageOpen ? entry!.name : t("Widget hinzufügen")}
      subtitle={pageOpen ? entry!.description : undefined}
      onClose={onClose}
      onBack={pageOpen ? back : undefined}
      wide
      className={`library-dialog ${split ? "split" : "stacked"} catalog2`}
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
