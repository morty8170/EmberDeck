// The PC controls' brightness tile (lane L8a of the Android app plan): the brightness of the PC's monitors (DDC/CI,
// display.brightness), on the panel and – with the right "PC-Steuerung" – on a phone or tablet. The tile shows the main
// monitor's brightness; a touch opens one slider per monitor. A monitor that does not answer DDC/CI says so instead of a
// slider that does nothing. On a device the monitors come as handles (remote/displays.ts).
import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Sun, SunDim } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { Dialog } from "../dialogs";
import { t } from "../i18n";
import { percent } from "../numberFormat";
import { startPolling } from "../polling";
import { firstDisplay, panelDisplays, useDisplays, type DisplayEntry } from "../remote/displays";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { hostRole } from "../transport";
import { useWidgetArgs } from "../widgetContext";
import { DeckTile } from "./Controls";
import { VolumeSlider } from "./VolumeSlider";
import "./pcControl.css";

/** Brightness per monitor id: a number (0–100), null when the monitor does not say, missing while not read. */
type Levels = Record<string, number | null>;
const STEP = 10;

/** The monitors the tile works with: the panel's own list, a device's from the host (read while `active`). */
function useMonitors(active = true): DisplayEntry[] | null {
  const device = useState(() => hostRole() !== "panel")[0];
  const panel = useSnapshotOf("monitors", "dashboardDeviceName");
  const [list] = useDisplays(device && active);
  return device ? list?.monitors ?? null : panelDisplays(panel.monitors ?? [], panel.dashboardDeviceName);
}

/** How often a shown tile or sheet reads the brightness again (a change on the PC or by the monitor's own buttons shows
 * up), the cadence of the monitor list (remote/displays.ts). */
const READ_MS = 5000;
/** A read this soon after a change would show the old level for a moment (DDC/CI monitors take a while). */
const SETTLE_MS = 2500;

/** Reads and sets the brightness of the monitors (each read is a DDC/CI request on the PC: only when shown). */
function useLevels() {
  const { run } = useDeckActions();
  const args = useWidgetArgs();
  const [levels, setLevels] = useState<Levels>({});
  const changedAt = useRef(new Map<string, number>());
  const read = (id: string) => {
    if (Date.now() - (changedAt.current.get(id) ?? 0) < SETTLE_MS) return;
    void Promise.resolve(run("display.brightness", args({ id }, ["id"]), { quiet: true })).then((value) => {
      setLevels((known) => ({ ...known, [id]: typeof value === "number" && Number.isFinite(value) ? value : null }));
    });
  };
  const set = (id: string, value: number) => {
    const level = Math.max(0, Math.min(100, Math.round(value)));
    changedAt.current.set(id, Date.now());
    setLevels((known) => ({ ...known, [id]: level }));
    void Promise.resolve(run("display.brightness", args({ id, value: level }, ["id", "value"]))).then((answer) => {
      // Refused or failed (the PC is locked, the monitor went away): the level as the monitor has it.
      if (typeof answer !== "number") { changedAt.current.delete(id); read(id); }
    });
  };
  return { levels, read, set };
}

/** The tile's monitors and levels: the main monitor's level is read while the tile shows and its sheet (`open`) is closed
 * (the sheet reads every monitor). Also the direct tile's (PcControlDirect.tsx); `resting`: it lies under a sheet that
 * shows it again, so it reads nothing (that one reads). */
export function useBrightnessTile(open: boolean, resting = false) {
  const monitors = useMonitors(!resting);
  const { levels, read, set } = useLevels();
  const main = monitors?.length ? firstDisplay(monitors) : undefined;
  const mainId = main?.id;
  const readMain = useRef(read);
  readMain.current = read;
  useEffect(() => (mainId && !open && !resting ? startPolling(() => readMain.current(mainId), READ_MS) : undefined), [mainId, open, resting]);
  const level = mainId ? levels[mainId] : undefined;
  const state = !monitors ? "…" : !main ? t("Kein Monitor") : level === undefined ? "…" : level === null ? t("Nicht einstellbar") : percent(level);
  const shortState = monitors && !main ? [t("Fehlt")] : level === null ? [t("Fest")] : undefined;
  return { monitors, levels, read, set, main, level, state, shortState };
}

export function BrightnessTile() {
  const [open, setOpen] = useState(false);
  const { monitors, levels, read, set, main, level, state, shortState } = useBrightnessTile(open);
  return <>
    <DeckTile icon={Sun} title={t("Helligkeit")} state={state} shortState={shortState} disabled={!main} level={typeof level === "number" ? level / 100 : undefined}
      label={t("Helligkeit {state}, für jeden Monitor einstellen", { state })} onClick={() => setOpen(true)} />
    {open && monitors && <BrightnessSheet monitors={monitors} levels={levels} read={read} set={set} onClose={() => setOpen(false)} />}
  </>;
}

/** One slider per monitor, the main one first. */
export function BrightnessSheet({ monitors, levels, read, set, onClose }: { monitors: DisplayEntry[]; levels: Levels; read: (id: string) => void; set: (id: string, value: number) => void; onClose: () => void }) {
  const { toast } = useDeckActions();
  const mayControl = useMayControl();
  const hint = useControlHint();
  const first = firstDisplay(monitors);
  const ordered = first ? [first, ...monitors.filter((m) => m !== first)] : monitors;
  const ids = ordered.map((m) => m.id).join("\n");
  const readAll = useRef(read);
  readAll.current = read;
  useEffect(() => startPolling(() => { for (const id of ids.split("\n")) if (id) readAll.current(id); }, READ_MS), [ids]);
  return <Dialog title={t("Helligkeit")} icon={<Sun size={22} />} onClose={onClose}>
    <div className="brightness-list">
      {ordered.map((monitor) => {
        const level = levels[monitor.id];
        const name = [monitor.label, monitor.primary ? t("Hauptmonitor") : null, monitor.panel ? t("EmberDeck") : null].filter(Boolean).join(" · ");
        const refuse = () => toast(hint);
        // Not read yet ("…") or a monitor that does not answer DDC/CI: no slider that would only pretend.
        if (typeof level !== "number") return <div key={monitor.id} className="brightness-row" role="group" aria-label={name}>
          <span className="brightness-name"><SunDim size={18} aria-hidden="true" /><strong>{name}</strong>
            <small>{level === undefined ? "…" : t("Nicht einstellbar")}</small></span>
          {level === null && <small className="brightness-note">{t("Dieser Monitor lässt die Helligkeit nicht per DDC/CI einstellen.")}</small>}
        </div>;
        const step = (by: number) => (mayControl ? set(monitor.id, level + by) : refuse());
        return <div key={monitor.id} className="brightness-row" role="group" aria-label={name}>
          <span className="brightness-name"><SunDim size={18} aria-hidden="true" /><strong>{name}</strong></span>
          <div className="volume-tile-controls">
            <button className="icon-button volume-step" aria-label={t("{label} verringern", { label: name })} aria-disabled={!mayControl || undefined}
              disabled={mayControl && level <= 0} onClick={() => step(-STEP)}><Minus size={20} /></button>
            <VolumeSlider label={t("Helligkeit von {name}", { name })} value={level / 100} readOnly={!mayControl} onRefused={refuse}
              onCommit={(next) => set(monitor.id, next * 100)} showValue />
            <button className="icon-button volume-step" aria-label={t("{label} erhöhen", { label: name })} aria-disabled={!mayControl || undefined}
              disabled={mayControl && level >= 100} onClick={() => step(STEP)}><Plus size={20} /></button>
          </div>
        </div>;
      })}
    </div>
  </Dialog>;
}
