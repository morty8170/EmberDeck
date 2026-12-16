// Direct controls of the read-only cards on a phone or tablet (lane L9i1, "Das Ding selbst ist der Knopf"): hardware,
// network, drives and batteries become tiles – every value a button that opens a sheet with its large history or its
// details; what does not fit the card becomes "+N" and opens a sheet with everything (the only place that scrolls, E8).
// Nothing is cut: a tile shows the value, the sheet the whole name and every detail. The weather card keeps its look and
// opens the hours and the next days (WeatherSheet). Failures stay visible: a note line above the tiles and in the sheet.
//
// Loaded only on a device whose card uses the direct controls (readOnlyDirectParts.ts, lazyPart.tsx); the PC's panel never
// loads it. Read-only: nothing here sends anything, so the preview shows the same.
import { useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Activity, AlertTriangle, ArrowDownToLine, ArrowUpToLine, Ban, Battery, Clock, CloudSun, HardDrive, Router, Unplug, Wifi, Zap } from "lucide-react";
import { CpuIcon, GpuIcon, RamIcon } from "../DeckIcons";
import { batteryBand, bytes, usedPercent, type BatteryDevice, type BatteryState, type Drive } from "../featureConfig";
import { graphicsTemperature, mainGpuLoad, processorTemperature, thresholdUnit } from "../hardware";
import { gpuSensorLabels, hardwareLabels } from "../hardwareNames";
import { language, locale, t } from "../i18n";
import { rate as netRate, rateUnitLabel } from "../network";
import { num } from "../numberFormat";
import { batteryName, connectionLabel, healthLabel, mediaLabel, providerLabel, rate as driveRate, typeIcons, typeLabel } from "../SystemWidgets";
import type { Sensor, Snapshot, Weather } from "../types";
import { weatherCondition } from "../weather";
import "../locales/en-direct-l9i1-sheet";
import { PlusChip, useFitCount } from "./direct/PlusChip";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./readOnlyDirect.css";

/** One value of a card as a tile. */
export interface InfoTile {
  id: string;
  /** Short name on the tile ("CPU", "C:", "Maus"). */
  label: string;
  /** The value as shown ("42"), and its unit ("%"). */
  value: string;
  unit?: string;
  /** What a screen reader says for the value, when more than value and unit ("318 GB frei"). */
  spoken?: string;
  /** 0–100: the tile's bar. */
  level?: number | null;
  tone?: "" | "warning" | "critical" | "offline" | "unavailable" | "stale";
  /** A state the value must not hide (a device away, a value missing or old, a warning): a short word on the tile in the
   * bar's place, with a symbol by its tone, so it is never told by colour or dimming alone. */
  state?: string;
  /** The state as the button's name says it after the value (default: `state`); null when `spoken` already says it. */
  stateSpoken?: string | null;
  icon?: ReactNode;
  /** The sheet's title for this value (the whole name) and its heading in the "+N" sheet. */
  title: string;
  detail: ReactNode;
}

/** A tile in CSS px at --font-scale 1 (useFitCount counts with it, readOnlyDirect.css draws it), and the gap between tiles.
 * 64 high: name, value and one line for the bar or the state. */
export const INFO_TILE = { width: 66, height: 64 } as const;
/** How wide a value is in digits (the unit is drawn smaller): the stylesheet sizes the value so it is never cut. */
const valueChars = (tile: InfoTile) => tile.value.length + (tile.unit ? tile.unit.length * 0.62 + 0.3 : 0);
/** A tile's name for screen readers: what, the value, its state if any, and that a tap shows the details. */
export function tileName(tile: InfoTile): string {
  const what = tile.label.replace(/:$/, ""), value = tile.spoken ?? [tile.value, tile.unit].filter(Boolean).join(" ");
  const state = tile.stateSpoken === undefined ? tile.state : tile.stateSpoken;
  return state ? t("{what}: {value}, {state} – Details zeigen", { what, value, state }) : t("{what}: {value} – Details zeigen", { what, value });
}
/** The symbol beside a tile's state word (by its tone). */
const stateIcons: Partial<Record<NonNullable<InfoTile["tone"]>, ComponentType<{ size?: number; strokeWidth?: number }>>> = {
  offline: Unplug, unavailable: Ban, stale: Clock, warning: AlertTriangle, critical: AlertTriangle,
};
function TileState({ tile }: { tile: InfoTile }) {
  const Icon = stateIcons[tile.tone ?? ""] ?? AlertTriangle;
  return <span className="info-tile-state" aria-hidden="true" style={{ "--chars": (tile.state!.length + 1.6).toFixed(1) } as CSSProperties}>
    <Icon size={11} strokeWidth={2} /><span>{tile.state}</span>
  </span>;
}
const GAP = 6;

/** The card's --font-scale (a tile grows with the text size). */
function useFontScale(ref: RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(1);
  // After every render on purpose: cheap, and the text size may change without this component changing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!ref.current) return;
    const next = parseFloat(getComputedStyle(ref.current).getPropertyValue("--font-scale")) || 1;
    setScale((before) => (before === next ? before : next));
  });
  return scale;
}

/**
 * The places of a tile list as at its body's own size (phone fit bench FF3). `listHeight`: the list's content height in
 * its CSS px, `zoom`: the body's level (remote.css zoom, remote/fitLevel.ts bodyLevels). Counted in a smaller level's
 * larger CSS px, more tiles would show than the larger level holds, and the body would stay at the smallest level; so the
 * places are in screen px, the unit useFitCount counts the list in on every level (levelZoom, fit fix FF4 – one
 * correction, not a second one here). A list lower than a tile at its own size still gets one row when a tile fits at
 * the smallest level (.7: the body steps down to it), else none ("+N" alone, its row only as high as the chip).
 */
export function tilePlaces(listHeight: number, tile: { width: number; height: number }, gap: number, zoom: number) {
  const own = listHeight * zoom;
  const height = own < tile.height && own / 0.7 >= tile.height ? own : tile.height;
  return { width: tile.width, height, gap };
}

const clampLevel = (level: number) => Math.max(0, Math.min(100, level));

/** The tiles of one card, "+N" for the rest, and the sheet of one value or of everything. */
export function InfoTiles({ kind, title, icon, tiles, note, onNote, extra }:
  { kind: string; title: string; icon: ReactNode; tiles: InfoTile[]; note?: string | null; onNote?: () => void; extra?: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const scale = useFontScale(list);
  // Read again on every render (useFitCount renders anew when the list changes size, e.g. on another level).
  const el = list.current, style = el && getComputedStyle(el);
  const zoom = el ? parseFloat(getComputedStyle(el.closest(".widget-body") ?? el).zoom) || 1 : 1;
  const place = tilePlaces(el && style ? el.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0) : 0,
    { width: INFO_TILE.width * scale, height: INFO_TILE.height * scale }, GAP, zoom);
  const { shown, hidden, capacity } = useFitCount(list, place, place.gap, tiles.length);
  // One place only: the last tile and "+N" share it (widgets/direct/PlusChip.tsx), the chip stays in the card.
  const shared = hidden > 0 && shown > 0 && shown + 1 > capacity;
  // A tile's id, or "*" for everything ("+N").
  const [open, setOpen] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const one = open && open !== "*" ? tiles.find((tile) => tile.id === open) : undefined;
  return <div className={`info-cards info-${kind}`}>
    {/* A failure or old data, whole (it wraps, never cut); with a way to its help where the card has one. */}
    {note && (onNote ? <button type="button" className="info-note" onClick={onNote}>{note} · {t("Details")}</button>
      : <small className="info-note" role="status">{note}</small>)}
    {/* "+N" alone (no tile fits): its row only as high as the chip, never past the list. */}
    <ul ref={list} className="info-tiles" style={shown === 0 ? { gridAutoRows: "auto" } : undefined}>
      {tiles.slice(0, shown).map((tile, i) => <li key={tile.id} className={shared && i === shown - 1 ? "info-tiles-last" : undefined}>
        <button type="button" className={`info-tile ${tile.tone ?? ""}`} data-tile={tile.id} aria-haspopup="dialog"
          aria-label={tileName(tile)} onClick={(event) => { opener.current = event.currentTarget; setOpen(tile.id); }}>
          <span className="info-tile-label" aria-hidden="true">{tile.icon}<span>{tile.label}</span></span>
          <strong aria-hidden="true" style={{ "--chars": valueChars(tile).toFixed(2) } as CSSProperties}>{tile.value}{tile.unit && <small>{tile.unit}</small>}</strong>
          {tile.state ? <TileState tile={tile} />
            : tile.level != null && <span className="info-bar" aria-hidden="true"><i style={{ width: `${clampLevel(tile.level)}%` }} /></span>}
        </button>
        {shared && i === shown - 1 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen("*")} />}
      </li>)}
      {hidden > 0 && !shared && <li><PlusChip ref={more} count={hidden} onOpen={() => setOpen("*")} /></li>}
    </ul>
    {open && (one || open === "*") && <WidgetSheet title={one ? one.title : title} icon={icon} returnFocus={one ? opener : more} onClose={() => setOpen(null)}>
      {note && <p className="info-note-full" role="status">{note}</p>}
      {one ? <div className="info-section">{one.detail}</div>
        : <>{tiles.map((tile) => <section key={tile.id} className="info-section"><h3>{tile.title}</h3>{tile.detail}</section>)}{extra}</>}
    </WidgetSheet>}
  </div>;
}

/** The large history of a value: the line, its lowest and highest value, how many readings. `range`: fixed bounds (a
 * percentage 0–100, a rate from 0), else its own lowest and highest value. */
function BigGraph({ values, format, range }: { values: number[]; format: (value: number) => string; range?: [number | null, number | null] }) {
  if (values.length < 2) return <p className="muted info-graph-empty">{t("Der Verlauf füllt sich, solange die Karte zu sehen ist.")}</p>;
  const low = Math.min(...values), high = Math.max(...values);
  const bottom = range?.[0] ?? low, top = Math.max(range?.[1] ?? high, high, bottom + 1e-9);
  const span = top - bottom || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${38 - ((v - bottom) / span) * 34}`).join(" ");
  return <figure className="info-graph">
    <div className="info-graph-plot" role="img" aria-label={t("Verlauf: Tiefstwert {min}, Höchstwert {max}", { min: format(low), max: format(high) })}>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,40 ${points} 100,40`} fill="currentColor" opacity="0.16" />
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="info-graph-max" aria-hidden="true">↑ {format(high)}</span>
      <span className="info-graph-min" aria-hidden="true">↓ {format(low)}</span>
    </div>
    <figcaption className="muted">{t("Verlauf der letzten {n} Messungen", { n: values.length })}</figcaption>
  </figure>;
}

/** The value large, as on the card. */
const Big = ({ value, unit }: { value: string; unit?: string }) =>
  <p className="info-big"><strong>{value}</strong>{unit && <small>{unit}</small>}</p>;

/** Facts as label and value; empty ones are left out. */
function Facts({ rows }: { rows: [string, ReactNode | null | undefined | false][] }) {
  const shown = rows.filter(([, value]) => value != null && value !== false && value !== "");
  if (!shown.length) return null;
  return <dl className="info-facts">{shown.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/* ===================================== Hardware ===================================== */
const whole = (value: number) => value.toLocaleString(locale(), { maximumFractionDigits: 0 });
const sensorValue = (sensor: Sensor) => sensor.value === null ? "—"
  : sensor.value.toLocaleString(locale(), { maximumFractionDigits: sensor.unit === "%" ? 0 : 1 });

/** `stale`: the PC's values are older than 10 s (every tile says "Veraltet"); `onNote`: the way to the failure's help (the
 * normal look's "Details"). */
export function SensorsDirect({ sensors, snapshot, samples, warning, hardwareNames, note, stale = false, onNote }: {
  sensors: Sensor[]; snapshot: Pick<Snapshot, "sensors" | "hardwareNames">; samples: Record<string, number[]>;
  warning?: number; hardwareNames: boolean; note: string | null; stale?: boolean; onNote?: () => void;
}) {
  const tiles = sensors.map((sensor): InfoTile => {
    const category = sensor.id === "windows/cpu/load" ? "CPU" : sensor.id === "windows/ram/load" ? "RAM" : mainGpuLoad(sensor) ? "GPU" : null;
    const Icon: ComponentType<{ size?: number; strokeWidth?: number }> = category === "CPU" ? CpuIcon : category === "RAM" ? RamIcon : category === "GPU" ? GpuIcon : Activity;
    const names = category ? hardwareLabels(category, sensor, snapshot, hardwareNames) : sensor.id.startsWith("/gpu-") ? gpuSensorLabels(sensor) : [t(sensor.name)];
    const label = category ?? names[names.length - 1];
    const title = category && names[0] !== category ? `${category} · ${names[0]}` : names[0];
    const temperature = category === "CPU" ? processorTemperature(snapshot.sensors) : category === "GPU" ? graphicsTemperature(snapshot.sensors, sensor.group) : undefined;
    const ramUsed = category === "RAM" ? snapshot.sensors.find((s) => s.id === "windows/ram/used")?.value : null;
    const ramTotal = category === "RAM" ? snapshot.sensors.find((s) => s.id === "windows/ram/total")?.value : null;
    const range = sensor.unit === "°C" && sensor.min != null && sensor.max != null ? sensor : temperature?.min != null && temperature.max != null ? temperature : null;
    const warm = sensor.value !== null && warning !== undefined && thresholdUnit(sensor.unit) && sensor.value >= warning;
    const value = sensorValue(sensor);
    const format = (v: number) => `${v.toLocaleString(locale(), { maximumFractionDigits: sensor.unit === "%" ? 0 : 1 })} ${sensor.unit}`.trim();
    const missing = sensor.value === null;
    return {
      id: sensor.id, label, title, value, unit: missing ? undefined : sensor.unit,
      level: sensor.unit === "%" && !missing ? sensor.value : null,
      // A missing value says so; an old one (the read hangs) is marked on every tile, never shown as current.
      spoken: missing ? t("Nicht verfügbar") : undefined,
      state: missing ? t("Kein Wert") : stale ? t("Veraltet") : warm ? t("Warnung") : undefined,
      stateSpoken: missing ? null : undefined,
      tone: missing ? "unavailable" : stale ? "stale" : warm ? "warning" : "",
      icon: <Icon size={14} strokeWidth={1.8} />,
      detail: <>
        <Big value={value} unit={sensor.value === null ? t("Nicht verfügbar") : sensor.unit} />
        <BigGraph values={samples[sensor.id] ?? []} format={format} range={sensor.unit === "%" ? [0, 100] : undefined} />
        <Facts rows={[
          [t("Temperatur"), temperature?.value != null && `${whole(temperature.value)} °C`],
          [t("Speicher"), ramUsed != null && ramTotal != null && `${num(ramUsed, 1)} / ${Math.round(ramTotal)} ${t("GB")}`],
          [range === sensor ? t("Seit dem Start") : t("Temperatur seit dem Start"), range && <span role="img" aria-label={t("Tiefstwert {min} °C, Höchstwert {max} °C", { min: whole(range.min!), max: whole(range.max!) })}>↓ {whole(range.min!)} · ↑ {whole(range.max!)}</span>],
          [t("Quelle"), sensor.group && sensor.group !== category && (hardwareNames || !category) ? sensor.group : null],
        ]} />
      </>,
    };
  });
  return <InfoTiles kind="sensors" title={t("Hardware")} icon={<Activity size={20} />} tiles={tiles} note={note} onNote={onNote} />;
}

/* ===================================== Network ===================================== */
type NetworkProps = { net: NonNullable<Snapshot["network"]>; history: { down: number[]; up: number[] }; unit: "mbit" | "mbyte" };
/** Download, upload and ping with their details. The network card keeps its normal look on a device (it fits a half
 * phone card, lane L4); each of the three values opens its sheet (NetworkSheet). */
function networkTiles({ net, history, unit }: NetworkProps): InfoTile[] {
  const rateUnit = rateUnitLabel(unit);
  const ping = net.pingInternet;
  const quality = ping == null ? "critical" : ping > 80 || (net.lossPercent ?? 0) > 5 ? "warning" : "";
  const format = (v: number) => `${netRate(v, unit)} ${rateUnit}`;
  const rateTile = (id: "down" | "up"): InfoTile => {
    const label = id === "down" ? t("Download") : t("Upload");
    const value = netRate(id === "down" ? net.downBytes : net.upBytes, unit);
    const Icon = id === "down" ? ArrowDownToLine : ArrowUpToLine;
    return { id, label, title: label, value, unit: rateUnit, icon: <Icon size={14} />,
      detail: <><Big value={value} unit={rateUnit} /><BigGraph values={history[id]} format={format} range={[0, null]} /></> };
  };
  const ms = (value: number | null | undefined) => value == null ? null : `${Math.round(value)} ms`;
  const pingTile: InfoTile = {
    id: "ping", label: t("Ping"), title: t("Verbindung"), value: ping == null ? "—" : String(Math.round(ping)), unit: ping == null ? undefined : "ms",
    tone: quality, icon: net.wireless ? <Wifi size={14} /> : <Router size={14} />,
    detail: <Facts rows={[
      [t("Ping (Internet)"), ms(ping) ?? "—"],
      [t("Ping (Router)"), ms(net.pingRouter)],
      [t("Verlust"), net.lossPercent != null && `${net.lossPercent} %`],
      [t("Verbindung"), net.wireless ? t("WLAN") : t("Kabel")],
      [t("Verbindungsgeschwindigkeit"), net.linkMbps != null && `${num(net.linkMbps, 0)} Mbit/s`],
    ]} />,
  };
  return [rateTile("down"), rateTile("up"), pingTile];
}
/** The sheet of one of the network card's values: the large history of a rate, or the connection's details. */
export function NetworkSheet({ which, returnFocus, onClose, ...props }: NetworkProps & { which: "down" | "up" | "ping"; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void }) {
  const tile = networkTiles(props).find((x) => x.id === which)!;
  return <WidgetSheet title={tile.title} icon={<Wifi size={20} />} returnFocus={returnFocus} onClose={onClose}>
    <div className="info-section">{tile.detail}</div>
  </WidgetSheet>;
}

/* ===================================== Drives ===================================== */
export function StorageDirect({ drives, warn, notes }: { drives: Drive[]; warn: number; notes: string[] }) {
  const lang = language();
  const tiles = drives.map((drive): InfoTile => {
    const used = usedPercent(drive);
    const name = drive.label || drive.model || mediaLabel(drive.media);
    return {
      // "318" with "GB" small: the free space whole even on a narrow tile; "frei" is in its name and in the sheet.
      id: drive.letter, label: drive.letter, title: `${drive.letter} ${name}`, value: bytes(drive.free, lang).split(" ")[0], unit: bytes(drive.free, lang).split(" ")[1],
      spoken: `${bytes(drive.free, lang)} ${t("frei")}`, level: used,
      // Above the card's warning level, or within 10 % of it: said in a word, not by colour alone.
      tone: used >= warn ? "critical" : used >= warn - 10 ? "warning" : "", icon: <HardDrive size={14} />,
      state: used >= warn ? t("Fast voll") : used >= warn - 10 ? t("Wird voll") : undefined,
      detail: <>
        <Big value={`${Math.round(used)} %`} unit={t("von {total}", { total: bytes(drive.total, lang) })} />
        <span className="info-bar large" aria-hidden="true"><i style={{ width: `${clampLevel(used)}%` }} /></span>
        <Facts rows={[
          [t("Frei"), bytes(drive.free, lang)],
          [t("Laufwerk"), [mediaLabel(drive.media), drive.model, drive.format].filter(Boolean).join(" · ")],
          [t("Lesen / Schreiben"), (drive.read != null || drive.write != null) && `↓ ${driveRate(drive.read)} · ↑ ${driveRate(drive.write)}`],
          [t("Temperatur"), drive.temperature != null && `${Math.round(drive.temperature)} °C`],
          [t("Zustand"), [healthLabel(drive.health), drive.life != null ? t("Lebensdauer {n} %", { n: Math.round(drive.life) }) : null].filter(Boolean).join(" · ")],
        ]} />
      </>,
    };
  });
  return <InfoTiles kind="storage" title={t("Laufwerke")} icon={<HardDrive size={20} />} tiles={tiles} note={notes[0] ?? null}
    extra={notes.length > 1 ? notes.slice(1).map((n) => <p key={n} className="muted info-note-full">{n}</p>) : undefined} />;
}

/* ===================================== Batteries ===================================== */
export function BatteriesDirect({ devices, warn, state }: { devices: BatteryDevice[]; warn: number; state: BatteryState }) {
  const failed = state.failedProviders?.length ? t("Nicht lesbar: {names}", { names: state.failedProviders.map(providerLabel).join(", ") }) : null;
  const tiles = devices.map((device): InfoTile => {
    const Icon = typeIcons[device.type] ?? typeIcons.other;
    const band = batteryBand(device.level, warn);
    const shownState = device.level == null ? t("Kein Akkuwert") : !device.connected ? t("Zuletzt {n} %", { n: device.level })
      : device.charging ? t("Lädt · {n} %", { n: device.level }) : `${device.approximate ? "≈ " : ""}${device.level} %`;
    const name = batteryName(device);
    // A device away keeps its last value: the tile says so ("Getrennt", the name "Zuletzt 73 %, nicht verbunden"), as
    // does a device without a value – never a plain number that reads as current.
    const away = !device.connected, none = device.level == null;
    return {
      id: device.id, label: name, title: name, value: none ? "—" : `${device.approximate ? "≈" : ""}${device.level}`,
      unit: none ? undefined : "%", level: device.level,
      spoken: none ? t("Kein Akkuwert") : away ? t("Zuletzt {n} %", { n: device.level! }) : undefined,
      // At or below the card's warning level: "Fast leer" in words; a half full device is no warning (its value says it).
      state: away ? t("Getrennt") : none ? t("Kein Wert") : band === "low" ? t("Fast leer") : undefined,
      stateSpoken: away ? t("nicht verbunden") : none ? null : undefined,
      tone: away ? "offline" : none ? "unavailable" : band === "low" ? "critical" : "",
      icon: device.charging ? <Zap size={14} /> : <Icon size={14} strokeWidth={1.8} />,
      detail: <>
        <Big value={shownState} />
        {device.level != null && <span className="info-bar large" aria-hidden="true"><i style={{ width: `${clampLevel(device.level)}%` }} /></span>}
        <Facts rows={[
          [t("Gerät"), device.name ? typeLabel(device.type) : null],
          [t("Verbindung"), [connectionLabel(device.connection), !device.connected ? t("nicht verbunden") : null].filter(Boolean).join(" · ")],
          [t("Quelle"), providerLabel(device.source)],
        ]} />
      </>,
    };
  });
  const unreadable = state.unsupported.length > 0 && <section className="info-section">
    <h3>{t("Gefunden, aber nicht lesbar")}</h3>
    <ul className="info-plain">{state.unsupported.map((u, index) => <li key={`${index}-${u.name}`}><strong>{u.name || t("Gerät")}</strong> · {t(u.reason)}</li>)}</ul>
  </section>;
  return <InfoTiles kind="batteries" title={t("Akkus")} icon={<Battery size={20} />} tiles={tiles} note={failed} extra={unreadable || undefined} />;
}

/* ===================================== Weather ===================================== */
/** The hours from now on and the next days (the weather card's tap with the direct controls). */
export function WeatherSheet({ weather, place, start, staleNote, returnFocus, onClose }: {
  weather: Weather; place: string; start: number; staleNote: string | null; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void;
}) {
  const data = weather.data;
  const hours = data.hourly.time.slice(start, start + 24);
  const condition = weatherCondition(data.current.weather_code, data.current.is_day !== 0);
  return <WidgetSheet title={place} subtitle={`${Math.round(data.current.temperature_2m)}° · ${t(condition.label)}`} icon={<CloudSun size={20} />}
    returnFocus={returnFocus} onClose={onClose}>
    {staleNote && <p className="info-note-full" role="status">{staleNote}</p>}
    <section className="info-section">
      <h3>{t("Nächste Stunden")}</h3>
      <ul className="info-hours">{hours.map((time, i) => {
        const temp = Math.round(data.hourly.temperature_2m[start + i]);
        const label = t(weatherCondition(data.hourly.weather_code?.[start + i] ?? 0).label);
        return <li key={time} className="info-hour" role="img" aria-label={`${time.slice(11, 16)}: ${temp}°, ${label}`} title={label}>
          <span aria-hidden="true">{time.slice(11, 16)}</span><strong aria-hidden="true">{temp}°</strong>
        </li>;
      })}</ul>
    </section>
    <section className="info-section">
      <h3>{t("Nächste Tage")}</h3>
      <ul className="info-days">{data.daily.time.map((day, i) => {
        const dayCondition = weatherCondition(data.daily.weather_code?.[i] ?? 0);
        const Icon = dayCondition.icon;
        return <li key={day} className="info-day">
          <span>{new Date(day + "T12:00:00").toLocaleDateString(locale(), { weekday: "long" })}</span>
          <span className="info-day-sky"><Icon size={18} aria-hidden="true" />{t(dayCondition.label)}</span>
          <strong>{Math.round(data.daily.temperature_2m_min[i])}° / {Math.round(data.daily.temperature_2m_max[i])}°</strong>
        </li>;
      })}</ul>
    </section>
    <p className="muted info-source">{t("Wetterdaten: Open-Meteo · CC BY 4.0")}</p>
  </WidgetSheet>;
}
