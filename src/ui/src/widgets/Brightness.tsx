// The PC controls' brightness tile (lane L8a of the Android app plan): the brightness of the PC's monitors (DDC/CI,
// display.brightness), on the panel and – with the right "PC-Steuerung" – on a phone or tablet. The tile shows the main
// monitor's brightness; a touch opens one slider per monitor. A monitor that does not answer DDC/CI says so instead of a
// slider that does nothing. On a device the monitors come as handles (remote/displays.ts) and the PC shows who changed it.
import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Sun, SunDim } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { Dialog } from "../dialogs";
import { t } from "../i18n";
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

/** The monitors the tile works with: the panel's own list, a device's from the host. */
function useMonitors(): DisplayEntry[] | null {
  const device = useState(() => hostRole() !== "panel")[0];
  const panel = useSnapshotOf("monitors", "dashboardDeviceName");
  const [list] = useDisplays(device);
  return device ? list?.monitors ?? null : panelDisplays(panel.monitors ?? [], panel.dashboardDeviceName);
}

/** Reads and sets the brightness of the monitors (each read is a DDC/CI request on the PC: only when shown). */
function useLevels() {
  const { run } = useDeckActions();
  const args = useWidgetArgs();
  const [levels, setLevels] = useState<Levels>({});
  const read = (id: string) => void Promise.resolve(run("display.brightness", args({ id }, ["id"]), { quiet: true })).then((value) => {
    setLevels((known) => ({ ...known, [id]: typeof value === "number" && Number.isFinite(value) ? value : null }));
  });
  const set = (id: string, value: number) => {
    const level = Math.max(0, Math.min(100, Math.round(value)));
    setLevels((known) => ({ ...known, [id]: level }));
    void Promise.resolve(run("display.brightness", args({ id, value: level }, ["id", "value"]))).then((answer) => {
      // Refused or failed (the PC is locked, the monitor went away): the level as the monitor has it.
      if (typeof answer !== "number") read(id);
    });
  };
  return { levels, read, set };
}

export function BrightnessTile() {
  const monitors = useMonitors();
  const { levels, read, set } = useLevels();
  const [open, setOpen] = useState(false);
  const main = monitors?.length ? firstDisplay(monitors) : undefined;
  const mainId = main?.id;
  const readMain = useRef(read);
  readMain.current = read;
  useEffect(() => { if (mainId) readMain.current(mainId); }, [mainId]);
  const level = mainId ? levels[mainId] : undefined;
  const state = !monitors ? "…" : !main ? t("Kein Monitor") : level === undefined ? "…" : level === null ? t("Nicht einstellbar") : `${level} %`;
  return <>
    <DeckTile icon={Sun} title={t("Helligkeit")} state={state} disabled={!main} level={typeof level === "number" ? level / 100 : undefined}
      label={t("Helligkeit {state}, für jeden Monitor einstellen", { state })} onClick={() => setOpen(true)} />
    {open && monitors && <BrightnessSheet monitors={monitors} levels={levels} read={read} set={set} onClose={() => setOpen(false)} />}
  </>;
}

/** One slider per monitor, the main one first. */
function BrightnessSheet({ monitors, levels, read, set, onClose }: { monitors: DisplayEntry[]; levels: Levels; read: (id: string) => void; set: (id: string, value: number) => void; onClose: () => void }) {
  const { toast } = useDeckActions();
  const mayControl = useMayControl();
  const hint = useControlHint();
  const first = firstDisplay(monitors);
  const ordered = first ? [first, ...monitors.filter((m) => m !== first)] : monitors;
  const ids = ordered.map((m) => m.id).join("\n");
  const readAll = useRef(read);
  readAll.current = read;
  useEffect(() => { for (const id of ids.split("\n")) if (id) readAll.current(id); }, [ids]);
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
