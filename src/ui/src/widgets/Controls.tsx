// PC controls: the large touch tile, the single switches (volume, microphone, do not disturb, OLED protection) and
// the card that combines the chosen tiles.
import { useEffect, useState, type ComponentType } from "react";
import { Bell, BellOff, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { micMuteCalls, microphones } from "../mixer";
import { TileGrid, usePowerTiles } from "../PowerWidget";
import { useDeckActions, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { OledIcon } from "../DeckIcons";
import { PowerPlanTile } from "../SystemWidgets";
import { FitLabel } from "../FitLabel";
import type { ControlTile, Widget } from "../types";
import { defaultControlTiles } from "../types";
import { t } from "../i18n";

/** Large touch tile: the single switch widgets and the PC controls use the same look. */
export function DeckTile({ icon: Icon, title, short, state, pressed, disabled = false, onClick, solo = false, label, level, className = "" }: {
  icon: ComponentType<{ size?: number; strokeWidth?: number }>; title: string; state: string; pressed?: boolean; disabled?: boolean;
  onClick: () => void; solo?: boolean; label?: string; level?: number; className?: string;
  /** Shorter wordings of the title for narrow tiles (one line each, longest first) instead of a word broken in two. */
  short?: string[];
}) {
  return (
    <button className={`deck-tile${solo ? " solo" : ""}${pressed ? " on" : ""} ${className}`} aria-pressed={pressed} aria-label={label ?? (short?.length ? `${title}, ${state}` : undefined)} disabled={disabled} onClick={onClick}>
      <span className="deck-tile-inner">
        <span className="deck-tile-icon"><Icon strokeWidth={1.8} /></span>
        <span className="deck-tile-text"><strong>{short?.length ? <FitLabel options={[title, ...short]} /> : title}</strong><small>{state}</small></span>
      </span>
      {level !== undefined && <span className="deck-tile-level" aria-hidden="true"><span style={{ width: `${Math.round(level * 100)}%` }} /></span>}
    </button>
  );
}
export function VolumeTile({ onOpen, solo = false }: { onOpen?: () => void; solo?: boolean }) {
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const state = !output ? t("Kein Gerät") : output.mute ? t("Stumm") : `${Math.round(output.volume * 100)} %`;
  return <DeckTile icon={output?.mute ? VolumeX : Volume2} title={t("Lautstärke")} state={state} solo={solo} disabled={!onOpen}
    label={t("Lautstärke {state}, Mixer öffnen", { state: state })} level={output && !output.mute ? output.volume : 0} onClick={() => onOpen?.()} />;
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
  return <DeckTile icon={muted ? MicOff : Mic} title={t("Mikro stumm")} state={mic ? (muted ? t("Ein") : t("Aus")) : t("Kein Mikrofon")} solo={solo}
    pressed={muted} disabled={!mic} onClick={() => {
      if (!mic) return;
      setOptimistic(!muted);
      void Promise.all(micMuteCalls(mics.devices, !muted).map((args) => run("audio.set", args)))
        .then((results) => { if (results.some((result) => result === undefined)) setOptimistic(null); });
    }} />;
}
export function DndTile({ solo = false }: { solo?: boolean }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const on = profile.settings.dnd;
  return <DeckTile icon={on ? BellOff : Bell} title={t("Nicht stören")} state={on ? t("Ein") : t("Aus")} solo={solo} pressed={on}
    onClick={() => update((p) => { p.settings.dnd = !p.settings.dnd; })} />;
}
/** PC controls: the chosen tiles in one card, arranged to fill it (settings icon → "Kacheln"). */
export function ControlsWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const tiles = widget.config.controlTiles ?? defaultControlTiles;
  const { tile, dialog } = usePowerTiles();
  const render = (id: ControlTile) => {
    switch (id) {
      case "volume": return <VolumeTile key={id} onOpen={onOpen} />;
      case "oled": return <OledWidget key={id} widget={widget} compact />;
      case "mic": return <MicTile key={id} />;
      case "dnd": return <DndTile key={id} />;
      case "powerplan": return <PowerPlanTile key={id} />;
      default: return tile(id);
    }
  };
  return <><TileGrid count={tiles.length}>{tiles.map(render)}</TileGrid>{dialog}</>;
}
export function OledWidget({ widget, compact = false }: { widget: Widget; compact?: boolean }) {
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
