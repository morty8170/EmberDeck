// The read-only cards on a phone or tablet (lane L9i1, "Das Ding selbst ist der Knopf"): drives and batteries are cells with a
// value and a bar that fill the card at every size (direct/LevelCells.tsx), each opening a sheet with its details; the
// network card's cells (NetworkCells.tsx) open their large history, the ping with the connection's details, the weather
// card its hours and the next days. The sheets are the only place that scrolls (E8).
//
// Loaded only on a device whose card uses the direct controls (readOnlyDirectParts.ts, lazyPart.tsx); the PC's panel never
// loads it. Read-only: nothing here sends anything, so the preview shows the same.
import type { ReactNode, RefObject } from "react";
import { Battery, CloudSun, HardDrive, Wifi } from "lucide-react";
import { batteryBand, bytes, usedPercent, type BatteryDevice, type BatteryState, type Drive, type StorageDetail } from "../featureConfig";
import { language, locale, t } from "../i18n";
import { rate as netRate, rateUnitLabel } from "../network";
import { num, percent } from "../numberFormat";
import { batteryName, connectionLabel, healthLabel, mediaLabel, providerLabel, rate as driveRate, temperatureHint, typeIcons, typeLabel } from "../SystemWidgets";
import type { Snapshot, Weather } from "../types";
import { degrees, forecastHour, weatherAhead, weatherCondition } from "../weather";
import "../locales/en-direct-l9i1-sheet";
import { LevelCells, type LevelItem } from "./direct/LevelCells";
import type { NetworkHistory } from "./NetworkCells";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./readOnlyDirect.css";

const clampLevel = (level: number) => Math.max(0, Math.min(100, level));

/** The large history of a value: the line, its lowest and highest value, how many readings. `range`: fixed bounds (a
 * percentage 0–100, a rate from 0), else its own lowest and highest value. */
export function BigGraph({ values, format, range }: { values: number[]; format: (value: number) => string; range?: [number | null, number | null] }) {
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
export const Big = ({ value, unit }: { value: string; unit?: string }) =>
  <p className="info-big"><strong>{value}</strong>{unit && <> <small>{unit}</small></>}</p>;

/** Facts as label and value; empty ones are left out. */
export function Facts({ rows }: { rows: [string, ReactNode | null | undefined | false][] }) {
  const shown = rows.filter(([, value]) => value != null && value !== false && value !== "");
  if (!shown.length) return null;
  return <dl className="info-facts">{shown.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/* ===================================== Network ===================================== */
type NetworkProps = { net: NonNullable<Snapshot["network"]>; history: NetworkHistory; unit: "mbit" | "mbyte" };
/** What the network card's cells open (NetworkCells.tsx): the value with its large history, the ping with the connection's
 * details too. */
export function NetworkSheet({ which, net, history, unit, returnFocus, onClose }: NetworkProps & { which: "down" | "up" | "ping"; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void }) {
  const rateUnit = rateUnitLabel(unit), ping = net.pingInternet, ms = (value: number | null | undefined) => value == null ? null : `${Math.round(value)} ms`;
  return <WidgetSheet title={which === "ping" ? t("Verbindung") : which === "down" ? t("Download") : t("Upload")} icon={<Wifi size={20} />} returnFocus={returnFocus} onClose={onClose}>
    <div className="info-section">{which === "ping" ? <>
      {ping != null && <><Big value={String(Math.round(ping))} unit="ms" /><BigGraph values={history.ping} format={(v) => ms(v)!} range={[0, null]} /></>}
      <Facts rows={[
        [t("Ping (Internet)"), ms(ping) ?? "—"],
        [t("Ping (Router)"), ms(net.pingRouter)],
        [t("Verlust"), net.lossPercent != null && percent(net.lossPercent)],
        [t("Verbindung"), net.wireless ? t("WLAN") : t("Kabel")],
        [t("Verbindungsgeschwindigkeit"), net.linkMbps != null && `${num(net.linkMbps, 0)} Mbit/s`],
      ]} />
    </> : <>
      <Big value={netRate(which === "down" ? net.downBytes : net.upBytes, unit)} unit={rateUnit} />
      <BigGraph values={history[which]} format={(v) => `${netRate(v, unit)} ${rateUnit}`} range={[0, null]} />
    </>}</div>
  </WidgetSheet>;
}

/* ===================================== Drives ===================================== */
export function StorageDirect({ drives, warn, details, error }: { drives: Drive[]; warn: number; details: readonly StorageDetail[]; error?: string | null }) {
  const lang = language();
  const items = drives.map((drive): LevelItem => {
    const used = usedPercent(drive), full = Math.round(used), kind = mediaLabel(drive.media);
    const free = bytes(drive.free, lang), total = bytes(drive.total, lang), [value, unit] = free.split(" ");
    const name = drive.label || drive.model || kind;
    const heat = drive.temperature != null && `${Math.round(drive.temperature)} °C`, cold = temperatureHint([drive]);
    const life = drive.life != null && t("Lebensdauer {n}\u00a0%", { n: Math.round(drive.life) });
    const speed = drive.read != null || drive.write != null ? [`↓ ${driveRate(drive.read)}`, `↑ ${driveRate(drive.write)}`] : [];
    // What the PC's card is set to show: a warning first, then what the bar does not say anyway.
    const health = details.includes("health") && healthLabel(drive.health), bad = drive.health === "warning" || drive.health === "unhealthy";
    return {
      id: drive.letter, letter: drive.letter, icon: HardDrive, name: kind, title: `${drive.letter} ${name}`,
      value, unit, tail: t("frei"), spoken: `${free} ${t("frei")}`, level: used,
      // Above the card's warning level, or within 10 % of it: said in a word, not by colour alone.
      ...(used >= warn ? { tone: "critical", mark: "alert", state: t("Fast voll") } : used >= warn - 10 ? { tone: "warning", mark: "alert", state: t("Wird voll") } : {}),
      facts: [bad && health, details.includes("temp") && heat, t("von {total}", { total }), t("{used} % belegt", { used: full }), ...details.includes("speed") ? speed : [],
        !bad && health, details.includes("health") && life, drive.model].filter(Boolean) as string[],
      detail: <>
        <Big value={percent(full)} unit={t("von {total}", { total })} />
        <span className="info-bar large" aria-hidden="true"><i style={{ width: `${clampLevel(used)}%` }} /></span>
        <Facts rows={[
          [t("Frei"), free],
          [t("Laufwerk"), [kind, drive.model, drive.format].filter(Boolean).join(" · ")],
          [t("Lesen / Schreiben"), speed.join(" · ")],
          [t("Temperatur"), heat],
          [t("Zustand"), [healthLabel(drive.health), life].filter(Boolean).join(" · ")],
        ]} />
        {cold && <p className="muted info-note-full">{cold}</p>}
      </>,
    };
  });
  return <LevelCells title={t("Laufwerke")} icon={<HardDrive size={20} />} items={items} note={error ? [t(error), t("Angaben unvollständig"), t("Ohne Details"), ""] : null} />;
}

/* ===================================== Batteries ===================================== */
export function BatteriesDirect({ devices, warn, state }: { devices: BatteryDevice[]; warn: number; state: BatteryState }) {
  const items = devices.map((device): LevelItem => {
    const { level, charging } = device;
    const band = batteryBand(level, warn), name = batteryName(device), kind = typeLabel(device.type), way = connectionLabel(device.connection);
    const now = level == null ? t("Kein Akkuwert") : !device.connected ? t("Zuletzt {n} %", { n: level }) : charging ? t("Lädt · {n} %", { n: level }) : `${device.approximate ? "≈ " : ""}${percent(level)}`;
    // A device away keeps its last value: its cell says so ("Getrennt", the name "Zuletzt 73 %, Getrennt"), as does a
    // device without a value – never a plain number that reads as current. A half full one is no warning.
    const away = !device.connected, none = level == null;
    return {
      id: device.id, icon: typeIcons[device.type] ?? typeIcons.other, name: kind, title: name,
      value: none ? "—" : `${device.approximate ? "≈" : ""}${level}`, unit: none ? undefined : "%", level,
      spoken: none ? t("Kein Wert") : away ? t("Zuletzt {n} %", { n: level }) : undefined,
      tone: away || none ? "old" : band === "low" ? "critical" : band === "mid" ? "half" : "good",
      ...(away ? { mark: "away", state: t("Getrennt") } : none ? { mark: "none", state: t("Kein Wert") } : charging ? { mark: "charging", state: t("Lädt") }
        : band === "low" ? { mark: "alert", state: t("Fast leer") } : {}),
      facts: device.name ? [name, way] : [way],
      detail: <>
        <Big value={now} />
        {!none && <span className="info-bar large" aria-hidden="true"><i style={{ width: `${clampLevel(level)}%` }} /></span>}
        <Facts rows={[
          [t("Gerät"), device.name ? kind : null],
          [t("Verbindung"), [way, away ? t("nicht verbunden") : null].filter(Boolean).join(" · ")],
          [t("Quelle"), providerLabel(device.source)],
        ]} />
      </>,
    };
  });
  const failed = state.failedProviders?.map(providerLabel).join(", "), unread = state.unsupported.length;
  const unreadable = unread > 0 && <section className="info-section">
    <h3>{t("Gefunden, aber nicht lesbar")}</h3>
    <ul className="info-plain">{state.unsupported.map((u, index) => <li key={`${index}-${u.name}`}><strong>{u.name || t("Gerät")}</strong> · {t(u.reason)}</li>)}</ul>
  </section>;
  return <LevelCells title={t("Akkus")} icon={<Battery size={20} />} items={items} extra={unreadable}
    note={failed ? [t("Nicht lesbar: {names}", { names: failed }), t("Lesefehler"), t("Fehler"), ""] : null}
    quiet={unread ? [unread === 1 ? t("Ein weiteres Gerät nicht lesbar") : t("{n} weitere Geräte nicht lesbar", { n: unread }), t("{n} nicht lesbar", { n: unread })] : null} />;
}

/* ===================================== Weather ===================================== */
/** The hours from now on and the next days (the weather card's tap with the direct controls). `at`: the time at the
 * weather's place; `hour12`: hours as "3 PM". */
export function WeatherSheet({ weather, place, at, hour12, staleNote, returnFocus, onClose }: {
  weather: Weather; place: string; at: string; hour12: boolean; staleNote: string | null; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void;
}) {
  const { current } = weather.data, { hours, days } = weatherAhead(weather.data, at);
  return <WidgetSheet title={place || t("Wetter")} subtitle={`${degrees(current.temperature_2m)} · ${t(weatherCondition(current.weather_code, current.is_day !== 0).label)}`} icon={<CloudSun size={20} />}
    returnFocus={returnFocus} onClose={onClose}>
    {staleNote && <p className="info-note-full" role="status">{staleNote}</p>}
    <section className="info-section">
      <h3>{t("Nächste Stunden")}</h3>
      <ul className="info-hours">{hours.map(({ time, temp, code, day }) => {
        const { label, icon: Icon } = weatherCondition(code, day), hour = forecastHour(time, hour12);
        return <li key={time} className="info-hour" role="img" aria-label={`${hour}: ${degrees(temp)}, ${t(label)}`} title={t(label)}>
          <span aria-hidden="true">{hour}</span><Icon size={20} aria-hidden="true" /><strong aria-hidden="true">{degrees(temp)}</strong>
        </li>;
      })}</ul>
    </section>
    <section className="info-section">
      <h3>{t("Nächste Tage")}</h3>
      <ul className="info-days">{days.map(({ date, low, high, code }, i) => {
        const { label, icon: Icon } = weatherCondition(code);
        return <li key={date} className="info-day">
          <span>{i === 0 ? t("Heute") : new Date(date + "T12:00:00").toLocaleDateString(locale(), { weekday: "long" })}</span>
          <span className="info-day-sky"><Icon size={18} aria-hidden="true" />{t(label)}</span>
          <strong>{degrees(low)} / {degrees(high)}</strong>
        </li>;
      })}</ul>
    </section>
    <p className="muted info-source">{t("Wetterdaten: Open-Meteo · CC BY 4.0")}</p>
  </WidgetSheet>;
}
