// The hardware detail views (0.34): a tap on a row of the hardware card opens the processor, graphics card, memory, drives,
// network or temperatures – on the PC in a dialog, on a phone or tablet in the widget's sheet. Each shows what the PC
// reports right now, the last hour (host SensorHistory, "hardware.history"), and for processor, graphics and memory the
// top programs (TopPrograms, demand "processes" only while shown); the network view has the speed test. A value the PC
// does not report says so ("Nicht verfügbar"), nothing is estimated. The temperatures keep the former "Sensorstatus".
// Loaded the first time a view opens (hardwareDetailParts.tsx).
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ArrowDownToLine, ArrowUpToLine, HardDrive, Thermometer, Wifi } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../../DeckContext";
import { CpuIcon, GpuIcon, RamIcon } from "../../DeckIcons";
import { Dialog } from "../../dialogs/Dialog";
import { bytes, usedPercent } from "../../featureConfig";
import { useDemand } from "../../featureHooks";
import { defaultSensorIds, graphicsTemperature, mainGpuLoad, processorTemperature } from "../../hardware";
import { language, locale, msg, t } from "../../i18n";
import { rate as netRate, rateUnitLabel } from "../../network";
import { num } from "../../numberFormat";
import { usePingDemand } from "../../pingDemand";
import { SensorServiceStart } from "../../sensorServiceHint";
import { healthLabel, mediaLabel, rate as driveRate } from "../../SystemWidgets";
import { hostRole } from "../../transport";
import type { Sensor } from "../../types";
import { WidgetSheet } from "../sheet/WidgetSheet";
// The facts of a drive and of the connection share their words with the phone's sheets (a catalog that loads with them).
import "../../locales/en-direct-l9i1-sheet";
import { adapterOf, detailSections, type DetailSection, type DetailTarget } from "./detailTarget";
import type { HardwareHistory, HistoryGroup } from "./hardwareTypes";
import { HistoryChart } from "./HistoryChart";
import { SpeedTest } from "./SpeedTest";
import { TopPrograms } from "./TopPrograms";
import "./hardwareDetail.css";

const titles: Record<DetailSection, string> = {
  cpu: msg("Prozessor"), gpu: msg("Grafikkarte"), ram: msg("Arbeitsspeicher"), drives: msg("Laufwerke"), network: msg("Netzwerk"), temps: msg("Temperaturen"),
};
const tabLabels: Record<DetailSection, string> = {
  cpu: "CPU", gpu: "GPU", ram: "RAM", drives: msg("Laufwerke"), network: msg("Netzwerk"), temps: msg("Temperaturen"),
};
const icons: Record<DetailSection, ReactNode> = {
  cpu: <CpuIcon size={22} />, gpu: <GpuIcon size={22} />, ram: <RamIcon size={22} />, drives: <HardDrive size={20} />, network: <Wifi size={20} />,
  temps: <Thermometer size={20} />,
};

/** The PC's dialog. The tab row switches between the views without closing it. */
export function HardwareDetailDialog({ target, onClose }: { target: DetailTarget; onClose: () => void }) {
  const [shown, setShown] = useState(target);
  useEffect(() => setShown(target), [target]);
  return <Dialog wide className="hw-dialog" icon={icons[shown.section]} title={t(titles[shown.section])} onClose={onClose}>
    <DetailBody target={shown} onTarget={setShown} />
  </Dialog>;
}

/** The sheet of a phone or tablet (and the device centre's preview). */
export function HardwareDetailSheet({ target, onClose, returnFocus }: { target: DetailTarget; onClose: () => void; returnFocus?: RefObject<HTMLElement | null> }) {
  const [shown, setShown] = useState(target);
  return <WidgetSheet className="hw-sheet" icon={icons[shown.section]} title={t(titles[shown.section])} returnFocus={returnFocus} onClose={onClose}>
    <DetailBody target={shown} onTarget={setShown} />
  </WidgetSheet>;
}

export function DetailBody({ target, onTarget }: { target: DetailTarget; onTarget: (target: DetailTarget) => void }) {
  // Every view shows sensor values: they follow each update while it is open.
  useDemand("sensors");
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + detailSections.length) % detailSections.length;
    onTarget({ section: detailSections[next] });
    tabs.current[next]?.focus();
  };
  return <div className="hw-detail">
    <div className="hw-tabs" role="tablist" aria-label={t("Hardware-Bereiche")}>
      {detailSections.map((section, index) => <button key={section} ref={(el) => { tabs.current[index] = el; }} type="button" role="tab" id={`${id}-${section}`}
        aria-selected={target.section === section} aria-controls={`${id}-panel`} tabIndex={target.section === section ? 0 : -1}
        className={target.section === section ? "active" : ""} onKeyDown={(event) => move(event, index)} onClick={() => onTarget({ section })}>
        {t(tabLabels[section])}</button>)}
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${target.section}`} className="hw-panel">
      {target.section === "cpu" && <CpuView />}
      {target.section === "gpu" && <GpuView adapter={target.adapter} onAdapter={(adapter) => onTarget({ section: "gpu", adapter })} />}
      {target.section === "ram" && <RamView />}
      {target.section === "drives" && <DrivesView drive={target.drive} />}
      {target.section === "network" && <NetworkView />}
      {target.section === "temps" && <TemperaturesView />}
    </div>
  </div>;
}

/* ---------------- shared parts ---------------- */

const unavailable = () => t("Nicht verfügbar");
const pct = (value: number) => `${num(value, 0)} %`;
const celsius = (value: number) => `${num(value, 0)} °C`;
const ghz = (mhz: number) => `${num(mhz / 1000, 2)} GHz`;
const watts = (value: number) => `${num(value, value < 10 ? 1 : 0)} W`;
const gb = (value: number) => `${num(value, 1)} ${t("GB")}`;
const mb = (value: number) => (value >= 1024 ? `${num(value / 1024, 1)} ${t("GB")}` : `${num(value, 0)} MB`);
const rpm = (value: number) => `${num(value, 0)} ${t("U/min")}`;
const value = (sensor: Sensor | undefined) => (sensor?.value == null ? null : sensor.value);

function Big({ value: shown, unit, label }: { value: string; unit?: string; label?: string | null }) {
  return <div className="hw-big">
    <p><strong>{shown}</strong>{unit && <small>{unit}</small>}</p>
    {label && <span className="muted">{label}</span>}
  </div>;
}

/** Label and value as tiles (label above, so a long value never squeezes it); a value the PC does not report reads
 * "Nicht verfügbar". */
function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  return <dl className="hw-facts">{rows.map(([label, shown]) => <div key={label}>
    <dt>{label}</dt><dd className={shown == null ? "unavailable" : undefined}>{shown ?? unavailable()}</dd>
  </div>)}</dl>;
}

/** The last hour of a group, read when the view opens and every 10 s (the live values come with every update). */
function useHardwareHistory(group: HistoryGroup) {
  const { run } = useDeckActions();
  const [history, setHistory] = useState<HardwareHistory | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => void run("hardware.history", { group }, { quiet: true }).then((answer) => {
      if (!live) return;
      if (answer) { setHistory(answer); setFailed(false); } else setFailed(true);
    });
    load();
    const timer = window.setInterval(load, 10_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [group, run]);
  return { history, failed };
}

type ChartSpec = { key: string; title: string; format: (value: number) => string; range?: [number | null, number | null] };
function Charts({ group, charts }: { group: HistoryGroup; charts: ChartSpec[] }) {
  const { history, failed } = useHardwareHistory(group);
  return <section className="hw-charts" aria-label={t("Verlauf der letzten Stunde")}>
    <h3>{t("Verlauf der letzten Stunde")}</h3>
    {!history ? <p className="muted">{failed ? t("Der Verlauf ist gerade nicht lesbar.") : t("Verlauf wird geladen …")}</p>
      : <div className="hw-chart-grid">{charts.map((chart) => <HistoryChart key={chart.key} title={chart.title} series={history.series[chart.key]}
        times={history.times} from={history.from} now={history.now} format={chart.format} range={chart.range} />)}</div>}
  </section>;
}

/* ---------------- processor ---------------- */

const cpuSensor = (s: Sensor) => /^\/(intelcpu|amdcpu)\//.test(s.id);
/** Per-core loads ("CPU Core #3"), else per thread ("CPU Core #3 Thread #1"); never the total or the maximum. */
export function coreLoads(sensors: Sensor[]): { loads: Sensor[]; threads: boolean } {
  const loads = sensors.filter((s) => cpuSensor(s) && s.kind === "Load");
  const cores = loads.filter((s) => /core #\d+$/i.test(s.name));
  return cores.length ? { loads: cores, threads: false } : { loads: loads.filter((s) => /thread #\d+$/i.test(s.name)), threads: true };
}

function CpuView() {
  const sensors = useSnapshot((s) => s.sensors);
  const names = useSnapshot((s) => s.hardwareNames);
  const cpu = sensors.filter(cpuSensor);
  const load = value(sensors.find((s) => s.id === "windows/cpu/load"));
  const temperature = processorTemperature(sensors);
  const clocks = cpu.filter((s) => s.kind === "Clock" && s.value != null && s.value > 0 && !/bus/i.test(s.name)).map((s) => s.value!);
  const power = cpu.filter((s) => s.kind === "Power" && s.value != null);
  const packagePower = power.find((s) => /package/i.test(s.name)) ?? power[0];
  const { loads: cores, threads } = coreLoads(sensors);
  return <>
    <Big value={load == null ? "—" : num(load, 0)} unit={load == null ? undefined : "%"} label={names?.cpu ?? cpu[0]?.group ?? null} />
    <Facts rows={[
      [t("Takt (Durchschnitt)"), clocks.length ? ghz(clocks.reduce((a, b) => a + b, 0) / clocks.length) : null],
      [t("Schnellster Kern"), clocks.length ? ghz(Math.max(...clocks)) : null],
      [t("Temperatur"), temperature?.value == null ? null : celsius(temperature.value)],
      [t("Leistungsaufnahme"), packagePower?.value == null ? null : watts(packagePower.value)],
      [threads ? t("Threads") : t("Kerne"), cores.length ? String(cores.length) : null],
    ]} />
    <section className="hw-cores" aria-label={threads ? t("Auslastung je Thread") : t("Auslastung je Kern")}>
      <h3>{threads ? t("Auslastung je Thread") : t("Auslastung je Kern")}</h3>
      {cores.length ? <ol className="hw-core-grid">{cores.map((core, i) => <li key={core.id} title={t(core.name)}
        aria-label={`${t(core.name)}: ${core.value == null ? unavailable() : pct(core.value)}`}>
        <span aria-hidden="true">{i + 1}</span>
        <span className="hw-core-bar" aria-hidden="true"><i style={{ height: `${Math.max(0, Math.min(100, core.value ?? 0))}%` }} /></span>
      </li>)}</ol> : <p className="muted">{t("Werte je Kern liefert dieser PC nicht.")}</p>}
    </section>
    <Charts group="cpu" charts={[
      { key: "cpu.load", title: t("Auslastung"), format: pct, range: [0, 100] },
      { key: "cpu.temp", title: t("Temperatur"), format: celsius },
      { key: "cpu.clock", title: t("Takt (Durchschnitt)"), format: ghz },
      { key: "cpu.power", title: t("Leistungsaufnahme"), format: watts },
    ]} />
    <TopPrograms list="cpu" />
  </>;
}

/* ---------------- graphics ---------------- */

function GpuView({ adapter, onAdapter }: { adapter?: string; onAdapter: (adapter: string) => void }) {
  const sensors = useSnapshot((s) => s.sensors);
  const adapters = [...new Set(sensors.map((s) => adapterOf(s.id)).filter((a): a is string => !!a))];
  const main = adapterOf(defaultSensorIds(sensors)[1]);
  const chosen = adapter && adapters.includes(adapter) ? adapter : main && adapters.includes(main) ? main : adapters[0];
  const own = chosen ? sensors.filter((s) => s.id.startsWith(chosen + "/")) : [];
  const find = (kind: string, pattern: RegExp) => own.find((s) => s.kind === kind && s.value != null && pattern.test(s.name));
  const load = own.find(mainGpuLoad);
  const group = own[0]?.group ?? "";
  const temperature = chosen ? graphicsTemperature(sensors, group) : undefined;
  const hotspot = find("Temperature", /hot.?spot/i);
  const used = find("SmallData", /^(gpu memory used|d3d dedicated memory used)$/i);
  const total = find("SmallData", /^(gpu memory total|d3d dedicated memory total)$/i);
  const core = find("Clock", /^gpu core$/i), memory = find("Clock", /^gpu memory$/i);
  const power = find("Power", /package|gpu power|board/i) ?? own.find((s) => s.kind === "Power" && s.value != null);
  const fan = own.find((s) => s.kind === "Fan" && s.value != null), fanShare = own.find((s) => s.kind === "Control" && s.value != null);
  return <>
    {adapters.length > 1 && <div className="hw-choice" role="group" aria-label={t("Grafikkarte wählen")}>
      {adapters.map((a) => { const name = sensors.find((s) => s.id.startsWith(a + "/"))?.group || a; return <button key={a} type="button" aria-pressed={a === chosen}
        className={a === chosen ? "active" : ""} onClick={() => onAdapter(a)}>{name}</button>; })}
    </div>}
    {!chosen ? <p className="hw-note" role="status">{t("Keine Grafikkarte mit Sensorwerten gefunden.")}</p> : <>
      <Big value={load?.value == null ? "—" : num(load.value, 0)} unit={load?.value == null ? undefined : "%"} label={group || null} />
      <Facts rows={[
        [t("Grafikspeicher"), used?.value == null ? null : total?.value ? `${mb(used.value)} / ${mb(total.value)}` : mb(used.value)],
        [t("Temperatur"), temperature?.value == null ? null : celsius(temperature.value)],
        [t("Hotspot"), hotspot?.value == null || hotspot === temperature ? null : celsius(hotspot.value)],
        [t("Takt"), core?.value == null ? null : `${num(core.value, 0)} MHz`],
        [t("Speichertakt"), memory?.value == null ? null : `${num(memory.value, 0)} MHz`],
        [t("Leistungsaufnahme"), power?.value == null ? null : watts(power.value)],
        [t("Lüfter"), fan?.value != null ? rpm(fan.value) : fanShare?.value != null ? pct(fanShare.value) : null],
      ]} />
      <Charts group="gpu" charts={[
        { key: `${chosen}|load`, title: t("Auslastung"), format: pct, range: [0, 100] },
        { key: `${chosen}|temp`, title: t("Temperatur"), format: celsius },
        { key: `${chosen}|vram`, title: t("Grafikspeicher belegt"), format: mb, range: [0, total?.value ?? null] },
        { key: `${chosen}|clock`, title: t("Takt"), format: (v) => `${num(v, 0)} MHz` },
        { key: `${chosen}|power`, title: t("Leistungsaufnahme"), format: watts },
        { key: `${chosen}|fan`, title: t("Lüfter"), format: rpm },
      ]} />
    </>}
    <TopPrograms list="gpu" />
  </>;
}

/* ---------------- memory ---------------- */

function RamView() {
  const sensors = useSnapshot((s) => s.sensors);
  const names = useSnapshot((s) => s.hardwareNames);
  const used = value(sensors.find((s) => s.id === "windows/ram/used"));
  const total = value(sensors.find((s) => s.id === "windows/ram/total"));
  const load = value(sensors.find((s) => s.id === "windows/ram/load"));
  return <>
    <Big value={used == null ? "—" : num(used, 1)} unit={used == null ? undefined : total != null ? `/ ${Math.round(total)} ${t("GB")}` : t("GB")} label={names?.memory ?? null} />
    <Facts rows={[
      [t("Belegt"), used == null ? null : gb(used)],
      [t("Frei"), used == null || total == null ? null : gb(Math.max(0, total - used))],
      [t("Gesamt"), total == null ? null : gb(total)],
      [t("Auslastung"), load == null ? null : pct(load)],
    ]} />
    <Charts group="ram" charts={[
      { key: "ram.load", title: t("Auslastung"), format: pct, range: [0, 100] },
      { key: "ram.used", title: t("Belegt"), format: gb, range: [0, total] },
    ]} />
    <TopPrograms list="memory" />
  </>;
}

/* ---------------- drives ---------------- */

function DrivesView({ drive }: { drive?: string }) {
  // Drive values are read only while something shows them.
  useDemand("storage");
  const storage = useSnapshot((s) => s.storage);
  const lang = language();
  if (!storage) return <p className="muted">{t("Laufwerke werden gelesen …")}</p>;
  // The tapped drive first, then the others in the host's order.
  const drives = [...storage.drives].sort((a, b) => (a.letter === drive ? -1 : b.letter === drive ? 1 : 0));
  return <>
    {storage.error && <p className="hw-note" role="status">{t(storage.error)}</p>}
    {!drives.length && <p className="muted">{t("Keine Laufwerke gefunden.")}</p>}
    {drives.map((d) => {
      const used = usedPercent(d);
      return <section key={d.letter} className="hw-drive" aria-label={`${d.letter} ${d.label || d.model || mediaLabel(d.media)}`}>
        <h3><HardDrive size={16} aria-hidden="true" />{d.letter} {d.label || d.model || mediaLabel(d.media)}</h3>
        <div className="hw-bar large" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, used))}%` }} /></div>
        <Facts rows={[
          [t("Belegt"), `${num(used, 0)} % · ${t("{free} frei von {total}", { free: bytes(d.free, lang), total: bytes(d.total, lang) })}`],
          [t("Lesen / Schreiben"), d.read == null && d.write == null ? null : `↓ ${driveRate(d.read)} · ↑ ${driveRate(d.write)}`],
          [t("Temperatur"), d.temperature == null ? null : celsius(d.temperature)],
          [t("Zustand"), [healthLabel(d.health), d.life != null ? t("Lebensdauer {n} %", { n: Math.round(d.life) }) : null].filter(Boolean).join(" · ") || null],
          [t("Laufwerk"), [mediaLabel(d.media), d.model, d.format].filter(Boolean).join(" · ") || null],
        ]} />
      </section>;
    })}
  </>;
}

/* ---------------- network ---------------- */

function NetworkView() {
  // Rates and the ping only while shown, like the network card.
  useDemand("network");
  usePingDemand();
  const net = useSnapshot((s) => s.network);
  const unit = useProfile().settings.rateUnit ?? "mbit";
  const unitLabel = rateUnitLabel(unit);
  const ms = (v: number) => `${num(v, 0)} ms`;
  const rateFormat = (v: number) => `${netRate(v, unit)} ${unitLabel}`;
  return <>
    {!net ? <p className="muted">{t("Netzwerk wird gemessen …")}</p> : !net.connected ? <p className="hw-note" role="status">{t("Keine Verbindung")}</p> : <>
      <div className="hw-big rates">
        <p aria-label={`${t("Download")} ${netRate(net.downBytes, unit)} ${unitLabel}`}><ArrowDownToLine size={20} aria-hidden="true" /><strong aria-hidden="true">{netRate(net.downBytes, unit)}</strong><small aria-hidden="true">{unitLabel}</small></p>
        <p aria-label={`${t("Upload")} ${netRate(net.upBytes, unit)} ${unitLabel}`}><ArrowUpToLine size={20} aria-hidden="true" /><strong aria-hidden="true">{netRate(net.upBytes, unit)}</strong><small aria-hidden="true">{unitLabel}</small></p>
      </div>
      <Facts rows={[
        [t("Verbindung"), net.wireless ? t("WLAN") : t("Kabel")],
        [t("Verbindungsgeschwindigkeit"), net.linkMbps == null ? null : `${num(net.linkMbps, 0)} Mbit/s`],
        [t("Ping (Internet)"), net.pingInternet == null ? null : ms(net.pingInternet)],
        [t("Ping (Router)"), net.pingRouter == null ? null : ms(net.pingRouter)],
        [t("Verlust"), net.lossPercent == null ? null : `${net.lossPercent} %`],
      ]} />
    </>}
    <Charts group="net" charts={[
      { key: "net.down", title: t("Download"), format: rateFormat, range: [0, null] },
      { key: "net.up", title: t("Upload"), format: rateFormat, range: [0, null] },
      { key: "net.ping", title: t("Ping (Internet)"), format: ms, range: [0, null] },
    ]} />
    <SpeedTest />
  </>;
}

/* ---------------- temperatures ---------------- */

function TemperaturesView() {
  const sensors = useSnapshot((s) => s.sensors);
  const sensorsAt = useSnapshot((s) => s.sensorsAt);
  const issue = useSnapshot((s) => s.cpuTemperatureIssue);
  const error = useSnapshot((s) => s.sensorError);
  const temperatures = sensors.filter((s) => s.kind === "Temperature");
  const groups = [...new Set(temperatures.map((s) => s.group))];
  const whole = (v: number) => num(v, 0);
  return <>
    <section className="hw-status" aria-label={t("Sensorstatus")}>
      <h3>{t("Sensorstatus")}</h3>
      {error && <p className="hw-note" role="status">{t(error)}</p>}
      {sensorsAt ? <p className="muted">{t("Letzter Sensorabruf:")} {new Date(sensorsAt).toLocaleTimeString(locale())}</p> : null}
      <p className="info-box">{issue ? t(issue) : t("Erkannte Werte werden regelmäßig aktualisiert. Nicht verfügbare Sensoren liefern keinen Ersatzwert.")}</p>
      {hostRole() === "panel" && <SensorServiceStart issue={issue} />}
    </section>
    {!temperatures.length && <p className="muted">{t("Dieser PC meldet keine Temperaturen.")}</p>}
    {groups.map((group) => <section key={group} className="hw-temps" aria-label={group}>
      <h3>{group}</h3>
      <table className="hw-temp-table">
        <thead><tr><th scope="col">{t("Sensor")}</th><th scope="col">{t("Jetzt")}</th><th scope="col">{t("Tiefstwert")}</th><th scope="col">{t("Höchstwert")}</th></tr></thead>
        <tbody>{temperatures.filter((s) => s.group === group).map((s) => <tr key={s.id}>
          <th scope="row">{t(s.name)}</th>
          <td className={s.value == null ? "unavailable" : undefined}>{s.value == null ? unavailable() : `${whole(s.value)} °C`}</td>
          <td>{s.min == null ? "—" : `${whole(s.min)} °C`}</td>
          <td>{s.max == null ? "—" : `${whole(s.max)} °C`}</td>
        </tr>)}</tbody>
      </table>
    </section>)}
    <p className="muted hw-small">{t("Min und Max seit dem Start von EmberDeck oder dem letzten Zurücksetzen in den Einstellungen der Hardware-Karte.")}</p>
  </>;
}
