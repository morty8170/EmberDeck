// PC controls: the large touch tile, the single switches (volume, microphone, do not disturb, OLED protection) and
// the card that combines the chosen tiles.
import { useEffect, useRef, useState, type ComponentType, type Ref } from "react";
import { Bell, BellOff, LockKeyhole, Mic, MicOff, Minus, Plus, Volume2, VolumeX } from "lucide-react";
import { micMuteCalls, microphones, mixerSelection, volumeStep } from "../mixer";
import { TileGrid, usePowerTiles } from "../PowerWidget";
import { useLinkState } from "../remote/useLink";
import { useDeckActions, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { OledIcon } from "../DeckIcons";
import { allPages } from "../deviceLayouts";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { PowerPlanTile } from "../SystemWidgets";
import { FitLabel } from "../FitLabel";
import { lazyPart } from "../lazyPart";
import { hostRole } from "../transport";
import type { ControlTile, Widget } from "../types";
import { defaultControlTiles } from "../types";
import { t } from "../i18n";
import { useWidgetArgs } from "../widgetContext";
import { DeviceMixerSheet } from "./Audio";
import { MicDirect, micNormalSize, VolumeDirect, volumeNormalSize } from "./audioDirectParts";
import { useControlStyle } from "./direct/controlStyle";
import { VolumeSlider } from "./VolumeSlider";
import { controlsNormalSize, pcTileNormalSize, useDirectGuard } from "./pcDirect";
import "./pcControl.css";

/** Large touch tile: the single switch widgets and the PC controls use the same look. */
export function DeckTile({ icon: Icon, title, short, state, pressed, disabled = false, refused = false, onClick, solo = false, label, level, className = "", tileRef }: {
  icon: ComponentType<{ size?: number; strokeWidth?: number }>; title: string; state: string; pressed?: boolean; disabled?: boolean;
  onClick: () => void; solo?: boolean; label?: string; level?: number; className?: string;
  /** Shorter wordings of the title for narrow tiles (one line each, longest first) instead of a word broken in two. */
  short?: string[];
  /** Not for this device (a right it lacks): shown calm and unavailable, a touch only says where to allow it. */
  refused?: boolean;
  /** The tile's button (e.g. for useControlStyle, which finds the card from it). */
  tileRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <button ref={tileRef} className={`deck-tile${solo ? " solo" : ""}${pressed ? " on" : ""} ${className}`} aria-pressed={pressed} aria-label={label ?? (short?.length ? `${title}, ${state}` : undefined)}
      disabled={disabled} aria-disabled={refused || undefined} data-refused={refused || undefined} onClick={onClick}>
      <span className="deck-tile-inner">
        <span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
        <span className="deck-tile-text"><strong>{short?.length ? <FitLabel options={[title, ...short]} /> : title}</strong><small>{state}</small></span>
      </span>
      {level !== undefined && <span className="deck-tile-level" aria-hidden="true"><span style={{ width: `${Math.round(level * 100)}%` }} /></span>}
    </button>
  );
}
/** Volume of the default output. In the PC controls a tile that opens the mixer; as its own widget (`solo`) it sets the
 *  volume itself (VolumeControlTile). */
export function VolumeTile({ onOpen, solo = false }: { onOpen?: () => void; solo?: boolean }) {
  return solo ? <VolumeControlTile onOpen={onOpen} /> : <VolumeOpenTile onOpen={onOpen} />;
}
function VolumeOpenTile({ onOpen }: { onOpen?: () => void }) {
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const state = !output ? t("Kein Gerät") : output.mute ? t("Stumm") : `${Math.round(output.volume * 100)} %`;
  return <DeckTile icon={output?.mute ? VolumeX : Volume2} title={t("Lautstärke")} state={state} disabled={!onOpen}
    label={t("Lautstärke {state}, Mixer öffnen", { state: state })} level={output && !output.mute ? output.volume : 0} onClick={() => onOpen?.()} />;
}
/** The mixer sheet from the volume tile: with the app choice of a mixer widget, as the PC's large mixer does. */
function TileMixerSheet({ onClose }: { onClose: () => void }) {
  const profile = useProfile();
  return <DeviceMixerSheet onClose={onClose} selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} />;
}
/** A change stays on the tile until Windows confirms it (at most this long), instead of jumping back for a moment. */
const VOLUME_HOLD_MS = 1500;
/**
 * The volume widget: the bar sets the volume (a tap sets that level, dragging follows), − and + step by 5 % on tiles
 * wide enough for them, and the name opens the mixer (on the PC its large dialog, on a phone or tablet the mixer sheet).
 * Until 0.27 the bar only showed the level and the whole tile opened the mixer, which a phone ignored: the tile did
 * nothing there (first test on an iPhone). A device needs the tier "Bedienen" to change it; with "Nur ansehen" the tile
 * says so and a touch tells where to allow it, without sending anything.
 */
function VolumeControlTile({ onOpen }: { onOpen?: () => void }) {
  const { run, toast } = useDeckActions();
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const mayControl = useMayControl();
  const [device] = useState(() => hostRole() !== "panel");
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const holdUntil = useRef(0);
  const holdTimer = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("volume", root, volumeNormalSize) === "direct";
  useEffect(() => { if (Date.now() >= holdUntil.current) setDraft(null); }, [output?.volume, output?.mute]);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);
  const volume = draft ?? output?.volume ?? 0;
  const pct = Math.round(volume * 100);
  const muted = draft === null && !!output?.mute;
  const state = !output ? t("Kein Gerät") : muted ? t("Stumm") : `${pct} %`;
  const hint = useControlHint();
  const refuse = () => toast(hint);
  const set = (next: number) => {
    if (!output) return;
    if (!mayControl) { refuse(); return; }
    setDraft(next);
    holdUntil.current = Date.now() + VOLUME_HOLD_MS;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => setDraft(null), VOLUME_HOLD_MS);
    // Like Windows: changing a muted output's volume unmutes it.
    void run("audio.set", { deviceId: output.id, volume: next, ...(output.mute ? { mute: false } : {}) });
  };
  const open = device ? () => setSheet(true) : onOpen;
  const Icon = muted ? VolumeX : Volume2;
  // On a phone or tablet whose card is too small for these controls, the tile itself is the control (AudioDirect.tsx).
  if (direct) return <div ref={root} className="deck-tile solo volume-direct-card"><VolumeDirect /></div>;
  return <div ref={root} className="deck-tile solo volume-tile" data-readonly={!mayControl || undefined}>
    <button className="volume-tile-open" disabled={!open} onClick={() => open?.()} title={open ? t("Mixer öffnen") : undefined}
      aria-label={t("Lautstärke {state}, Mixer öffnen", { state: mayControl ? state : `${state} · ${t("Nur ansehen")}` })}>
      <span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
      <span className="deck-tile-text"><strong>{t("Lautstärke")}</strong>
        <small>{!mayControl && <LockKeyhole className="volume-tile-lock" size={13} aria-hidden="true" />}{state}
          {!mayControl && <span className="volume-tile-readonly"> · {t("Nur ansehen")}</span>}</small></span>
    </button>
    {output && <div className="volume-tile-controls">
      <button className="icon-button volume-step" aria-label={t("{label} verringern", { label: t("Lautstärke") })} disabled={mayControl && pct <= 0}
        aria-disabled={!mayControl || undefined} onClick={() => set(volumeStep(volume, -1))}><Minus size={20} /></button>
      <VolumeSlider label={t("Lautstärke")} value={volume} muted={muted} readOnly={!mayControl} onRefused={refuse} onCommit={set} />
      <button className="icon-button volume-step" aria-label={t("{label} erhöhen", { label: t("Lautstärke") })} disabled={mayControl && pct >= 100}
        aria-disabled={!mayControl || undefined} onClick={() => set(volumeStep(volume, 1))}><Plus size={20} /></button>
    </div>}
    {sheet && <TileMixerSheet onClose={() => setSheet(false)} />}
  </div>;
}
export function MicTile({ solo = false }: { solo?: boolean }) {
  const { run } = useDeckActions();
  const devices = useSnapshot((s) => s.audio?.devices);
  // The default microphone and, if Windows uses another one for calls, that one too: "Ein" only when both are muted.
  const mics = microphones(devices);
  const mic = mics.devices[0];
  // Optimistic like the Discord buttons: flip at once, the pushed audio state confirms or corrects it.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const micKey = mics.devices.map((d) => `${d.id}:${d.mute}`).join("|");
  useEffect(() => { setOptimistic(null); }, [micKey]);
  const muted = optimistic ?? mics.muted;
  // As its own widget on a phone or tablet: a card too small for the tile's title and state uses the direct switch
  // (AudioDirect.tsx). The hidden probe only finds the card; the tile in the PC controls never measures.
  const probe = useRef<HTMLSpanElement>(null);
  const direct = useControlStyle("micmute", probe, micNormalSize) === "direct" && solo;
  const tile = direct ? <MicDirect /> : <DeckTile icon={muted ? MicOff : Mic} title={t("Mikro stumm")} state={mic ? (muted ? t("Ein") : t("Aus")) : t("Kein Mikrofon")} solo={solo}
    pressed={muted} disabled={!mic} onClick={() => {
      if (!mic) return;
      setOptimistic(!muted);
      void Promise.all(micMuteCalls(mics.devices, !muted).map((args) => run("audio.set", args)))
        .then((results) => { if (results.some((result) => result === undefined)) setOptimistic(null); });
    }} />;
  return solo && hostRole() !== "panel" ? <><span ref={probe} hidden />{tile}</> : tile;
}
/** A phone's wish for "Nicht stören" shows until the PC's profile confirms it, at most this long. */
const DND_ASK_MS = 8000;
/** "Nicht stören" of the PC (its notifications). On the panel it switches the profile; a phone or tablet with the right
 * "PC-Steuerung" asks the PC for it (dnd.set: the panel switches it, and the profile brings it back to every device). */
export function DndTile({ solo = false, direct: inCard = false }: { solo?: boolean; direct?: boolean }) {
  const { update, run } = useDeckActions();
  const profile = useProfile();
  const args = useWidgetArgs();
  const [device] = useState(() => hostRole() !== "panel");
  // Its own card decides for itself; in the PC controls the card decides (`direct`). With the direct controls the right
  // is checked before the tap sends and the preview never sends (pcDirect.ts).
  const tile = useRef<HTMLButtonElement>(null);
  const own = useControlStyle("dnd", solo ? tile : unattached, pcTileNormalSize) === "direct";
  const direct = solo ? own : inCard;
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
  return <DeckTile icon={on ? BellOff : Bell} title={t("Nicht stören")} state={on ? t("Ein") : t("Aus")} solo={solo} pressed={on} tileRef={tile}
    onClick={() => {
      if (!device) { update((p) => { p.settings.dnd = !p.settings.dnd; }); return; }
      if (direct && !guard("dnd.set", "pcControl")) return;
      setAsked(!on);
      void Promise.resolve(run("dnd.set", args({ on: !on }, ["on"]))).then((done) => { if (done !== true) setAsked(null); });
    }} />;
}
/** PC controls: the chosen tiles in one card, arranged to fill it (settings icon → "Kacheln"). On a phone or tablet the
 * PC actions among them need the grant "PC-Aktionen" (R42) as in their own widget: without it they show calm and
 * unavailable and a touch says where to allow it, instead of asking first and then being refused. */
export function ControlsWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const tiles = widget.config.controlTiles ?? defaultControlTiles;
  const { tile, dialog } = usePowerTiles();
  const pcActions = usePcActionsHeld();
  // A phone or tablet card too small for the named tiles: the direct tiles (brightness dragged, power plan tapped to the
  // next one …) and "+N" for the rest (PcControlDirect.tsx, loaded only there). The panel is unchanged.
  const probe = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("controls", probe, controlsNormalSize(tiles.length)) === "direct";
  if (direct) return <div ref={probe} className="direct-tiles"><DirectControls widget={widget} onOpen={onOpen} /></div>;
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
/** The PC controls' direct tiles on a device (PcControlDirect.tsx). */
const DirectControls = lazyPart(() => import("./PcControlDirect").then((m) => m.DirectControls), { frame: () => null });
/** A ref never attached: a tile inside the PC controls leaves the decision to its card. */
const unattached = { current: null };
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
  const detail = target?.deviceName.replace(/^.*DISPLAY/i, "Display ")
    ?? (snapshot.monitors.length < 2 ? t("2. Monitor fehlt") : t("Ziel wählen"));
  const button = (
    <DeckTile className="oled-toggle" icon={OledIcon} title={active ? t("Wiederherstellen") : t("OLED-Schutz")} state={detail} pressed={active}
      solo={!compact} disabled={!active && !target}
      onClick={() => void run("oled.toggle", { id: target?.id, key: widget.config.hotkey ?? 79, exitOnInput: widget.config.exitOnInput ?? false })} />
  );
  return compact ? button : <div className="oled-content">{button}
    <small className="oled-hint">{t("Notfalltaste · Strg + Alt + Umschalt +")}{" "}{String.fromCharCode(widget.config.hotkey ?? 79)}</small>
  </div>;
}
