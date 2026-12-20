// Settings of one widget instance: the options of its kind, look, long press, position and size, moving it to another
// page, duplicating and removing. The widget lives on a page of a layout target (layoutTarget.ts): the panel's pages
// of `mode` unless another target is given.
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Blocks, Check, ChevronRight, Copy, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { controlTiles, type CardStyle, type ControlTile, type Mode, type Widget } from "../types";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { freePosition, minSize, uid, widgetCatalog } from "../profile";
import { unitOf } from "../gridUnit";
import { cellsOf, hasOwnContent, minCells, placeWidget, rasterSize, rasterStep } from "../layoutEdit";
import { changePage, type LayoutTarget } from "../layoutTarget";
import type { Placement } from "../portrait";
import { confirmWindowMs, removalStep } from "../twoStep";
import { deferredWriter, type DeferredWriter } from "../deferredWrite";
import { useFlushOnExit } from "../exitFlush";
import { defaultControlTiles, WidgetIcon } from "../widgets";
import { cardStyleLabels, cardStyles } from "../themes";
import { powerActions } from "../PowerWidget";
import { useRadioGroup } from "../radioGroup";
import { SleepFadeSetting } from "../SleepTimer";
import { ActionPicker, CustomWidgetEditor } from "../CustomWidget";
import { sampleCustom } from "../custom";
import { sensorDisplaySeconds, sensorDisplaySteps } from "../sensorDisplay";
import { useHaCatalog } from "../haInterest";
import { labels, msg, t } from "../i18n";
import { num } from "../numberFormat";
import { colorName, widgetAccents } from "../colorName";
import { IntegrationGuide } from "../IntegrationGuide";
import { FeatureSettings } from "../FeatureSettings";
import { Dialog } from "./Dialog";
import { ChoiceChips, ChoiceList, Stepper, Toggle } from "./controls";
import { usePanelTarget } from "./raster";
import { highlightLabel } from "./searchHit";
import { addBreadcrumb } from "../report/breadcrumbs";
import { hostRole } from "../transport";
import { visualizerLabels, visualizerStyles } from "../bars";

/** Window event: open the settings of one card on the Start pages and mark an option (the settings search, for options
 * each card keeps for itself). Detail: { id, focus }. */
export const openWidgetSettingsEvent = "emberdeck:open-widget-settings";
export function openWidgetSettings(id: string, focus: string) {
  window.dispatchEvent(new CustomEvent<{ id: string; focus: string }>(openWidgetSettingsEvent, { detail: { id, focus } }));
}

/** Letters of the OLED emergency hotkey (Ctrl + Alt + Shift + letter). */
const hotkeyLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const controlTileLabels: Record<ControlTile, string> = labels({ volume: msg("Lautstärke"), oled: msg("OLED-Schutz"), mic: msg("Mikro stumm"), dnd: msg("Nicht stören"), lock: msg("Sperren"), sleep: msg("Energiesparen"), restart: msg("Neu starten"), shutdown: msg("Herunterfahren"), powerplan: msg("Energieplan"), brightness: msg("Helligkeit") });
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
  // "Problem melden" remembers the kind of card whose settings were opened (never its title).
  useEffect(() => { addBreadcrumb("widget", "settings", widget.kind); }, [widget.kind]);
  const { toast, run } = useDeckActions();
  const resetRange = async () => { if (await run("sensors.resetRange", {})) toast(t("Min/Max beginnt neu mit den aktuellen Werten.")); };
  const profile = useProfile();
  const snapshot = useSnapshotOf("claude", "codex", "dashboardDeviceName", "monitors", "oledActive", "sensors");
  const panel = usePanelTarget(mode);
  const target = given ?? panel;
  // The delayed config writer is made once; it writes through the target of the latest render.
  const targetRef = useRef(target);
  targetRef.current = target;
  const { raster } = target;
  const step = rasterStep(raster);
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
  writer.current ??= deferredWriter<Widget["config"]>((config) => targetRef.current.write(changePage(pageId, (pg) => ({
    ...pg, widgets: pg.widgets.map((w) => w.id === widget.id ? { ...w, config: structuredClone(config) } : w),
  }))));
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
    const page = target.pages.find((p) => p.id === pageId)!;
    const min = minSize(widget.kind, unitOf(page));
    const position = freePosition(page.widgets, widget.w, widget.h, min.w, min.h, step, unitOf(page));
    if (!position) {
      toast(t("Keine freie Fläche für eine Kopie."));
      return;
    }
    const copy = { ...structuredClone(widget), config: structuredClone(draft), id: uid(), ...position };
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: [...pg.widgets, copy] })));
    smaller(position, msg("Die Kopie ist {w} × {h} groß: Mehr Platz war auf dieser Seite nicht frei."));
    onClose();
  };
  const move = () => {
    writer.current?.flush();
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
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: pg.widgets.filter((w) => w.id !== widget.id) })));
    onClose();
  };
  // Position and size with the keyboard or by tapping (instead of dragging), in cells of the raster shown.
  const page = target.pages.find((p) => p.id === pageId);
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
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets: result.widgets })));
  };
  return (
    <Dialog
      icon={<WidgetIcon kind={widget.kind} />}
      title={t("{name} einstellen", { name: spec.name })}
      subtitle={t("Diese Einstellungen gelten nur für diese Widget-Instanz.")}
      onClose={onClose}
      className="widget-settings-dialog"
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
        onChange={(action) => setDraft({ ...draft, powerAction: action === "group" ? undefined : action as import("../power").PowerAction })} />}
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
          <Toggle label={t("Min/Max-Temperatur zeigen")} detail={t("Tiefst- und Höchstwert jeder Temperatur seit dem Start von EmberDeck, etwa „↓ 38 · ↑ 81“. Ist keine Karte mit Sensoren zu sehen, misst EmberDeck nur alle 15 Sekunden; kurze Spitzen dazwischen fehlen dann.")}
            checked={draft.showRange ?? false} onChange={(showRange) => setDraft({ ...draft, showRange: showRange || undefined })} />
          {draft.showRange && hostRole() === "panel" && <button className="secondary-button sensor-range-reset" onClick={() => void resetRange()}>
            <RotateCcw size={16} />{t("Min/Max zurücksetzen")}</button>}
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
