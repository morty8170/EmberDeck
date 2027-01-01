// The clock screen saver of a phone or tablet with a design or info lines (0.34, DeviceLayout.standby): a clock in one of
// the clock designs (ClockFace, the same as the clock widget), dimmed, and below it on request the date, the weather and
// the next appointment from Home Assistant, in the words and marks of the Standby page (standby/standbyParts.tsx). Data
// lines show only with the device's data areas (weather; Home Assistant and calendar), and only what the PC answers: nothing
// is guessed. They are read while the saver shows (the weather every 15 minutes, useWeather.ts; the appointments every 5),
// never before. Without a design and lines the saver stays the plain dim time of before (Standby.tsx). The PC draws the same
// panel as the device's preview, with the device's data areas. The clock and the date are the device's own; what the lines say about
// the PC's times is counted on the PC's clock (hostClock.ts).
import type { CSSProperties } from "react";
import { CalendarDays } from "lucide-react";
import { ClockFace } from "../clock/ClockFace";
import { withDesign, type ClockDesign } from "../clock/clockConfig";
import { useProfile } from "../DeckContext";
import { dayLabel } from "../extraWidgets";
import { thereAt } from "../hostClock";
import { locale, t } from "../i18n";
import { saidAt } from "../clock/clockTime";
import { appointmentWords, Sky } from "../standby/standbyParts";
import { appointmentLine } from "../standby/standbyRules";
import { appointmentsOf, useCalendar } from "../useCalendar";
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

/** `scopes`: the device's data areas when the PC draws the saver for it (the preview there); on the device its link's. */
export function SaverPanel({ look, time, shift, scopes: given }: { look: SaverLook; time: Date; shift: { x: number; y: number }; scopes?: readonly Scope[] }) {
  const linked = useLinkState()?.scopes ?? null;
  const lines = saverLines(look, given ?? linked), hour12 = useProfile().settings.clock24 === false, now = thereAt(time.getTime());
  return <div className="remote-saver-panel standby-tones" style={{ translate: `${shift.x * 4}px ${shift.y * 4}px` } as CSSProperties}>
    {look.clockDesign
      ? <div className="remote-saver-face"><ClockFace config={withDesign({ showDate: false }, look.clockDesign)} /></div>
      : <time className="saver-time">{saidAt(time.getTime(), hour12)}</time>}
    {(lines.date || lines.weather || lines.calendar) && <div className="remote-saver-info">
      {lines.date && <span>{time.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</span>}
      {lines.weather && <Sky now={now} hour12={hour12} />}
      {lines.calendar && <SaverAppointment now={now} hour12={hour12} />}
    </div>}
  </div>;
}

/** The next appointment of the Home Assistant calendars, also one of the coming days. */
function SaverAppointment({ now, hour12 }: { now: number; hour12: boolean }) {
  const events = appointmentsOf(useCalendar()), said = (at: number) => saidAt(at, hour12);
  const line = appointmentLine(events, now, false), later = !line && events?.filter(({ start }) => start > now).sort((a, b) => a.start - b.start)[0];
  const [when, what, more] = line ? appointmentWords(line, said) : later ? [[dayLabel(new Date(later.start)), !later.allDay && said(later.start)].filter(Boolean).join(" "), later.title || t("Termin"), ""] : [];
  return what ? <span className="saver-date"><CalendarDays aria-hidden="true" /><time>{when}</time> <strong>{what}</strong>{more && <small> {more}</small>}</span> : null;
}
