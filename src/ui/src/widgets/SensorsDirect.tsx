// Sensors chosen by hand on the hardware card of a phone or tablet: every one of them a cell with its value and a graph, a
// bar or the number alone, as the card is set. The cells fill the card at every size like those of drives and batteries
// (direct/LevelCells.tsx); a tap opens the sensor's detail view (hardware/). On the PC they stay a list (Sensors.tsx), which
// also loads this file the first time a device shows such a card (readOnlyDirectParts.ts).
import { Activity, Fan, HardDrive, Wifi } from "lucide-react";
import { CpuIcon, GpuIcon, RamIcon, VramIcon } from "../DeckIcons";
import { thresholdUnit } from "../hardware";
import { cleanName, hardwareLabels, sensorKind } from "../hardwareNames";
import { t } from "../i18n";
import { withUnit } from "../numberFormat";
import type { Sensor, Snapshot, Widget } from "../types";
import { cellNames, partOf, reading } from "./chosenSensors";
import { LevelCells, type LevelItem } from "./direct/LevelCells";
import { detailOf, type DetailTarget } from "./hardware/detailTarget";
import { BigGraph, Big, Facts } from "./ReadOnlyDirect";
import { rangeSigns, rangeText, Sparkline } from "./Sensors";

const icons: Record<string, LevelItem["icon"]> = { CPU: CpuIcon, GPU: GpuIcon, RAM: RamIcon, VRAM: VramIcon, SSD: HardDrive, HDD: HardDrive };

/** `history`: the last readings by the sensors' ids. `note`: why values are missing or old, its wordings from long to short;
 * with `failed` a tap on it opens the sensors' status. */
export function SensorsDirect({ sensors, snapshot, config, display, history, note, failed, stale, onOpen }: {
  sensors: readonly Sensor[]; snapshot: Pick<Snapshot, "sensors" | "hardwareNames">; config: Widget["config"]; display: "graph" | "bars" | "numbers";
  history: Readonly<Record<string, number[]>>; note: readonly string[] | null; failed: boolean; stale: boolean; onOpen: (target: DetailTarget, button: HTMLButtonElement) => void;
}) {
  const names = cellNames(sensors);
  const items = sensors.map((sensor, i): LevelItem => {
    const { id, unit } = sensor, { value, ...rest } = reading(sensor), { letter, name } = names[i], part = partOf(sensor), kind = sensorKind(sensor);
    const missing = sensor.value === null, hot = !missing && config.warning !== undefined && thresholdUnit(unit) && sensor.value! >= config.warning;
    // The model, long and short: of the processor, graphics card or memory, or the drive's own.
    const models = config.hardwareNames === false ? [] : part === "CPU" || part === "GPU" || part === "RAM" ? hardwareLabels(part, sensor, snapshot, true).slice(0, -1)
      : id.startsWith("/") ? [cleanName(sensor.group)] : [];
    const full = sensor.name === id ? letter : t(sensor.name).replace("\\", ""), title = kind ? `${full} · ${kind}` : full;
    const readings = history[id] ?? [], range = config.showRange === true && unit === "°C" ? sensor : null, target = detailOf(sensor);
    const said = (one: number) => { const { value, unit: per } = reading({ value: one, unit }); return withUnit(value, per); };
    return {
      id, letter, name, value, ...rest, title, icon: id === "windows/network/rate" ? Wifi : id.startsWith("drive/") ? HardDrive : sensor.kind === "Fan" ? Fan : icons[part] ?? Activity,
      called: [...[letter, name].filter((word) => word && !` ${full} `.includes(` ${word} `)), full].join(" "),
      spoken: missing ? t("Nicht verfügbar") : [said(sensor.value!), range && rangeText(range), hot && t("Warnung"), stale && t("Veraltet")].filter(Boolean).join(", "),
      level: unit === "%" ? sensor.value : missing ? null : undefined,
      // A steady load stays a calm line; what has no scale is drawn from zero, its highest reading near the top.
      graph: readings.length > 0 && <Sparkline values={readings} label="" {...(thresholdUnit(unit) ? { span: 20 } : { least: Math.max(...readings) * 1.25 })} />,
      tone: missing || stale ? "old" : hot ? "hot" : undefined,
      ...(missing ? { mark: "none", state: t("Nicht verfügbar") } : {}),
      facts: [range && rangeSigns(range)[0], kind, models.at(-1)].filter(Boolean) as string[],
      detail: <>
        <Big value={missing ? t("Nicht verfügbar") : said(sensor.value!)} />
        {readings.length > 0 && <BigGraph values={readings} format={said} range={unit === "%" ? [0, 100] : undefined} />}
        <Facts rows={[[t("Gerät"), models[0]], [t("Tiefstwert"), sensor.min != null && said(sensor.min)], [t("Höchstwert"), sensor.max != null && said(sensor.max)]]} />
      </>,
      onOpen: target ? (button) => onOpen(target, button) : undefined,
    };
  });
  return <LevelCells large title={t("Hardware")} icon={<Activity size={20} />} items={items} note={note} onNote={failed ? (button) => onOpen({ section: "temps" }, button) : undefined}
    // Bars are for shares, as on the PC: without one among the sensors their values stand alone.
    picture={display === "graph" ? "graph" : display === "bars" && sensors.some(({ unit }) => unit === "%") ? "bar" : "none"} />;
}
