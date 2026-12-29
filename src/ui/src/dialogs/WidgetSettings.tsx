// Settings of one widget instance: the options of its kind, look and long press. The PC shows them in a dialog
// (WidgetSettings) with position and size, moving to another page, duplicating and removing; there the widget lives on a
// page of a layout target (layoutTarget.ts): the panel's pages of `mode` unless another target is given. The phone and
// tablet studio shows the same options in its left column (WidgetOptionsPanel, devices/studio/CardSettings.tsx), where
// the device and its bar take care of the rest.
import { flushSync } from "react-dom";
import { ownChoice } from "../shortcutCards";
import { showing } from "../editor/shortcuts/shows";
import { LivePreview, useDashboardArea } from "./LibraryPreview";
import "./widgetLibrary.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Blocks, Check, ChevronRight, Copy, MousePointer2, Move, Palette, Plus, RotateCcw, SlidersHorizontal, Trash2, TriangleAlert, X } from "lucide-react";
import { controlTiles, type CardStyle, type ControlTile, type Mode, type Widget } from "../types";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { freePosition, minSize, overlaps, uid, widgetCatalog } from "../profile";
import { pageColumns, unitOf } from "../gridUnit";
import { cellsOf, minCells, placeWidget, rasterSize, rasterStep, swapPartner, swapPlaces } from "../layoutEdit";
import { changePage, type LayoutTarget } from "../layoutTarget";
import type { Placement } from "../portrait";
import { deferredWriter, type DeferredWriter } from "../deferredWrite";
import { useFlushOnExit } from "../exitFlush";
import { withEntriesOf, withOwnEntries } from "../sharedEntries";
import { defaultControlTiles, WidgetIcon } from "../widgets";
import { controlState } from "../extraWidgets";
import { cardStyleLabels, cardStyles } from "../themes";
import { powerActions } from "../PowerWidget";
import { useRadioGroup } from "../radioGroup";
import { SleepFadeSetting } from "../SleepTimer";
import { ActionPicker } from "../CustomWidget";
import { editorKind, editWidget } from "../editor/entrances";
import { sensorDisplaySeconds, sensorDisplaySteps } from "../sensorDisplay";
import { useHaCatalog } from "../haInterest";
import { labels, msg, t } from "../i18n";
import { shownTiles } from "../newer";
import { num, withUnit } from "../numberFormat";
import { emWidth } from "../textWidth";
import { colorName, widgetAccents } from "../colorName";
import { IntegrationGuide } from "../IntegrationGuide";
import { FeatureSettings, type DeviceCard } from "../FeatureSettings";
import { ConfirmDialog } from "../ConfirmDialog";
import { Dialog } from "./Dialog";
import { ChoiceChips, ChoiceList, Stepper, Toggle } from "./controls";
import { usePanelTarget } from "./raster";
import { highlightLabel } from "./searchHit";
import { addBreadcrumb } from "../report/breadcrumbs";
import { hostRole } from "../transport";
import { choiceOf } from "../mixer";
import { MixerApps } from "../widgets/mixerAppsParts";
import { visualizerLabels, visualizerStyles } from "../bars";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

const CaptureCardSettings = lazyPart(notOnPhone("capture/CaptureCardSettings.tsx", () => import("../capture/CaptureCardSettings").then((m) => m.CaptureCardSettings)));

/** Window event: open the settings of one card on the Start pages and mark an option (the settings search, for options
 * each card keeps for itself). Detail: { id, focus }. */
export const openWidgetSettingsEvent = "emberdeck:open-widget-settings";
export function openWidgetSettings(id: string, focus: string) {
  window.dispatchEvent(new CustomEvent<{ id: string; focus: string }>(openWidgetSettingsEvent, { detail: { id, focus } }));
}

/** Letters of the OLED emergency hotkey (Ctrl + Alt + Shift + letter). */
const hotkeyLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const controlTileLabels: Record<ControlTile, string> = labels({ volume: msg("Lautstärke"), oled: msg("OLED-Schutz"), mic: msg("Mikro stumm"), dnd: msg("Nicht stören"), lock: msg("Sperren"), sleep: msg("Energiesparen"), restart: msg("Neu starten"), shutdown: msg("Herunterfahren"), powerplan: msg("Energieplan"), brightness: msg("Helligkeit") });

function Fold({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <details className="widget-section u-fold"><summary>{icon}<strong>{title}</strong>
    <ChevronRight className="widget-section-chevron" size={18} /></summary>{children}</details>;
}

/** What comes up below in a rolling window is seen at once. */
const intoView = (element: HTMLElement | null) => element?.scrollIntoView?.({ block: "nearest" });

function CurrentCard({ widget, cells, target }: { widget: Widget; cells: Placement; target: LayoutTarget }) {
  const area = useDashboardArea(target.raster);
  const card = {
    ...widget, x: 0, y: 0,
    portrait: target.raster.portrait ? { ...cells, x: 0, y: 0 } : undefined,
  };
  return <LivePreview widget={card} raster={target.raster} area={area} gap={target.gap} label={widgetCatalog[widget.kind].name} />;
}

type Config = Widget["config"];
/** "Problem melden" remembers the kind of card whose settings were opened (never its title). */
function useSettingsCrumb(kind: Widget["kind"]) {
  useEffect(() => { addBreadcrumb("widget", "settings", kind); }, [kind]);
}
/** What can be chosen from a long list. In the dialog it rolls in a box of its own. Beside the device (`short`) it rolls with
 * all the other options, so it begins with the first few and what is chosen; the search or one tap brings the rest. */
function LongList<T>({ className, items, short, chosen, children, none }: { className: string; items: readonly T[]; short: boolean; chosen?: (item: T) => boolean; children: (item: T) => ReactNode; none?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [all, showAll] = useState(!short), shown = all ? items : items.filter((item, i) => i < 8 || chosen?.(item));
  const rest = () => {
    const before = new Set(box.current!.children);
    flushSync(() => showAll(true));
    // The button is gone: the keyboard goes on at the first one that came.
    const next = [...box.current!.children].find((e) => !before.has(e));
    (next?.matches("button") ? next as HTMLElement : next?.querySelector<HTMLElement>("input"))?.focus({ preventScroll: true });
  };
  return <><div ref={box} className={className}>{shown.map(children)}{none}</div>
    {shown.length < items.length && <button type="button" className="secondary-button" onClick={rest}>{t("Alle zeigen")} ({items.length})</button>}</>;
}
/** A field that is typed into or pulled counts once it rests for a moment; what is chosen counts at once. */
const fieldInUse = () => !!document.activeElement?.matches("textarea, input:not([type=checkbox], [type=radio])");

/** The keys of a capture card on a phone or tablet: an area is chosen with the mouse at the PC, so none stands there for one, and the next
 * choice leaves it out. A card with nothing else has none yet. */
const deviceKeys = (keys: string[] | undefined) => { const own = keys?.filter((key) => key !== "area"); return own?.length ? own : keys; };

/** What the options change: it shows at once and is written shortly after the last change (deferredWrite.ts), at the
 * latest when the settings go away, however that happens. `live`: the settings stand beside the card and stay open, so a
 * choice is written right away, and "Rückgängig" or a change from elsewhere shows up in them. */
function useConfigDraft(widget: Widget, phone: boolean, write: (config: Config) => void, live = false) {
  const start = () => {
    const config = structuredClone(widget.config);
    if (widget.kind === "sensors" && phone) config.display ??= "graph";
    return config;
  };
  const [draft, show] = useState(start);
  // The writer is made once; it writes through the function of the latest render.
  const latest = useRef(write);
  latest.current = write;
  const waiting = useRef(false);
  const writer = useRef<DeferredWriter<Config> | null>(null);
  writer.current ??= deferredWriter<Config>((config) => { waiting.current = false; latest.current(config); });
  const flush = () => writer.current?.flush();
  // Before the page around it changes over: what waits still belongs to this card on this device, and to its history.
  useLayoutEffect(() => () => writer.current?.flush(), []);
  useFlushOnExit(flush);
  const changed = useRef(false);
  const setDraft = (next: Config) => {
    changed.current = waiting.current = true;
    show(next);
    writer.current?.set(next);
    if (live && !fieldInUse()) flush();
  };
  const stored = JSON.stringify(widget.config), [known, know] = useState(stored);
  if (live && stored !== known) {
    know(stored);
    // What was written from here comes back the same.
    if (!waiting.current && stored !== JSON.stringify(draft)) show(start());
  }
  // What is written in the card is none of its settings: a phone may add to it while they are open.
  return { draft: useMemo(() => withEntriesOf(widget.config, draft), [widget.config, draft]), setDraft, flush, changed };
}

/** The options of one card without a frame around them: what belongs to its kind first, then the look every card has and
 * the long press. `preview` and `place` are what only the dialog adds; without them they stand beside the `device`, in a column of
 * their own look (devices/studio/shelf.css), and what does nothing there is left out: OnlyOnPc.tsx says so in words. */
function WidgetOptions({ widget, draft, setDraft, preview, place, device }: {
  widget: Widget; draft: Config; setDraft: (next: Config) => void; preview?: ReactNode; place?: ReactNode; device?: DeviceCard;
}) {
  const { toast, run } = useDeckActions();
  const resetRange = async () => { if (await run("sensors.resetRange", {})) toast(t("Min/Max beginnt neu mit den aktuellen Werten.")); };
  const profile = useProfile();
  const snapshot = useSnapshotOf("claude", "codex", "dashboardDeviceName", "monitors", "sensors");
  const [search, setSearch] = useState("");
  // Tiles of a later version stay chosen beside the ones offered here (newer.ts).
  const tiles = shownTiles(draft);
  const toggleTile = (id: ControlTile) => {
    const all = draft.controlTiles ?? defaultControlTiles, next = tiles.includes(id) ? all.filter((x) => x !== id) : [...all, id];
    if (!shownTiles({ controlTiles: next }).length) return toast(t("Mindestens eine Kachel bleibt."));
    setDraft({ ...draft, controlTiles: next.join() === defaultControlTiles.join() ? undefined : next });
  };
  const hotkeyRadios = useRadioGroup(hotkeyLetters, String.fromCharCode(draft.hotkey ?? 79));
  const spec = widgetCatalog[widget.kind];
  const sensorOptions = widget.kind === "sensors" && <>
    <Fold icon={<TriangleAlert size={20} />} title={t("Warnschwelle für % und °C") + " · " + (draft.warning == null ? t("Aus") : draft.warning)}>
      <div className="form-row">
        <Stepper label={t("Warnschwelle für % und °C")} value={draft.warning} min={0} max={200} step={5} offLabel={t("Aus")} start={80}
          onChange={(warning) => setDraft({ ...draft, warning })} />
      </div>
    </Fold>
    <Fold icon={<SlidersHorizontal size={20} />} title={t("Sensoren auswählen")}>
      <label className="field">
        {t("Sensoren auswählen")}<input
          placeholder={t("Suchen, z. B. GPU")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <p className="muted">
        {t("Ohne Auswahl: CPU, GPU und RAM. Sensoren ohne Messwert bleiben als „Nicht verfügbar“ sichtbar.")}</p>
      <LongList className="sensor-picker" short={!place} chosen={(sensor) => !!draft.sensorIds?.includes(sensor.id)}
        items={snapshot.sensors.filter((s) => `${t(s.group)} ${t(s.name)}`.toLowerCase().includes(search.toLowerCase()))}>
          {(sensor) => (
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
                <small>{t(sensor.group)}</small>
              </span>
              {/* Without administrator rights many CPU clock and core sensors have no value, and a resting drive has none: say why instead of "—". */}
              {sensor.value === null ? <span className="muted" title={t("Gerade kein Wert. Manche Sensoren brauchen Administratorrechte oder den EmberDeck-Dienst; ruhende Laufwerke weckt EmberDeck nicht auf.")}>{t("kein Wert")}</span>
                : <span>{withUnit(num(sensor.value, 1), sensor.unit)}</span>}
            </label>
          )}
      </LongList>
    </Fold>
  </>;
  const primary = <>
    {widget.kind === "controls" && <div className="field">
      <span className="field-label">{t("Kacheln")}</span>
      <p className="muted">{t("Antippen fügt eine Kachel hinzu oder entfernt sie; die Reihenfolge folgt dem Antippen. Die Kacheln ordnen sich passend zur Kartengröße an.")}</p>
      {/* --tile: room for the longest name in this language, in em. */}
      <div className="choice-chips tile-chips" style={{ "--tile": Math.max(...controlTiles.map((id) => emWidth(500, 15)(controlTileLabels[id]))).toFixed(2) } as CSSProperties}>
        {controlTiles.map((id) => <button key={id} aria-pressed={tiles.includes(id)} className={tiles.includes(id) ? "active" : ""} onClick={() => toggleTile(id)}>
          {tiles.includes(id) && <span className="tile-order">{tiles.indexOf(id) + 1}</span>}{controlTileLabels[id]}</button>)}
      </div>
    </div>}
    {widget.kind === "mixer" && <div className="field"><span className="field-label">{t("Apps im Mixer")}</span>
      <MixerApps card={widget.id} choice={choiceOf(draft)} onChange={({ mode, pinned, hidden }) => setDraft({ ...draft, mixerMode: mode === "all" ? mode : undefined, mixerPinned: pinned?.length ? pinned : undefined, mixerHidden: hidden?.length ? hidden : undefined })} /></div>}
    {widget.kind === "power" && <ChoiceChips label={t("Aktion")} value={draft.powerAction ?? "group"} columns={4}
      options={[["group", t("Alle als Gruppe")], ...Object.entries(powerActions).map(([id, a]) => [id, a.title] as const)] as const}
      onChange={(action) => setDraft({ ...draft, powerAction: action === "group" ? undefined : action as import("../power").PowerAction })} />}
    {editorKind(widget.kind) && <button className="primary-button builder-open" onClick={() => editWidget({ id: widget.id, device: !place })}><Blocks size={18} />{widget.kind === "shortcuts" ? t("Shortcuts bearbeiten") : t("Widget bearbeiten")}</button>}
    {widget.kind === "sensors" && (
      <>
        <ChoiceChips label={t("Darstellung")} value={draft.display ?? "bars"}
          options={[["bars", t("Werte & Balken")], ["numbers", t("Zahlenwerte")], ["graph", t("Verlauf")]] as const}
          onChange={(display) => setDraft({ ...draft, display })} />
        <Toggle label={t("Modellnamen zeigen")} detail={t("Bei wenig Platz werden die Namen gekürzt. Ohne Modellnamen siehst du CPU, GPU und RAM.")}
          checked={draft.hardwareNames ?? true} onChange={(hardwareNames) => setDraft({ ...draft, hardwareNames: hardwareNames ? undefined : false })} />
        <Toggle label={t("Min/Max-Temperatur zeigen")} detail={t("Tiefst- und Höchstwerte seit dem Start von EmberDeck.")}
          checked={draft.showRange ?? false} onChange={(showRange) => setDraft({ ...draft, showRange: showRange || undefined })} />
        {draft.showRange && hostRole() === "panel" && <button className="secondary-button sensor-range-reset" onClick={() => void resetRange()}>
          <RotateCcw size={16} />{t("Min/Max zurücksetzen")}</button>}
        <ChoiceChips label={t("Anzeige alle")} value={sensorDisplaySeconds(draft.pollSeconds)}
          options={sensorDisplaySteps.map((s) => [s, `${s} s`] as const)}
          onChange={(pollSeconds) => setDraft({ ...draft, pollSeconds })} />
        <p className="muted">{t("Die Anzeige folgt dem gewählten Intervall. Messung bei sichtbarer Sensorkarte etwa alle 2 Sekunden, sonst alle 15 Sekunden. Kurze Spitzen können dann fehlen.")}</p>
      </>
    )}
    <FeatureSettings widget={widget} draft={draft} setDraft={setDraft} device={device} />
    {widget.kind === "capture" && <CaptureCardSettings keys={device ? deviceKeys(draft.captureKeys) : draft.captureKeys} onChange={(captureKeys) => setDraft({ ...draft, captureKeys })} />}
    {widget.kind === "limits" && <ChoiceChips label={t("Anzeigen")} value={draft.limitsAgent ?? "both"}
      options={[["both", t("Codex und Claude")], ["codex", t("Nur Codex")], ["claude", t("Nur Claude")]] as const}
      onChange={(value) => setDraft({ ...draft, limitsAgent: value === "both" ? undefined : value })} />}
    {widget.kind === "shortcuts" && <ChoiceChips label={t("Zeigt")} value={draft.shortcutShows === "all" ? "" : !ownChoice(draft) && draft.shortcutGroup ? draft.shortcutGroup : "\n"}
      options={[["\n", t("Eigene Auswahl")] as const, ["", t("Alle Shortcuts")] as const, ...[...new Set(profile.shortcuts.map((s) => s.group).filter((g): g is string => !!g))].map((g) => [g, g] as const)]}
      onChange={(group) => setDraft(showing(draft, profile.shortcuts, group === "\n" ? { own: true } : { group: group || undefined }))} />}
    {widget.kind === "timer" && draft.timerMode !== "sleep" && <Toggle label={t("Nicht stören während der Timer läuft")} checked={draft.timerDnd ?? false} onChange={(timerDnd) => setDraft({ ...draft, timerDnd })} />}
    {widget.kind === "timer" && draft.timerMode !== "sleep" && <Toggle label={t("Alarm wiederholen, bis ich ihn beende")}
      detail={t("Der Ton klingt auf dem PC und auf Handys und Tablets, die den Timer zeigen, immer wieder, bis du ihn beendest – spätestens nach 30 Minuten hört er von selbst auf.")}
      checked={draft.timerRepeat ?? false} onChange={(timerRepeat) => setDraft({ ...draft, timerRepeat: timerRepeat || undefined })} />}
    {widget.kind === "timer" && draft.timerMode === "sleep" && <SleepFadeSetting />}
    {widget.kind === "media" && <Toggle label={t("Wetter zeigen, solange nichts läuft")} detail={profile.settings.weather.enabled ? t("Pausierte Wiedergabe bleibt zwei Minuten stehen.") : t("Dafür in den Einstellungen unter Wetter einen Standort wählen.")}
      checked={draft.idleWeather ?? false} onChange={(idleWeather) => setDraft({ ...draft, idleWeather: idleWeather || undefined })} />}
    {widget.kind === "media" && <>
      <ChoiceChips label={t("Visualizer")} value={draft.visualizer ?? "off"} columns={5}
        options={[["off", t("Aus")], ...visualizerStyles.map((style) => [style, visualizerLabels[style]] as const)] as const}
        onChange={(visualizer) => setDraft({ ...draft, visualizer: visualizer === "off" ? undefined : visualizer })} />
      <p className="muted">{t("Bewegt sich hinter Titel und Tasten, solange Musik läuft, in den Farben des Covers, auch mit „Bewegung reduzieren“.")}</p>
    </>}
    {widget.kind === "homecontrols" && <HomeEntityPicker beside={!place} value={draft.haEntities ?? []} onChange={(haEntities) => setDraft({ ...draft, haEntities })} />}
    {widget.kind === "agents" && (
      <>
        <ChoiceChips label={t("Agent")} value={draft.agent ?? "codex"} options={[["codex", "Codex"], ["claude", "Claude Code"]] as const}
          onChange={(agent) => setDraft({ ...draft, agent, pinnedSession: undefined })} />
        {!device && <ChoiceList label={t("Sitzung anheften")} value={draft.pinnedSession ?? ""}
          options={[{ value: "", label: t("Aktive Sitzung automatisch wählen") },
            ...snapshot[draft.agent ?? "codex"].sessions.slice(0, 12).map((session) => ({ value: session.id, label: session.title.slice(0, 100) || t("Ohne Titel"), detail: session.cwd }))]}
          onChange={(id) => setDraft({ ...draft, pinnedSession: id || undefined })} />}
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
  </>;
  return (
    <div className={place ? "u-config" : "u-config card-config"}>
      <div className={place ? "u-primary" : "card-config-own"}>{primary}</div>
      <div className={place ? "u-more" : "card-config-more"}>
        {preview}{sensorOptions}
        {/* What belongs to this widget comes first; the look every widget has is one tap away, the long press below. */}
        <details className="widget-section">
          <summary><Palette size={20} /><ChevronRight size={18} aria-hidden="true" className="widget-section-chevron" /><strong>{t("Aussehen")}</strong><small>{t("Beschriftung, Kartenstil, Akzentfarbe, Titelzeile")}</small></summary>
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
          {(!device || device.titled) && <Toggle label={t("Titelzeile ausblenden")} detail={place && t("Nur der Inhalt ist zu sehen; im Bearbeiten-Modus bleibt die Zeile zum Verschieben.")}
            checked={draft.hideTitle ?? false} onChange={(hideTitle) => setDraft({ ...draft, hideTitle: hideTitle || undefined })} />}
        </details>
        {!device && <Fold icon={<MousePointer2 size={20} />} title={t("Bedienung")}>
          <ActionPicker label={t("Lang drücken auf die Karte")} value={draft.longPress} onChange={(longPress) => setDraft({ ...draft, longPress })} />
        </Fold>}
        {place}
      </div>
    </div>
  );
}

/** The same options where no dialog is wanted: beside the card they belong to. Every change goes to `write`, a choice at
 * once, typed text after a short pause or when its field is left (so "Rückgängig" finds it written). One instance belongs
 * to one card: give it a `key` with the card's id. `lead` stands above them, `tail` below, and both scroll with them. The
 * class "dialog" gives the controls the look they have in one. */
export function WidgetOptionsPanel({ widget, phone = false, device, lead, tail, write }: { widget: Widget; phone?: boolean; device: DeviceCard; lead?: ReactNode; tail?: ReactNode; write: (config: Config) => void }) {
  useSettingsCrumb(widget.kind);
  const root = useRef<HTMLDivElement>(null);
  // A kind with nothing of its own to set: what every card has is open at once, instead of two closed rows.
  useLayoutEffect(() => { const look = root.current?.querySelector<HTMLDetailsElement>(".card-config-own:empty + .card-config-more > details"); if (look) look.open = true; }, []);
  const { draft, setDraft, flush } = useConfigDraft(widget, phone, write, true);
  return <div ref={root} className="dialog card-options" onBlur={flush}>{lead}<WidgetOptions widget={widget} draft={draft} setDraft={setDraft} device={device} />{tail}</div>;
}

export function WidgetSettings({
  mode = "standard",
  target: given,
  pageId,
  widget,
  onClose,
  onPage,
  focus = "",
}: {
  /** The panel view the widget is on when no target is given. */
  mode?: Mode;
  /** The layout the widget is on (a device's own pages); default the panel's pages of `mode`. */
  target?: LayoutTarget;
  pageId: string;
  widget: Widget;
  onClose: () => void;
  /** Shows the page with this index (after the widget was moved there). */
  onPage?: (index: number) => void;
  /** Label of an option to scroll to and mark once (opened from the settings search). */
  focus?: string;
}) {
  useEffect(() => {
    if (!focus) return;
    const timer = window.setTimeout(() => highlightLabel(document.querySelector(".widget-settings-dialog"), focus), 120);
    return () => window.clearTimeout(timer);
  }, [focus]);
  useSettingsCrumb(widget.kind);
  const { toast, run } = useDeckActions();
  const oledActive = useSnapshotOf("oledActive").oledActive;
  const panel = usePanelTarget(mode);
  const target = given ?? panel;
  const page = target.pages.find((p) => p.id === pageId);
  const raster = page ? { ...target.raster, columns: pageColumns(page, target.raster.columns) } : target.raster;
  const step = rasterStep(raster);
  const { cols, rows, scale } = rasterSize(raster);
  const [askRemove, setAskRemove] = useState(false);
  /** Where the widget was to go, although another one lies there. */
  const [wanted, want] = useState<Placement | null>(null);
  /** A short note when free room made a copy or a moved widget smaller than the original (in cells shown). */
  const smaller = (pos: { w: number; h: number }, text: string) => {
    if (pos.w < widget.w || pos.h < widget.h) toast(t(text, { w: Math.ceil(pos.w / scale), h: pos.h }));
  };
  // Changes take effect right away (written shortly after the last change and on close), like every other setting;
  // closing with Escape, the X or a tap beside the dialog keeps them. Undo in edit mode takes them back.
  const { draft, setDraft, flush, changed } = useConfigDraft(widget, target.form === "phone", (config) => target.write(changePage(pageId, (pg) => ({
    ...pg, widgets: pg.widgets.map((w) => w.id === widget.id ? { ...w, config: structuredClone(config) } : w),
  }))));
  const [targetPage, setTargetPage] = useState(pageId);
  const spec = widgetCatalog[widget.kind];
  const done = () => {
    flush();
    onClose();
  };
  const duplicate = () => {
    flush();
    const page = target.pages.find((p) => p.id === pageId)!;
    const min = minSize(widget.kind, unitOf(page));
    const position = freePosition(page.widgets, widget.w, widget.h, min.w, min.h, step, unitOf(page));
    if (!position) {
      toast(t("Keine freie Fläche für eine Kopie."));
      return;
    }
    const copy = { ...structuredClone(widget), config: structuredClone(withOwnEntries(draft)), id: uid(), ...position };
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: [...pg.widgets, copy] })), { adding: true });
    smaller(position, msg("Die Kopie ist {w} × {h} groß: Mehr Platz war auf dieser Seite nicht frei."));
    onClose();
  };
  const move = () => {
    flush();
    const index = target.pages.findIndex((p) => p.id === targetPage);
    const page = target.pages[index];
    if (!page) return;
    // The pages of one target share their raster (gridUnit.ts), so the size carries over as it is.
    const min = minSize(widget.kind, unitOf(page));
    const pos = freePosition(page.widgets, widget.w, widget.h, min.w, min.h, step, unitOf(page));
    if (!pos) {
      toast(t("Zielseite hat keinen freien Platz."));
      return;
    }
    // The portrait place belonged to the old page; on the new one the widget is arranged in portrait again.
    const moved = { ...widget };
    delete moved.portrait;
    const takeOut = changePage(pageId, (pg) => ({ ...pg, widgets: pg.widgets.filter((w) => w.id !== widget.id) }));
    const putIn = changePage(targetPage, (pg) => ({ ...pg, widgets: [...pg.widgets, { ...moved, ...pos, config: draft }] }));
    target.write((pages) => putIn(takeOut(pages)));
    // The result is shown: the target page comes into view, and a smaller size is named.
    onPage?.(index);
    smaller(pos, msg("Auf der Zielseite war Platz für {w} × {h}: Das Widget wurde so weit verkleinert."));
    onClose();
  };
  const name = widget.config.title || spec.name;
  // Asked first, as with the bin in the layout editor. Outside the editor there is no undo history, so the message
  // brings the card back itself.
  const remove = () => {
    flush();
    const index = Math.max(0, page?.widgets.findIndex((w) => w.id === widget.id) ?? 0);
    const removed = structuredClone(changed.current ? { ...(page?.widgets[index] ?? widget), config: draft } : page?.widgets[index] ?? widget);
    // Removing the card that switched OLED protection on must not leave a screen black with no way back.
    if (oledActive && (widget.kind === "oled" || widget.kind === "controls")) { void run("oled.toggle", {}); toast(t("OLED-Schutz beendet.")); }
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: pg.widgets.filter((w) => w.id !== widget.id) })));
    toast(t("Widget „{name}“ entfernt.", { name }), { label: t("Rückgängig"), run: () => {
      // Said once, also when React applies the change twice (StrictMode).
      let told = false;
      target.write(changePage(pageId, (pg) => {
        if (pg.widgets.some((w) => w.id === removed.id)) return pg;
        if (pg.widgets.some((w) => overlaps(w, removed))) {
          if (!told) { told = true; queueMicrotask(() => toast(t("Der Platz ist inzwischen belegt. Das Widget kommt nicht zurück."))); }
          return pg;
        }
        return { ...pg, widgets: [...pg.widgets.slice(0, index), removed, ...pg.widgets.slice(index)] };
      }));
    } });
    onClose();
  };
  // Position and size with the keyboard or by tapping (instead of dragging), in cells of the raster shown.
  const cells = page ? cellsOf(page.widgets, widget.id, raster) : null;
  const min = minCells(widget, raster);
  const place = (change: Partial<Placement>) => {
    if (!page || !cells) return;
    const to = { ...cells, ...change }, result = placeWidget(page.widgets, widget.id, to, raster);
    // Moved to where one other widget lies, the two can change places (below). Who wants more size does not look for another place.
    const swap = "error" in result && result.error === "taken" && to.w === cells.w && to.h === cells.h && !!swapPartner(page.widgets, widget.id, to, raster);
    want(swap ? to : null);
    if (swap) return;
    if ("error" in result) {
      toast(result.error === "taken" ? t("Dort liegt schon ein anderes Widget. Erst dieses verschieben oder verkleinern.")
        : result.error === "min" ? t("Kleiner geht dieses Widget nicht.") : t("Dort ist der Rand des Rasters."));
      return;
    }
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: result.widgets })));
  };
  // As dropping a card on the middle of another one does (gridDrop.ts).
  const partner = page && wanted && swapPartner(page.widgets, widget.id, wanted, raster);
  const swapWith = (other: string) => (event: MouseEvent) => {
    // This button goes: the keyboard goes on at the top of its section.
    event.currentTarget.closest("details")?.querySelector("summary")?.focus();
    want(null);
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: swapPlaces(pg.widgets, widget.id, other, raster) ?? pg.widgets })));
  };
  const placement = <Fold icon={<Move size={20} />} title={t("Position und Größe")}>
    {cells ? <div className="field">
      <span className="field-label">{t("Position und Größe")}</span>
      <div className="form-row widget-place">
        <Stepper label={t("Spalte")} value={cells.x + 1} min={1} max={cols} onChange={(v) => v !== undefined && place({ x: v - 1 })} />
        <Stepper label={t("Zeile")} value={cells.y + 1} min={1} max={rows} onChange={(v) => v !== undefined && place({ y: v - 1 })} />
        <Stepper label={t("Breite")} value={cells.w} min={min.w} max={cols} onChange={(v) => v !== undefined && place({ w: v })} />
        <Stepper label={t("Höhe")} value={cells.h} min={min.h} max={rows} onChange={(v) => v !== undefined && place({ h: v })} />
      </div>
      {partner && <div className="form-row widget-swap" ref={intoView}>
        <p role="status">{t("Dort liegt „{name}“.", { name: partner.config.title || widgetCatalog[partner.kind].name })}</p>
        <button className="secondary-button" onClick={swapWith(partner.id)}>{t("Plätze tauschen")}</button>
      </div>}
    </div> : <p className="muted">{t("Im Hochformat ist dieses Widget gerade ausgeblendet, weil es nicht auf die Seite passt. Entfernen oder auf eine andere Seite verschieben.")}</p>}
    {target.pages.length > 1 ? <div className="form-row">
      <ChoiceChips label={t("Auf andere Seite verschieben")} value={targetPage}
        options={target.pages.map((page) => [page.id, page.name] as const)} onChange={setTargetPage} />
      <button
        className="secondary-button align-bottom"
        disabled={targetPage === pageId}
        onClick={move}
      >
        {t("Verschieben")}</button>
    </div> : <p className="muted">{t("Zum Verschieben gibt es noch keine zweite Seite. Unten in der Leiste fügt „Seite“ eine hinzu.")}</p>}
  </Fold>;
  return (
    <Dialog
      icon={<WidgetIcon kind={widget.kind} />}
      title={t("{name} einstellen", { name: spec.name })}
      subtitle={t("Nur für diese Karte")}
      onClose={onClose}
      className="widget-settings-dialog"
    >
      <WidgetOptions widget={widget} draft={draft} setDraft={setDraft} place={placement}
        preview={cells && !target.form && <CurrentCard cells={cells} widget={{ ...(page?.widgets.find((w) => w.id === widget.id) ?? widget), config: draft }} target={{ ...target, raster }} />} />
      <div className="dialog-actions split sticky">
        <button className="danger-button" onClick={() => setAskRemove(true)}>
          <Trash2 size={16} />
          {t("Entfernen")}</button>
        <button className="secondary-button" onClick={duplicate}>
          <Copy size={16} />
          {t("Duplizieren")}</button>
        <button className="primary-button" onClick={done}>
          <Check size={16} />
          {t("Fertig")}</button>
      </div>
      {askRemove && <ConfirmDialog icon={<Trash2 size={22} />} title={t("Widget „{name}“ entfernen?", { name })} label={t("Entfernen")}
        detail={t("Das Widget und seine Inhalte verschwinden von dieser Seite. Direkt danach kannst du das rückgängig machen.")}
        onCancel={() => setAskRemove(false)} onConfirm={remove} />}
    </Dialog>
  );
}
/** Multi-select of controllable Home Assistant entities with search and order. `beside` the device a line above it says
 * already that Home Assistant is not connected, and what can be added begins short. */
function HomeEntityPicker({ beside, value, onChange }: { beside: boolean; value: string[]; onChange: (ids: string[]) => void }) {
  const snapshot = useSnapshotOf("haStatus");
  // Every controllable entity (the live data carries only those widgets show).
  const catalog = useHaCatalog();
  const [search, setSearch] = useState("");
  const all = catalog.filter((c) => c.domain !== "calendar");
  const domainName: Record<string, string> = { light: t("Licht"), switch: t("Schalter"), input_boolean: t("Helfer"), fan: t("Ventilator"), scene: t("Szene"), script: t("Skript") };
  if (snapshot.haStatus !== "Verbunden") return <>
    {!beside && <p className="info-box">{t("Home Assistant ist nicht verbunden. Zuerst unter Einstellungen → Home Assistant verbinden.")}</p>}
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
    <input aria-label={t("Geräte suchen")} placeholder={t("Licht, Steckdose, Szene …")} value={search} onChange={(e) => setSearch(e.target.value)} />
    <LongList className="ha-available" short={beside} items={filtered.filter((c) => !value.includes(c.id)).slice(0, 40)} none={!filtered.length && <p className="muted">{t("Keine passenden Geräte.")}</p>}>{(c) =>
      <button key={c.id} disabled={value.length >= 24} onClick={() => onChange([...value, c.id])}>
        <Plus size={18} /><span><strong>{c.name}</strong><small>{domainName[c.domain] ?? c.domain} · {controlState(c)}</small></span></button>}
    </LongList>
  </div>;
}
