// Analog face of the clock widget. Drawn as SVG in a 200 × 200 box, so it stays sharp at every size; colours come
// from the stylesheet (theme, accent). Seconds only tick while they are shown.
import { useEffect, useState } from "react";
import type { Widget } from "./types";
import { handAngles, zonedParts, zoneOffset } from "./featureConfig";
import { useProfile } from "./DeckContext";
import { locale, t } from "./i18n";

const numerals = Array.from({ length: 12 }, (_, i) => i + 1);

function Hand({ angle, kind, style }: { angle: number; kind: "hour" | "minute" | "second"; style: "classic" | "slim" | "bold" }) {
  const length = kind === "hour" ? 50 : kind === "minute" ? 72 : 78;
  if (kind === "second") return <g className="ac-second" transform={`rotate(${angle} 100 100)`}>
    <line x1="100" y1="118" x2="100" y2={100 - length} />
    <circle cx="100" cy="100" r="3.6" />
  </g>;
  const width = style === "bold" ? (kind === "hour" ? 9 : 7) : style === "slim" ? (kind === "hour" ? 3.6 : 2.6) : (kind === "hour" ? 6.5 : 4.5);
  return <g className={`ac-hand ac-${kind}`} transform={`rotate(${angle} 100 100)`}>
    {style === "classic"
      ? <path d={`M ${100 - width / 2} 108 L ${100 - width / 3} ${100 - length} L 100 ${100 - length - 4} L ${100 + width / 3} ${100 - length} L ${100 + width / 2} 108 Z`} />
      : <line x1="100" y1="110" x2="100" y2={100 - length} strokeWidth={width} strokeLinecap="round" />}
  </g>;
}

/** The face itself; also used as the live preview in the widget settings. */
export function AnalogFace({ date, config, showSeconds }: { date: Date; config: Widget["config"]; showSeconds: boolean }) {
  const face = config.clockFace ?? "classic";
  const numbers = config.clockNumbers ?? (face === "classic" ? "quarters" : "none");
  const hands = config.clockHands ?? "classic";
  const { h, m, s } = zonedParts(date, config.timeZone);
  const angle = handAngles(h, m, s);
  return <svg className={`analog-face face-${face}`} viewBox="0 0 200 200" role="img"
    aria-label={t("Analoguhr, {time}", { time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` })}>
    <circle className="ac-dial" cx="100" cy="100" r="96" />
    {face === "ring" && <>
      <circle className="ac-track" cx="100" cy="100" r="90" />
      <circle className="ac-progress" cx="100" cy="100" r="90" pathLength={60} strokeDasharray={`${m + s / 60} 60`} transform="rotate(-90 100 100)" />
    </>}
    {face === "classic" && Array.from({ length: 60 }, (_, i) => {
      const major = i % 5 === 0;
      return <line key={i} className={major ? "ac-tick major" : "ac-tick"} x1="100" y1={major ? 9 : 10} x2="100" y2={major ? 21 : 15} transform={`rotate(${i * 6} 100 100)`} />;
    })}
    {face === "minimal" && Array.from({ length: 12 }, (_, i) =>
      <line key={i} className={`ac-tick major ${i % 3 === 0 ? "quarter" : ""}`} x1="100" y1="10" x2="100" y2={i % 3 === 0 ? 26 : 20} transform={`rotate(${i * 30} 100 100)`} />)}
    {(face === "dots" || face === "ring") && Array.from({ length: 12 }, (_, i) =>
      <circle key={i} className={`ac-dot ${i % 3 === 0 ? "quarter" : ""}`} cx="100" cy={face === "ring" ? 22 : 14} r={i % 3 === 0 ? 4.2 : 2.4} transform={`rotate(${i * 30} 100 100)`} />)}
    {numbers !== "none" && numerals.filter((n) => numbers === "all" || n % 3 === 0).map((n) => {
      const a = (n * 30 - 90) * Math.PI / 180, r = face === "ring" ? 64 : face === "classic" ? 70 : 72;
      return <text key={n} className="ac-numeral" x={100 + Math.cos(a) * r} y={100 + Math.sin(a) * r} textAnchor="middle" dominantBaseline="central">{n}</text>;
    })}
    <Hand angle={angle.hour} kind="hour" style={hands} />
    <Hand angle={angle.minute} kind="minute" style={hands} />
    {showSeconds && <Hand angle={angle.second} kind="second" style={hands} />}
    <circle className="ac-cap" cx="100" cy="100" r={hands === "bold" ? 7 : 5} />
  </svg>;
}

/** Milliseconds until just after the next full second or minute (time zones differ by whole minutes only). */
export const msUntilNextTick = (now: number, step: number) => step - (now % step) + 5;

export function AnalogClock({ widget }: { widget: Widget }) {
  const profile = useProfile();
  const showSeconds = widget.config.showSeconds ?? false;
  const showDate = widget.config.showDate ?? true;
  const zone = widget.config.timeZone;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Wakes exactly at the next second (with seconds) or minute boundary and plans again from there, so the hands,
    // the digital time and the date change on time instead of up to 15 s late.
    const step = showSeconds ? 1000 : 60_000;
    let timer = 0;
    const plan = () => { timer = window.setTimeout(() => { setNow(new Date()); plan(); }, msUntilNextTick(Date.now(), step)); };
    plan();
    return () => window.clearTimeout(timer);
  }, [showSeconds]);
  const hour12 = profile.settings.clock24 === false;
  const digital = now.toLocaleTimeString(hour12 ? "en-US" : locale(), { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hour12, timeZone: zone });
  const date = now.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", timeZone: zone });
  const offset = zoneOffset(zone, now);
  const label = widget.config.zoneLabel || (zone ? zone.split("/").at(-1)!.replace(/_/g, " ") : "");
  return <div className={`analog-clock ${showDate || label ? "with-side" : ""}`}>
    <AnalogFace date={now} config={widget.config} showSeconds={showSeconds} />
    {(showDate || label) && <div className="analog-side">
      {label && <span className="analog-zone">{label}{offset && <small>{offset}</small>}</span>}
      <strong className="analog-digital">{digital}</strong>
      {showDate && <span className="analog-date">{date}</span>}
    </div>}
  </div>;
}
