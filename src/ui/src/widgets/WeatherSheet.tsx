// The weather sheet: what a tap on the weather card of a phone or tablet opens (WeatherCard.tsx). In its head the weather
// now, below it the hours as one row to swipe and a line for each day with its span of temperatures (weatherOutlook.ts).
// The row moves with the finger, the wheel, the arrow keys and, where there is a mouse, the arrows at its ends; it rests on
// a whole column and never takes the sheet or the page along. What the answer does not say (weather kept from an older
// version) is left out. Loaded with the first weather card on a device (readOnlyDirectParts.ts); sends nothing.
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, Sunrise, Sunset } from "lucide-react";
import { locale, t } from "../i18n";
import { percent } from "../numberFormat";
import type { Weather } from "../types";
import { degrees, forecastHour, weatherAhead, weatherCondition, type AheadDay } from "../weather";
import "../locales/en-direct-l9i1-sheet";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { daySpans, forecastTime, hourColumns, temperatureColours, type HourColumn } from "./weatherOutlook";
import "./weatherSheet.css";

const rainSaid = (rain: number | undefined) => rain !== undefined && t("Regenwahrscheinlichkeit {n} %", { n: rain });
const spanSaid = (day: AheadDay | undefined) => day && t("Höchstwert {high}, Tiefstwert {low}", { high: degrees(day.high), low: degrees(day.low) });
/** One sentence for a screen reader, without what is not there. */
const sentence = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(", ");

/** `at`: the time at the weather's place; `hour12`: times as "3 PM". */
export function WeatherSheet({ weather, place, at, hour12, staleNote, returnFocus, onClose }: {
  weather: Weather; place: string; at: string; hour12: boolean; staleNote: string | null; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void;
}) {
  const { current, current_units: units } = weather.data, { days } = weatherAhead(weather.data, at), today = days.at(0);
  const { label, icon: Icon } = weatherCondition(current.weather_code, current.is_day !== 0), felt = current.apparent_temperature;
  const temp = degrees(current.temperature_2m), feels = typeof felt === "number" && t("Gefühlt {temp}", { temp: degrees(felt) });
  return <WidgetSheet className="weather-sheet" title={place || t("Wetter")} subtitle={sentence(temp, t(label), feels, spanSaid(today))} returnFocus={returnFocus} onClose={onClose}
    headerExtra={<div className="wxs-now" aria-hidden="true">
      <Icon /><strong>{temp}</strong>
      <div>
        <b>{t(label)}</b>
        <p>{feels && <span>{feels}</span>}{today && <span><ArrowUp />{degrees(today.high)}<ArrowDown />{degrees(today.low)}</span>}</p>
      </div>
    </div>}>
    {staleNote && <p className="wxs-note" role="status">{staleNote}</p>}
    <div className="wxs-parts">
      <Hours columns={hourColumns(weather.data, at)} hour12={hour12} />
      <Days days={days} now={current.temperature_2m} unit={units?.temperature_2m} />
      <p className="wxs-source">{t("Wetterdaten: Open-Meteo · CC BY 4.0")}</p>
    </div>
  </WidgetSheet>;
}

const calm = (el: Element) => !!el.closest(".reduce-motion") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

function Hours({ columns, hour12 }: { columns: readonly HourColumn[]; hour12: boolean }) {
  const row = useRef<HTMLDivElement>(null), [more, setMore] = useState("");
  /** Where the row is moving to, so that quick steps add up; forgotten once it rests. */
  const goal = useRef<number | null>(null), rest = useRef(0);
  const measure = () => {
    const el = row.current;
    if (!el) return;
    setMore([el.scrollLeft > 2 && "left", el.scrollLeft + el.clientWidth < el.scrollWidth - 2 && "right"].filter(Boolean).join(" "));
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => { goal.current = null; }, 160);
  };
  const width = () => row.current?.querySelector("li")?.getBoundingClientRect().width || 0;
  const go = (steps: number) => {
    const el = row.current, column = width();
    if (!el || !column) return;
    const to = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, Math.round((goal.current ?? el.scrollLeft) / column + steps) * column));
    goal.current = to;
    el.scrollTo({ left: to, behavior: calm(el) ? "auto" : "smooth" });
  };
  const turn = (page: 1 | -1) => go(page * Math.max(1, Math.floor((row.current?.clientWidth ?? 0) / (width() || 1)) - 1));
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let turned = 0;
    // The wheel turns the row while it has more that way, then the sheet: a notch by one hour at least, a touchpad's small
    // steps add up. A native listener: React's is passive.
    const wheel = (event: WheelEvent) => {
      const { deltaX, deltaY } = event, far = Math.abs(deltaY), column = width(), at = goal.current ?? el.scrollLeft;
      if (!column || event.ctrlKey || event.shiftKey || Math.abs(deltaX) >= far || (deltaY < 0 ? at <= 1 : at >= el.scrollWidth - el.clientWidth - 1)) return;
      event.preventDefault();
      const steps = event.deltaMode || far >= 40 ? Math.sign(deltaY) * Math.max(1, Math.round(far / column)) : Math.trunc((turned += deltaY) / column);
      if (steps) { turned = 0; go(steps); }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    const size = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    size?.observe(el);
    measure();
    return () => { el.removeEventListener("wheel", wheel); size?.disconnect(); window.clearTimeout(rest.current); };
  }, []);
  const key = (event: KeyboardEvent) => {
    const steps = ({ ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 } as Record<string, number>)[event.key];
    if (!steps) return;
    event.preventDefault();
    go(steps);
  };
  return <section className="wxs-hours" data-more={more || undefined}>
    <h3 className="sr-only">{t("Nächste Stunden")}</h3>
    <div ref={row} className="wxs-row" role="group" aria-label={t("Nächste Stunden")} tabIndex={0} onScroll={measure} onKeyDown={key}>
      <ul>{columns.map((column) => <Column key={column.kind === "now" ? "now" : `${column.kind} ${column.time}`} column={column} hour12={hour12} />)}</ul>
    </div>
    {/* For a mouse only (weatherSheet.css, which also turns the right one round); the keyboard moves the row itself. */}
    {([["left", -1, t("Frühere Stunden")], ["right", 1, t("Spätere Stunden")]] as const).map(([side, page, name]) =>
      <button key={side} type="button" className="wxs-go" data-side={side} tabIndex={-1} aria-label={name} onMouseDown={(e) => e.preventDefault()} onClick={() => turn(page)}><ChevronLeft aria-hidden="true" /></button>)}
  </section>;
}

function Column({ column, hour12 }: { column: HourColumn; hour12: boolean }) {
  if (column.kind === "sunrise" || column.kind === "sunset") {
    const rise = column.kind === "sunrise", time = forecastTime(column.time, hour12), said = rise ? t("Sonnenaufgang") : t("Sonnenuntergang"), Icon = rise ? Sunrise : Sunset;
    return <li className="wxs-hour" data-sun title={said}>
      <span className="sr-only">{`${time}: ${said}`}</span>
      <div aria-hidden="true"><span>{time}</span><Icon /><i /><small>{rise ? t("Aufgang") : t("Untergang")}</small></div>
    </li>;
  }
  const { label, icon: Icon } = weatherCondition(column.code, column.day), now = column.kind === "now", time = now ? t("Jetzt") : forecastHour(column.time, hour12), temp = degrees(column.temp);
  return <li className="wxs-hour" data-now={now || undefined} title={t(label)}>
    <span className="sr-only">{`${time}: ${sentence(temp, t(label), rainSaid(column.rain))}`}</span>
    <div aria-hidden="true"><span>{time}</span><Icon /><i>{column.rain !== undefined && percent(column.rain)}</i><strong>{temp}</strong></div>
  </li>;
}

function Days({ days, now, unit }: { days: readonly AheadDay[]; now: number; unit?: string }) {
  const spans = daySpans(days, now);
  return <section className="wxs-days">
    <h3 className="sr-only">{t("Nächste Tage")}</h3>
    <ul>{days.map((day, i) => {
      const { label, icon: Icon } = weatherCondition(day.code), { start, length, now: mark } = spans[i], date = new Date(`${day.date}T12:00:00`);
      const name = (weekday: "short" | "long") => i === 0 ? t("Heute") : date.toLocaleDateString(locale(), { weekday });
      return <li key={day.date} className="wxs-day" title={t(label)}>
        <span className="sr-only">{`${name("long")}: ${sentence(t(label), rainSaid(day.rain), spanSaid(day))}`}</span>
        <div aria-hidden="true">
          <span>{name("short")}</span><Icon /><i>{day.rain !== undefined && percent(day.rain)}</i>
          <span className="wxs-low">{degrees(day.low)}</span>
          <span className="wxs-bar"><b style={{ left: `min(${start}%, 100% - .4em)`, width: `max(.4em, ${length}%)`, background: temperatureColours(day.low, day.high, unit) }} />{mark !== undefined && <em style={{ left: `${mark}%` }} />}</span>
          <strong>{degrees(day.high)}</strong>
        </div>
      </li>;
    })}</ul>
  </section>;
}
