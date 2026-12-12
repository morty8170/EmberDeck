import { controlTiles, dockLabels, type CardStyle, type ControlTile, type DockItem, type Place } from "./types";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  LifeBuoy,
  ShieldCheck,
  ArrowDown,
  BookOpen,
  ArrowLeft,
  ArrowUp,
  Bell,
  CloudSun,
  House,
  LayoutGrid,
  PanelBottom,
  Palette,
  Plug,
  Workflow,
  Zap,
  type LucideIcon as LucideIconType,
  Check,
  LoaderCircle,
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  AppWindow,
  FileCode2,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Keyboard,
  Minus,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Blocks,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useDeckActions, useDeckStatus, useProfile, useSnapshot, useSnapshotOf } from "./DeckContext";
import { shallowEqual } from "./snapshotStore";
import {
  defaultProfile,
  freePosition,
  newWidget,
  uid,
  loadRepairedProfile,
  markImportedActions,
  placeChosen,
  widgetCatalog,
} from "./profile";
import { deviceSettingNames, keepDeviceSettings, shareableProfile } from "./profileShare";
import { addToPage, cellsOf, fitsOnPage, hasOwnContent, largestFree, minCells, notCoarse, placeWidget, rasterSize, straightenForCoarse, type Raster } from "./layoutEdit";
import { resolveOrientation, type Placement } from "./portrait";

/** The raster the Start pages are shown in right now (landscape fine/coarse or portrait), as the grid resolves it. */
function useRaster(): Raster {
  const profile = useProfile();
  return { portrait: resolveOrientation(profile.settings.orientation, window.innerWidth, window.innerHeight) === "portrait", columns: profile.settings.columns };
}

/** Page name: typed into a local draft and saved once on leaving the field or Enter (one undo step, not one per key);
 *  an empty name becomes "Seite N" again. */
function PageNameInput({ name, index, onCommit }: { name: string; index: number; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  const save = () => {
    const next = draft.trim() || t("Seite {v}", { v: index + 1 });
    if (next !== draft) setDraft(next);
    if (next !== name) onCommit(next);
  };
  // Closing the settings with Escape unmounts the field without a blur: what was typed is still saved.
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);
  return <input aria-label={t("Seitenname")} maxLength={80} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />;
}
import { confirmWindowMs, removalStep } from "./twoStep";
import { DialogBoundary } from "./ErrorBoundary";
import { deferredWriter, type DeferredWriter } from "./deferredWrite";
import { useFlushOnExit } from "./exitFlush";
import {
  modes,
  modeLabels,
  type Mode,
  type Profile,
  type Shortcut,
  type Widget,
  type WidgetKind,
} from "./types";
import { defaultControlTiles, GameCover, WidgetIcon, type LibraryGame } from "./widgets";
import {GlassSurface} from "./GlassSurface";
import { BackgroundSources, LookSettings, ThemeSettings } from "./ThemeSettings";
import { cardStyleLabels, cardStyles } from "./themes";
import { FormatSettings, HotkeySettings, PageSettings, ProfileSlotsSettings } from "./MoreSettings";
import { powerActions } from "./PowerWidget";
import { openGuidePage } from "./GuidePage";
import { searchItems } from "./search";
import { isTopOverlay, registerOverlay, tabbable, topOverlay } from "./overlayStack";
import { useRadioGroup } from "./radioGroup";
import { lastInputWasTouch } from "./inputKind";
import { ConfirmDialog } from "./ConfirmDialog";
/** Letters of the OLED emergency hotkey (Ctrl + Alt + Shift + letter). */
const hotkeyLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
import { settingIndex } from "./settingsSearch";
import { SecurityPanel } from "./SecurityPanel";
import { securityHint } from "./security";
const controlTileLabels: Record<ControlTile, string> = labels({ volume: msg("Lautstärke"), oled: msg("OLED-Schutz"), mic: msg("Mikro stumm"), dnd: msg("Nicht stören"), lock: msg("Sperren"), sleep: msg("Energiesparen"), restart: msg("Neu starten"), shutdown: msg("Herunterfahren"), powerplan: msg("Energieplan") });
import { ActionPicker, CustomWidgetEditor } from "./CustomWidget";
import { sampleCustom } from "./custom";
import { sensorDisplaySeconds, sensorDisplaySteps } from "./sensorDisplay";
import { useDemand } from "./featureHooks";
import { useHaCatalog } from "./haInterest";
import {BackgroundArt, backgroundCatalog, type BackgroundId} from "./Backgrounds";
import {BrandMark} from "./Splash";
import {resolveDecor} from "./themePacks";
import { activeModes, detectMode, modeRules, type AutoMode, type ModeRules } from "./modes";
import { ModeTriggerFields } from "./ModeTriggerSettings";
import { ChainAudioSteps } from "./ChainAudioSteps";
import { labels, languages, locale, localize, msg, reopenAfterLanguageChange, t } from "./i18n";
import { hourLabel, num } from "./numberFormat";
import { colorName, widgetAccents } from "./colorName";
import { IntegrationGuide } from "./IntegrationGuide";
import { HaCertificate, type CertificatePin } from "./HaCertificate";
import { FeatureSettings } from "./FeatureSettings";
import { OnlineServices } from "./Integrations";
import { ConnectedBanner, SavedSecret, SecretField } from "./ServiceStatus";

/** True on 7-10" panels (up to 1100 px wide or 650 px high): dialogs go full screen. */
export function useCompactScreen() {
  const query = "(max-width: 1100px), (max-height: 650px)";
  const [compact, setCompact] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setCompact(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return compact;
}
export function Dialog({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  onBack,
  className = "",
  backdropClassName = "",
  icon,
  headerExtra,
  closable = true,
}: {
  /** Extra class on the backdrop, which carries the layer (e.g. "approval-backdrop": above every other dialog). */
  backdropClassName?: string;
  /** Controls in the title bar, left of the close button (e.g. the search of the settings). */
  headerExtra?: ReactNode;
  /** false for a decision that has to be made (unreadable profile): no X, Escape and a tap beside it do nothing. */
  closable?: boolean;
  /** Symbol of the window (mixer, the playing app, the Discord server …); without it the EmberDeck mark. */
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  /** Shows a back button left of the title (sub-pages on small screens). */
  onBack?: () => void;
  /** Extra class on the dialog (e.g. the large approval dialog). */
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = closable ? onClose : () => undefined;
  const opened = useRef(performance.now());
  const titleId = useId(), subtitleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Every modal layer registers (overlayStack.ts); only the one on top answers Escape and keeps Tab inside.
    const unregister = root.current ? registerOverlay(root.current) : () => undefined;
    if (isTopOverlay(root.current)) root.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (!root.current || !isTopOverlay(root.current)) return;
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        closeRef.current();
      }
      if (event.key === "Tab") {
        const items = tabbable(root.current);
        if (!items.length) {
          event.preventDefault();
          return;
        }
        const first = items[0], last = items.at(-1)!;
        const active = document.activeElement;
        // Focus outside this layer (e.g. left behind in the dialog below) comes back in with the next Tab.
        const outside = active === root.current || !root.current.contains(active);
        if (event.shiftKey && (active === first || outside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || outside)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      unregister();
      // Back to what had the focus before; if that is gone, to the layer that is on top now.
      if (previous?.isConnected) previous.focus();
      else topOverlay()?.focus();
    };
  }, []);
  // Rendered into the app root: a dialog opened inside a card or another dialog would otherwise be
  // clipped by that container (transforms and container queries make it the fixed-position frame).
  return createPortal(
    <div
      className={`dialog-backdrop ${backdropClassName}`}
      onMouseDown={(event) => {
        // A tap on the backdrop closes, but not in the first moment: the second tap of a double tap on the button
        // that opened the dialog would otherwise close it again before anyone sees it.
        if (closable && event.target === event.currentTarget && performance.now() - opened.current > 450) onClose();
      }}
    >
      <GlassSurface
        className={`dialog ${wide ? "wide" : ""} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        ref={root}
      >
        <header className="dialog-header">
          {onBack && <button className="icon-button dialog-back" aria-label={t("Zurück")} onClick={onBack}><ArrowLeft size={22} /></button>}
          {/* The window's own symbol in a tile that follows the theme; the EmberDeck mark where nothing fits better. */}
          {icon ? <span className="dialog-icon" aria-hidden="true">{icon}</span> : <BrandMark size={26} className="dialog-logo" />}
          <div className="dialog-title">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p id={subtitleId}>{subtitle}</p>}
          </div>
          {headerExtra}
          {closable && <button
            className="icon-button"
            aria-label={t("Schließen")}
            onClick={onClose}
          >
            <X size={21} />
          </button>}
        </header>
        <div className="dialog-content"><DialogBoundary>{children}</DialogBoundary></div>
      </GlassSurface>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
export function WidgetLibrary({
  mode,
  pageId,
  onClose,
  onPage,
}: {
  mode: Mode;
  pageId: string;
  onClose: () => void;
  /** Shows the page with this index (after a widget was put on a new page). */
  onPage?: (index: number) => void;
}) {
  const { update, toast } = useDeckActions();
  const profile = useProfile();
  const step = profile.settings.columns === 6 ? 2 : 1;
  const pageCount = profile.layouts[mode].length;
  const canAddPage = pageCount < 12;
  /** Full page: the widget goes onto a new page right after this one, which is then shown. */
  const addOnNewPage = (kind: WidgetKind, config?: Widget["config"]) => {
    if (!canAddPage) { toast(t("Höchstens 12 Seiten. Ein Widget verkleinern oder entfernen.")); return; }
    const widget = newWidget(kind);
    if (config) widget.config = structuredClone(config);
    const spec = widgetCatalog[kind];
    Object.assign(widget, freePosition([], widget.w, widget.h, spec.minW, spec.minH, profile.settings.columns === 6 ? 2 : 1) ?? { x: 0, y: 0 });
    const at = profile.layouts[mode].findIndex((p) => p.id === pageId) + 1;
    update((p) => { p.layouts[mode].splice(at, 0, { id: uid(), name: t("Seite {v}", { v: p.layouts[mode].length + 1 }), widgets: [widget] }); });
    onPage?.(at);
    toast(t("Neue Seite {v} mit „{name}“ angelegt. Wische zwischen den Seiten.", { v: at + 1, name: spec.name }));
    onClose();
  };
  const newEmptyPage = () => {
    if (!canAddPage) return;
    const at = profile.layouts[mode].findIndex((p) => p.id === pageId) + 1;
    update((p) => { p.layouts[mode].splice(at, 0, { id: uid(), name: t("Seite {v}", { v: p.layouts[mode].length + 1 }), widgets: [] }); });
    onPage?.(at);
    onClose();
  };
  const raster = useRaster();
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
    const page = profile.layouts[mode].find((p) => p.id === pageId)!;
    const widget = newWidget(kind);
    if (config) widget.config = structuredClone(config);
    // In portrait a widget that would be hidden there goes onto a new page as well, so it is seen right away.
    const widgets = addToPage(page.widgets, widget, raster, step);
    if (!widgets) { addOnNewPage(kind, config); return; }
    update((p) => { p.layouts[mode].find((page) => page.id === pageId)!.widgets = widgets; });
    onClose();
  };
  // Show up front what fits: the largest free area of the page, and per widget whether it fits there
  // (each widget is placed at the largest size that fits, down to its minimum).
  const current = profile.layouts[mode].find((p) => p.id === pageId)!;
  // In cells of the raster shown (coarse: two profile columns are one; portrait: the computed portrait places).
  const largest = largestFree(current.widgets, raster);
  const fits = (kind: WidgetKind) => fitsOnPage(current.widgets, newWidget(kind), raster, step);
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
export function WidgetSettings({
  mode,
  pageId,
  widget,
  onClose,
  onPage,
}: {
  mode: Mode;
  pageId: string;
  widget: Widget;
  onClose: () => void;
  /** Shows the page with this index (after the widget was moved there). */
  onPage?: (index: number) => void;
}) {
  const { update, toast, run } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf("claude", "codex", "dashboardDeviceName", "monitors", "oledActive", "sensors");
  const raster = useRaster();
  const { cols, rows, scale } = rasterSize(raster);
  const [armedRemove, setArmedRemove] = useState(false);
  /** A short note when free room made a copy or a moved widget smaller than the original (in cells shown). */
  const smaller = (pos: { w: number; h: number }, text: string) => {
    if (pos.w < widget.w || pos.h < widget.h) toast(t(text, { w: Math.ceil(pos.w / scale), h: pos.h }));
  };
  const [draft, setDraftState] = useState(structuredClone(widget.config));
  // Changes take effect right away (written shortly after the last change and on close), like every other setting;
  // closing with Escape, the X or a tap beside the dialog keeps them. Undo in edit mode takes them back.
  const writer = useRef<DeferredWriter<Widget["config"]> | null>(null);
  writer.current ??= deferredWriter<Widget["config"]>((config) => update((p) => {
    const target = p.layouts[mode].find((x) => x.id === pageId)?.widgets.find((w) => w.id === widget.id);
    if (target) target.config = structuredClone(config);
  }));
  useEffect(() => () => writer.current?.flush(), []);
  useFlushOnExit(() => writer.current?.flush());
  const setDraft = (next: Widget["config"]) => { setDraftState(next); writer.current?.set(next); };
  const [search, setSearch] = useState("");
  const tiles = draft.controlTiles ?? defaultControlTiles;
  const toggleTile = (id: ControlTile) => {
    const next = tiles.includes(id) ? tiles.filter((x) => x !== id) : [...tiles, id];
    if (!next.length) return toast(t("Mindestens eine Kachel bleibt."));
    setDraft({ ...draft, controlTiles: next.join() === defaultControlTiles.join() ? undefined : next });
  };
  const [targetPage, setTargetPage] = useState(pageId);
  const [builder, setBuilder] = useState(false);
  const hotkeyRadios = useRadioGroup(hotkeyLetters, String.fromCharCode(draft.hotkey ?? 79));
  const spec = widgetCatalog[widget.kind];
  const done = () => {
    writer.current?.flush();
    onClose();
  };
  const duplicate = () => {
    writer.current?.flush();
    const page = profile.layouts[mode].find((p) => p.id === pageId)!;
    const position = freePosition(page.widgets, widget.w, widget.h, spec.minW, spec.minH, profile.settings.columns === 6 ? 2 : 1);
    if (!position) {
      toast(t("Keine freie Fläche für eine Kopie."));
      return;
    }
    update((p) =>
      p.layouts[mode]
        .find((x) => x.id === pageId)!
        .widgets.push({ ...structuredClone(widget), config: structuredClone(draft), id: uid(), ...position }),
    );
    smaller(position, msg("Die Kopie ist {w} × {h} groß: Mehr Platz war auf dieser Seite nicht frei."));
    onClose();
  };
  const move = () => {
    writer.current?.flush();
    const index = profile.layouts[mode].findIndex((p) => p.id === targetPage);
    const page = profile.layouts[mode][index];
    if (!page) return;
    const pos = freePosition(page.widgets, widget.w, widget.h, spec.minW, spec.minH, profile.settings.columns === 6 ? 2 : 1);
    if (!pos) {
      toast(t("Zielseite hat keinen freien Platz."));
      return;
    }
    // The portrait place belonged to the old page; on the new one the widget is arranged in portrait again.
    const moved = { ...widget };
    delete moved.portrait;
    update((p) => {
      p.layouts[mode].find((x) => x.id === pageId)!.widgets = p.layouts[mode]
        .find((x) => x.id === pageId)!
        .widgets.filter((w) => w.id !== widget.id);
      p.layouts[mode]
        .find((x) => x.id === targetPage)!
        .widgets.push({ ...moved, ...pos, config: draft });
    });
    // The result is shown: the target page comes into view, and a smaller size is named.
    onPage?.(index);
    smaller(pos, msg("Auf der Zielseite war Platz für {w} × {h}: Das Widget wurde so weit verkleinert."));
    onClose();
  };
  const hasContent = hasOwnContent({ ...widget, config: draft });
  const remove = () => {
    // Widgets with something written by hand (notes, checklists, the widget builder) go only after a second tap.
    if (removalStep(hasContent, armedRemove) === "arm") {
      setArmedRemove(true);
      window.setTimeout(() => setArmedRemove(false), confirmWindowMs);
      return;
    }
    // Removing the card that switched OLED protection on must not leave a screen black with no way back.
    if (snapshot.oledActive && (widget.kind === "oled" || widget.kind === "controls")) { void run("oled.toggle", {}); toast(t("OLED-Schutz beendet.")); }
    update((p) => {
      const page = p.layouts[mode].find((x) => x.id === pageId)!;
      page.widgets = page.widgets.filter((w) => w.id !== widget.id);
    });
    onClose();
  };
  // Position and size with the keyboard or by tapping (instead of dragging), in cells of the raster shown.
  const page = profile.layouts[mode].find((p) => p.id === pageId);
  const cells = page ? cellsOf(page.widgets, widget.id, raster) : null;
  const min = minCells(widget, raster);
  const place = (change: Partial<Placement>) => {
    if (!page || !cells) return;
    const result = placeWidget(page.widgets, widget.id, { ...cells, ...change }, raster);
    if ("error" in result) {
      toast(result.error === "taken" ? t("Dort liegt schon ein anderes Widget. Erst dieses verschieben oder verkleinern.")
        : result.error === "min" ? t("Kleiner geht dieses Widget nicht.") : t("Dort ist der Rand des Rasters."));
      return;
    }
    update((p) => { p.layouts[mode].find((x) => x.id === pageId)!.widgets = result.widgets; });
  };
  return (
    <Dialog
      icon={<WidgetIcon kind={widget.kind} />}
      title={t("{name} einstellen", { name: spec.name })}
      subtitle={t("Diese Einstellungen gelten nur für diese Widget-Instanz.")}
      onClose={onClose}
    >
      {widget.kind === "controls" && <div className="field">
        <span className="field-label">{t("Kacheln")}</span>
        <p className="muted">{t("Antippen fügt eine Kachel hinzu oder entfernt sie; die Reihenfolge folgt dem Antippen. Die Kacheln ordnen sich passend zur Kartengröße an.")}</p>
        <div className="choice-chips tile-chips">
          {controlTiles.map((id) => <button key={id} aria-pressed={tiles.includes(id)} className={tiles.includes(id) ? "active" : ""} onClick={() => toggleTile(id)}>
            {tiles.includes(id) && <span className="tile-order">{tiles.indexOf(id) + 1}</span>}{controlTileLabels[id]}</button>)}
        </div>
      </div>}
      {widget.kind === "mixer" && <ChoiceChips label={t("Apps im Mixer")} value={draft.mixerMode ?? "smart"} columns={2}
        options={[["smart", t("Nur Wichtiges")], ["all", t("Alle Apps")]] as const}
        onChange={(mixerMode) => setDraft({ ...draft, mixerMode: mixerMode === "smart" ? undefined : mixerMode })} />}
      {widget.kind === "mixer" && <p className="muted">{t("Einzelne Apps blendest du direkt am Widget über das Zahnrad ein oder aus.")}</p>}
      {widget.kind === "power" && <ChoiceChips label={t("Aktion")} value={draft.powerAction ?? "group"} columns={4}
        options={[["group", t("Alle als Gruppe")], ...Object.entries(powerActions).map(([id, a]) => [id, a.title] as const)] as const}
        onChange={(action) => setDraft({ ...draft, powerAction: action === "group" ? undefined : action as import("./power").PowerAction })} />}
      {widget.kind === "custom" && <button className="primary-button builder-open" onClick={() => setBuilder(true)}><Blocks size={18} />{t("Im Baukasten bearbeiten")}</button>}
      {builder && <CustomWidgetEditor initial={draft.custom ?? sampleCustom()} onClose={() => setBuilder(false)}
        onSave={(custom) => { setDraft({ ...draft, custom }); setBuilder(false); }} />}
      {widget.kind === "sensors" && (
        <>
          <ChoiceChips label={t("Darstellung")} value={draft.display ?? "bars"}
            options={[["bars", t("Werte & Balken")], ["numbers", t("Zahlenwerte")], ["graph", t("Verlauf")]] as const}
            onChange={(display) => setDraft({ ...draft, display })} />
          <Toggle label={t("Modellnamen zeigen")} detail={t("Prozessor, Grafikkarte und Arbeitsspeicher mit Namen, etwa „Ryzen 7 7800X3D“, „RTX 4070“ oder „32 GB DDR5-6000“. Kleine Karten kürzen den Namen. Aus: nur CPU, GPU und RAM.")}
            checked={draft.hardwareNames ?? true} onChange={(hardwareNames) => setDraft({ ...draft, hardwareNames: hardwareNames ? undefined : false })} />
          <ChoiceChips label={t("Anzeige alle")} value={sensorDisplaySeconds(draft.pollSeconds)}
            options={sensorDisplaySteps.map((s) => [s, `${s} s`] as const)}
            onChange={(pollSeconds) => setDraft({ ...draft, pollSeconds })} />
          <p className="muted">{t("Nur die Anzeige: Gemessen wird mit jeder Aktualisierung (etwa alle 2 Sekunden), solange die Karte zu sehen ist.")}</p>
          <div className="form-row">
            <Stepper label={t("Warnschwelle für % und °C")} value={draft.warning} min={0} max={200} step={5} offLabel={t("Aus")} start={80}
              onChange={(warning) => setDraft({ ...draft, warning })} />
          </div>
          <label className="field">
            {t("Sensoren auswählen")}<input
              placeholder={t("Sensor oder Hardware suchen …")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <p className="muted">
            {t("Ohne Auswahl: CPU, GPU und RAM. Sensoren ohne Messwert bleiben als „Nicht verfügbar“ sichtbar.")}</p>
          <div className="sensor-picker">
            {snapshot.sensors
              .filter((s) =>
                `${s.group} ${s.name}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((sensor) => (
                <label key={sensor.id} className="check-row">
                  <input
                    type="checkbox"
                    checked={draft.sensorIds?.includes(sensor.id) ?? false}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        sensorIds: e.target.checked
                          ? [...(draft.sensorIds ?? []), sensor.id]
                          : (draft.sensorIds ?? []).filter(
                              (id) => id !== sensor.id,
                            ),
                      })
                    }
                  />
                  <span>
                    <strong>{t(sensor.name)}</strong>
                    <small>{sensor.group}</small>
                  </span>
                  {/* Without administrator rights many CPU clock and core sensors have no value: say why instead of "—". */}
                  {sensor.value === null ? <span className="muted" title={t("Dieser Sensor liefert ohne Administratorrechte (bzw. ohne den EmberDeck-Dienst) keinen Wert.")}>{t("kein Wert")}</span>
                    : <span>{num(sensor.value, 1)}{" "}{sensor.unit}</span>}
                </label>
              ))}
          </div>
        </>
      )}
      <FeatureSettings widget={widget} draft={draft} setDraft={setDraft} />
      {widget.kind === "limits" && <ChoiceChips label={t("Anzeigen")} value={draft.limitsAgent ?? "both"}
        options={[["both", t("Codex und Claude")], ["codex", t("Nur Codex")], ["claude", t("Nur Claude")]] as const}
        onChange={(value) => setDraft({ ...draft, limitsAgent: value === "both" ? undefined : value })} />}
      {widget.kind === "shortcuts" && <ChoiceChips label={t("Gruppe")} value={draft.shortcutGroup ?? ""}
        options={[["", t("Alle Shortcuts")], ...[...new Set(profile.shortcuts.map((s) => s.group).filter((g): g is string => !!g))].map((g) => [g, g] as const)]}
        onChange={(group) => setDraft({ ...draft, shortcutGroup: group || undefined })} />}
      {widget.kind === "timer" && draft.timerMode !== "sleep" && <Toggle label={t("Nicht stören während der Timer läuft")} checked={draft.timerDnd ?? false} onChange={(timerDnd) => setDraft({ ...draft, timerDnd })} />}
      {widget.kind === "media" && <Toggle label={t("Wetter zeigen, solange nichts läuft")} detail={profile.settings.weather.enabled ? t("Pausierte Wiedergabe bleibt zwei Minuten stehen.") : t("Dafür in den Einstellungen unter Wetter einen Standort wählen.")}
        checked={draft.idleWeather ?? false} onChange={(idleWeather) => setDraft({ ...draft, idleWeather: idleWeather || undefined })} />}
      {widget.kind === "homecontrols" && <HomeEntityPicker value={draft.haEntities ?? []} onChange={(haEntities) => setDraft({ ...draft, haEntities })} />}
      {widget.kind === "agents" && (
        <>
          <ChoiceChips label={t("Agent")} value={draft.agent ?? "codex"} options={[["codex", "Codex"], ["claude", "Claude Code"]] as const}
            onChange={(agent) => setDraft({ ...draft, agent, pinnedSession: undefined })} />
          <ChoiceList label={t("Sitzung anheften")} value={draft.pinnedSession ?? ""}
            options={[{ value: "", label: t("Aktive Sitzung automatisch wählen") },
              ...snapshot[draft.agent ?? "codex"].sessions.slice(0, 12).map((session) => ({ value: session.id, label: session.title.slice(0, 100) || t("Ohne Titel"), detail: session.cwd }))]}
            onChange={(id) => setDraft({ ...draft, pinnedSession: id || undefined })} />
        </>
      )}
      {(widget.kind === "oled" || widget.kind === "controls") && (
        <>
          <ChoiceList label={t("Zu schützender Monitor")} value={draft.monitorId ?? ""}
            options={[{ value: "", label: t("Automatisch"), detail: t("Bei genau einem weiteren Monitor") },
              ...snapshot.monitors.filter(m => m.deviceName !== snapshot.dashboardDeviceName).map((m) => ({ value: m.id, label: m.deviceName.replace(/^.*DISPLAY/i, "Display "), detail: `${m.width} × ${m.height}${m.primary ? t(" · Hauptmonitor") : ""}` }))]}
            onChange={(monitorId) => setDraft({ ...draft, monitorId: monitorId || undefined })} />
          {widget.kind === "oled" && <><div className="field">
            <span className="field-label">{t("Notfall-Hotkey: Strg + Alt + Umschalt +")}{" "}{String.fromCharCode(draft.hotkey ?? 79)}</span>
            <div className="choice-chips hotkey-chips" role="radiogroup" aria-label={t("Notfall-Hotkey")} onKeyDown={hotkeyRadios.onKeyDown}>
              {hotkeyLetters.map((c, index) => (
                <button key={c} role="radio" aria-checked={(draft.hotkey ?? 79) === c.charCodeAt(0)} tabIndex={hotkeyRadios.tabIndex(index)} className={(draft.hotkey ?? 79) === c.charCodeAt(0) ? "active" : ""}
                  onClick={() => setDraft({ ...draft, hotkey: c.charCodeAt(0) })}>{c}</button>
              ))}
            </div>
          </div>
          <Toggle
            checked={draft.exitOnInput ?? false}
            onChange={(value) => setDraft({ ...draft, exitOnInput: value })}
            label={t("Bei Maus- oder Tastaturaktivität beenden")}
          />
          <p className="info-box">
            {t("Nur ein anderer Monitor als das Dashboard ist erlaubt. Der separate Schutzprozess schließt ohne Heartbeat nach spätestens 5 Sekunden.")}</p>
          </>}
        </>
      )}
      {/* What belongs to this widget comes first; the look every widget has is one tap away, the long press below. */}
      <details className="widget-section">
        <summary><ChevronRight size={18} aria-hidden="true" className="widget-section-chevron" /><strong>{t("Aussehen")}</strong><small>{t("Beschriftung, Kartenstil, Akzentfarbe, Titelzeile")}</small></summary>
        <label className="field">
          {t("Beschriftung")}<input
            value={draft.title ?? ""}
            placeholder={spec.name}
            maxLength={60}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </label>
        <ChoiceChips label={t("Kartenstil")} value={draft.cardStyle ?? "theme"} columns={5}
          options={[["theme", t("Wie Theme")], ...cardStyles.map((c) => [c, cardStyleLabels[c]] as const)] as const}
          onChange={(style) => setDraft({ ...draft, cardStyle: style === "theme" ? undefined : style as CardStyle })} />
        <div className="field">
          <span className="field-label">{t("Akzentfarbe")}</span>
          <div className="widget-style-row" role="group" aria-label={t("Akzentfarbe dieses Widgets")}>
            <button className="secondary-button" aria-pressed={!draft.accent} onClick={() => setDraft({ ...draft, accent: undefined })}>{t("Wie Theme")}</button>
            {widgetAccents.map((color) => { const name = colorName(color); return (
              <button key={color} className="accent-dot" style={{ background: color }} aria-label={name} title={name} aria-pressed={draft.accent === color}
                onClick={() => setDraft({ ...draft, accent: color })} />); })}
            <input type="color" aria-label={t("Eigene Akzentfarbe")} value={draft.accent ?? profile.settings.accent} onChange={(e) => setDraft({ ...draft, accent: e.target.value })} />
          </div>
        </div>
        <Toggle label={t("Titelzeile ausblenden")} detail={t("Nur der Inhalt ist zu sehen; im Bearbeiten-Modus bleibt die Zeile zum Verschieben.")}
          checked={draft.hideTitle ?? false} onChange={(hideTitle) => setDraft({ ...draft, hideTitle: hideTitle || undefined })} />
      </details>
      <h4 className="editor-label">{t("Bedienung")}</h4>
      <ActionPicker label={t("Lang drücken auf die Karte")} value={draft.longPress} onChange={(longPress) => setDraft({ ...draft, longPress })} />
      <div className="section-divider" />
      {cells ? <div className="field">
        <span className="field-label">{t("Position und Größe")}</span>
        <div className="form-row widget-place">
          <Stepper label={t("Spalte")} value={cells.x + 1} min={1} max={cols} onChange={(v) => v !== undefined && place({ x: v - 1 })} />
          <Stepper label={t("Zeile")} value={cells.y + 1} min={1} max={rows} onChange={(v) => v !== undefined && place({ y: v - 1 })} />
          <Stepper label={t("Breite")} value={cells.w} min={min.w} max={cols} onChange={(v) => v !== undefined && place({ w: v })} />
          <Stepper label={t("Höhe")} value={cells.h} min={min.h} max={rows} onChange={(v) => v !== undefined && place({ h: v })} />
        </div>
      </div> : <p className="muted">{t("Im Hochformat ist dieses Widget gerade ausgeblendet, weil es nicht auf die Seite passt. Entfernen oder auf eine andere Seite verschieben.")}</p>}
      {profile.layouts[mode].length > 1 ? <div className="form-row">
        <ChoiceChips label={t("Auf andere Seite verschieben")} value={targetPage}
          options={profile.layouts[mode].map((page) => [page.id, page.name] as const)} onChange={setTargetPage} />
        <button
          className="secondary-button align-bottom"
          disabled={targetPage === pageId}
          onClick={move}
        >
          {t("Verschieben")}</button>
      </div> : <p className="muted">{t("Zum Verschieben gibt es noch keine zweite Seite. Unten in der Leiste fügt „Seite“ eine hinzu.")}</p>}
      <div className="dialog-actions split sticky">
        <button className="danger-button" aria-label={armedRemove ? t("Widget mit Inhalt wirklich entfernen") : t("Entfernen")} onClick={remove}>
          <Trash2 size={16} />
          {armedRemove ? t("Wirklich?") : t("Entfernen")}</button>
        <button className="secondary-button" onClick={duplicate}>
          <Copy size={16} />
          {t("Duplizieren")}</button>
        <button className="primary-button" onClick={done}>
          <Check size={16} />
          {t("Fertig")}</button>
      </div>
    </Dialog>
  );
}
/** Touch replacement for short <select>s: large chips in a radiogroup. */
/** Cancel / confirm row of a confirmation dialog. The confirm button only becomes active after a moment, so a double
 *  tap on the button that opened the dialog (touch screens report those easily) cannot confirm by accident; Cancel
 *  has the focus. */
export function ConfirmActions({ label, danger = false, onCancel, onConfirm, armMs = 900 }: {
  label: string; danger?: boolean; onCancel: () => void; onConfirm: () => void; armMs?: number;
}) {
  const [armed, setArmed] = useState(armMs <= 0);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const focus = window.setTimeout(() => cancel.current?.focus(), 0);
    const arm = window.setTimeout(() => setArmed(true), armMs);
    return () => { window.clearTimeout(focus); window.clearTimeout(arm); };
  }, [armMs]);
  return <div className="power-confirm">
    <button ref={cancel} className="secondary-button" onClick={onCancel}>{t("Abbrechen")}</button>
    <button className={`primary-button ${danger ? "danger" : ""}`} data-armed={armed} aria-disabled={!armed}
      onClick={() => { if (armed) onConfirm(); }}>{label}</button>
  </div>;
}

export function ChoiceChips<T extends string | number>({ label, value, options, onChange, columns }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; columns?: number;
}) {
  const radios = useRadioGroup(options.map(([option]) => option), value);
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="choice-chips" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
        {options.map(([option, text], index) => (
          <button key={String(option)} role="radio" aria-checked={option === value} tabIndex={radios.tabIndex(index)} className={option === value ? "active" : ""} onClick={() => onChange(option)}>{text}</button>
        ))}
      </div>
    </div>
  );
}
/** The option closest to a stored value, so values saved before the steps existed still mark a chip. */
const nearest = (value: number, options: number[]) => options.reduce((best, option) => Math.abs(option - value) < Math.abs(best - value) ? option : best, options[0]);
/** Touch replacement for long <select>s: one row per option. */
export function ChoiceList<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string; detail?: string }[]; onChange: (value: T) => void;
}) {
  const radios = useRadioGroup(options.map((option) => option.value), value);
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="choice-list" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
        {options.map((option, index) => (
          <button key={option.value} role="radio" aria-checked={option.value === value} tabIndex={radios.tabIndex(index)} className={option.value === value ? "active" : ""} onClick={() => onChange(option.value)}>
            <span className="choice-dot" aria-hidden="true" />
            <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
/** Touch replacement for number inputs: − value +. `value === undefined` shows "Aus" when allowed. */
export function Stepper({ label, value, min, max, step = 1, unit = "", onChange, offLabel, start, format }: {
  label: string; value: number | undefined; min: number; max: number; step?: number; unit?: string;
  onChange: (value: number | undefined) => void; offLabel?: string; start?: number;
  /** Shows the value in its own form (e.g. a clock time) instead of "value unit". */
  format?: (value: number) => string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));
  const off = value === undefined;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="stepper" role="group" aria-label={label}>
        <button aria-label={t("{label} verringern", { label })} disabled={!off && value! <= min && !offLabel} onClick={() => onChange(off ? clamp(start ?? min) : value! <= min && offLabel ? undefined : clamp(value! - step))}><Minus size={22} /></button>
        <output aria-live="polite">{off ? offLabel : format ? format(value!) : `${value}${unit ? " " + unit : ""}`}</output>
        <button aria-label={t("{label} erhöhen", { label: label })} disabled={!off && value! >= max} onClick={() => onChange(off ? clamp(start ?? min) : clamp(value! + step))}><Plus size={22} /></button>
      </div>
    </div>
  );
}
/** Multi-select of controllable Home Assistant entities with search and order. */
function HomeEntityPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const snapshot = useSnapshotOf("haStatus");
  // Every controllable entity (the live data carries only those widgets show).
  const catalog = useHaCatalog();
  const [search, setSearch] = useState("");
  const all = catalog.filter((c) => c.domain !== "calendar");
  const domainName: Record<string, string> = { light: t("Licht"), switch: t("Schalter"), input_boolean: t("Helfer"), fan: t("Ventilator"), scene: t("Szene"), script: t("Skript") };
  if (snapshot.haStatus !== "Verbunden") return <>
    <p className="info-box">{t("Home Assistant ist nicht verbunden. Zuerst unter Einstellungen → Home Assistant verbinden.")}</p>
    <IntegrationGuide topic="ha" place="elsewhere" />
  </>;
  const filtered = all.filter((c) => `${c.name} ${c.id}`.toLowerCase().includes(search.toLowerCase()));
  const move = (id: string, by: number) => { const next = [...value]; const i = next.indexOf(id); const j = i + by; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; onChange(next); };
  return <div className="field">
    <span className="field-label">{t("Ausgewählt (")}{value.length}/24)</span>
    {value.length ? <div className="ha-selected">{value.map((id, i) => { const name = all.find((c) => c.id === id)?.name ?? id; return <div key={id}>
      <span><strong>{name}</strong><small>{domainName[id.split(".")[0]] ?? id.split(".")[0]}</small></span>
      {/* Each button names its device: a list of ten "Remove" says nothing to a screen reader. */}
      <button className="icon-button" aria-label={t("{name} nach vorn", { name })} disabled={i === 0} onClick={() => move(id, -1)}><ArrowUp size={18} /></button>
      <button className="icon-button" aria-label={t("{name} nach hinten", { name })} disabled={i === value.length - 1} onClick={() => move(id, 1)}><ArrowDown size={18} /></button>
      <button className="icon-button" aria-label={t("{name} entfernen", { name })} onClick={() => onChange(value.filter((x) => x !== id))}><X size={18} /></button>
    </div>; })}</div> : <p className="muted">{t("Noch nichts ausgewählt.")}</p>}
    <span className="field-label">{t("Hinzufügen")}</span>
    <input aria-label={t("Geräte suchen")} placeholder={t("Licht, Steckdose, Szene suchen …")} value={search} onChange={(e) => setSearch(e.target.value)} />
    <div className="ha-available">{filtered.filter((c) => !value.includes(c.id)).slice(0, 40).map((c) =>
      <button key={c.id} disabled={value.length >= 24} onClick={() => onChange([...value, c.id])}>
        <Plus size={18} /><span><strong>{c.name}</strong><small>{domainName[c.domain] ?? c.domain} · {c.state}</small></span></button>)}
      {!filtered.length && <p className="muted">{t("Keine passenden Geräte.")}</p>}
    </div>
  </div>;
}
export function Toggle({
  checked,
  onChange,
  label,
  detail,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  detail?: string;
  disabled?: boolean;
}) {
  const detailId = useId();
  // Accessible name = label only; the detail is announced as description.
  return (
    <label className="toggle-row">
      <span>
        <strong>{label}</strong>
        {detail && <small id={detailId}>{detail}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-describedby={detail ? detailId : undefined}
        disabled={disabled}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
/** "Direkt von diesem PC" in Hilfe & Info: host memory and CPU time change with every update, so only this block
 * follows them (not the whole settings dialog). */
function HostDiagnostics({ version }: { version: string }) {
  const snapshot = useSnapshotOf("claude", "codex", "haStatus", "monitors", "resources", "sensorError", "sensors");
  return (
    <>
      <h3>{t("Direkt von diesem PC")}</h3>
      <dl className="diagnostic-list">
        <dt>{t("Version")}</dt>
        <dd>{version || t("Browser-Vorschau")}</dd>
        <dt>{t("Monitore")}</dt>
        <dd>
          {snapshot.monitors
            .map((m) => `${m.width} × ${m.height}`)
            .join(", ") || t("Nicht verbunden")}
        </dd>
        <dt>{t("Sensoren")}</dt>
        <dd>
          {snapshot.sensors.length} {" "}{t("erkannt ·")}{" "}
          {snapshot.sensors.filter((s) => s.value !== null).length} {" "}{t("mit Messwert")}</dd>
        <dt>{t("Windows-Host RAM")}</dt>
        <dd>
          {snapshot.resources
            ? `${num(snapshot.resources.workingSetMB, 1)} MB`
            : t("Nicht verfügbar")}
        </dd>
        <dt>{t("Windows-Host CPU-Zeit")}</dt>
        <dd>
          {snapshot.resources
            ? `${num(snapshot.resources.cpuSeconds, 1)} s`
            : t("Nicht verfügbar")}
        </dd>
        <dt>Codex</dt>
        <dd>{t(snapshot.codex.status)}</dd>
        <dt>Claude Code</dt>
        <dd>{t(snapshot.claude.status)}</dd>
        <dt>Home Assistant</dt>
        <dd>{t(snapshot.haStatus)}</dd>
      </dl>
      <p className="info-box">
        {t("RAM-Wert umfasst den .NET-Host. WebView2-Unterprozesse sind zusätzlich zu messen. Noch keine Gaming-Performancefreigabe. Logs und automatische Profilsicherung liegen unter %LOCALAPPDATA%\\EmberDeck.")}</p>
      {snapshot.sensorError && (
        <p className="muted">{t(snapshot.sensorError)}</p>
      )}
    </>
  );
}
export function SettingsDialog({
  actions,
  onClose,
  mode,
  initialTab = "",
  help,
}: {
  actions: React.ReactNode;
  onClose: () => void;
  mode: Mode;
  /** Open on this section (e.g. "themes" or "help" from the tour). */
  initialTab?: string;
  /** Content of the "Hilfe & Info" section (setup, tour, what's new, diagnostics). */
  help?: React.ReactNode;
}) {
  const { update, replace, run, toast } = useDeckActions();
  const profile = useProfile();
  const { version } = useDeckStatus();
  const snapshot = useSnapshotOf("dashboardDeviceName", "haCheck", "haStatus", "monitors", "security");
  const [tab, setTab] = useState(initialTab);
  const [displayId, setDisplayId] = useState(profile.settings.displayId);
  const [fullscreen, setFullscreen] = useState(profile.settings.fullscreen);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [ha, setHa] = useState<{ enabled: boolean; url: string; entities: string; token: string; certificate?: CertificatePin | null }>({
    enabled: false,
    url: "",
    entities: "",
    token: "",
  });
  const [brightness, setBrightness] = useState<number | null>(null);
  // Live while sliding: the monitor follows at most every 180 ms (DDC/CI is slow), the last value always goes out.
  const brightnessSent = useRef({ at: 0, timer: 0 });
  const sendBrightness = (value: number, now = false) => {
    const state = brightnessSent.current;
    window.clearTimeout(state.timer);
    const send = () => { state.at = performance.now(); void run("display.brightness", { id: displayId, value }); };
    if (now || performance.now() - state.at > 180) send(); else state.timer = window.setTimeout(send, 180);
  };
  // DDC/CI is read automatically for the chosen monitor when this page opens (no extra button press).
  const [ddc, setDdc] = useState<"idle" | "reading" | "none">("idle");
  useEffect(() => {
    if (tab !== "display" || !displayId) return;
    let live = true; setDdc("reading"); setBrightness(null);
    void run<number | null>("display.brightness", { id: displayId }).then((result) => {
      if (!live) return;
      setBrightness(typeof result === "number" ? result : null); setDdc(typeof result === "number" ? "idle" : "none");
    });
    return () => { live = false; };
  }, [tab, displayId, run]);
  const [reset, setReset] = useState(false);
  // Export for sharing (default) leaves out personal and device values; off = a complete backup of this profile.
  const [shareExport, setShareExport] = useState(true);
  // Page waiting for its second tap before it is removed (with all its widgets).
  const [armedPage, setArmedPage] = useState<string | null>(null);
  // Home Assistant: a working connection is shown as such; address and token fields only for changing it.
  const haConnected = snapshot.haStatus === "Verbunden";
  const [haEdit, setHaEdit] = useState(false);
  const [haForget, setHaForget] = useState(false);
  // The test calls the script "emberdeck_test" in Home Assistant; when it does not exist yet, show how to create it.
  const [haScriptMissing, setHaScriptMissing] = useState(false);
  useEffect(() => {
    void run<{
      autostartEnabled: boolean;
      autostartAvailable?: boolean;
      ha?: { enabled: boolean; url: string; entities: string[]; certificate?: CertificatePin | null };
    }>("settings.read").then((result) => {
      if (result) {
        setAutostart(result.autostartAvailable === false ? null : result.autostartEnabled);
        if (result.ha)
          setHa({
            ...result.ha,
            entities: result.ha.entities.join("\n"),
            token: "",
          });
      }
    });
  }, [run]);
  const setting = <K extends keyof Profile["settings"]>(
    key: K,
    value: Profile["settings"][K],
  ) =>
    update((p) => {
      p.settings[key] = value;
    });
  // Sections in five groups with a heading each (the ids stay: tour, search and links open sections by id).
  const groups: [string, [string, string][]][] = [
    [t("Aussehen"), [["themes", t("Themes")], ["appearance", t("Darstellung")], ["background", t("Hintergründe")]]],
    [t("Dashboard"), [["layouts", t("Seiten & Profile")], ["pages", t("Feste Seiten")], ["navigation", t("Menüleiste")], ["shortcuts", t("Shortcuts")]]],
    [t("System"), [["display", t("Windows & Monitor")], ["hotkeys", t("Tastenkürzel")], ["automation", t("Automatische Modi")]]],
    [t("Verbindungen"), [["integrations", t("Integrationen")], ["ha", t("Home Assistant")], ["weather", t("Wetter")], ["notifications", t("Mitteilungen")]]],
    [t("Hilfe & Sicherheit"), [["security", t("Sicherheit & Kompatibilität")], ["help", t("Hilfe & Info")]]],
  ];
  const tabs = groups.flatMap(([, sections]) => sections);
  const tabInfo: Record<string, [LucideIconType, string]> = {
    themes: [Sparkles, t("Vorlagen, eigene, je Ansicht")], appearance: [Palette, t("Farbe, Schrift, Kartenstil")], background: [ImageIcon, t("Motiv, Bild, Video, Wallpaper Engine")],
    navigation: [PanelBottom, t("Ziele der unteren Leiste")], display: [Monitor, t("Monitor, Vollbild, Helligkeit")],
    layouts: [LayoutGrid, t("Seiten, Profile, Sicherungen")], shortcuts: [Zap, t("Programme, Ordner, Webseiten")], hotkeys: [Keyboard, t("Globale Tasten, an/aus")], pages: [LayoutGrid, t("Gaming-Werte, Standby, Helligkeit")],
    weather: [CloudSun, t("Ort und Einheit")], automation: [Workflow, t("Wann welche Ansicht kommt")],
    integrations: [Plug, t("SteamGridDB, Discord, GitHub, Spotify, Steam, Kurse")], ha: [House, t("Meldungen aus dem Haushalt")],
    notifications: [Bell, t("Pop-ups, Ton, Nicht stören")], security: [ShieldCheck, securityHint(snapshot.security)], help: [LifeBuoy, t("Tour, Einrichtung, Neuigkeiten, Diagnose")],
  };
  // 7-10" panels: full-screen settings with an overview of tiles instead of a side list.
  const compact = useCompactScreen();
  const current = compact ? tab : tab || "themes";
  // Search across all sections: a hit opens its section, scrolls to the control and highlights it for a moment.
  const [query, setQuery] = useState("");
  const [focusLabel, setFocusLabel] = useState("");
  const hits = query.trim() ? searchItems(settingIndex, query, (e) => `${t(e.label)} ${e.label} ${e.words ?? ""}`).slice(0, 12) : [];
  useEffect(() => {
    if (!focusLabel) return;
    const timer = window.setTimeout(() => {
      const root = document.querySelector(".settings-pane") ?? document.querySelector(".dialog");
      const target = [...(root?.querySelectorAll("label, h3, h4, .field-label, .toggle-row, .choice-group, legend, strong, span") ?? [])]
        .find((el) => el.textContent?.trim().startsWith(focusLabel));
      const box = (target?.closest(".field, .toggle-row, .choice-group, section, label") ?? target) as HTMLElement | null;
      if (box) { box.scrollIntoView({ block: "center", behavior: "smooth" }); box.classList.add("search-hit"); window.setTimeout(() => box.classList.remove("search-hit"), 2200); }
      setFocusLabel("");
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusLabel, tab]);
  // The search sits in the title bar behind a magnifier, so it takes no height from the open section (1280 x 720: the
  // section had 381 of 720 px before). Escape in the field closes only the search.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const closeSearch = () => { setSearchOpen(false); setQuery(""); };
  const search = <div className={`settings-search in-header ${searchOpen ? "open" : ""}`}>
    {searchOpen && <input type="search" value={query} autoFocus aria-label={t("Einstellungen durchsuchen")} placeholder={t("Einstellung suchen, z. B. Helligkeit, Farbe, Update …")}
      onChange={(e) => setQuery(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); closeSearch(); searchToggle.current?.focus(); } }} />}
    <button ref={searchToggle} className={`icon-button settings-search-toggle ${searchOpen ? "active" : ""}`} aria-expanded={searchOpen}
      aria-label={searchOpen ? t("Suche schließen") : t("Einstellungen durchsuchen")} onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}>
      <Search size={21} aria-hidden="true" /></button>
    {/* Hits are ordinary buttons in a list (they open a section, there is nothing to select); the count is announced. */}
    <p className="sr-only" role="status">{query.trim() ? (hits.length ? t("{n} Treffer", { n: hits.length }) : t("Nichts gefunden.")) : ""}</p>
    {searchOpen && query.trim() && <div className="settings-search-results">
      {hits.length ? <ul aria-label={t("Treffer")}>{hits.map((hit) => <li key={hit.tab + hit.label}><button onClick={() => { setTab(hit.tab); closeSearch(); setFocusLabel(t(hit.label)); }}>
        <strong>{t(hit.label)}</strong><small>{tabs.find(([id]) => id === hit.tab)?.[1]}</small><ChevronRight size={16} aria-hidden="true" /></button></li>)}</ul>
        : <p className="muted">{t("Nichts gefunden. Ein anderes Wort probieren, etwa „Farbe“ statt „Theme“.")}</p>}
    </div>}
  </div>;
  // Quick actions only where the sections are chosen: on the overview (small panels) or above the section list.
  const quick = <div className="settings-quick" role="group" aria-label={t("Schnellaktionen")}>{actions}</div>;
  return (
    <Dialog
      title={compact && current ? tabs.find(([id]) => id === current)?.[1] ?? t("Dein EmberDeck") : t("Dein EmberDeck")}
      onClose={onClose}
      wide
      onBack={compact && current ? () => setTab("") : undefined}
      headerExtra={search}
    >
      {compact && !current ? (
        <div className="settings-overview">
          {quick}
          {groups.map(([name, sections]) => <section key={name} className="settings-group">
            <h3 className="settings-group-title">{name}</h3>
            <div className="settings-tiles">
              {sections.map(([id, label]) => { const [Icon, hint] = tabInfo[id]; return (
                <button key={id} className="settings-tile" aria-label={label} data-tour={`settings-tab-${id}`} onClick={() => setTab(id)}>
                  <span className="settings-tile-icon"><Icon size={24} /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                  <ChevronRight size={18} />
                </button>); })}
            </div>
          </section>)}
        </div>
      ) : (
      <>
      <div className={`settings-layout ${compact ? "compact" : ""}`}>
        {!compact && <div className="settings-side">
          {quick}
          <nav className="settings-tabs" aria-label={t("Einstellungsbereiche")}>
            {groups.map(([name, sections]) => <Fragment key={name}>
              <h3 className="settings-group-title">{name}</h3>
              {sections.map(([id, label]) => (
                <button
                  key={id}
                  className={current === id ? "active" : ""}
                  aria-current={current === id ? "page" : undefined}
                  data-tour={`settings-tab-${id}`}
                  onClick={() => setTab(id)}
                >
                  {label}
                  <ChevronRight size={14} />
                </button>
              ))}
            </Fragment>)}
          </nav>
        </div>}
        <div className="settings-pane">
          {compact && <nav className="settings-strip" aria-label={t("Einstellungsbereiche")}>
            {tabs.map(([id, label]) => <button key={id} className={current === id ? "active" : ""} aria-current={current === id ? "page" : undefined} data-tour={`settings-tab-${id}`}
              ref={current === id ? (el) => el?.scrollIntoView({ inline: "center", block: "nearest" }) : undefined} onClick={() => setTab(id)}>{label}</button>)}
          </nav>}
          {current === "appearance" && (
            <>
              {/* Both names, so the choice is found whatever language is active. */}
              <ChoiceChips label="Sprache · Language" value={profile.settings.language ?? "de"} columns={2}
                options={languages.map((l) => [l.id, l.name] as const)}
                onChange={(language) => { reopenAfterLanguageChange("appearance"); setting("language", language); }} />
              <p className="info-box">{t("Farben, Hintergrundbild, Partikel und Akzentfarbe stellst du unter „Themes“ ein. Hier geht es um Größen, Abstände und Schriften.")}</p>
              <ChoiceChips
                label={t("Anzeigegröße")}
                value={profile.settings.uiScale}
                columns={3}
                options={[[1, "100 %"], [1.1, "110 %"], [1.25, "125 %"], [1.35, "135 %"], [1.5, "150 %"], [1.75, "175 %"]] as const}
                onChange={(value) => setting("uiScale", value)}
              />
              <p className="muted">{t("Vergrößert die gesamte Oberfläche wie die Windows-Skalierung. Die Schrift wächst bereits automatisch mit der Auflösung; flache Displays wie 1540 × 720 bleiben am besten bei 100 %. Hilfreich für hohe Auflösungen wie 1920 × 1200 auf 10 Zoll.")}</p>

              {/* Touch: one tap per step instead of thin sliders. Values set before (e.g. 0.78) mark the nearest step. */}
              <ChoiceChips label={t("Schriftgröße")} value={nearest(profile.settings.fontScale, [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4])} columns={4}
                options={[[0.8, "80 %"], [0.9, "90 %"], [1, "100 %"], [1.1, "110 %"], [1.2, "120 %"], [1.3, "130 %"], [1.4, "140 %"]] as const}
                onChange={(value) => setting("fontScale", value)} />
              <ChoiceChips label={t("Kartenabrundung")} value={nearest(profile.settings.radius, [4, 14, 22, 32])} columns={4}
                options={[[4, t("Eckig")], [14, t("Leicht")], [22, t("Rund")], [32, t("Sehr rund")]] as const}
                onChange={(value) => setting("radius", value)} />
              <ChoiceChips label={t("Kartenabstand")} value={nearest(profile.settings.gap, [6, 12, 18, 24])} columns={4}
                options={[[6, t("Eng")], [12, t("Normal")], [18, t("Weit")], [24, t("Sehr weit")]] as const}
                onChange={(value) => setting("gap", value)} />
              <ChoiceChips label={t("Deckkraft der Menüleiste")} value={nearest(profile.settings.transparency, [0.4, 0.6, 0.8, 1])} columns={4}
                options={[[0.4, t("Klar")], [0.6, t("Leicht")], [0.8, t("Kräftig")], [1, t("Deckend")]] as const}
                onChange={(value) => setting("transparency", value)} />
              <LookSettings />
              <FormatSettings />
              <Toggle
                checked={profile.settings.reducedTransparency}
                onChange={(value) => setting("reducedTransparency", value)}
                label={t("Transparenz reduzieren")}
                detail={t("Deckende Flächen, klarer Kontrast.")}
              />
              <Toggle
                checked={profile.settings.reducedMotion}
                onChange={(value) => setting("reducedMotion", value)}
                label={t("Bewegung reduzieren")}
              />
              <Toggle
                checked={profile.settings.splash !== false}
                onChange={(value) => update((p) => { p.settings.splash = value; })}
                label={t("Startanimation")}
                detail={t("Das Logo baut sich beim Start von EmberDeck kurz auf (etwa 2 Sekunden, Tippen überspringt). Mit „Bewegung reduzieren“ erscheint nur das Logo.")}
              />
              <Toggle
                checked={profile.settings.audioIsland !== false}
                onChange={(value) => update((p) => { p.settings.audioIsland = value; })}
                label={t("Audio-Insel")}
                detail={t("Während Musik läuft, zeigt eine kleine Pille oben in der Mitte Cover und Pegel; Tippen öffnet einen kompakten Player. Ausschalten, wenn du schon eine eigene Insel nutzt.")}
              />
            </>
          )}
          {current === "themes" && <ThemeSettings mode={mode} />}
          {current === "hotkeys" && <HotkeySettings />}
          {current === "pages" && <PageSettings />}
          {current === "navigation" && <DockSettings />}
          {current === "integrations" && <><IntegrationSettings /><div className="section-divider" /><OnlineServices /></>}
          {current === "background" && <>
            <BackgroundSources />
            <div className="section-divider" />
            <h3>{t("Motiv")}</h3>
            <p className="muted">{t("Alle Motive folgen deiner Akzentfarbe. Bei Bild, Video oder Wallpaper Engine liegt das Motiv darunter und erscheint, falls die Datei fehlt.")}</p>
            <div className="background-gallery">
              {(Object.entries(backgroundCatalog) as [BackgroundId, typeof backgroundCatalog[BackgroundId]][]).map(([id,item])=><button key={id} className={`background-choice ${profile.settings.background===id?"selected":""}`} aria-pressed={profile.settings.background===id} onClick={()=>setting("background",id)}>
                <span className="background-swatch"><BackgroundArt id={id} scheme={resolveDecor(profile.settings.style, profile.settings.decor).scheme}/></span><strong>{item.name}</strong><small>{item.description}</small>
              </button>)}
            </div>
            {([['backgroundBrightness',t("Helligkeit"),.35,1.4],['backgroundTint',t("Akzentintensität"),0,1],['backgroundDim',t("Abdunkelung"),0,.75],['backgroundBlur',t("Unschärfe (Bild/Video)"),0,30]] as const).map(([key,label,min,max])=><BackgroundSlider key={key} setting={key} label={label} min={min} max={max}/>)}
            <Toggle label={t("Albumcover als Hintergrund")} detail={t("Auf der Medien-Seite liegt das aktuelle Cover unscharf hinter allem.")}
              checked={profile.settings.dynamicBackground ?? false} onChange={(v) => setting("dynamicBackground", v)} />
            <p className="muted"><small>{t("Beim Ziehen wird alles außer dem Regler ausgeblendet, damit du den Hintergrund siehst.")}</small></p>
            <div className="section-divider" />
            <h3>{t("Abends dunkler")}</h3>
            <Toggle label={t("Abendprofil")} detail={t("Der Hintergrund wird in diesem Zeitraum gedimmt.")}
              checked={profile.settings.evening?.enabled ?? false}
              onChange={(enabled) => update((p) => { p.settings.evening = { from: 21, to: 7, brightness: 0.55, ...p.settings.evening, enabled }; })} />
            {profile.settings.evening?.enabled && <div className="form-row">
              <Stepper label={t("Ab")} format={(hour) => hourLabel(hour, profile.settings.clock24 !== false)} value={profile.settings.evening.from} min={0} max={23} onChange={(from) => update((p) => { p.settings.evening = { ...p.settings.evening!, from: from ?? 21 }; })} />
              <Stepper label={t("Bis")} format={(hour) => hourLabel(hour, profile.settings.clock24 !== false)} value={profile.settings.evening.to} min={0} max={23} onChange={(to) => update((p) => { p.settings.evening = { ...p.settings.evening!, to: to ?? 7 }; })} />
              <Stepper label={t("Helligkeit")} unit="%" value={Math.round(profile.settings.evening.brightness * 100)} min={20} max={100} step={5} onChange={(v) => update((p) => { p.settings.evening = { ...p.settings.evening!, brightness: (v ?? 55) / 100 }; })} />
            </div>}
          </>}
          {current === "display" && (
            <>
              <h3>{t("Auf dem richtigen Bildschirm")}</h3>
              {snapshot.monitors.length ? <ChoiceList label={t("Dashboard-Monitor")} value={displayId}
                options={snapshot.monitors.map((m) => ({ value: m.id, label: m.deviceName.replace(/^.*DISPLAY/i, "Display "), detail: `${m.width} × ${m.height}${m.primary ? t(" · Hauptmonitor") : ""}${m.deviceName === snapshot.dashboardDeviceName ? t(" · EmberDeck läuft hier") : ""}` }))}
                onChange={(id) => { setDisplayId(id); setBrightness(null); }} />
                : <p className="muted">{t("Keine Monitore erkannt.")}</p>}
              <Toggle
                checked={fullscreen}
                onChange={setFullscreen}
                label={t("Vollbild ohne Titelleiste")}
              />
              <button
                className="primary-button"
                disabled={fullscreen && !displayId}
                onClick={async () => {
                  const result = await run("display.apply", {
                    id: displayId,
                    fullscreen,
                  });
                  if (result) {
                    setting("displayId", displayId);
                    setting("fullscreen", fullscreen);
                    toast(t("Monitorzuordnung übernommen."));
                  }
                }}
              >
                <Monitor size={16} />
                {t("Monitorzuordnung übernehmen")}</button>
              <Toggle
                checked={profile.settings.taskbarButton ?? false}
                onChange={(value) => setting("taskbarButton", value)}
                label={t("Auch in der Taskleiste anzeigen")}
                detail={t("EmberDeck läuft im Infobereich neben der Uhr (eventuell unter „Ausgeblendete Symbole“). Ein Klick auf das Symbol zeigt oder versteckt das Deck. Eingeschaltet bekommt EmberDeck zusätzlich eine Schaltfläche in der Taskleiste.")}
              />              <Toggle
                checked={profile.settings.keepCursor ?? true}
                onChange={(value) => setting("keepCursor", value)}
                label={t("Mauszeiger bleibt auf dem Hauptmonitor")}
                detail={t("Tippen auf das Touchdisplay zieht den Mauszeiger nicht mehr dorthin; er bleibt sichtbar an seiner Stelle.")}
              />
              <Toggle
                checked={profile.settings.hideTaskbar ?? true}
                onChange={(value) => setting("hideTaskbar", value)}
                label={t("Keine Windows-Taskleiste auf dem Panel")}
                detail={t("Schaltet in Windows „Taskleiste auf allen Bildschirmen anzeigen“ aus, solange das Panel ein Zweitbildschirm ist; auch Hochwischen holt sie dann nicht mehr. Ausschalten stellt deine vorige Windows-Einstellung wieder her.")}
              />
              <div className="section-divider" />
              <h3>{t("Hardwarehelligkeit")}</h3>
              <p className="muted">
                {t("DDC/CI muss vom gewählten Monitor unterstützt werden. Softwareabdunkelung wird nicht als Hardwarehelligkeit ausgegeben.")}</p>
              {ddc === "reading" && <p className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Helligkeit wird gelesen …")}</p>}
              {ddc === "none" && <p className="info-box">{t("Dieser Monitor stellt keine DDC/CI-Helligkeitssteuerung bereit (oder sie ist im Monitormenü ausgeschaltet).")}</p>}
              {brightness !== null && (
                <label className="field range-field">
                  {t("Monitorhelligkeit:")}{" "}{brightness}%
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={brightness}
                    onChange={(e) => { const value = Number(e.target.value); setBrightness(value); sendBrightness(value); }}
                    onPointerUp={() => sendBrightness(brightness, true)}
                    onKeyUp={() => sendBrightness(brightness, true)}
                  />
                </label>
              )}
              <div className="section-divider" />
              {autostart !== null && (
                <Toggle
                  checked={autostart}
                  onChange={async (enabled) => {
                    const result = await run("autostart.set", { enabled });
                    if (result) setAutostart(enabled);
                  }}
                  label={t("EmberDeck mit Windows starten")}
                  detail={t("Nur für das aktuelle Windows-Konto. Startet nur, wenn der eingestellte Dashboard-Monitor angeschlossen ist; sonst bleibt EmberDeck zu.")}
                />
              )}
              <p className="info-box">
                {t("Aktuell erkannt:")}{" "}{snapshot.monitors.length} {" "}{t("Monitor(e). Touch auf einem getrennten Display kann den Fokus eines exklusiven Vollbildspiels verändern.")}</p>
            </>
          )}
          {current === "layouts" && (
            <>
              {/* Only the Start view shows pages; the other views are fixed pages (ModePages.tsx), so their old
                  layouts are never edited here, whichever view the settings were opened in. */}
              <h3>{t("Seiten ·")}{" "}{t("Start")}</h3>
              {profile.layouts.standard.map((page, index) => (
                <div className="page-setting" key={page.id}>
                  <PageNameInput name={page.name} index={index}
                    onCommit={(name) => update((p) => { p.layouts.standard[index].name = name; })} />
                  <button
                    className="icon-button"
                    aria-label={t("{name} nach vorn", { name: page.name })}
                    disabled={index === 0}
                    onClick={() =>
                      update((p) => {
                        const pages = p.layouts.standard;
                        [pages[index - 1], pages[index]] = [
                          pages[index],
                          pages[index - 1],
                        ];
                      })
                    }
                  >
                    <ArrowUp size={20} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={t("{name} nach hinten", { name: page.name })}
                    disabled={index === profile.layouts.standard.length - 1}
                    onClick={() =>
                      update((p) => {
                        const pages = p.layouts.standard;
                        [pages[index + 1], pages[index]] = [
                          pages[index],
                          pages[index + 1],
                        ];
                      })
                    }
                  >
                    <ArrowDown size={20} />
                  </button>
                  {/* Like the dock: a page with widgets goes only after a second tap within 3.5 s; an empty one at once. */}
                  <button
                    className={armedPage === page.id ? "danger-button" : "icon-button"}
                    aria-label={armedPage === page.id ? t("{name} wirklich löschen", { name: page.name }) : t("{name} entfernen", { name: page.name })}
                    disabled={profile.layouts.standard.length === 1}
                    onClick={() => {
                      if (removalStep(page.widgets.length > 0, armedPage === page.id) === "arm") {
                        setArmedPage(page.id);
                        window.setTimeout(() => setArmedPage((armed) => (armed === page.id ? null : armed)), confirmWindowMs);
                        return;
                      }
                      setArmedPage(null);
                      update((p) => {
                        p.layouts.standard = p.layouts.standard.filter((x) => x.id !== page.id);
                      });
                    }}
                  >
                    {armedPage === page.id ? t("Wirklich?") : <Trash2 size={17} />}
                  </button>
                </div>
              ))}
              <button
                className="secondary-button"
                onClick={() =>
                  update((p) =>
                    p.layouts.standard.push({
                      id: uid(),
                      name: t("Seite {v}", { v: p.layouts.standard.length + 1 }),
                      widgets: [],
                    }),
                  )
                }
              >
                <Plus size={16} />
                {t("Seite hinzufügen")}</button>
              <ChoiceChips label={t("Raster")} value={profile.settings.columns} options={[[12, "12 Spalten · fein"], [6, "6 Spalten · grob"]] as const}
                onChange={(columns) => {
                  // Only the Start pages are shown in the raster. Half cells are named and can be straightened at once.
                  const odd = notCoarse(profile.layouts.standard);
                  if (columns === 6 && odd.length) {
                    const names = [...new Set(odd.map((w) => w.config.title || widgetCatalog[w.kind].name))].join(", ");
                    toast(t("Für das 6er-Raster müssen Widget-Breiten und X-Positionen gerade sein. Betroffen: {list}.", { list: names }), {
                      label: t("Automatisch anpassen"),
                      run: () => {
                        const pages = profile.layouts.standard.map((page) => straightenForCoarse(page.widgets));
                        if (pages.some((widgets) => !widgets)) { toast(t("Nicht genug Platz zum Anpassen. Ein Widget verkleinern oder auf eine andere Seite verschieben.")); return; }
                        const ids = profile.layouts.standard.map((page) => page.id).join();
                        update((p) => {
                          // Pages changed since the hint appeared: nothing is straightened (a new attempt checks again).
                          if (p.layouts.standard.map((page) => page.id).join() !== ids) return;
                          p.layouts.standard.forEach((page, i) => { page.widgets = pages[i]!; });
                          p.settings.columns = 6;
                        });
                      },
                    });
                    return;
                  }
                  setting("columns", columns);
                }} />
              <ChoiceChips label={t("Ausrichtung")} value={profile.settings.orientation ?? "auto"} columns={3}
                options={[["auto", t("Automatisch")], ["landscape", t("Querformat")], ["portrait", t("Hochformat")]] as const}
                onChange={(orientation) => update((p) => { if (orientation === "auto") delete p.settings.orientation; else p.settings.orientation = orientation; })} />
              <p className="muted">{t("Im Hochformat (6 × 12) haben die Start-Seiten eine eigene Anordnung. Sie entsteht automatisch aus dem Querformat; „Layout anpassen“ im Hochformat ändert nur sie.")}</p>
              <button className="secondary-button" onClick={() => {
                update((p) => { for (const m of modes) for (const page of p.layouts[m]) for (const w of page.widgets) delete w.portrait; });
                toast(t("Hochformat wird wieder automatisch angeordnet."));
              }}><RotateCcw size={16} />{t("Hochformat neu anordnen")}</button>
              <div className="section-divider" />
              <ProfileSlotsSettings />
              <div className="section-divider" />
              <h3>{t("Dein Profil mitnehmen")}</h3>
              <p className="muted">
                {t("Enthält Layouts, Darstellung und Shortcuts. Zugangstoken und Home-Assistant-Verbindung bleiben auf diesem PC.")}</p>
              <Toggle label={t("Persönliches weglassen")} checked={shareExport} onChange={setShareExport}
                detail={shareExport
                  ? t("Zum Teilen: ohne Wetterort, Monitor, Tastenkürzel, Programmpfade und Adressen der Shortcuts, Notizen, Checklisten, Bilderordner, Feed-Adressen, Repositories, Favoriten und Home-Assistant-Geräte.")
                  : t("Vollständige Sicherung mit allen persönlichen Werten. Nur für dich selbst, nicht weitergeben.")} />
              <div className="button-row">
                <button
                  className="secondary-button"
                  onClick={() => void run("profile.export", shareExport ? shareableProfile(profile) : profile)}
                >
                  <Download size={16} />
                  {t("Exportieren")}</button>
                <button
                  className="secondary-button"
                  onClick={async () => {
                    const imported = await run<Profile | null>(
                      "profile.import",
                    );
                    if (imported) {
                      try {
                        // Tolerant like loading; this PC keeps its panel, hotkeys, game processes and weather place.
                        const { profile: loaded, repairs } = loadRepairedProfile(imported);
                        const { profile: merged, kept } = keepDeviceSettings(loaded, profile);
                        if (!replace(markImportedActions(merged))) return;
                        const notes = [t("Profil importiert. Importierte Shortcuts fragen vor dem Ausführen nach – abschaltbar pro Shortcut.")];
                        if (kept.length) notes.push(t("Von diesem PC behalten: {list}.", { list: kept.map((key) => t(deviceSettingNames[key])).join(", ") }));
                        if (repairs.length) notes.push(t("{count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt.", { count: repairs.length }));
                        toast(notes.join(" "));
                      } catch (error) {
                        toast(t((error as Error).message));
                      }
                    }
                  }}
                >
                  <Upload size={16} />
                  {t("Importieren")}</button>
              </div>
              <div className="section-divider" />
              {reset ? (
                <div className="info-box">
                  {t("Standardlayout wiederherstellen? Alle Seiten und Widgets samt ihren Inhalten (etwa Notizen) werden ersetzt; der jetzige Stand wird vorher als Profil gesichert. Shortcuts und Verbindungseinstellungen bleiben erhalten.")}<div className="button-row">
                    <button
                      className="danger-button"
                      onClick={async () => {
                        // Like the resets in Hilfe & Info: the current state is kept as an automatic profile first;
                        // nothing is replaced if that fails.
                        setReset(false);
                        const saved = await run("profiles.create", { name: t("Vor dem Zurücksetzen {value}", { value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }), profile, auto: true });
                        if (!saved) return;
                        const layouts = defaultProfile().layouts;
                        update((p) => {
                          p.layouts = layouts;
                        });
                        toast(t("Zurückgesetzt. Der vorige Stand liegt unter Seiten & Profile."));
                      }}
                    >
                      {t("Layouts zurücksetzen")}</button>
                    <button
                      className="secondary-button"
                      onClick={() => setReset(false)}
                    >
                      {t("Abbrechen")}</button>
                  </div>
                </div>
              ) : (
                <button className="text-button" onClick={() => setReset(true)}>
                  {t("Standardlayouts wiederherstellen")}</button>
              )}
            </>
          )}
          {current === "shortcuts" && <ShortcutSettings />}
          {current === "weather" && <WeatherLocation />}
          {current === "automation" && <ModeSettings />}
          {current === "ha" && (
            <>
              <h3>{t("Nur die Meldungen, die zählen")}</h3>
              {haConnected && <ConnectedBanner title={t("Home Assistant ist verbunden")} detail={ha.url || undefined} />}
              <p className="muted">
                {!haConnected && <>{t("Status:")}{" "}{t(snapshot.haStatus)}{". "}</>}{t("Deine Automationen in Home Assistant entscheiden, was wichtig ist, und senden das Ereignis „emberdeck_notification“. EmberDeck zeigt es als Mitteilung an und ändert keine Automationen.")}</p>
              {!haConnected && <IntegrationGuide topic="ha" />}
              {haConnected && !haEdit ? (
                <SavedSecret label={t("Verbindung und Token gespeichert")} detail={t("Der Token liegt mit Windows DPAPI verschlüsselt nur für dein Konto auf diesem PC.")}
                  onReplace={() => setHaEdit(true)} replaceLabel={t("Verbindung ändern")}
                  onRemove={async () => {
                    if (await run("ha.forget")) {
                      setHa({ ...ha, enabled: false, token: "" });
                      toast(t("Verbindung getrennt und Token von diesem PC gelöscht."));
                    }
                  }} removeLabel={t("Trennen")} confirmTitle={t("Home Assistant trennen?")} />
              ) : <>
              <Toggle
                label={t("Home Assistant verbinden")}
                checked={ha.enabled}
                onChange={(enabled) => setHa({ ...ha, enabled })}
              />
              <label className="field">
                {t("Home-Assistant-Adresse")}<input
                  placeholder={t("http://homeassistant.local:8123")}
                  value={ha.url}
                  onChange={(e) => setHa({ ...ha, url: e.target.value })}
                />
              </label>
              {/^http:\/\//i.test(ha.url.trim()) && (
                <p className="info-box" role="note">
                  {t("Ohne HTTPS gehen Token und Meldungen unverschlüsselt durch dein Netzwerk. Wenn Home Assistant HTTPS anbietet (auch mit eigenem Zertifikat), die Adresse mit https:// eintragen.")}</p>
              )}
              <label className="field">
                {t("Long-Lived Access Token")}<input
                  type="password"
                  autoComplete="off"
                  value={ha.token}
                  placeholder={t("Gespeicherten Token beibehalten")}
                  onChange={(e) => setHa({ ...ha, token: e.target.value })}
                />
              </label>
              </>}
              {/^https:\/\//i.test(ha.url.trim()) && <HaCertificate url={ha.url.trim()} pinned={ha.certificate} onPinned={(certificate) => setHa({ ...ha, certificate })} />}
              <label className="field">
                {t("Zusätzlich jede Zustandsänderung melden (optional, eine Entitäts-ID pro Zeile)")}<textarea
                  value={ha.entities}
                  onChange={(e) => setHa({ ...ha, entities: e.target.value })}
                  placeholder={t("binary_sensor.beispiel_fertig")}
                />
              </label>
              <button
                className="primary-button"
                onClick={async () => {
                  const result = await run("ha.configure", {
                    enabled: ha.enabled,
                    url: ha.url,
                    token: ha.token,
                    entities: ha.entities
                      .split("\n")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  });
                  if (result) {
                    setHa({ ...ha, token: "" });
                    setHaEdit(false);
                    toast(t("Home-Assistant-Einstellungen gespeichert."));
                  }
                }}
              >
                {haConnected && !haEdit ? t("Speichern") : t("Verbindung speichern")}</button>
              <button
                className="secondary-button"
                disabled={snapshot.haStatus !== "Verbunden"}
                onClick={async () => {
                  const result = await run<{ sent: boolean; missingScript: boolean }>("ha.test");
                  setHaScriptMissing(!!result?.missingScript);
                  if (result?.sent) toast(t("Testskript gestartet. Die Meldung erscheint, sobald Home Assistant das Ereignis zurückschickt."));
                }}
              >
                {t("Testmeldung senden")}</button>
              {haScriptMissing && <div className="info-box" role="note">
                <strong>{t("Testskript fehlt in Home Assistant")}</strong>
                <p>{t("Die Testmeldung braucht das Skript „emberdeck_test“. In Home Assistant in die Datei scripts.yaml einfügen, oder im Skript-Editor ein neues Skript mit der ID „emberdeck_test“ anlegen und im YAML-Modus alles ab „alias“ einfügen:")}</p>
                <pre className="code-block">{haTestScript}</pre>
              </div>}
              {(!haConnected || haEdit) && <button
                className="secondary-button"
                onClick={() => setHaForget(true)}
              >
                {t("Token löschen und trennen")}</button>}
              {haForget && <ConfirmDialog title={t("Home Assistant trennen?")} label={t("Token löschen und trennen")}
                detail={t("Der gespeicherte Zugang wird von diesem PC gelöscht. Zum erneuten Verbinden brauchst du ihn noch einmal.")}
                onCancel={() => setHaForget(false)}
                onConfirm={async () => {
                  setHaForget(false);
                  if (await run("ha.forget")) {
                    setHa({ ...ha, enabled: false, token: "" });
                    setHaEdit(false);
                    toast(t("Verbindung getrennt und Token von diesem PC gelöscht."));
                  }
                }} />}
              {haEdit && <button className="secondary-button" onClick={() => { setHaEdit(false); setHa({ ...ha, token: "" }); }}>{t("Abbrechen")}</button>}
              {!!snapshot.haCheck?.length && (
                <div className="info-box">
                  <strong>{t("Abgleich beim Verbinden")}</strong>
                  {snapshot.haCheck.map((line) => <p key={line}><small>{line}</small></p>)}
                </div>
              )}
              <p className="info-box">
                {t("Token wird mit Windows DPAPI für dein Konto gespeichert. Eingerichtete Zustandsregeln werden beim Verbinden abgeglichen; was schon ansteht, erscheint sofort und Erledigtes verschwindet. Wichtige Meldungen kommen auch bei „Nicht stören“ durch.")}</p>
            </>
          )}
          {current === "notifications" && (
            <>
              <h3>{t("Du bestimmst die Ruhe")}</h3>
              <Toggle
                label={t("Nicht stören")}
                checked={profile.settings.dnd}
                onChange={(value) => setting("dnd", value)}
                detail={t("Normale Hinweise bleiben im Verlauf. KI-Freigaben werden weiterhin angezeigt.")}
              />
              <Toggle
                label={t("Hinweiston")}
                checked={profile.settings.sound}
                onChange={(value) => setting("sound", value)}
              />
              <Stepper label={t("Anzeigedauer der Pop-ups")} unit="s" value={profile.settings.popupSeconds} min={3} max={60}
                onChange={(value) => setting("popupSeconds", value ?? 7)} />
              <h3>{t("Quellen für Pop-ups")}</h3>
              {["Home Assistant", "Hardware", "Codex", "Claude Code", "Windows"].map(
                (source) => (
                  <Toggle
                    key={source}
                    label={source}
                    checked={profile.settings.notificationSources.includes(
                      source,
                    )}
                    onChange={(enabled) =>
                      setting(
                        "notificationSources",
                        enabled
                          ? [...profile.settings.notificationSources, source]
                          : profile.settings.notificationSources.filter(
                              (x) => x !== source,
                            ),
                      )
                    }
                  />
                ),
              )}
            </>
          )}
          {current === "security" && <SecurityPanel />}
          {current === "help" && help}
          {current === "help" && <HostDiagnostics version={version} />}
        </div>
      </div>
      </>
      )}
    </Dialog>
  );
}
const modeHints: Record<AutoMode, string> = labels({
  gaming: msg("Ein erkanntes Spiel läuft."),
  development: msg("Du arbeitest an Code oder mit einem KI-Agenten."),
  discord: msg("Du bist in Discord unterwegs."),
  media: msg("Musik oder ein Video läuft."),
  standby: msg("Du warst eine Weile nicht am PC."),
});
/** Installed games (from the library scan) with their cover; each one can be kept from switching to Gaming. */
function GamingGames({ excluded, onChange }: { excluded: string[]; onChange: (excluded: string[]) => void }) {
  const { run } = useDeckActions();
  const [games, setGames] = useState<LibraryGame[] | null>(null);
  useEffect(() => {
    let live = true;
    void run<LibraryGame[]>("games.library").then((list) => { if (live) setGames(Array.isArray(list) ? list : []); });
    return () => { live = false; };
  }, [run]);
  if (games === null) return <p className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Spiele werden gelesen …")}</p>;
  if (!games.length) return <p className="muted">{t("Keine installierten Spiele gefunden (Steam, Epic, Konsole-Bibliothek).")}</p>;
  const on = games.filter((g) => !excluded.includes(g.id)).length;
  return <div className="mode-games">
    <p className="muted"><small>{on} {" "}{t("von")}{" "}{games.length} {" "}{t("Spielen schalten auf Gaming. Antippen zum Ändern.")}</small></p>
    <div className="mode-game-list">
      {games.map((game) => {
        const active = !excluded.includes(game.id);
        return <button key={game.id} className={`mode-game ${active ? "on" : ""}`} role="switch" aria-checked={active}
          aria-label={t("{title} schaltet auf Gaming", { title: game.title })}
          onClick={() => onChange(active ? [...excluded, game.id] : excluded.filter((id) => id !== game.id))}>
          <GameCover game={game} />
          <span className="mode-game-text"><strong>{game.title}</strong><small>{game.source}</small></span>
          <span className="mode-game-state" aria-hidden="true">{active ? <Check size={18} /> : null}</span>
        </button>;
      })}
    </div>
  </div>;
}
function ModeSettings() {
  const { update } = useDeckActions();
  const profile = useProfile();
  // Only the result of the rules: the data they look at (game, media, Discord, agents …) changes far more often.
  const active = useSnapshot((s) => activeModes(s, profile.settings), shallowEqual);
  const current = useSnapshot((s) => detectMode(s, profile.settings));
  const rules = modeRules(profile.settings);
  const set = (change: Partial<ModeRules>) => update((p) => { p.settings.modeRules = { ...modeRules(p.settings), ...change }; });
  const move = (mode: AutoMode, by: number) => {
    const order = [...rules.order]; const i = order.indexOf(mode); const j = i + by;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    set({ order });
  };
  const lines = (value: string) => value.split("\n").map((s) => s.trim()).filter(Boolean);
  return <>
    <h3>{t("Der passende Modus")}</h3>
    <Toggle label={t("Ansicht automatisch wechseln")} checked={profile.settings.autoMode} onChange={(value) => update((p) => { p.settings.autoMode = value; })}
      detail={profile.settings.autoMode ? t("Gerade passend: {v}", { v: modeLabels[current] }) : t("Die Ansicht wechselt nur, wenn du sie auswählst.")} />
    <h4 className="editor-label">{t("Reihenfolge und Regeln")}</h4>
    <p className="muted"><small>{t("Oben gewinnt. Treffen mehrere Regeln zu, zeigt EmberDeck die höchste eingeschaltete.")}</small></p>
    <div className="mode-rules">
      {rules.order.map((mode, index) => {
        const enabled = !rules.disabled.includes(mode);
        return <section key={mode} className={`mode-rule ${enabled ? "" : "off"}`}>
          <div className="mode-rule-head">
            <span className="mode-rank">{index + 1}</span>
            <div className="mode-rule-title"><strong>{modeLabels[mode]}</strong><small>{modeHints[mode]}{active[mode] && enabled ? t(" · trifft gerade zu") : ""}</small></div>
            <div className="mode-rule-move">
              <button className="icon-button" aria-label={t("{v} höher", { v: modeLabels[mode] })} disabled={index === 0} onClick={() => move(mode, -1)}><ArrowUp size={20} /></button>
              <button className="icon-button" aria-label={t("{v} tiefer", { v: modeLabels[mode] })} disabled={index === rules.order.length - 1} onClick={() => move(mode, 1)}><ArrowDown size={20} /></button>
            </div>
            <label className="mode-switch"><input type="checkbox" role="switch" aria-label={t("{v} automatisch", { v: modeLabels[mode] })} checked={enabled}
              onChange={(e) => set({ disabled: e.target.checked ? rules.disabled.filter((m) => m !== mode) : [...rules.disabled, mode] })} /></label>
          </div>
          {enabled && mode === "gaming" && <>
            <GamingGames excluded={rules.gamingExcluded} onChange={(gamingExcluded) => set({ gamingExcluded })} />
            <details className="mode-more"><summary>{t("Weitere Spielprozesse (nicht in der Bibliothek)")}</summary>
              <label className="field">{t("Einer pro Zeile")}<textarea value={profile.settings.gameProcesses.join("\n")} placeholder={t("z. B. valorant.exe")} onChange={(e) => update((p) => { p.settings.gameProcesses = lines(e.target.value); })} /></label>
            </details>
          </>}
          {enabled && mode === "development" && <>
            <div className="mode-chips">
              <button aria-pressed={rules.developmentAgents} onClick={() => set({ developmentAgents: !rules.developmentAgents })}>{t("Aktive KI-Sitzung")}</button>
              <button aria-pressed={rules.developmentEditors} onClick={() => set({ developmentEditors: !rules.developmentEditors })}>{t("Editor im Vordergrund")}</button>
            </div>
            <label className="field">{t("Weitere Programme (Prozessname, einer pro Zeile)")}<textarea value={rules.developmentApps.join("\n")} placeholder={t("z. B. WindowsTerminal")} onChange={(e) => set({ developmentApps: lines(e.target.value) })} /></label>
          </>}
          {enabled && mode === "discord" && <div className="mode-chips">
            <button aria-pressed={rules.discordVoice} onClick={() => set({ discordVoice: !rules.discordVoice })}>{t("Im Sprachkanal")}</button>
            <button aria-pressed={rules.discordForeground} onClick={() => set({ discordForeground: !rules.discordForeground })}>{t("Discord im Vordergrund")}</button>
          </div>}
          {enabled && mode === "standby" && <>
            <Stepper label={t("Nach Inaktivität")} unit="min" value={Math.round(profile.settings.standbyAfter / 60)} min={1} max={240}
              onChange={(minutes) => update((p) => { p.settings.standbyAfter = Math.min(86400, Math.max(60, (minutes ?? 10) * 60)); })} />
            <Toggle label={t("Auch OLED-Schutz einschalten")} checked={rules.standbyOled} onChange={(standbyOled) => set({ standbyOled })}
              detail={t("Schwärzt nach der Inaktivität zusätzlich den anderen Bildschirm, wie die OLED-Kachel. Nicht, solange Musik oder ein Video läuft, ein Spiel oder eine andere Vollbild-App offen ist oder die Gaming-, Medien- oder Discord-Ansicht zutrifft. Jede Eingabe beendet ihn.")} />
          </>}
          {enabled && <ModeTriggerFields mode={mode} label={modeLabels[mode]} />}
        </section>;
      })}
    </div>
    <ChoiceChips label={t("Wenn nichts zutrifft")} value={rules.fallback} options={modes.filter((m) => m !== "standby").map((m) => [m, m === "standard" ? t("Start") : modeLabels[m]] as const)}
      onChange={(fallback) => set({ fallback })} />
    <Stepper label={t("Wechselverzögerung")} unit="s" value={profile.settings.modeDelay} min={1} max={60}
      onChange={(delay) => update((p) => { p.settings.modeDelay = delay ?? 5; })} />
    <p className="info-box">{t("Ein manuell gewählter Modus bleibt, bis sich die Lage ändert oder du „Auto“ wählst. Die Verzögerung verhindert Hin- und Herspringen.")}</p>
  </>;
}
const shortcutTypes: { type: Shortcut["type"]; label: string; hint: string; Icon: typeof Monitor }[] = [
  { type: "app", label: msg("Programm"), hint: msg("Spiel oder Anwendung starten"), Icon: AppWindow },
  { type: "folder", label: msg("Ordner"), hint: msg("Ordner im Explorer öffnen"), Icon: FolderOpen },
  { type: "url", label: msg("Webseite"), hint: msg("Adresse im Browser öffnen"), Icon: Globe },
  { type: "hotkey", label: msg("Tasten"), hint: msg("Tastenkombination senden"), Icon: Keyboard },
  { type: "script", label: msg("Skript"), hint: msg("Skript oder Makro ausführen"), Icon: FileCode2 },
  { type: "system", label: msg("Windows"), hint: msg("Windows-Einstellung öffnen"), Icon: Monitor },
];
for (const item of shortcutTypes) localize(item, ["label", "hint"]);
const systemTargets = [["audio", msg("Sound")], ["display", msg("Anzeige")], ["discord", msg("Discord")]] as const;
function ShortcutGlyph({ shortcut, size = 24 }: { shortcut: Pick<Shortcut, "type" | "icon">; size?: number }) {
  if (shortcut.icon) return <img src={shortcut.icon} alt="" width={size} height={size} />;
  const Icon = shortcutTypes.find((t) => t.type === shortcut.type)?.Icon ?? Monitor;
  return <Icon size={size} />;
}
function ShortcutSettings() {
  const { update, run, toast } = useDeckActions();
  const profile = useProfile();
  const [draft, setDraft] = useState<Shortcut | null>(null);
  const [chain, setChain] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const typeRadios = useRadioGroup(shortcutTypes.map((item) => item.type), draft?.type);
  const targetRadios = useRadioGroup<string>(systemTargets.map(([value]) => value), draft?.target);
  const edit = (shortcut: Shortcut) => {
    setDraft(structuredClone(shortcut));
    setChain(shortcut.steps ? JSON.stringify(shortcut.steps, null, 2) : "");
    setAdvanced(!!(shortcut.arguments || shortcut.workingDirectory || shortcut.steps));
  };
  const browse = async () => {
    if (!draft) return;
    const path = draft.type === "folder" ? await run<string | null>("project.pick") : await run<string | null>("file.pick", { kind: draft.type });
    if (!path) return;
    const name = path.split(/[\\/]/).pop()?.replace(/\.(exe|lnk|url|bat|cmd|ps1)$/i, "") ?? "";
    let icon = draft.icon;
    if (!icon && draft.type === "app") icon = (await run<string | null>("icon.fromFile", { path })) ?? undefined;
    setDraft({ ...draft, target: path, label: draft.label || name, icon });
  };
  if (draft) {
    const existing = profile.shortcuts.some((s) => s.id === draft.id);
    const type = shortcutTypes.find((t) => t.type === draft.type)!;
    const save = () => {
      try {
        const steps = chain.trim() ? JSON.parse(chain) : undefined;
        if (steps && (!Array.isArray(steps) || steps.length < 1 || steps.length > 12))
          throw new Error(t("Aktionskette benötigt 1 bis 12 Schritte."));
        const next = { ...draft, label: draft.label.trim(), steps };
        update((p) => {
          const i = p.shortcuts.findIndex((s) => s.id === draft.id);
          if (i < 0) p.shortcuts.push(next);
          else p.shortcuts[i] = next;
        });
        setDraft(null);
      } catch (error) {
        toast((error as Error).message);
      }
    };
    return (
      <div className="shortcut-editor">
        <div className="shortcut-editor-head">
          <button className="text-button" onClick={() => setDraft(null)}><ChevronRight size={16} className="flip" />{t("Alle Shortcuts")}</button>
          <h3>{existing ? t("Shortcut bearbeiten") : t("Neuer Shortcut")}</h3>
        </div>
        <div className="shortcut-preview">
          <span className="shortcut-preview-tile"><ShortcutGlyph shortcut={draft} size={30} /></span>
          <label className="field">
            {t("Name")}<input value={draft.label} maxLength={60} placeholder={t("z. B. Steam")} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          </label>
        </div>
        <h4 className="editor-label">{t("Was soll passieren?")}</h4>
        <div className="shortcut-types" role="radiogroup" aria-label={t("Aktion")} onKeyDown={typeRadios.onKeyDown}>
          {shortcutTypes.map(({ type: value, label, Icon }, index) => (
            <button key={value} role="radio" aria-checked={draft.type === value} tabIndex={typeRadios.tabIndex(index)} className={draft.type === value ? "active" : ""}
              onClick={() => setDraft({ ...draft, type: value, target: value === "system" ? "audio" : draft.type === "system" ? "" : draft.target })}>
              <Icon size={22} /><span>{label}</span>
            </button>
          ))}
        </div>
        <p className="muted editor-hint">{type.hint}</p>
        {draft.type === "system" ? (
          <div className="shortcut-types compact" role="radiogroup" aria-label={t("Windows-Aktion")} onKeyDown={targetRadios.onKeyDown}>
            {systemTargets.map(([value, label], index) => (
              <button key={value} role="radio" aria-checked={draft.target === value} tabIndex={targetRadios.tabIndex(index)} className={draft.target === value ? "active" : ""}
                onClick={() => setDraft({ ...draft, target: value, label: draft.label || t(label) })}>{t(label)}</button>
            ))}
          </div>
        ) : (
          <label className="field">
            {draft.type === "hotkey" ? t("Tastenkombination") : draft.type === "url" ? t("Adresse") : t("Ziel")}
            <div className="input-action">
              <input value={draft.target}
                placeholder={draft.type === "url" ? "https://…" : draft.type === "hotkey" ? "CTRL+SHIFT+M" : draft.type === "folder" ? t("Ordner wählen") : t("Programm wählen")}
                onChange={(e) => setDraft({ ...draft, target: e.target.value })} />
              {["app", "folder", "script"].includes(draft.type) && (
                <button className="secondary-button" onClick={() => void browse()}><FolderOpen size={18} />{t("Durchsuchen")}</button>
              )}
            </div>
            {draft.type === "hotkey" && <small className="muted">{t("Tasten mit + verbinden: Buchstaben, Ziffern, F1–F24, Ctrl/Alt/Shift/Win (auch RCtrl, RAlt, RShift), Up/Down/Left/Right, Home/End/PgUp/PgDn, Ins/Del, Tab, Space, Backspace, Num0–Num9, PlayPause, NextTrack, PrevTrack, VolumeUp, VolumeDown, Mute.")}</small>}
          </label>
        )}
        <Toggle label={t("Vor dem Ausführen bestätigen")} checked={draft.confirm ?? false} onChange={(confirm) => setDraft({ ...draft, confirm })}
          detail={t("Skripte, Tastenkombinationen und Aktionsketten fragen immer nach.")} />
        <div className="button-row">
          <button className="secondary-button" onClick={async () => { const icon = await run<string | null>("icon.pick"); if (icon) setDraft({ ...draft, icon }); }}>
            <ImageIcon size={18} />{t("Eigenes Icon")}</button>
          {draft.icon && <button className="text-button" onClick={() => setDraft({ ...draft, icon: undefined })}>{t("Icon entfernen")}</button>}
        </div>
        <button className="disclosure" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          <ChevronRight size={18} />{t("Erweitert")}</button>
        {advanced && (
          <div className="shortcut-advanced">
            {["app", "script"].includes(draft.type) && (
              <div className="form-row">
                <label className="field">{t("Startargumente")}<input value={draft.arguments ?? ""} onChange={(e) => setDraft({ ...draft, arguments: e.target.value })} /></label>
                <label className="field">{t("Arbeitsverzeichnis")}<input value={draft.workingDirectory ?? ""} onChange={(e) => setDraft({ ...draft, workingDirectory: e.target.value })} /></label>
              </div>
            )}
            <label className="field">{t("Gruppe")}<input value={draft.group ?? ""} placeholder={t("z. B. Spiele")} onChange={(e) => setDraft({ ...draft, group: e.target.value })} /></label>
            <label className="field">
              {t("Aktionskette (JSON, maximal 12 Schritte)")}<textarea value={chain} onChange={(e) => setChain(e.target.value)} placeholder={'[{"type":"url","target":"https://example.com"}]'} />
            </label>
            <ChainAudioSteps chain={chain} onChange={setChain} />
          </div>
        )}
        <div className="dialog-actions split">
          {existing ? (
            <button className="danger-button" onClick={() => { update((p) => { p.shortcuts = p.shortcuts.filter((s) => s.id !== draft.id); }); setDraft(null); }}>
              <Trash2 size={18} />{t("Löschen")}</button>
          ) : <span />}
          <div className="button-row">
            <button className="secondary-button" onClick={() => setDraft(null)}>{t("Abbrechen")}</button>
            <button className="primary-button" disabled={!draft.label.trim() || (!draft.target.trim() && !chain.trim())} onClick={save}>{t("Speichern")}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <h3>{t("Ein Tippen. Dein nächster Schritt.")}</h3>
      <p className="muted">{t("Die ersten zwei erscheinen im Shortcut-Widget, alle unter „Alle“.")}</p>
      <div className="shortcut-cards">
        {profile.shortcuts.map((shortcut) => (
          <button key={shortcut.id} className="shortcut-card" onClick={() => edit(shortcut)}>
            <span className="shortcut-preview-tile"><ShortcutGlyph shortcut={shortcut} /></span>
            <span className="shortcut-card-text">
              <strong>{shortcut.label}</strong>
              <small>{shortcutTypes.find((t) => t.type === shortcut.type)?.label}{shortcut.group ? ` · ${shortcut.group}` : ""}</small>
            </span>
            <Pencil size={16} className="shortcut-card-edit" />
          </button>
        ))}
        <button className="shortcut-card add" onClick={() => edit({ id: uid(), label: "", type: "app", target: "" })}>
          <span className="shortcut-preview-tile"><Plus size={24} /></span>
          <span className="shortcut-card-text"><strong>{t("Neuer Shortcut")}</strong><small>{t("Programm, Ordner, Webseite …")}</small></span>
        </button>
      </div>
    </>
  );
}

export type BackgroundPreview = { values: Partial<Record<BackgroundSetting, number>>; hideUi: boolean } | null;
type BackgroundSetting = "backgroundBrightness" | "backgroundTint" | "backgroundDim" | "backgroundBlur";
export const backgroundPreviewEvent = "emberdeck:background-preview";
/**
 * Fine-grained background slider. While dragging, the value is only previewed (App applies it to
 * the wallpaper and fades out the rest of the UI); it is saved once on release, so one drag is one
 * undo step and one profile save.
 */
function BackgroundSlider({ setting, label, min, max }: { setting: BackgroundSetting; label: string; min: number; max: number }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const [draft, setDraft] = useState<number | null>(null);
  const dragging = useRef(false);
  const value = draft ?? profile.settings[setting] ?? 0;
  const px = setting === "backgroundBlur";
  const send = (preview: BackgroundPreview) => window.dispatchEvent(new CustomEvent(backgroundPreviewEvent, { detail: preview }));
  const commit = () => {
    dragging.current = false;
    if (draft === null) return send(null);
    const next = draft;
    setDraft(null);
    send(null);
    if (next !== profile.settings[setting]) update((p) => { p.settings[setting] = next; });
  };
  return (
    <label className={`field range-field background-slider ${draft !== null && dragging.current ? "preview-active" : ""}`}>
      <span>{label}<strong>{px ? `${Math.round(value)} px` : `${Math.round(value * 100)}%`}</strong></span>
      <input type="range" min={min} max={max} step={px ? "1" : "0.005"} value={value}
        onPointerDown={() => { dragging.current = true; setDraft(profile.settings[setting] ?? 0); send({ values: { [setting]: profile.settings[setting] ?? 0 }, hideUi: true }); }}
        onChange={(event) => { const next = Number(event.target.value); setDraft(next); send({ values: { [setting]: next }, hideUi: dragging.current }); }}
        onPointerUp={commit} onPointerCancel={commit} onKeyUp={commit} onBlur={commit} />
    </label>
  );
}
/** Home Assistant script for "Testmeldung senden": it fires EmberDeck's own event back (scripts.yaml format). */
const haTestScript = `emberdeck_test:
  alias: EmberDeck test
  sequence:
    - event: emberdeck_notification
      event_data:
        tag: emberdeck_test
        title: EmberDeck
        message: Test from Home Assistant`;
type IntegrationStatus ={ games: { steamGridDb: boolean; invalidKey?: boolean }; discord: { configured: boolean; consoleFallback: boolean } };
function IntegrationSettings() {
  const { run, toast } = useDeckActions();
  // The Discord status here stays current (the host checks Discord only while something shows it).
  useDemand("discord");
  const snapshot = useSnapshotOf("discord");
  const [status, setStatus] = useState<IntegrationStatus>();
  const [busy, setBusy] = useState(false);
  const discordUser = snapshot.discord?.ready ? (snapshot.discord.user as { global_name?: string; username?: string } | undefined) : undefined;
  useEffect(() => {
    void run<{ integrations?: IntegrationStatus }>("settings.read").then(result => setStatus(result?.integrations));
  }, [run]);
  async function save<T>(method: string, args: unknown, done: string, apply: (value: T) => void) {
    setBusy(true);
    try {
      const result = await run<T>(method, args);
      if (result !== undefined) { apply(result); toast(done); }
    } finally { setBusy(false); }
  }
  return <section className="integration-settings">
    <h3>{t("Spiele & Artwork")}</h3>
    {!status ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p> : <>
      {status.games.steamGridDb && !status.games.invalidKey && <ConnectedBanner title={t("SteamGridDB ist eingerichtet")} detail={t("Fehlende Spielcover kommen von SteamGridDB.")} />}
      {status.games.steamGridDb && status.games.invalidKey && <p className="info-box" role="alert">{t("SteamGridDB lehnt den gespeicherten Schlüssel ab. Bis ein neuer Schlüssel gespeichert ist, fragt EmberDeck SteamGridDB nicht mehr.")}</p>}
      <p className="muted">{t("Steam- und Epic-Bibliotheken werden direkt gelesen, eine Console-Installation ist nicht nötig. Artwork kommt zuerst aus dem lokalen Steam-Cache, dann von Steam und nur für Spiele ohne Steam-Bild von SteamGridDB, wenn ein eigener API-Schlüssel hinterlegt ist.")}</p>
      {!status.games.steamGridDb && <>
        <p className="muted"><small>{t("Schlüssel unter steamgriddb.com → Profil → Preferences → API erstellen. Er wird nur in der Windows-Anmeldeinformationsverwaltung gespeichert.")}</small></p>
        <button className="secondary-button" onClick={() => openGuidePage("steamgriddb")}><BookOpen size={16} />{t("Anleitung: Spielcover von SteamGridDB")}</button>
      </>}
      <SecretField label={t("SteamGridDB-API-Schlüssel")} saved={status.games.steamGridDb} busy={busy} saveLabel={t("Schlüssel speichern")}
        onSave={(apiKey) => void save<IntegrationStatus["games"]>("games.configure", { apiKey }, t("SteamGridDB-Schlüssel gespeichert."), games => setStatus(s => s && { ...s, games }))}
        onRemove={() => void save<IntegrationStatus["games"]>("games.configure", { remove: true }, t("SteamGridDB-Schlüssel entfernt."), games => setStatus(s => s && { ...s, games }))} />
    </>}
    <div className="section-divider" />
    <h3>{t("Discord-Anwendung")}</h3>
    {snapshot.discord?.ready && <ConnectedBanner title={t("Discord ist verbunden")} detail={discordUser ? t("Angemeldet als {name}", { name: discordUser.global_name ?? discordUser.username ?? "" }) : undefined} />}
    <p className="muted">{t("Für Sprachkanäle, Stummschaltung und Kanalwechsel braucht die lokale Discord-Schnittstelle eine eigene Anwendung aus dem Discord Developer Portal (Client-ID und Client Secret).")}</p>
    {!snapshot.discord?.ready && snapshot.discord?.message && status?.discord.configured && <p className="info-box" role="status">{t(snapshot.discord.message)}</p>}
    {!status?.discord.configured && <>
      <p className="muted"><small>{status?.discord.consoleFallback ? t("Derzeit wird die vorhandene Console-Anbindung mitbenutzt.") : t("Noch keine Anwendung hinterlegt.")}</small></p>
      <IntegrationGuide topic="discord" />
    </>}
    <DiscordApplicationFields status={status?.discord} onStatus={discord => setStatus(s => s && { ...s, discord })} />
  </section>;
}
/** Client ID and secret of the own Discord application; used in the settings and in the first-run setup. */
export function DiscordApplicationFields({ status, onStatus }: { status?: IntegrationStatus["discord"]; onStatus?: (discord: IntegrationStatus["discord"]) => void }) {
  const { run, toast } = useDeckActions();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  async function save(args: unknown, done: string) {
    setBusy(true);
    try {
      const result = await run<IntegrationStatus["discord"]>("discord.configure", args);
      if (result !== undefined) { setClientSecret(""); setEditing(false); onStatus?.(result); toast(done); }
    } finally { setBusy(false); }
  }
  // A saved application is shown as such; the two fields appear only for a new or replacing one.
  if (status?.configured && !editing) return <SavedSecret label={t("Eigene Discord-Anwendung hinterlegt")} detail={t("Client-ID und Client Secret liegen in der Windows-Anmeldeinformationsverwaltung.")} busy={busy}
    onReplace={() => setEditing(true)} onRemove={() => void save({ remove: true }, t("Discord-Anwendung entfernt."))} confirmTitle={t("Discord-Anwendung entfernen?")} />;
  return <>
    <label className="field">{t("Client-ID")}<input inputMode="numeric" autoComplete="off" value={clientId} onChange={e => setClientId(e.target.value.replace(/\D/g, ""))}/></label>
    <label className="field">{t("Client Secret")}<input type="password" autoComplete="off" value={clientSecret} onChange={e => setClientSecret(e.target.value)}/></label>
    <div className="button-row">
      <button className="primary-button" disabled={busy || !clientId || !clientSecret.trim()} onClick={() => void save({ clientId, clientSecret }, t("Discord-Anwendung gespeichert."))}>{t("Discord verbinden")}</button>
      {status?.configured && <button className="secondary-button" disabled={busy} onClick={() => { setEditing(false); setClientSecret(""); }}>{t("Abbrechen")}</button>}
    </div>
  </>;
}
function DockSettings() {
  const { update } = useDeckActions();
  const profile = useProfile();
  const items = profile.settings.dockItems;
  function toggle(item: DockItem) {
    update(p => { p.settings.dockItems = items.includes(item) ? items.filter(x => x !== item) : [...items, item]; });
  }
  function move(item: DockItem, amount: number) {
    const next = [...items], index = next.indexOf(item);
    [next[index], next[index + amount]] = [next[index + amount], next[index]];
    update(p => { p.settings.dockItems = next; });
  }
  return <section className="dock-settings">
    <h3>{t("Deine Menüleiste")}</h3><p className="muted">{t("Wähle bis zu sieben Ziele. Oben in der Liste steht links in der Leiste.")}</p>
    <div className="dock-preview" aria-hidden="true">{items.map(item => <span key={item}>{dockLabels[item]}</span>)}</div>
    <div className="dock-order">{items.map((item, index) => <div key={item}><span className="order-rank">{index + 1}</span><strong>{dockLabels[item]}</strong>
      <button className="secondary-button" aria-label={dockLabels[item] + " weiter nach links"} disabled={index === 0} onClick={() => move(item,-1)}><ArrowUp size={20}/></button>
      <button className="secondary-button" aria-label={dockLabels[item] + " weiter nach rechts"} disabled={index === items.length-1} onClick={() => move(item,1)}><ArrowDown size={20}/></button>
    </div>)}</div>
    {(Object.keys(dockLabels) as DockItem[]).map(item => <Toggle key={item} label={dockLabels[item]}
      checked={items.includes(item)} onChange={() => toggle(item)}
      disabled={item === "settings" || (items.includes(item) ? items.length <= 2 : items.length >= 7)}/>)}
  </section>;
}
/** `coordinatesAfterPlace` (setup): the coordinate fields only appear once a place is chosen; the settings keep them. */
export function WeatherLocation({ coordinatesAfterPlace = false }: { coordinatesAfterPlace?: boolean } = {}) {
  const { update, run } = useDeckActions();
  const profile = useProfile();
  const weather = profile.settings.weather;
  const [query, setQuery] = useState(weather.name === "Mein Standort" ? "" : weather.name);
  const [places, setPlaces] = useState<Place[]>([]);
  const [search, setSearch] = useState(false);
  const [status, setStatus] = useState("");
  const [active, setActive] = useState(-1);
  useEffect(() => {
    if (!search || query.trim().length < 2) { setPlaces([]); setStatus(""); return; }
    let live = true;
    const timer = setTimeout(async () => {
      setStatus(t("Orte werden gesucht …"));
      const result = await run<Place[]>("weather.search", {name:query.trim()});
      if (!live) return;
      setPlaces(result ?? []); setActive(-1);
      setStatus(!result ? t("Ortsuche momentan nicht erreichbar.") : result.length ? "" : t("Kein Ort gefunden."));
    },600); // only after a short pause in typing: half-typed names are not sent to the provider
    return () => { live = false; clearTimeout(timer); };
  },[query,search,run]);
  function choose(place: Place) {
    setQuery(place.name); setSearch(false); setPlaces([]); setStatus("");
    update(p => { p.settings.weather = {...weather, enabled:true, name:place.name, latitude:place.latitude, longitude:place.longitude}; });
  }
  return <section>
    <h3>{t("Dein Wetter")}</h3>
    {/* Without a place the coordinates are 0/0 (a point in the Atlantic): the switch only works once one is chosen. */}
    <Toggle label={t("Wetter abrufen")} checked={weather.enabled && placeChosen(weather)} disabled={!weather.enabled && !placeChosen(weather)}
      detail={placeChosen(weather) ? undefined : coordinatesAfterPlace ? t("Erst einen Ort suchen.") : t("Erst einen Ort suchen oder Koordinaten eintragen.")}
      onChange={enabled => update(p => {p.settings.weather.enabled = enabled && placeChosen(p.settings.weather);})}/>
    <label className="field">{t("Ortsname")}<input role="combobox" aria-autocomplete="list" aria-expanded={places.length > 0} aria-controls="weather-places"
        aria-activedescendant={active >= 0 ? "place-"+places[active]?.id : undefined} value={query} autoComplete="off"
        placeholder={t("Ort oder Postleitzahl eingeben")} onChange={e => {setQuery(e.target.value); setSearch(true);}}
        onKeyDown={e => {
          if (e.key === "ArrowDown" && places.length) {e.preventDefault(); setActive(i => (i+1)%places.length);}
          if (e.key === "ArrowUp" && places.length) {e.preventDefault(); setActive(i => (i-1+places.length)%places.length);}
          if (e.key === "Enter" && active >= 0) {e.preventDefault(); choose(places[active]);}
          if (e.key === "Escape") {e.stopPropagation(); setPlaces([]);setSearch(false);}
        }}/>
    </label>
    {status && <p role="status" className="muted">{status}</p>}
    <div id="weather-places" role="listbox" aria-label={t("Ortsvorschläge")} className="place-results">
      {places.map((place,i) => <button key={place.id} id={"place-"+place.id} role="option" aria-selected={active === i} onClick={() => choose(place)}>
        <strong>{place.name}</strong><span>{[place.admin1,place.country].filter(Boolean).join(" · ")}</span>
      </button>)}
    </div>
    <ChoiceChips label={t("Einheit")} value={weather.unit} options={[["celsius", t("Celsius")], ["fahrenheit", t("Fahrenheit")]] as const}
      onChange={(unit) => update(p => {p.settings.weather.unit = unit;})} />
    {(!coordinatesAfterPlace || placeChosen(weather)) && <details><summary>{t("Koordinaten")}</summary><div className="form-row">
      {(["latitude","longitude"] as const).map(key => <label className="field" key={key}>{key === "latitude" ? t("Breitengrad") : t("Längengrad")}
        <input type="number" step=".0001" value={weather[key]} onChange={e => update(p => {p.settings.weather[key] = Number(e.target.value);})}/></label>)}
    </div></details>}<p className="muted">{t("Ortsuche und Wetter von Open-Meteo (open-meteo.com). Wetterdaten: Open-Meteo · CC BY 4.0.")}</p>
  </section>;
}
