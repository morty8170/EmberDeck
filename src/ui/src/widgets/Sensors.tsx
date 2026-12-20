// System and hardware: the sensor card (numbers, bars or graphs from Windows and LibreHardwareMonitor).
import { useEffect, useRef, useState } from "react";
import { Activity } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { CpuIcon, GpuIcon, RamIcon } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { sensorDisplayDue } from "../sensorDisplay";
import { defaultSensorIds, graphicsTemperature, mainGpuLoad, processorTemperature, sameCardSensors, thresholdUnit } from "../hardware";
import { gpuSensorLabels, hardwareLabels } from "../hardwareNames";
import { FitLabel } from "../FitLabel";
import type { Sensor, Widget } from "../types";
import { locale, t } from "../i18n";
import { num } from "../numberFormat";
import { hostRole } from "../transport";
import { Empty } from "./Basics";
import { detailOf, openHardwareDetail, type DetailTarget } from "./hardware/detailTarget";
import { HardwareDetailDialog, HardwareDetailSheet } from "./hardware/hardwareDetailParts";

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="sparkline-placeholder" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(1, max - min);
  const points = values
    .map(
      (value, i) =>
        `${(i / (values.length - 1)) * 100},${27 - ((value - min) / range) * 24}`,
    )
    .join(" ");
  return (
    <svg
      className="sparkline"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-label={t("Sensorverlauf")}
    >
      <polygon points={`0,30 ${points} 100,30`} fill="currentColor" opacity="0.16" />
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
/** Lowest and highest temperature since EmberDeck started or the last reset (host SensorRange), as "↓ 38 · ↑ 81". */
function TemperatureRange({ sensor, className }: { sensor: Sensor; className: string }) {
  if (sensor.min == null || sensor.max == null) return null;
  const whole = (value: number) => value.toLocaleString(locale(), { maximumFractionDigits: 0 });
  const label = t("Tiefstwert {min} °C, Höchstwert {max} °C", { min: whole(sensor.min), max: whole(sensor.max) });
  return <span className={className} role="img" aria-label={label} title={label}>↓ {whole(sensor.min)} · ↑ {whole(sensor.max)}</span>;
}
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
  const graph = widget.config.display === "graph";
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
  const last = useRef(0);
  const samples = useRef<Record<string, number[]>>({});
  // The rows (load bars or graphs, temperatures) are the card on every device as on the PC; the phone page steps them down
  // through its fit levels (remote/fitLevel.ts). They were tiles on a device in 0.31.0, which hid them (0.31.1).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sensorDisplayDue(Date.now() - last.current, widget.config.pollSeconds))
      return;
    last.current = Date.now();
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
      if (sensor.value !== null) {
        samples.current[sensor.id] = [
          ...(samples.current[sensor.id] ?? []),
          sensor.value,
        ].slice(-60);

      }
  }, [snapshot.sensors, widget.config]);
  if (!sensors.length)
    return (
      <Empty
        icon={Activity}
        title={t("Sensoren werden erkannt …")}
        detail={t("Keine simulierten Messwerte.")}
      />
    );
  return (
    <div
      ref={root}
      className={`sensor-list ${widget.config.display === "graph" ? "graphs" : ""} ${!widget.config.sensorIds?.length ? "default-sensors" : ""} ${staleSince !== null ? "stale" : ""}`}
    >
      {/* The sensors' failure first (it replaces "Live"), so a long list that scrolls does not hide it. */}
      {sensorError && <button className="sensor-issue sensor-error" aria-haspopup="dialog" onClick={onOpen}>{t(sensorError)} · {t("Details")}</button>}
      {sensors.map((sensor) => {
        // Model name, symbol and temperature only for the main load rows; another GPU sensor is named by itself.
        const category = sensor.id === "windows/cpu/load" ? "CPU" : sensor.id === "windows/ram/load" ? "RAM" : mainGpuLoad(sensor) ? "GPU" : null;
        const gpuSensor = !category && sensor.id.startsWith("/gpu-");
        const Icon = category === "CPU" ? CpuIcon : category === "RAM" ? RamIcon : category === "GPU" ? GpuIcon : Activity;
        const temperature = category === "CPU" ? processorTemperature(snapshot.sensors) : category === "GPU" ? graphicsTemperature(snapshot.sensors,sensor.group) : undefined;
        const ramUsed = snapshot.sensors.find(s => s.id === "windows/ram/used")?.value;
        const ramTotal = snapshot.sensors.find(s => s.id === "windows/ram/total")?.value;
        const target = detailOf(sensor);
        const shownName = category === "GPU" ? sensor.group || "GPU" : category ?? t(sensor.name);
        return (
        <div className={target ? "sensor-row opens" : "sensor-row"} key={sensor.id}>
          {target && <button type="button" className="sensor-open" aria-haspopup="dialog" data-detail={target.section}
            aria-label={t("Details zu {name}", { name: shownName })} onClick={(event) => open(target, event.currentTarget)} />}
          {category && <Icon className="sensor-symbol" size={36} strokeWidth={1.5} aria-hidden="true" />}
          <div className="sensor-caption">
            {category
              ? <FitLabel options={hardwareLabels(category, sensor, snapshot, widget.config.hardwareNames ?? true)} title={`${category} · ${sensor.group} · ${t(sensor.name)}`} />
              : gpuSensor ? <FitLabel options={gpuSensorLabels(sensor)} title={`${sensor.group} · ${t(sensor.name)}`} />
              : <span title={`${sensor.group} · ${t(sensor.name)}`}>{t(sensor.name)}</span>}
            <strong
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
              <small>
                {sensor.value === null ? t("Nicht verfügbar") : sensor.unit}
              </small>
            </strong>
            {showRange && !category && sensor.unit === "°C" && <TemperatureRange sensor={sensor} className="sensor-range" />}
          </div>
          {category === "CPU" && temperature?.value == null && <button className="sensor-issue" aria-haspopup="dialog" onClick={onOpen}>{t("Temperatur fehlt · Details")}</button>}
          {temperature?.value != null && <span className="sensor-detail">{temperature.value.toLocaleString(locale(), {maximumFractionDigits: 0})} °C{/hot.?spot/i.test(temperature.name)?" · Hotspot":""}</span>}
          {showRange && temperature && <TemperatureRange sensor={temperature} className="sensor-detail sensor-range" />}
          {category === "RAM" && ramUsed != null && ramTotal != null && <span className="sensor-detail ram" title={`${num(ramUsed, 1)} / ${Math.round(ramTotal)} ${t("GB")}`}>{num(ramUsed, 1)}<span className="ram-total"> / {Math.round(ramTotal)}</span> {t("GB")}</span>}
          {widget.config.display === "graph" ? (
            <Sparkline values={samples.current[sensor.id] ?? []} />
          ) : widget.config.display !== "numbers" && sensor.unit === "%" ? (
            <div className="meter">
              <span
                style={{
                  width: `${Math.max(0, Math.min(100, sensor.value ?? 0))}%`,
                }}
              />
            </div>
          ) : null}
        </div>
      ); })}
      {!sensorError && <small className="sensor-source">
        {staleSince !== null
          ? staleSince ? t("Veraltet · Stand {time}", { time: new Date(staleSince).toLocaleTimeString(locale()) }) : t("Veraltet")
          : t("Live · Windows / LibreHardwareMonitor")}</small>}
      {device && sheet && <HardwareDetailSheet target={sheet} returnFocus={opener} onClose={() => setSheet(null)} />}
    </div>
  );
}
