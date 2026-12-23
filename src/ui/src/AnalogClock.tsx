// Analog design of the clock (clock/ClockFace.tsx). Drawn as SVG in a 200 × 200 box, so it stays sharp at every size;
// colours come from the stylesheet (theme, accent, the clock's own colour). Seconds only tick while they are shown.
// Faces: classic, minimal, ring and dots (0.23), orbit (hours and minutes as planets on their orbits) and sector (the
// current hour's twelfth of the dial lights up) since 0.34.
import { useRef, type CSSProperties } from "react";
import { zoneOffset, handAngles, zonedParts } from "./featureConfig";
import { t } from "./i18n";
import type { ClockFace, ClockOptions } from "./clock/clockConfig";
import { dateSteps, dateText, timeText, zoneName } from "./clock/clockTime";
import { even, faceSteps, planFace } from "./clock/facePlan";
import { emOf, placeOf, Planned, saidTime, useFaceBox, usePlan } from "./clock/useFacePlan";
import { useClockTick } from "./clock/useClockTick";
import { faceLook } from "./clock/faceLook";

export { msUntilNextTick } from "./clock/useClockTick";

const numerals = Array.from({ length: 12 }, (_, i) => i + 1);
type HandStyle = ClockOptions["hands"];

function Hand({ angle, kind, style }: { angle: number; kind: "hour" | "minute" | "second"; style: HandStyle }) {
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

/** A point `r` from the centre at `degrees` (0 = 12 o'clock, clockwise). */
const at = (degrees: number, r: number) => { const a = degrees * Math.PI / 180; return { x: 100 + Math.sin(a) * r, y: 100 - Math.cos(a) * r }; };
const f = (n: number) => Math.round(n * 100) / 100;

/** The twelfth of the dial between hour `i` and `i + 1`, a ring segment from r 20 to 84. */
function sectorPath(i: number) {
  const a0 = i * 30, a1 = a0 + 30, inner = 20, outer = 84;
  const p = [at(a0, inner), at(a0, outer), at(a1, outer), at(a1, inner)];
  return `M ${f(p[0].x)} ${f(p[0].y)} L ${f(p[1].x)} ${f(p[1].y)} A ${outer} ${outer} 0 0 1 ${f(p[2].x)} ${f(p[2].y)} L ${f(p[3].x)} ${f(p[3].y)} A ${inner} ${inner} 0 0 0 ${f(p[0].x)} ${f(p[0].y)} Z`;
}

export interface AnalogFaceProps {
  date: Date;
  face: ClockFace;
  numbers: ClockOptions["numbers"];
  hands: HandStyle;
  zone?: string;
  showSeconds: boolean;
  /** The size of a planned face (clock/facePlan.ts); `coarse`: a small one shows the hours' marks alone. */
  style?: CSSProperties;
  coarse?: boolean;
}

/** The face itself. */
export function AnalogFace({ date, face, numbers, hands, zone, showSeconds, style, coarse = false }: AnalogFaceProps) {
  const { h, m, s } = zonedParts(date, zone);
  const angle = handAngles(h, m, s);
  const orbit = face === "orbit";
  const numeralRadius = face === "ring" ? 64 : face === "classic" ? 70 : face === "orbit" ? 60 : face === "sector" ? 70 : 72;
  const planet = (degrees: number, r: number) => at(degrees, r);
  return <svg className={`analog-face face-${face}`} viewBox="0 0 200 200" role="img" style={style}
    aria-label={t("Analoguhr, {time}", { time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` })}>
    <circle className="ac-dial" cx="100" cy="100" r="96" />
    {face === "ring" && <>
      <circle className="ac-track" cx="100" cy="100" r="90" />
      <circle className="ac-progress" cx="100" cy="100" r="90" pathLength={60} strokeDasharray={`${m + s / 60} 60`} transform="rotate(-90 100 100)" />
    </>}
    {face === "classic" && Array.from({ length: 60 }, (_, i) => {
      const major = i % 5 === 0;
      return (major || !coarse) && <line key={i} className={major ? "ac-tick major" : "ac-tick"} x1="100" y1={major ? 9 : 10} x2="100" y2={major ? 21 : 15} transform={`rotate(${i * 6} 100 100)`} />;
    })}
    {face === "minimal" && Array.from({ length: 12 }, (_, i) =>
      <line key={i} className={`ac-tick major ${i % 3 === 0 ? "quarter" : ""}`} x1="100" y1="10" x2="100" y2={i % 3 === 0 ? 26 : 20} transform={`rotate(${i * 30} 100 100)`} />)}
    {(face === "dots" || face === "ring") && Array.from({ length: 12 }, (_, i) =>
      <circle key={i} className={`ac-dot ${i % 3 === 0 ? "quarter" : ""}`} cx="100" cy={face === "ring" ? 22 : 14} r={i % 3 === 0 ? 4.2 : 2.4} transform={`rotate(${i * 30} 100 100)`} />)}
    {face === "sector" && <>
      {Array.from({ length: 12 }, (_, i) => <path key={i} className={`ac-sector${i % 2 ? " alt" : ""}${i === h % 12 ? " now" : ""}`} d={sectorPath(i)} />)}
      {Array.from({ length: 60 }, (_, i) => (i % 5 === 0 || !coarse) && <circle key={`m${i}`} className={`ac-minute-dot${i % 5 === 0 ? " major" : ""}${i <= m ? " past" : ""}`} cx="100" cy="9.5" r={i % 5 === 0 ? 1.9 : 1.1} transform={`rotate(${i * 6} 100 100)`} />)}
    </>}
    {orbit && <>
      <circle className="ac-orbit" cx="100" cy="100" r="46" />
      <circle className="ac-orbit" cx="100" cy="100" r="76" />
      <circle className="ac-trail hour" cx="100" cy="100" r="46" pathLength={12} strokeDasharray={`${(h % 12) + m / 60} 12`} transform="rotate(-90 100 100)" />
      <circle className="ac-trail" cx="100" cy="100" r="76" pathLength={60} strokeDasharray={`${m + s / 60} 60`} transform="rotate(-90 100 100)" />
      {showSeconds && <circle className="ac-orbit seconds" cx="100" cy="100" r="90" />}
    </>}
    {numbers !== "none" && numerals.filter((n) => numbers === "all" || n % 3 === 0).map((n) => {
      const a = (n * 30 - 90) * Math.PI / 180;
      return <text key={n} className="ac-numeral" x={100 + Math.cos(a) * numeralRadius} y={100 + Math.sin(a) * numeralRadius} textAnchor="middle" dominantBaseline="central">{n}</text>;
    })}
    {orbit ? <>
      <circle className="ac-planet hour" cx={f(planet(angle.hour, 46).x)} cy={f(planet(angle.hour, 46).y)} r="9.5" />
      <circle className="ac-planet minute" cx={f(planet(angle.minute, 76).x)} cy={f(planet(angle.minute, 76).y)} r="6.5" />
      {showSeconds && <circle className="ac-planet second" cx={f(planet(angle.second, 90).x)} cy={f(planet(angle.second, 90).y)} r="3.4" />}
      <circle className="ac-sun" cx="100" cy="100" r="6" />
    </> : <>
      <Hand angle={angle.hour} kind="hour" style={hands} />
      <Hand angle={angle.minute} kind="minute" style={hands} />
      {showSeconds && <Hand angle={angle.second} kind="second" style={hands} />}
      <circle className="ac-cap" cx="100" cy="100" r={hands === "bold" ? 7 : 5} />
    </>}
  </svg>;
}

/** The least dial (px) of a planned card for each of its steps (facePlan.ts) over its texts; beside them the flattest card
 * has about 42 px, and they take at most the given share of a card's width. A dial without hands is hard to read alone:
 * the time in digits ("ampm") also comes to the smallest. */
const dialFrom = { time: 0, place: 44, ampm: 28, least: 54, brief: 54, week: 58, seconds: 62, whole: 68 };
const besideShare = { time: 1, place: .7, ampm: .7, least: .7, brief: .7, week: .6, seconds: .6, whole: .6 };
/** The dial's texts: below it, beside it in large print, or smaller where the dial gains by it. */
const dialWays = [{ beside: false, write: .5, worth: 1 }, { beside: true, write: .75, worth: .95 }, { beside: true, write: .5, worth: .9 }];
/** The analog design with its side line (place, digital time, date). */
export function AnalogClock({ o, time, fit = false }: { o: ClockOptions; time?: Date; fit?: boolean }) {
  const root = useRef<HTMLDivElement>(null), box = useFaceBox(root, fit);
  const now = useClockTick(o.seconds ? "second" : "minute", time);
  const digital = timeText(now, o.zone, o.hour12);
  const date = dateText(now, o);
  const offset = zoneOffset(o.zone, now);
  const label = zoneName(o.zone, o.zoneLabel);
  const look = faceLook(o);
  // The dial says the time and stays the largest thing on the card; the time in digits comes after the date, without hands
  // (orbit, sector) before it.
  const place = placeOf(o, now), dates = dateSteps(now, o), handless = o.face === "orbit" || o.face === "sector";
  const plan = usePlan(box, JSON.stringify([o.face, place.key, dates, digital]), (card) => {
    const em = emOf(card, { weight: 650 });
    return planFace(card, faceSteps({ hour12: handless, seconds: !handless }, place.on(card, em), dates, ({ part, ampm, seconds }) =>
      (ampm || seconds ? [1.8, 1.3, handless ? 1.1 : 1] : [0]).flatMap((size, i) => dialWays.map(({ beside, write, worth }) => ({
        name: "dial", block: even(1, 1), beside, write, value: worth * (1 - .06 * i),
        min: beside ? Math.min(dialFrom[part], 40) : dialFrom[part], most: { w: besideShare[part] },
        texts: size ? [{ ...saidTime(now, o, em, size), again: !handless }] : [],
      })))), em);
  });
  if (plan) return <div ref={root} className="analog-clock" {...look.attrs} style={look.style}>
    <Planned plan={plan}>
      {/* Numerals under 9 px say nothing: a small dial keeps its hours' marks. */}
      <AnalogFace date={now} face={o.face} numbers={plan.unit < 96 ? "none" : o.numbers} coarse={plan.unit < 96} hands={o.hands} zone={o.zone} showSeconds={o.seconds} style={{ width: plan.unit, height: plan.unit }} />
    </Planned>
  </div>;
  return <div ref={root} className={`analog-clock ${date || label ? "with-side" : ""}`} {...look.attrs} style={look.style}>
    <AnalogFace date={now} face={o.face} numbers={o.numbers} hands={o.hands} zone={o.zone} showSeconds={o.seconds} />
    {(date || label) && <div className="analog-side">
      {label && <span className="analog-zone">{label}{offset && <small>{offset}</small>}</span>}
      <strong className="analog-digital">{digital}</strong>
      {date && <span className="analog-date">{date}</span>}
    </div>}
  </div>;
}
