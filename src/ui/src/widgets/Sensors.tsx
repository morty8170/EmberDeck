// System and hardware: the sensor card (numbers, bars or graphs from Windows and LibreHardwareMonitor).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Activity, Info } from "lucide-react";
import { useProfile, useSnapshot } from "../DeckContext";
import { shownLayoutForm } from "../deviceLayouts";
import { CpuIcon, GpuIcon, RamIcon } from "../DeckIcons";
import { nameWidth } from "../evenRow";
import { useDemand } from "../featureHooks";
import { sensorDisplayDue } from "../sensorDisplay";
import { cardMemory, defaultSensorIds, graphicsTemperature, mainGpuLoad, memoryInUse, processorTemperature, sameCardSensors, thresholdUnit, zeros, type CardMemory } from "../hardware";
import { cellLabels, columnLabels, gpuSensorLabels, hardwareLabels } from "../hardwareNames";
import { FitLabel } from "../FitLabel";
import { emWidth } from "../textWidth";
import type { Sensor, Widget } from "../types";
import { locale, t } from "../i18n";
import { num, unitText } from "../numberFormat";
import { hostRole } from "../transport";
import { Empty } from "./Basics";
import { detailOf, deviceOf, openHardwareDetail, type DetailTarget } from "./hardware/detailTarget";
import { HardwareDetailDialog, HardwareDetailSheet } from "./hardware/hardwareDetailParts";
import { SensorsDirect } from "./readOnlyDirectParts";
import { useRecentReadings } from "./recentReadings";
import { timeWithSeconds } from "../calendarTime";
import { Nothing } from "./Nothing";

/** `span`: the least part of 0-100 % the height stands for, the values in its middle – so a steady load stays a calm line
 * on a card where the graph is large, instead of its last percent filling the whole height. `least`: from zero up to the
 * highest value, but at least to this one (rates and pings, NetworkCells.tsx). An empty `label` leaves it to the eye. */
export function Sparkline({ values, span, least, label = t("Sensorverlauf") }: { values: number[]; span?: number; least?: number; label?: string }) {
  if (values.length < 2) return <div className="sparkline-placeholder" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = least ? Math.max(least, max) : Math.max(span ?? 1, max - min);
  const from = least ? 0 : span ? Math.max(0, Math.min(100 - range, (min + max - range) / 2)) : min;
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
      <polygon points={`0,30 ${points} 100,30`} fill="currentColor" opacity=".14" />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
/** Between two things one line says. */
const SEP = " · ";
export const rangeText = (sensor: Sensor) => sensor.min == null || sensor.max == null ? null
  : t("Tiefstwert {min} °C, Höchstwert {max} °C", { min: num(sensor.min), max: num(sensor.max) });
/** The same in signs, the longer wording first: "↓ 38 · ↑ 81", "↓38 ↑81". */
export const rangeSigns = (sensor?: Sensor) => sensor?.min == null || sensor.max == null ? []
  : [`↓ ${num(sensor.min)} · ↑ ${num(sensor.max)}`, `↓${num(sensor.min)} ↑${num(sensor.max)}`];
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
  // While the card is shown the host measures with every update (otherwise only every 15 s for the warnings).
  useDemand("sensors");
  const snapshot = useSnapshot((s) => ({ sensors: s.sensors, hardwareNames: s.hardwareNames }),
    graph ? (a, b) => a.sensors === b.sensors && a.hardwareNames === b.hardwareNames : sameCardSensors(widget.config.sensorIds));
  // The host marks shown values older than 10 s (a sensor read that hangs or fails): then they are greyed and dated.
  const staleSince = useSnapshot((s) => s.sensorsStale ? s.sensorsAt ?? 0 : null);
  // Why the sensors fail (the host's reason, e.g. "Die Sensoren antworten nicht."), shown in the card itself.
  const sensorError = useSnapshot((s) => s.sensorError);
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const last = useRef(0), shownFor = useRef<string>(undefined);
  const samples = useRecentReadings<Record<string, number[]>>(`sensors ${widget.id}`, () => ({}));
  // The rows (load bars or graphs, temperatures) are the card on every device as on the PC; the phone page steps them down
  // through its fit levels (remote/fitLevel.ts). They were tiles on a device in 0.31.0, which hid them (0.31.1).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Another choice counts at once, also between two readings; the graph gets a point only with a reading.
    const due = sensorDisplayDue(Date.now() - last.current, widget.config.pollSeconds), choice = String(widget.config.sensorIds);
    if (shownFor.current === choice && !due) return;
    shownFor.current = choice;
    if (due) last.current = Date.now();
    const preferred = widget.config.sensorIds;
    const defaults = defaultSensorIds(snapshot.sensors);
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
      if (sensor.value !== null && (due || !samples.current[sensor.id])) {
        samples.current[sensor.id] = [
          ...(samples.current[sensor.id] ?? []),
          sensor.value,
        ].slice(-60);

      }
    samples.keep();
  }, [snapshot.sensors, widget.config, samples]);
  // The graphics card's part also says how full its memory is, where that has room beside what the part shows anyway or in a place
  // of its own. An unseen line for each of the two is as wide as that room and holds one of the wordings, or none.
  const chosen = !!widget.config.sensorIds?.length, gpu = chosen ? undefined : sensors.find(mainGpuLoad);
  const lastMemory = useRef<CardMemory>(undefined), vram = gpu && cardMemory(snapshot.sensors, gpu.id, lastMemory.current);
  useEffect(() => { if (vram) lastMemory.current = vram; });
  const [beside, setBeside] = useState(2), [apart, setApart] = useState(2), em = useMemo(() => emWidth(600, 16), []);
  if (!sensors.length)
    return (
      <Empty
        icon={Activity}
        title={t("Sensoren werden erkannt …")}
        detail={t("Keine simulierten Messwerte.")}
      />
    );
  // Model name, symbol and temperature only for the main load rows; another GPU sensor is named by itself.
  const categoryOf = (sensor: Sensor) => sensor.id === "windows/cpu/load" ? "CPU" : sensor.id === "windows/ram/load" ? "RAM" : mainGpuLoad(sensor) ? "GPU" : null;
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
    if (temperature?.value != null) return [...new Set([noteOf(temperature), ""].map((note) => `${num(temperature.value!)} °C${note}`)), `${num(temperature.value)}°`];
    if (category === "CPU") return [t("Temperatur fehlt · Details"), t("Temperatur fehlt"), "— °C"];
    if (memory) return [memory.text, memory.text.replace(" / ", "/"), `${num(memory.used, 1)} GB`, `${num(memory.used)} GB`, ""];
    return sensor.value === null ? [t("Nicht verfügbar"), ""] : [""];
  };
  const rangeOf = (sensor: Sensor) => {
    const temperature = showRange ? temperatureOf(sensor) : undefined;
    return temperature ? rangeText(temperature) : null;
  };
  // On a phone or tablet the processor, the graphics card and the memory are three cells, side by side or one below the
  // other as the card's shape asks (remote/systemCards.css), with a graph, a bar or the number alone. Sensors chosen by
  // hand are cells there too (below), on the PC a list.
  const parts = device;
  const columns = parts || (graph && !chosen);
  const rangeLine = columns && sensors.some(rangeOf);
  const rows = (list: ReactNode[]) => parts ? <div className="part-cells">{list}</div> : list;
  // How wide the cells' longest names and readings are (in em): their letters grow only as far as those fit.
  const widest = (texts: (string | undefined)[]) => Math.max(1, ...texts.map((text) => nameWidth(text ?? "", 1)));
  const failure = sensorError && `${t(sensorError)} · ${t("Details")}`;
  const source = staleSince === null ? t("Live · Windows / LibreHardwareMonitor")
    : staleSince ? t("Veraltet · Stand {time}", { time: timeWithSeconds(staleSince) }) : t("Veraltet");
  const details = device && sheet && <HardwareDetailSheet target={sheet} returnFocus={opener} onClose={() => setSheet(null)} />;
  if (device && chosen) return <>
    <SensorsDirect sensors={sensors} snapshot={snapshot} config={widget.config} display={display} history={samples.current} onOpen={open} stale={staleSince !== null} failed={!!failure}
      note={failure ? [failure, t(sensorError!), t("Sensorfehler"), ""] : staleSince !== null ? [source, t("Veraltet"), ""] : null} />
    {details}
  </>;
  // Not one value: what is wrong instead of rows that all say the same.
  const more = () => onOpen({ currentTarget: document.activeElement as HTMLButtonElement });
  if (failure && sensors.every((sensor) => sensor.value === null)) return <Nothing icon={Activity} title={t("Sensoren nicht lesbar")} detail={t(sensorError!)} action={more} actionLabel={t("Details")} actionIcon={Info} help={device ? t("Details") : undefined} onHelp={device ? more : undefined} />;
  const wide = (text: string) => em(zeros(text)), ownPlace = vram?.texts[apart], inLine = ownPlace ? "" : vram?.texts[beside], told = gpu ? besideOf(gpu)[0] : "";
  // A temperature keeps its room while it is missing, so the wording stays then as well.
  const memoryRoom = vram && { "--told": wide(columns ? told || "00 °C" : namesOf(gpu!)[0]), "--ranged": wide(`${told}\u2003${rangeSigns(temperatureOf(gpu!))[0]}`), "--vram": wide(ownPlace ?? SEP + inLine) };
  const room = parts ? { "--name": widest(sensors.map((sensor) => namesOf(sensor).slice(0, -1)[0])),
    "--beside": widest(sensors.flatMap((sensor) => [besideOf(sensor)[0], memoryInUse(snapshot.sensors, sensor.id)?.widest])),
    "--notice": widest([failure || source]) } : undefined;
  return (
    <div
      ref={root}
      className={`sensor-list ${graph ? "graphs" : ""} ${parts ? `sensor-parts ${display}` : !chosen ? "default-sensors" : ""} ${staleSince !== null ? "stale" : ""}`}
      style={{ ...room, ...memoryRoom } as CSSProperties}
    >
      {/* The sensors' failure first (it replaces "Live"), so a long list that scrolls does not hide it. */}
      {failure && <button className="sensor-issue sensor-error" title={failure} aria-label={failure} aria-haspopup="dialog" onClick={onOpen}>
        {parts ? <FitLabel options={[failure, t(sensorError!), t("Sensorfehler")]} /> : failure}</button>}
      {rows(sensors.map((sensor) => {
        const category = categoryOf(sensor), now = sensor.value;
        const gpuSensor = !category && sensor.id.startsWith("/gpu-");
        const Icon = category === "CPU" ? CpuIcon : category === "RAM" ? RamIcon : category === "GPU" ? GpuIcon : Activity;
        const temperature = temperatureOf(sensor);
        const target = detailOf(sensor);
        const names = namesOf(sensor);
        const temperatureText = temperature?.value != null ? `${num(temperature.value)} °C` : null;
        const temperatureNote = noteOf(temperature);
        const memory = memoryInUse(snapshot.sensors, sensor.id), own = sensor === gpu && vram;
        /** What stands before it, and it. */
        const withMemory = (before: ReactNode) => <>{before}{before && <span className="sensor-vram">{SEP}</span>}<span className="sensor-vram">{inLine}</span></>;
        const measure = own && [setBeside, setApart].map((set, i) => <FitLabel key={i} className={i ? "vram-room apart" : "vram-room"}
          options={vram.rooms.map((text) => (i || !text ? text : SEP + text))} onShown={(_, at) => set(at)} />);
        // The button over the row says what the row shows: the part with its model, and the temperature or memory beside
        // the load. Flat rows leave those two out for the eye (display: none), the name keeps them.
        const rowName = [...new Set([category, names[0]])].filter(Boolean).join(", ") || (gpuSensor ? `${gpuSensorLabels(sensor)[0]}, ${sensor.group}` : t(sensor.name));
        const details = [parts && now === null && t("Nicht verfügbar"), temperatureText && temperatureText + temperatureNote, rangeOf(sensor), memory?.text, own && vram.texts[0]].filter(Boolean);
        const openName = t("Details zu {name}", { name: rowName }) + (details.length ? `: ${details.join(", ")}` : "");
        const opens = target && <button type="button" className="sensor-open" aria-haspopup="dialog" data-detail={target.section}
          aria-label={openName} onClick={(event) => open(target, event.currentTarget)} />;
        const value = <strong
              className={
                now === null ? "unavailable" :
                widget.config.warning !== undefined &&
                thresholdUnit(sensor.unit) &&
                now >= widget.config.warning
                  ? "warning"
                  : ""
              }
            >
              {now === null
                ? "—"
                : now.toLocaleString(locale(), {
                    maximumFractionDigits: sensor.unit === "%" ? 0 : 1,
                  })}
              {!(parts && now === null) && <small data-sign={(now !== null && sensor.unit === "%") || undefined}>
                {now === null ? t("Nicht verfügbar") : unitText(sensor.unit)}
              </small>}
            </strong>;
        const heatText = temperatureText && <>{temperatureText}{temperatureNote && <span className="detail-note">{temperatureNote}</span>}</>;
        const place = own && ownPlace && <span className="sensor-vram">{ownPlace}</span>, extended = own && inLine, title = `${category} · ${t(sensor.group)} · ${t(sensor.name)}`;
        const heat = (heatText || extended) && <span className="sensor-detail">{extended ? withMemory(heatText) : heatText}</span>;
        const use = memory && <span className="sensor-detail ram" title={memory.text}>{num(memory.used, 1)}<span className="ram-total"> / {Math.round(memory.total)}</span> GB</span>;
        const missingHeat = category === "CPU" && temperature?.value == null;
        const blankDetail = columns && category !== "CPU" && now !== null && !heat && !memory && <BlankLine className="sensor-detail" />;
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
                  width: `${Math.max(0, Math.min(100, now ?? 0))}%`,
                }}
              />
            </div>
          ) : null;
        if (parts) {
          const beside = besideOf(sensor), signs = rangeSigns(temperature);
          return (
          <div className={target ? "sensor-row opens" : "sensor-row"} key={sensor.id}>
            {opens}{measure}
            {/* Which part it is always shows, its model as far as it fits. */}
            <div className="part-head">
              <span className="sensor-type" aria-hidden="true"><Icon size={20} />{category}</span>
              <FitLabel options={cellLabels(names)} title={title} />
            </div>
            {value}
            {missingHeat ? <button className="sensor-issue" title={t("Temperatur fehlt · Details")} aria-haspopup="dialog" onClick={onOpen}>
              <FitLabel options={beside} /></button>
              : extended ? <span className="sensor-detail"><span className="fit-label">{withMemory(beside[0])}</span></span>
              : <FitLabel className="sensor-detail" options={beside} title={beside[0]} />}
            {place}
            {rangeOf(sensor) ? <>
              <TemperatureRange sensor={temperature!} className="sensor-detail sensor-range" fit />
              {/* Where both share a line they are one text: the temperature is whole before the range has any room. */}
              <span className="sensor-detail sensor-both" aria-hidden="true">{extended ? <span className="fit-label">{withMemory(`${beside[0]}\u2003${signs[0]}`)}</span>
                : <FitLabel options={[...beside.slice(0, -1).flatMap((heat) => signs.map((range) => `${heat}\u2003${range}`)), ...beside.slice(-2)]} />}</span>
            </> : rangeLine && <BlankLine className="sensor-detail sensor-range" />}
            {now !== null && picture}
          </div>
          );
        }
        return (
        <div className={target ? "sensor-row opens" : "sensor-row"} key={sensor.id}>
          {opens}{measure}
          {category && <Icon className="sensor-symbol" size={36} strokeWidth={1.5} aria-hidden="true" />}
          {category && names.length > 1 && <span className="sensor-type" aria-hidden="true"><Icon size={20} />{category}</span>}
          <div className="sensor-caption">
            {extended && !columns ? <span className="fit-label" title={title}>{withMemory(names[0])}</span> : category
              ? <FitLabel options={names} title={title} />
              : gpuSensor ? <FitLabel options={gpuSensorLabels(sensor)} title={`${sensor.group} · ${t(sensor.name)}`} />
              : <span title={`${t(sensor.group)} · ${t(sensor.name)}`}>{t(sensor.name)}</span>}
            {value}
            {showRange && !category && sensor.unit === "°C" && <TemperatureRange sensor={sensor} className="sensor-range" />}
          </div>
          {missingHeat && <button className={columns ? "sensor-issue sensor-detail" : "sensor-issue"} title={t("Temperatur fehlt · Details")} aria-haspopup="dialog" onClick={onOpen}><span>{t("Temperatur fehlt · Details")}</span></button>}
          {heat}{use}{blankDetail}
          {range}
          {picture}
          {place}
        </div>
      ); }))}
      {!sensorError && (!parts || staleSince !== null) && <small className="sensor-source">
        {parts ? <FitLabel options={[source, t("Veraltet")]} title={source} /> : source}</small>}
      {details}
    </div>
  );
}
