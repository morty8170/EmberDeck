// System and hardware: the sensor card (numbers, bars or graphs from Windows and LibreHardwareMonitor).
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { Activity } from "lucide-react";
import { useProfile, useSnapshot } from "../DeckContext";
import { shownLayoutForm } from "../deviceLayouts";
import { CpuIcon, GpuIcon, RamIcon, VramIcon } from "../DeckIcons";
import { nameWidth } from "../evenRow";
import { useDemand } from "../featureHooks";
import { sensorDisplayDue } from "../sensorDisplay";
import { defaultSensorIds, graphicsTemperature, isVramLoad, mainGpuLoad, memoryInUse, processorTemperature, sameCardSensors, thresholdUnit, vramLoad } from "../hardware";
import { cellLabels, columnLabels, gpuSensorLabels, hardwareLabels } from "../hardwareNames";
import { FitLabel } from "../FitLabel";
import type { Sensor, Widget } from "../types";
import { locale, t } from "../i18n";
import { num, unitText } from "../numberFormat";
import { hostRole } from "../transport";
import { Empty } from "./Basics";
import { detailOf, deviceOf, openHardwareDetail, type DetailTarget } from "./hardware/detailTarget";
import { HardwareDetailDialog, HardwareDetailSheet } from "./hardware/hardwareDetailParts";
import { SensorsDirect } from "./readOnlyDirectParts";
import { useRecentReadings } from "./recentReadings";

/** `span`: the least part of 0-100 % the height stands for, the values in its middle – so a steady load stays a calm line
 * on a card where the graph is large, instead of its last percent filling the whole height. `least`: from zero up to the
 * highest value, but at least to this one (rates and pings, NetworkCells.tsx). An empty `label` leaves it to the eye. */
export function Sparkline({ values, span, least, label = t("Sensorverlauf") }: { values: number[]; span?: number; least?: number; label?: string }) {
  const shade = useId();
  if (values.length < 2) return <div className="sparkline-placeholder" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = least ? Math.max(least, max) : Math.max(span ?? 1, max - min);
  const from = least ? 0 : span ? Math.max(0, Math.min(100 - range, (min + max - range) / 2)) : min;
  const soft = !!(span || least);
  const points = values
    .map(
      (value, i) =>
        `${(i / (values.length - 1)) * 100},${27 - ((value - from) / range) * 24}`,
    )
    .join(" ");
  return (
    <svg
      className="sparkline"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-label={label || undefined}
      aria-hidden={!label || undefined}
    >
      {soft && <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".34" /><stop offset="1" stopColor="currentColor" stopOpacity=".05" /></linearGradient>}
      <polygon points={`0,30 ${points} 100,30`} {...(soft ? { fill: `url(#${shade})` } : { fill: "currentColor", opacity: "0.16" })} />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
const whole = (value: number) => value.toLocaleString(locale(), { maximumFractionDigits: 0 });
export const rangeText = (sensor: Sensor) => sensor.min == null || sensor.max == null ? null
  : t("Tiefstwert {min} °C, Höchstwert {max} °C", { min: whole(sensor.min), max: whole(sensor.max) });
/** The same in signs, the longer wording first: "↓ 38 · ↑ 81", "↓38 ↑81". */
export const rangeSigns = (sensor: Sensor) => sensor.min == null || sensor.max == null ? []
  : [`↓ ${whole(sensor.min)} · ↑ ${whole(sensor.max)}`, `↓${whole(sensor.min)} ↑${whole(sensor.max)}`];
/** Lowest and highest temperature since EmberDeck started or the last reset (host SensorRange). `fit`: the shorter wording
 * where the longer one has no room. */
function TemperatureRange({ sensor, className, fit }: { sensor: Sensor; className: string; fit?: boolean }) {
  const label = rangeText(sensor), signs = rangeSigns(sensor);
  if (!label) return null;
  return <span className={className} role="img" aria-label={label} title={label}>{fit ? <FitLabel options={signs} /> : signs[0]}</span>;
}
/** A line without content, for a column of the graph card that lacks a value the others have (memory has no temperature
 *  range): with the same lines in every column, names, values and graphs stand at the same height. */
const BlankLine = ({ className }: { className: string }) => <span className={className} aria-hidden="true">{"\u00a0"}</span>;
/** How long after the card shows the detail views are fetched (not part of the start; there before the first tap). */
const DETAIL_PRELOAD_MS = 2500;

export function SensorWidget({ widget }: { widget: Widget }) {
  // A tap on a row opens its detail view (widgets/hardware/): on the PC the dialog layer's, on a phone or tablet (and in
  // the device centre's preview) a sheet of this card.
  const [device] = useState(() => hostRole() !== "panel");
  const [sheet, setSheet] = useState<DetailTarget | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => (device ? HardwareDetailSheet : HardwareDetailDialog).preload(), DETAIL_PRELOAD_MS);
    return () => window.clearTimeout(timer);
  }, [device]);
  const open = (target: DetailTarget, button: HTMLButtonElement) => {
    if (!device) { openHardwareDetail(target); return; }
    opener.current = button;
    setSheet(target);
  };
  const onOpen = (event: { currentTarget: HTMLButtonElement }) => open({ section: "temps" }, event.currentTarget);
  // Numbers and bars render again only when one of their own values changed (a 2-second update usually changes a few
  // sensors, not those of every card); the graph adds a point on every update, so it follows each one.
  // Without a choice of its own the card shows bars, on a phone's layout the graph. The card's settings stay as saved.
  const profile = useProfile();
  const display = widget.config.display ?? (device && shownLayoutForm(profile) === "phone" ? "graph" : "bars");
  const graph = display === "graph";
  const showRange = widget.config.showRange === true;
  // The graphics memory as a fourth part, beside the graphics card whose load is shown.
  const showVram = widget.config.showVram === true && !widget.config.sensorIds?.length, vram = useRef<string>(undefined);
  // While the card is shown the host measures with every update (otherwise only every 15 s for the warnings).
  useDemand("sensors");
  const snapshot = useSnapshot((s) => ({ sensors: s.sensors, hardwareNames: s.hardwareNames }),
    graph ? (a, b) => a.sensors === b.sensors && a.hardwareNames === b.hardwareNames : sameCardSensors(widget.config.sensorIds, showVram));
  // The host marks shown values older than 10 s (a sensor read that hangs or fails): then they are greyed and dated.
  const staleSince = useSnapshot((s) => s.sensorsStale ? s.sensorsAt ?? 0 : null);
  // Why the sensors fail (the host's reason, e.g. "Die Sensoren antworten nicht."), shown in the card itself.
  const sensorError = useSnapshot((s) => s.sensorError);
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const last = useRef(0), chosenBy = useRef(widget.config);
  const samples = useRecentReadings<Record<string, number[]>>(`sensors ${widget.id}`, () => ({}));
  // The rows (load bars or graphs, temperatures) are the card on every device as on the PC; the phone page steps them down
  // through its fit levels (remote/fitLevel.ts). They were tiles on a device in 0.31.0, which hid them (0.31.1).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Another choice counts at once, also between two readings.
    if (chosenBy.current === widget.config && !sensorDisplayDue(Date.now() - last.current, widget.config.pollSeconds))
      return;
    chosenBy.current = widget.config;
    last.current = Date.now();
    const preferred = widget.config.sensorIds;
    const defaults = defaultSensorIds(snapshot.sensors);
    if (showVram) {
      // Once there it keeps its place, also for a reading without the graphics card.
      vram.current = vramLoad(snapshot.sensors, defaults[1])?.id ?? vram.current;
      if (vram.current) defaults.push(vram.current);
    }
    const selected = (preferred?.length ? preferred : defaults).map(
      (id) =>
        snapshot.sensors.find((s) => s.id === id) ?? {
          id,
          name: id === "unavailable/gpu/load" ? "GPU" : id,
          group: "",
          kind: "",
          unit: "",
          value: null,
        },
    );
    setSensors(selected);
    for (const sensor of selected)
      if (sensor.value !== null) {
        samples.current[sensor.id] = [
          ...(samples.current[sensor.id] ?? []),
          sensor.value,
        ].slice(-60);

      }
    samples.keep();
  }, [snapshot.sensors, widget.config, samples, showVram]);
  if (!sensors.length)
    return (
      <Empty
        icon={Activity}
        title={t("Sensoren werden erkannt …")}
        detail={t("Keine simulierten Messwerte.")}
      />
    );
  // Model name, symbol and temperature only for the main load rows; another GPU sensor is named by itself.
  const categoryOf = (sensor: Sensor) => sensor.id === "windows/cpu/load" ? "CPU" : sensor.id === "windows/ram/load" ? "RAM" : isVramLoad(sensor.id) ? "VRAM" : mainGpuLoad(sensor) ? "GPU" : null;
  const temperatureOf = (sensor: Sensor) => {
    const category = categoryOf(sensor);
    return category === "CPU" ? processorTemperature(snapshot.sensors) : category === "GPU" ? graphicsTemperature(snapshot.sensors.filter((s) => deviceOf(s) === deviceOf(sensor)), sensor.group) : undefined;
  };
  const namesOf = (sensor: Sensor) => {
    const category = categoryOf(sensor);
    return category ? columnLabels(hardwareLabels(category, sensor, snapshot, widget.config.hardwareNames ?? true), category) : [];
  };
  const noteOf = (temperature?: Sensor) => temperature && /hot.?spot/i.test(temperature.name) ? " · Hotspot" : "";
  /** What stands beside a cell's load, the longest wording first. */
  const besideOf = (sensor: Sensor): string[] => {
    const category = categoryOf(sensor), temperature = temperatureOf(sensor), memory = memoryInUse(snapshot.sensors, sensor.id);
    if (temperature?.value != null) return [...new Set([noteOf(temperature), ""].map((note) => `${whole(temperature.value!)} °C${note}`)), `${whole(temperature.value)}°`];
    if (category === "CPU") return [t("Temperatur fehlt · Details"), t("Temperatur fehlt"), "— °C"];
    if (memory) return [memory.text, memory.text.replace(" / ", "/"), `${num(memory.used, 1)} ${t("GB")}`, `${whole(memory.used)} ${t("GB")}`, ""];
    return sensor.value === null ? [t("Nicht verfügbar"), ""] : [""];
  };
  const rangeOf = (sensor: Sensor) => {
    const temperature = showRange ? temperatureOf(sensor) : undefined;
    return temperature ? rangeText(temperature) : null;
  };
  // On a phone or tablet the processor, the graphics card and the memory are three cells, side by side or one below the
  // other as the card's shape asks (remote/systemCards.css), with a graph, a bar or the number alone. Sensors chosen by
  // hand are cells there too (below), on the PC a list.
  const chosen = !!widget.config.sensorIds?.length, parts = device;
  const columns = parts || (graph && !chosen);
  const rangeLine = columns && sensors.some(rangeOf);
  const rows = (list: ReactNode[]) => parts ? <div className="part-cells">{list}</div> : list;
  // With the graphics memory the three cells of a device become four, each as large as on a card for three (systemCards.css).
  const framed = (list: ReactElement) => parts && sensors.length > 3 ? <div className="parts-four"><div className="parts-frame">{list}</div></div> : list;
  // How wide the cells' longest names and readings are (in em): their letters grow only as far as those fit.
  const widest = (texts: (string | undefined)[]) => Math.max(1, ...texts.map((text) => nameWidth(text ?? "", 1)));
  const failure = sensorError && `${t(sensorError)} · ${t("Details")}`;
  const source = staleSince === null ? t("Live · Windows / LibreHardwareMonitor")
    : staleSince ? t("Veraltet · Stand {time}", { time: new Date(staleSince).toLocaleTimeString(locale()) }) : t("Veraltet");
  const details = device && sheet && <HardwareDetailSheet target={sheet} returnFocus={opener} onClose={() => setSheet(null)} />;
  if (device && chosen) return <>
    <SensorsDirect sensors={sensors} snapshot={snapshot} config={widget.config} display={display} history={samples.current} onOpen={open} stale={staleSince !== null} failed={!!failure}
      note={failure ? [failure, t(sensorError!), t("Sensorfehler"), ""] : staleSince !== null ? [source, t("Veraltet"), ""] : null} />
    {details}
  </>;
  const room = parts ? { "--name": widest(sensors.map((sensor) => namesOf(sensor).slice(0, -1)[0])),
    "--beside": widest(sensors.flatMap((sensor) => { const total = memoryInUse(snapshot.sensors, sensor.id)?.total; return [besideOf(sensor)[0], total ? `${num(total, 1)} / ${Math.round(total)} ${t("GB")}` : ""]; })),
    "--notice": widest([failure || source]) } as CSSProperties : undefined;
  return framed(
    <div
      ref={root}
      className={`sensor-list ${graph ? "graphs" : ""} ${parts ? `sensor-parts ${display}` : !chosen ? "default-sensors" : ""} ${staleSince !== null ? "stale" : ""}`}
      style={room}
    >
      {/* The sensors' failure first (it replaces "Live"), so a long list that scrolls does not hide it. */}
      {failure && <button className="sensor-issue sensor-error" title={failure} aria-label={failure} aria-haspopup="dialog" onClick={onOpen}>
        {parts ? <FitLabel options={[failure, t(sensorError!), t("Sensorfehler")]} /> : failure}</button>}
      {rows(sensors.map((sensor) => {
        const category = categoryOf(sensor);
        const gpuSensor = !category && sensor.id.startsWith("/gpu-");
        const Icon = category === "CPU" ? CpuIcon : category === "RAM" ? RamIcon : category === "GPU" ? GpuIcon : category === "VRAM" ? VramIcon : Activity;
        const temperature = temperatureOf(sensor);
        const target = detailOf(sensor);
        const names = namesOf(sensor);
        const temperatureText = temperature?.value != null ? `${whole(temperature.value)} °C` : null;
        const temperatureNote = noteOf(temperature);
        const memory = memoryInUse(snapshot.sensors, sensor.id);
        // The button over the row says what the row shows: the part with its model, and the temperature or memory beside
        // the load. Flat rows leave those two out for the eye (display: none), the name keeps them.
        const rowName = [...new Set([category, names[0]])].filter(Boolean).join(", ") || (gpuSensor ? `${gpuSensorLabels(sensor)[0]}, ${sensor.group}` : t(sensor.name));
        const details = [parts && sensor.value === null && t("Nicht verfügbar"), temperatureText && temperatureText + temperatureNote, rangeOf(sensor), memory?.text].filter(Boolean);
        const openName = t("Details zu {name}", { name: rowName }) + (details.length ? `: ${details.join(", ")}` : "");
        const opens = target && <button type="button" className="sensor-open" aria-haspopup="dialog" data-detail={target.section}
          aria-label={openName} onClick={(event) => open(target, event.currentTarget)} />;
        const value = <strong
              className={
                sensor.value === null ? "unavailable" :
                sensor.value !== null &&
                widget.config.warning !== undefined &&
                thresholdUnit(sensor.unit) &&
                sensor.value >= widget.config.warning
                  ? "warning"
                  : ""
              }
            >
              {sensor.value === null
                ? "—"
                : sensor.value.toLocaleString(locale(), {
                    maximumFractionDigits: sensor.unit === "%" ? 0 : 1,
                  })}
              {!(parts && sensor.value === null) && <small data-sign={(sensor.value !== null && sensor.unit === "%") || undefined}>
                {sensor.value === null ? t("Nicht verfügbar") : unitText(sensor.unit)}
              </small>}
            </strong>;
        const heat = temperatureText && <span className="sensor-detail">{temperatureText}{temperatureNote && <span className="detail-note">{temperatureNote}</span>}</span>;
        const use = memory && <span className="sensor-detail ram" title={memory.text}>{num(memory.used, 1)}<span className="ram-total"> / {Math.round(memory.total)}</span> {t("GB")}</span>;
        const missingHeat = category === "CPU" && temperature?.value == null;
        const blankDetail = columns && category !== "CPU" && sensor.value !== null && !temperatureText && !memory && <BlankLine className="sensor-detail" />;
        const range = <>
          {showRange && temperature && <TemperatureRange sensor={temperature} className="sensor-detail sensor-range" />}
          {rangeLine && !rangeOf(sensor) && <BlankLine className="sensor-detail sensor-range" />}
        </>;
        const picture = graph ? (
            <Sparkline values={samples.current[sensor.id] ?? []} span={parts && sensor.unit === "%" ? 20 : undefined} />
          ) : display !== "numbers" && sensor.unit === "%" ? (
            <div className="meter">
              <span
                style={{
                  width: `${Math.max(0, Math.min(100, sensor.value ?? 0))}%`,
                }}
              />
            </div>
          ) : null;
        if (parts) {
          const beside = besideOf(sensor);
          return (
          <div className={target ? "sensor-row opens" : "sensor-row"} key={sensor.id} data-part={category ?? undefined}>
            {opens}
            {/* Which part it is always shows, its model as far as it fits. */}
            <div className="part-head">
              <span className="sensor-type" aria-hidden="true"><Icon size={20} />{category}</span>
              <FitLabel options={cellLabels(names)} title={`${category} · ${t(sensor.group)} · ${t(sensor.name)}`} />
            </div>
            {value}
            {missingHeat ? <button className="sensor-issue" title={t("Temperatur fehlt · Details")} aria-haspopup="dialog" onClick={onOpen}>
              <FitLabel options={beside} /></button>
              : <FitLabel className="sensor-detail" options={beside} title={beside[0]} />}
            {rangeOf(sensor) ? <>
              <TemperatureRange sensor={temperature!} className="sensor-detail sensor-range" fit />
              {/* Where both share a line they are one text: the temperature is whole before the range has any room. */}
              <span className="sensor-detail sensor-both" aria-hidden="true"><FitLabel options={[...beside.slice(0, -1).flatMap((heat) => rangeSigns(temperature!).map((signs) => `${heat}\u2003${signs}`)), ...beside.slice(-2)]} /></span>
            </> : rangeLine && <BlankLine className="sensor-detail sensor-range" />}
            {sensor.value !== null && picture}
          </div>
          );
        }
        return (
        <div className={target ? "sensor-row opens" : "sensor-row"} key={sensor.id} data-part={category ?? undefined}>
          {opens}
          {category && <Icon className="sensor-symbol" size={36} strokeWidth={1.5} aria-hidden="true" />}
          {category && names.length > 1 && <span className="sensor-type" aria-hidden="true"><Icon size={20} />{category}</span>}
          <div className="sensor-caption">
            {category
              ? <FitLabel options={names} title={`${category} · ${t(sensor.group)} · ${t(sensor.name)}`} />
              : gpuSensor ? <FitLabel options={gpuSensorLabels(sensor)} title={`${sensor.group} · ${t(sensor.name)}`} />
              : <span title={`${t(sensor.group)} · ${t(sensor.name)}`}>{t(sensor.name)}</span>}
            {value}
            {showRange && !category && sensor.unit === "°C" && <TemperatureRange sensor={sensor} className="sensor-range" />}
          </div>
          {missingHeat && <button className={columns ? "sensor-issue sensor-detail" : "sensor-issue"} title={t("Temperatur fehlt · Details")} aria-haspopup="dialog" onClick={onOpen}><span>{t("Temperatur fehlt · Details")}</span></button>}
          {heat}{use}{blankDetail}
          {range}
          {picture}
        </div>
      ); }))}
      {!sensorError && (!parts || staleSince !== null) && <small className="sensor-source">
        {parts ? <FitLabel options={[source, t("Veraltet")]} title={source} /> : source}</small>}
      {details}
    </div>
  );
}
