// The clock screen saver of a phone or tablet with a design or info lines (0.34, DeviceLayout.standby): a clock in one of
// the clock designs (ClockFace, the same as the clock widget), dimmed, and below it on request the date, the weather and
// the next appointment from Home Assistant. Data lines show only with the device's data areas (weather; Home Assistant
// and calendar), and only what the PC answers: nothing is guessed. They are read while the saver shows (the weather every
// 15 minutes, the appointments every 5), never before. Without a design and lines the saver stays the plain dim time of
// before (Standby.tsx). The device centre draws the same panel as its preview, with the device's data areas.
import { useEffect, useState, type CSSProperties } from "react";
import { CalendarDays } from "lucide-react";
import { ClockFace } from "../clock/ClockFace";
import { withDesign, type ClockDesign } from "../clock/clockConfig";
import { eventTime } from "../calendarTime";
import { useDeckActions, useProfile } from "../DeckContext";
import { dayLabel, type CalendarEvent } from "../extraWidgets";
import { locale, t } from "../i18n";
import { weatherCondition, usableWeather } from "../weather";
import { deviceArgs } from "../widgetContext";
import type { Scope } from "./scopes";
import { useLinkState } from "./useLink";
import "./saverPanel.css";

export interface SaverLook { clockDesign?: ClockDesign; infoDate?: boolean; infoWeather?: boolean; infoCalendar?: boolean }

/** The info lines the device may show: the date always, the weather with the data area Weather, the next appointment
 * with Home Assistant and Calendar. Unknown areas (no answer from the PC yet) show nothing. */
export function saverLines(look: SaverLook, scopes: readonly Scope[] | null): { date: boolean; weather: boolean; calendar: boolean } {
  const has = (scope: Scope) => !!scopes?.includes(scope);
  return { date: !!look.infoDate, weather: !!look.infoWeather && has("weather"), calendar: !!look.infoCalendar && has("homeAssistant") && has("calendar") };
}

/** `scopes`: the device's data areas when the PC draws the saver for it (the device centre's preview); on the device its
 * link's. */
export function SaverPanel({ look, time, shift, scopes: given }: { look: SaverLook; time: Date; shift: { x: number; y: number }; scopes?: readonly Scope[] }) {
  const linked = useLinkState()?.scopes ?? null;
  const lines = saverLines(look, given ?? linked);
  return <div className="remote-saver-panel" style={{ translate: `${shift.x * 4}px ${shift.y * 4}px` } as CSSProperties}>
    {look.clockDesign
      ? <div className="remote-saver-face"><ClockFace config={withDesign({ showDate: false }, look.clockDesign)} /></div>
      : <time className="saver-time">{time.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</time>}
    {(lines.date || lines.weather || lines.calendar) && <ul className="remote-saver-info">
      {lines.date && <li>{time.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</li>}
      {lines.weather && <SaverWeather />}
      {lines.calendar && <SaverAppointment time={time} />}
    </ul>}
  </div>;
}

/** Temperature and sky at the PC's weather place (the PC reads its saved place itself). */
function SaverWeather() {
  const { run } = useDeckActions();
  const place = useProfile().settings.weather;
  const [line, setLine] = useState<{ text: string; Icon: ReturnType<typeof weatherCondition>["icon"] } | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const result = await run("weather.read", deviceArgs(null, place), { quiet: true });
      if (!live) return;
      if (!usableWeather(result)) { setLine(null); return; }
      const current = result.data.current;
      const condition = weatherCondition(current.weather_code, current.is_day !== 0);
      setLine({ text: `${Math.round(current.temperature_2m)}° · ${t(condition.label)}`, Icon: condition.icon });
    };
    void load();
    const timer = window.setInterval(() => void load(), 900_000);
    return () => { live = false; window.clearInterval(timer); };
    // The place is the PC's: a device sends none (deviceArgs), so its projected copy does not matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  if (!line) return null;
  const Icon = line.Icon;
  return <li><Icon size={20} aria-hidden="true" />{line.text}</li>;
}

/** The next appointment of the Home Assistant calendars that has not ended yet. */
function SaverAppointment({ time }: { time: Date }) {
  const { run } = useDeckActions();
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void run("ha.events", deviceArgs(null, { days: 7 }), { quiet: true }).then((result) => {
      if (!live) return;
      const list = Array.isArray(result) ? result : result?.events;
      setEvents(Array.isArray(list) ? list : null);
    });
    load();
    const timer = window.setInterval(load, 300_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [run]);
  const now = time.getTime();
  const next = events?.filter((e) => eventTime(e.end, e.allDay) > now).sort((a, b) => eventTime(a.start, a.allDay) - eventTime(b.start, b.allDay))[0];
  if (!next) return null;
  const start = new Date(eventTime(next.start, next.allDay));
  const when = next.allDay ? dayLabel(start) : `${dayLabel(start)} ${start.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`;
  return <li><CalendarDays size={20} aria-hidden="true" />{`${when} · ${next.title || t("Termin")}`}</li>;
}
