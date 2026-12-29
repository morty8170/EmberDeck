// PC controls: the large touch tile, the single switches (volume, microphone, do not disturb, OLED protection) and
// the card that combines the chosen tiles.
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Bell, BellOff, Mic, MicOff, Minus, Plus, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import { micMuteCalls, microphones, mixerSelection, volumeStep } from "../mixer";
import { TileGrid, usePowerTiles } from "../PowerWidget";
import { useLinkState } from "../remote/useLink";
import { useDeckActions, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { OledIcon } from "../DeckIcons";
import { allPages } from "../deviceLayouts";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { PowerPlanTile } from "../SystemWidgets";
import { FitLabel } from "../FitLabel";
import { inCard, lazyPart } from "../lazyPart";
import { monitorName } from "../screens/monitorName";
import { hostRole } from "../transport";
import type { ControlTile, Widget, WidgetKind } from "../types";
import { t, tIn } from "../i18n";
import { needsNewer, shownTiles } from "../newer";
import { percent } from "../numberFormat";
import { useWidgetArgs } from "../widgetContext";
import { micNormalSize, MixerSheet, VolumeCard } from "./audioDirectParts";
import { useControlStyle, type CardSize } from "./direct/controlStyle";
import type { DirectSurfaceProps } from "./direct/useDirectGesture";
import { Nothing } from "./Nothing";
import { faint, noAudioState, useFirstAudio } from "./firstAudio";
import { useTapTarget } from "./tapTarget";
import { VolumeSlider } from "./VolumeSlider";
import { controlsNormalSize, pcTileNormalSize, useDirectGuard } from "./pcDirect";
import "./pcControl.css";

export interface DeckTileProps {
  icon: ComponentType<{ size?: number; strokeWidth?: number }>; title: string; state: string; pressed?: boolean; disabled?: boolean;
  onClick: () => void; solo?: boolean; label?: string; level?: number; className?: string;
  /** Shorter wordings of the title for narrow tiles (one line each, longest first) instead of a word broken in two. */
  short?: string[];
  /** Shorter wordings only for a tile too low for a title on two lines; everywhere else the title breaks and stays whole. */
  tight?: string[];
  /** Not for this device (a right it lacks): shown calm and unavailable, a touch only says where to allow it. */
  refused?: boolean;
  /** On a phone or tablet: shorter wordings of the state for a narrow tile; on a card of its own (SoloTile.tsx) also that
   * the PC is at it, and a state this device may only look at. */
  shortState?: string[]; busy?: boolean; locked?: boolean;
  /** What a long press does there. */
  onHold?: () => void;
  /** The same for a tile among others (useDirectGesture's surface). */
  surface?: Partial<DirectSurfaceProps> & { "aria-description"?: string };
  /** Which device it switches, where that can change: a tap counts only for the one the finger came down on. */
  target?: string;
}
/** Large touch tile: the single switch widgets and the PC controls use the same look. With a card of its own on a phone or
 * tablet it is drawn for that card (SoloTile.tsx, loaded only there). */
export function DeckTile(props: DeckTileProps) {
  return props.solo && hostRole() !== "panel" ? <SoloTile {...props} /> : <PlainTile {...props} />;
}
const SoloTile = lazyPart(() => import("./SoloTile").then((m) => m.SoloTile), inCard);
function PlainTile({ icon: Icon, title, short, tight, state, shortState, pressed, disabled = false, refused = false, onClick, solo = false, label, level, className = "", target, surface }: DeckTileProps) {
  // The name contains what the tile shows (WCAG 2.5.3): the title and the state, and a short wording that is no part of
  // them ("Neustart" for "Neu starten") in front, so voice control finds the tile by the word on it.
  const [shown, setShown] = useState(title), finger = useTapTarget(target);
  const full = label ?? (short?.length || shown !== title && tight?.length ? `${title}, ${state}` : undefined);
  const name = full && (short ?? tight)?.length && !full.toLowerCase().includes(shown.toLowerCase()) ? `${shown}, ${full}` : full;
  return (
    <button {...surface} className={`deck-tile${solo ? " solo" : ""}${pressed ? " on" : ""} ${className}`} aria-pressed={pressed} aria-label={name}
      title={`${title} · ${state}`} disabled={disabled} aria-disabled={refused || undefined} data-refused={refused || undefined} onPointerDown={(event) => { finger.down(); surface?.onPointerDown?.(event); }} onClick={finger.tap(onClick)}>
      <span className="deck-tile-inner">
        <span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
        <span className="deck-tile-text"><strong>{short?.length ? <FitLabel options={[title, ...short]} onShown={setShown} /> : tight?.length ? <FitLabel wraps options={[title, ...tight]} onShown={setShown} /> : title}</strong>
          <small>{shortState?.length && hostRole() !== "panel" ? <FitLabel options={[state, ...shortState]} /> : state}</small></span>
      </span>
      {level !== undefined && <span className="deck-tile-level" aria-hidden="true"><span style={{ width: `${Math.round(level * 100)}%` }} /></span>}
    </button>
  );
}
/** Volume of the default output. In the PC controls a tile that opens the mixer; as its own widget (`solo`) it sets the
 *  volume itself: on the panel VolumeControlTile, on a phone or tablet the card is the slider (VolumeDirect.tsx). */
export function VolumeTile({ onOpen, solo = false }: { onOpen?: () => void; solo?: boolean }) {
  return !solo ? <VolumeOpenTile onOpen={onOpen} /> : hostRole() === "panel" ? <VolumeControlTile onOpen={onOpen} /> : <VolumeCard />;
}
function VolumeOpenTile({ onOpen }: { onOpen?: () => void }) {
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const wait = useFirstAudio(), [first, ...shorter] = noAudioState(wait), state = wait ? first : !output ? t("Kein Gerät") : output.mute ? t("Stumm") : percent(output.volume * 100, 0);
  return <DeckTile icon={output?.mute ? VolumeX : Volume2} title={t("Lautstärke")} short={[t("Audio")]} state={state} shortState={wait ? shorter : output ? undefined : [t("Fehlt")]} disabled={!onOpen}
    label={t("Lautstärke {state}, Mixer öffnen", { state: state })} level={output && !output.mute ? output.volume : 0} onClick={() => onOpen?.()} />;
}
/** The mixer sheet from the volume tile: with the app choice of a mixer widget, as the PC's large mixer does. */
function TileMixerSheet({ onClose }: { onClose: () => void }) {
  const profile = useProfile();
  return <MixerSheet onClose={onClose} selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} />;
}
/** A change stays on the tile until Windows confirms it (at most this long), instead of jumping back for a moment. */
const VOLUME_HOLD_MS = 1500;
/**
 * The panel's volume widget: the bar sets the volume (a tap sets that level, dragging follows), − and + step by 5 % on
 * tiles wide enough for them, and the name opens the mixer.
 */
function VolumeControlTile({ onOpen }: { onOpen?: () => void }) {
  const { run } = useDeckActions();
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const [draft, setDraft] = useState<number | null>(null);
  const holdUntil = useRef(0);
  const holdTimer = useRef(0);
  // Another output: what was set on the one before says nothing about it.
  useEffect(() => { holdUntil.current = 0; setDraft(null); }, [output?.id]);
  useEffect(() => { if (Date.now() >= holdUntil.current) setDraft(null); }, [output?.volume, output?.mute]);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);
  const volume = draft ?? output?.volume ?? 0;
  const pct = Math.round(volume * 100);
  const muted = draft === null && !!output?.mute, finger = useTapTarget(output?.id), wait = useFirstAudio();
  const waits = noAudioState(wait), state = wait ? waits[0] : !output ? t("Kein Gerät") : muted ? t("Stumm") : percent(pct);
  const set = (next: number) => {
    if (!output) return;
    setDraft(next);
    holdUntil.current = Date.now() + VOLUME_HOLD_MS;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setDraft(null), VOLUME_HOLD_MS);
    // Like Windows: changing a muted output's volume unmutes it.
    void run("audio.set", { deviceId: output.id, volume: next, ...(output.mute ? { mute: false } : {}) });
  };
  const Icon = muted ? VolumeX : Volume2;
  return <div className="deck-tile solo volume-tile">
    <button className="volume-tile-open" disabled={!onOpen} onClick={() => onOpen?.()} title={onOpen ? t("Mixer öffnen") : undefined}
      aria-label={t("Lautstärke {state}, Mixer öffnen", { state })}>
      <span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
      <span className="deck-tile-text"><strong>{t("Lautstärke")}</strong><small>{waits[1] ? <FitLabel options={waits} /> : state}</small></span>
    </button>
    {/* Before the PC's first word about its sound: the same row, without a level nobody knows. */}
    {(output || wait) && <div className="volume-tile-controls" style={wait ? faint : undefined} aria-hidden={!!wait || undefined} onPointerDown={finger.down}>
      <button className="icon-button volume-step" aria-label={t("{label} verringern", { label: t("Lautstärke") })} disabled={!output || pct <= 0}
        onClick={finger.tap(() => set(volumeStep(volume, -1)))}><Minus size={20} /></button>
      {output ? <VolumeSlider target={output.id} label={t("Lautstärke")} value={volume} muted={muted} onCommit={set} /> : <div className="volume-slider"><div className="volume-slider-track" /></div>}
      <button className="icon-button volume-step" aria-label={t("{label} erhöhen", { label: t("Lautstärke") })} disabled={!output || pct >= 100}
        onClick={finger.tap(() => set(volumeStep(volume, 1)))}><Plus size={20} /></button>
    </div>}
  </div>;
}
export function MicTile({ solo = false }: { solo?: boolean }) {
  const { run, toast } = useDeckActions();
  const devices = useSnapshot((s) => s.audio?.devices);
  // The default microphone and, if Windows uses another one for calls, that one too: "Stumm" only when both are muted.
  const mics = microphones(devices);
  const mic = mics.devices[0];
  // On a phone or tablet the right is checked first (never a flip that jumps back), the preview never sends.
  const mayControl = useMayControl();
  const hint = useControlHint();
  // Optimistic like the Discord buttons: flip at once, the pushed audio state confirms or corrects it.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const micKey = mics.devices.map((d) => `${d.id}:${d.mute}`).join("|");
  useEffect(() => { setOptimistic(null); }, [micKey]);
  const muted = optimistic ?? mics.muted;
  const own = useOwnCard("micmute", solo, micNormalSize);
  return <>{own.probe}<DeckTile icon={muted ? MicOff : Mic} title={t("Mikrofon")} short={[t("Mikro")]} solo={solo} locked={!!mic && !mayControl}
    state={mic ? muted ? t("Stumm") : tIn("microphone", "Offen") : own.probe ? t("Nicht gefunden") : t("Kein Mikrofon")} shortState={mic ? undefined : [t("Fehlt")]}
    pressed={muted} disabled={!mic} target={mics.devices.map((d) => d.id).join("|")} onClick={() => {
      if (!mic) return;
      if (!mayControl) { toast(hint); return; }
      if (hostRole() === "preview") return;
      setOptimistic(!muted);
      void Promise.all(micMuteCalls(mics.devices, !muted).map((args) => run("audio.set", args)))
        .then((results) => { if (results.some((result) => result === undefined)) setOptimistic(null); });
    }} /></>;
}
/** One switch with a card of its own on a phone or tablet: the card says how it is operated (controlStyle.ts). The hidden
 * `probe` only finds the card; inside the PC controls there is none, that card decides. */
export function useOwnCard(kind: WidgetKind, solo: boolean, normalSize: CardSize): { direct: boolean; probe: ReactNode } {
  const ref = useRef<HTMLSpanElement>(null);
  const direct = useControlStyle(kind, ref, normalSize) === "direct" && solo;
  return { direct, probe: solo && hostRole() !== "panel" ? <span ref={ref} hidden /> : null };
}
/** A phone's wish for "Nicht stören" shows until the PC's profile confirms it, at most this long. */
const DND_ASK_MS = 8000;
/** "Nicht stören" of the PC (its notifications). On the panel it switches the profile; a phone or tablet with the right
 * "PC-Steuerung" asks the PC for it (dnd.set: the panel switches it, and the profile brings it back to every device);
 * without the right a tap says where to allow it, and the preview never sends (pcDirect.ts). */
export function DndTile({ solo = false }: { solo?: boolean }) {
  const { update, run } = useDeckActions();
  const profile = useProfile();
  const args = useWidgetArgs();
  const [device] = useState(() => hostRole() !== "panel");
  const { probe } = useOwnCard("dnd", solo, pcTileNormalSize);
  const guard = useDirectGuard();
  const saved = profile.settings.dnd;
  const [asked, setAsked] = useState<boolean | null>(null);
  useEffect(() => { setAsked(null); }, [saved]);
  useEffect(() => {
    if (asked === null) return;
    const timer = window.setTimeout(() => setAsked(null), DND_ASK_MS);
    return () => window.clearTimeout(timer);
  }, [asked]);
  const on = asked ?? saved;
  return <>{probe}<DeckTile icon={on ? BellOff : Bell} title={t("Nicht stören")} short={device ? [t("Stille")] : undefined} tight={device ? undefined : [t("Stille")]} state={on ? t("Ein") : t("Aus")} solo={solo} pressed={on}
    onClick={() => {
      if (!device) { update((p) => { p.settings.dnd = !p.settings.dnd; }); return; }
      if (!guard("dnd.set", "pcControl")) return;
      setAsked(!on);
      void Promise.resolve(run("dnd.set", args({ on: !on }, ["on"]))).then((done) => { if (done !== true) setAsked(null); });
    }} /></>;
}
/** PC controls: the chosen tiles in one card, arranged to fill it (settings icon → "Kacheln"). On a phone or tablet the
 * PC actions among them need the grant "PC-Aktionen" (R42) as in their own widget: without it they show calm and
 * unavailable and a touch says where to allow it, instead of asking first and then being refused. */
export function ControlsWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  // Tiles of a later version do not show; a card with nothing else says why it is empty.
  return shownTiles(widget.config).length ? <ControlCard widget={widget} onOpen={onOpen} /> : <Nothing icon={SlidersHorizontal} title={t(needsNewer)} />;
}
function ControlCard({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const tiles = shownTiles(widget.config);
  const { tile, dialog } = usePowerTiles();
  const pcActions = usePcActionsHeld();
  // A phone or tablet: equal tiles that fill the card, "+N" for the rest (PcControlDirect.tsx, loaded only there); on a
  // card too small for the tiles as on the PC the direct ones (brightness dragged, power plan tapped to the next one …).
  const probe = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("controls", probe, controlsNormalSize(tiles.length)) === "direct";
  // Grid supplies a desktop opener even on a device. Use the local mixer for both tile sizes.
  const [mixer, setMixer] = useState(false);
  if (hostRole() !== "panel") return <div ref={probe} className="direct-tiles"><DeviceControls widget={widget} direct={direct} onOpen={() => setMixer(true)} />
    {mixer && <TileMixerSheet onClose={() => setMixer(false)} />}</div>;
  const render = (id: ControlTile) => {
    switch (id) {
      case "volume": return <VolumeTile key={id} onOpen={onOpen} />;
      case "oled": return <OledWidget key={id} widget={widget} compact />;
      case "mic": return <MicTile key={id} />;
      case "dnd": return <DndTile key={id} />;
      case "powerplan": return <PowerPlanTile key={id} />;
      case "brightness": return <BrightnessTile key={id} />;
      default: return pcActions ? tile(id) : <RefusedPowerTile key={id} action={id} />;
    }
  };
  return <><TileGrid count={tiles.length} probe={probe}>{tiles.map(render)}</TileGrid>{dialog}</>;
}
/** The PC controls' tiles on a device (PcControlDirect.tsx). */
const DeviceControls = lazyPart(() => import("./PcControlDirect").then((m) => m.DeviceControls), inCard);
/** The panel always; a phone or tablet with "PC-Aktionen" and at least "Bedienen" (as its ready frame says). */
export function usePcActionsHeld(): boolean {
  const link = useLinkState();
  const [panel] = useState(() => hostRole() === "panel");
  return panel || (link?.pcActions === true && (link.tier === "control" || link.tier === "launch"));
}
/** A PC action of the PC controls on a device without the grant "PC-Aktionen" (loaded only there). */
export const RefusedPowerTile = lazyPart(() => import("./RefusedPowerTile").then((m) => m.RefusedPowerTile));
/** OLED protection: on the panel with its own monitors; on a phone or tablet (right "PC-Steuerung") the PC decides the
 * monitor and its key (DeviceOled.tsx, loaded only there; its own card decides on the direct controls, in the PC
 * controls the card: `direct`). */
export function OledWidget({ widget, compact = false, direct = false }: { widget: Widget; compact?: boolean; direct?: boolean }) {
  const [device] = useState(() => hostRole() !== "panel");
  return device ? <DeviceOled compact={compact} direct={direct} /> : <PanelOled widget={widget} compact={compact} />;
}
// Parts most panels never show load when first needed (lazyPart.tsx, bundleBudget.ts): the brightness tile and the
// device's OLED tile.
const DeviceOled = lazyPart(() => import("./DeviceOled").then((m) => m.DeviceOled));
const BrightnessTile = lazyPart(() => import("./Brightness").then((m) => m.BrightnessTile));
function PanelOled({ widget, compact }: { widget: Widget; compact: boolean }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("dashboardDeviceName", "monitors", "oledActive");
  const eligible = snapshot.monitors.filter(m => m.deviceName !== snapshot.dashboardDeviceName);
  const target = widget.config.monitorId ? eligible.find(m => m.id === widget.config.monitorId)
    : snapshot.dashboardDeviceName && eligible.length === 1 ? eligible[0] : undefined;
  const active = snapshot.oledActive;
  const detail = target ? monitorName(target.number)
    : (snapshot.monitors.length < 2 ? t("2. Monitor fehlt") : t("Ziel wählen"));
  const button = (
    <DeckTile className="oled-toggle" icon={OledIcon} title={active ? t("Wiederherstellen") : t("OLED-Schutz")}
      short={[active ? t("OLED aus") : "OLED"]} state={detail} pressed={active}
      solo={!compact} disabled={!active && !target}
      onClick={() => void run("oled.toggle", { id: target?.id, key: widget.config.hotkey ?? 79, exitOnInput: widget.config.exitOnInput ?? false })} />
  );
  return compact ? button : <div className="oled-content">{button}
    <small className="oled-hint">{t("Notfalltaste · Strg + Alt + Umschalt +")}{" "}{String.fromCharCode(widget.config.hotkey ?? 79)}</small>
  </div>;
}
