// Finer control of one Home Assistant device in a sheet: brightness and colour temperature, fan speed, cover position,
// thermostat temperature and mode, player volume and transport. Opens with a long press on a switch tile (a tap there
// still switches) or with a tap on covers, thermostats and players. Every value goes to the host as "ha.call", which
// checks it against the device again; sliders send "newest wins".
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, House, Minus, Pause, Plus, Power, SkipBack, SkipForward, Square, Volume2 } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { Dialog } from "./dialogs";
import { throttleLatest } from "./latestWins";
import { fineControls, stepTemperature, type HaControl } from "./haControls";
import type { HaFineAction } from "./commands";
import { evenRow } from "./evenRow";
import { locale, t } from "./i18n";
import { withUnit } from "./numberFormat";
import { LateFader } from "./widgets/fader/lateFader";

/** Long press (550 ms) without blocking the normal tap; the tap after a long press is swallowed. */
export function useHold(onHold: () => void) {
  const timer = useRef(0);
  const fired = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);
  return {
    fired,
    handlers: {
      onPointerDown: () => { fired.current = false; cancel(); timer.current = window.setTimeout(() => { fired.current = true; navigator.vibrate?.(15); onHold(); }, 550); },
      onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
  };
}

/** `refused` counts the values the gate turned down: each one brings the real value back once the finger is off (a
 * keyboard step has no pointer up that would do it). */
function Slider({ label, value, min, max, step = 1, unit, refused = 0, onChange }: { label: string; value: number | null | undefined; min: number; max: number; step?: number; unit: string; refused?: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(value ?? null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { if (!dragging) setDraft(value ?? null); }, [value, dragging, refused]);
  const shown = draft ?? min;
  const text = draft === null ? t("unbekannt") : withUnit(shown.toLocaleString(locale()), unit);
  return <label className="ha-fine-row">
    <span className="ha-fine-label">{label}<small>{text}</small></span>
    <input className="touch-slider" type="range" min={min} max={max} step={step} value={shown} aria-label={label} aria-valuetext={text}
      style={{ "--slider-fill": `${Math.round(((shown - min) / (max - min)) * 100)}%` } as CSSProperties}
      onPointerDown={() => setDragging(true)} onPointerUp={() => setDragging(false)} onPointerCancel={() => setDragging(false)} onBlur={() => setDragging(false)}
      onChange={(e) => { const next = Number(e.target.value); setDraft(next); onChange(next); }} />
  </label>;
}

const hvacLabel = (mode: string) => ({ off: t("Aus"), heat: t("Heizen"), cool: t("Kühlen"), heat_cool: t("Heizen und Kühlen"), auto: t("Automatisch"), dry: t("Entfeuchten"), fan_only: t("Nur Lüfter") } as Record<string, string>)[mode] ?? mode;

export function HaFineControlSheet({ control, onClose }: { control: HaControl; onClose: () => void }) {
  return <Dialog icon={<House size={24} />} title={control.name} subtitle={t("Feinsteuerung · Home Assistant")} onClose={onClose}>
    <HaFineBody control={control} />
  </Dialog>;
}

/** Asked before every command of the finer controls; false: nothing is sent (the gate says why, e.g. the way to a right). */
export type HaFineGate = (method: "ha.call" | "ha.toggle") => boolean;

/** The finer controls themselves: in the panel's Dialog above, and in the device's details sheet (widgets/HomeDirect.tsx,
 * a long press on a tile with the direct controls), whose sliders go sideways like these. `gate`: the device's check of
 * its rights and the preview's "never sends" (none on the panel: every command goes out as before). */
export function HaFineBody({ control, gate }: { control: HaControl; gate?: HaFineGate }) {
  const { run } = useDeckActions();
  const fine = fineControls(control);
  // Read at send time: the throttled senders below outlive the render that made them.
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const allowed = (method: "ha.call" | "ha.toggle") => !gateRef.current || gateRef.current(method);
  // A refused value never reached Home Assistant: the sliders show the real value again (Slider `refused`).
  const [refused, setRefused] = useState(0);
  const call = (action: HaFineAction, value?: number | string) => {
    if (allowed("ha.call")) return run("ha.call", { entity: control.id, action, value });
    setRefused((n) => n + 1);
    return undefined;
  };
  // One "newest wins" sender per slider kind; dropped when the sheet closes.
  const senders = useMemo(() => ({
    brightness: throttleLatest((v: number) => void call("brightness", v), 300),
    colorTemp: throttleLatest((v: number) => void call("colorTemp", v), 300),
    percentage: throttleLatest((v: number) => void call("percentage", v), 300),
    position: throttleLatest((v: number) => void call("position", v), 300),
    volume: throttleLatest((v: number) => void call("volume", v), 300),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [control.id, run]);
  useEffect(() => () => Object.values(senders).forEach((s) => s.cancel()), [senders]);
  const [target, setTarget] = useState(fine?.temperature?.value ?? null);
  useEffect(() => { setTarget(fine?.temperature?.value ?? null); }, [fine?.temperature?.value, refused]);
  /** The volume as it was set, until Home Assistant reports one: a player may take its time. */
  const [loud, setLoud] = useState<number | null>(null);
  useEffect(() => { setLoud(null); }, [fine?.media?.volume, refused]);
  const unavailable = control.state === "unavailable" || control.state === "unknown";
  return <div className="ha-fine">
      {unavailable && <p className="muted">{t("Das Gerät ist gerade nicht erreichbar.")}</p>}
      {!unavailable && !fine && <p className="muted">{t("Home Assistant meldet für dieses Gerät keine weiteren Einstellungen.")}</p>}
      {!unavailable && fine && <>
        {(control.domain === "light" || control.domain === "fan") && <button className="secondary-button" aria-pressed={control.state === "on"}
          onClick={() => { if (allowed("ha.toggle")) void run("ha.toggle", { entity: control.id }); }}><Power size={18} />{control.state === "on" ? t("Ausschalten") : t("Einschalten")}</button>}
        {fine.brightness !== undefined && <Slider label={t("Helligkeit")} value={fine.brightness} min={1} max={100} unit="%" refused={refused} onChange={senders.brightness} />}
        {fine.colorTemp && <Slider label={t("Farbtemperatur")} value={fine.colorTemp.value} min={fine.colorTemp.min} max={fine.colorTemp.max} step={50} unit="K" refused={refused} onChange={senders.colorTemp} />}
        {fine.percentage !== undefined && <Slider label={t("Stufe")} value={fine.percentage} min={0} max={100} unit="%" refused={refused} onChange={senders.percentage} />}
        {fine.cover && <>
          <div className="button-row">
            {fine.cover.open && <button className="secondary-button" onClick={() => void call("open")}><ArrowUp size={18} />{t("Öffnen")}</button>}
            {fine.cover.stop && <button className="secondary-button" onClick={() => void call("stop")}><Square size={18} />{t("Anhalten")}</button>}
            {fine.cover.close && <button className="secondary-button" onClick={() => void call("close")}><ArrowDown size={18} />{t("Schließen")}</button>}
          </div>
          {fine.cover.position !== undefined && <Slider label={t("Position (offen)")} value={fine.cover.position} min={0} max={100} unit="%" refused={refused} onChange={senders.position} />}
        </>}
        {fine.temperature && <div className="ha-fine-row">
          <span className="ha-fine-label">{t("Zieltemperatur")}<small>{control.attributes?.current_temperature !== undefined ? t("Jetzt {value} °C", { value: control.attributes.current_temperature.toLocaleString(locale()) }) : ""}</small></span>
          <div className="ha-fine-stepper">
            <button className="icon-button" aria-label={t("Kälter")} disabled={target !== null && target <= fine.temperature.min}
              onClick={() => { const next = stepTemperature({ ...fine.temperature!, value: target }, -1); setTarget(next); void call("temperature", next); }}><Minus size={20} /></button>
            <strong aria-live="polite">{target === null ? "–" : `${target.toLocaleString(locale())} °C`}</strong>
            <button className="icon-button" aria-label={t("Wärmer")} disabled={target !== null && target >= fine.temperature.max}
              onClick={() => { const next = stepTemperature({ ...fine.temperature!, value: target }, 1); setTarget(next); void call("temperature", next); }}><Plus size={20} /></button>
          </div>
        </div>}
        {fine.hvacModes && <div className="choice-chips even-row" role="radiogroup" aria-label={t("Modus")} style={evenRow(fine.hvacModes.map(hvacLabel))}>
          {fine.hvacModes.map((mode) => <button key={mode} role="radio" aria-checked={control.state === mode} className={control.state === mode ? "active" : ""}
            onClick={() => void call("hvacMode", mode)}>{hvacLabel(mode)}</button>)}
        </div>}
        {fine.media && <>
          <div className="button-row">
            {fine.media.previous && <button className="icon-button" aria-label={t("Zurück")} onClick={() => void call("previous")}><SkipBack size={20} /></button>}
            {fine.media.playPause && <button className="secondary-button" onClick={() => void call("playPause")}><Pause size={18} />{t("Wiedergabe/Pause")}</button>}
            {fine.media.next && <button className="icon-button" aria-label={t("Weiter")} onClick={() => void call("next")}><SkipForward size={20} /></button>}
          </div>
          {fine.media.volume !== undefined && <div className="ha-fine-volume"><LateFader axis="x" name={t("Lautstärke")} label={t("Lautstärke")} target={control.id} value={loud ?? fine.media.volume ?? 0} detail={fine.media.volume === null && t("unbekannt")} sign={<Volume2 />} refusal={null} onVolume={(v) => { setLoud(v); senders.volume(v); }} /></div>}
        </>}
      </>}
  </div>;
}
