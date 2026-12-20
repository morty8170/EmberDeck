// The clock designs beside digital and analog (clock/ClockFace.tsx loads this module when one is first shown): Flip,
// word clock, retro LED, LCD, dot matrix, minimal, outline, stacked, rings, binary, day arc and world clock. Each is a
// size container (`clock-face`, designs.css) and one image for screen readers named with the whole time and date.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Sunrise, Sunset } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { locale, t } from "../i18n";
import { usableWeather } from "../weather";
import { useWidgetArgs } from "../widgetContext";
import type { Weather } from "../types";
import type { ClockDesignSpec, ClockOptions } from "./clockConfig";
import { calendarWeek, dateText, offsetText, timeParts, timeText, worldPlaces, zoneName, type TimeParts } from "./clockTime";
import { arcPoint, binaryColumns, matrixDigits, segmentNames, sevenSegments, sunFromWeather, type SunState } from "./clockMath";
import { litCells, minuteDots, sentence, wordGrid, wordsFor } from "./wordClock";
import { faceLook } from "./faceLook";
import { useClockTick } from "./useClockTick";
import { zoneOffset } from "../featureConfig";
import "./designs.css";

interface BodyProps { o: ClockOptions; now: Date; p: TimeParts; date: string; thumb: boolean }

/** True from the second render on: digits that change roll in, the first ones simply stand there. */
function useSettled() {
  const [settled, setSettled] = useState(false);
  useEffect(() => { setSettled(true); }, []);
  return settled;
}

/** The place line above a face ("Tokyo +8 h"), like the digital clock's. */
function ZoneLine({ o, now }: { o: ClockOptions; now: Date }) {
  const label = zoneName(o.zone, o.zoneLabel);
  if (!label) return null;
  const offset = zoneOffset(o.zone, now);
  return <span className="cf-zone">{label}{offset && <small>{offset}</small>}</span>;
}
const DateLine = ({ date }: { date: string }) => (date ? <span className="cf-date">{date}</span> : null);

/** Digits that roll in when they change (with motion), each keyed by its place and value. */
function Rolling({ text, settled, className }: { text: string; settled: boolean; className?: string }) {
  return <span className={className}>{[...text].map((ch, i) => <span key={`${i}${ch}`} className={settled ? "cf-roll" : undefined}>{ch}</span>)}</span>;
}

/* ---------------- Flip ---------------- */
/** One card of the split-flap clock. On a new value its upper flap falls and shows the new value's lower half: the
 * flip always animates, also with "Bewegung reduzieren" (owner decision, DESIGN_SYSTEM.md). */
function FlipCard({ value, small = false }: { value: string; small?: boolean }) {
  const [state, setState] = useState({ current: value, previous: value, turn: 0 });
  if (state.current !== value) setState({ current: value, previous: state.current, turn: state.turn + 1 });
  const { current, previous, turn } = state;
  return <span className={`flip-card${small ? " small" : ""}`}>
    <span className="flip-half top"><span>{current}</span></span>
    <span className="flip-half bottom"><span>{turn ? previous : current}</span></span>
    {turn > 0 && <span key={turn} className="flip-flaps">
      <span className="flip-flap top"><span>{previous}</span></span>
      <span className="flip-flap bottom"><span>{current}</span></span>
    </span>}
  </span>;
}
function Flip({ o, now, p, date }: BodyProps) {
  return <>
    <ZoneLine o={o} now={now} />
    <div className="cf-main flip-row" data-seconds={o.seconds || undefined}>
      <FlipCard value={p.hh} />
      <FlipCard value={p.mm} />
      {o.seconds && <FlipCard value={p.ss} small />}
      {p.ampm && <span className="flip-ampm">{p.ampm}</span>}
    </div>
    <DateLine date={date} />
  </>;
}

/* ---------------- word clock ---------------- */
function Words({ o, p, date }: BodyProps) {
  const grid = wordGrid(o.words);
  const keys = wordsFor(p.h24, p.m, o.words, o.wordRegional);
  const lit = litCells(grid, keys);
  const columns = grid.rows[0].length;
  const dots = minuteDots(p.m);
  return <>
    <div className="cf-main words-grid" style={{ "--cols": columns, "--rows": grid.rows.length } as CSSProperties} lang={o.words}>
      {grid.rows.map((row, r) => [...row].map((letter, c) => <span key={`${r}-${c}`} className={lit.has(r * columns + c) ? "on" : undefined}>{letter}</span>))}
    </div>
    {/* Where twelve letters a row would be smaller than 12 px, the lit words alone (designs.css). */}
    <span className="cf-main words-sentence" lang={o.words}>{sentence(grid, keys)}</span>
    {o.wordDots && <div className="words-dots">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= dots ? "on" : undefined} />)}</div>}
    <DateLine date={date} />
  </>;
}

/* ---------------- seven segments (LED, LCD) ---------------- */
const W = 60, H = 108;
function segmentPoints(name: string, thick: number, gap: number): string {
  const hseg = (x1: number, x2: number, y: number) => [[x1, y], [x1 + thick / 2, y - thick / 2], [x2 - thick / 2, y - thick / 2], [x2, y], [x2 - thick / 2, y + thick / 2], [x1 + thick / 2, y + thick / 2]];
  const vseg = (y1: number, y2: number, x: number) => [[x, y1], [x + thick / 2, y1 + thick / 2], [x + thick / 2, y2 - thick / 2], [x, y2], [x - thick / 2, y2 - thick / 2], [x - thick / 2, y1 + thick / 2]];
  const h = thick / 2, x1 = h + gap, x2 = W - h - gap;
  const pts = { a: hseg(x1, x2, h), g: hseg(x1, x2, H / 2), d: hseg(x1, x2, H - h),
    f: vseg(h + gap, H / 2 - gap, h), b: vseg(h + gap, H / 2 - gap, W - h), e: vseg(H / 2 + gap, H - h - gap, h), c: vseg(H / 2 + gap, H - h - gap, W - h) }[name]!;
  return pts.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(" ");
}
const shapes = { led: { thick: 11, gap: 1.8 }, lcd: { thick: 8, gap: 1.6 } } as const;
const segmentCache = new Map<string, string>();
const points = (kind: keyof typeof shapes, name: string) => {
  const key = kind + name;
  if (!segmentCache.has(key)) segmentCache.set(key, segmentPoints(name, shapes[kind].thick, shapes[kind].gap));
  return segmentCache.get(key)!;
};
function Segments({ ch, kind, className = "" }: { ch: string; kind: keyof typeof shapes; className?: string }) {
  const on = sevenSegments[ch] ?? "";
  return <svg className={`seg ${className}`} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
    {segmentNames.map((name) => <polygon key={name} className={on.includes(name) ? "on" : "off"} points={points(kind, name)} />)}
  </svg>;
}
const Colon = ({ className = "seg-colon" }: { className?: string }) =>
  <svg className={className} viewBox="0 0 16 108" aria-hidden="true"><rect className="on" x="3" y="30" width="10" height="10" rx="2" /><rect className="on" x="3" y="68" width="10" height="10" rx="2" /></svg>;
const digitsOf = (hh: string) => hh.padStart(2, " ");

function Led({ o, now, p, date }: BodyProps) {
  const hh = digitsOf(p.hh);
  return <>
    <ZoneLine o={o} now={now} />
    <div className="cf-main led-row" data-seconds={o.seconds || undefined}>
      <Segments ch={hh[0]} kind="led" /><Segments ch={hh[1]} kind="led" /><Colon />
      <Segments ch={p.mm[0]} kind="led" /><Segments ch={p.mm[1]} kind="led" />
      {(o.seconds || p.ampm) && <span className="led-side">
        {p.ampm && <span className="led-ampm">{p.ampm}</span>}
        {o.seconds && <span className="led-seconds"><Segments ch={p.ss[0]} kind="led" /><Segments ch={p.ss[1]} kind="led" /></span>}
      </span>}
    </div>
    <DateLine date={date} />
  </>;
}

/** Weekday letters of the LCD's strip, Monday first ("MO", "DI" … / "MO", "TU" …; 1 January 2024 was a Monday). */
const weekdayLetters = () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: "short" }).replace(/\.$/, "").slice(0, 2).toUpperCase());
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function Lcd({ o, now, p }: BodyProps) {
  const hh = digitsOf(p.hh);
  const showDate = o.date !== "off";
  const zonedDay = weekdays.indexOf(new Intl.DateTimeFormat("en-US", { timeZone: o.zone, weekday: "short" }).format(now));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: o.zone, day: "2-digit", month: "2-digit" }).formatToParts(now);
  const dd = day.find((x) => x.type === "day")?.value ?? "01", mo = day.find((x) => x.type === "month")?.value ?? "01";
  // Day and month in the order of the interface language (12.31 in English, 31.12 in German).
  const monthFirst = new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "2-digit" }).formatToParts(new Date(2024, 11, 31)).find((x) => x.type === "day" || x.type === "month")?.type === "month";
  const dateDigits = monthFirst ? [mo, dd] : [dd, mo];
  const letters = weekdayLetters();
  return <>
    <ZoneLine o={o} now={now} />
    <div className="cf-main lcd-panel" data-date={showDate || undefined}>
      {showDate && <div className="lcd-top">
        <span className="lcd-days">{letters.map((name, i) => <span key={i} className={i === zonedDay ? "on" : undefined}>{name}</span>)}</span>
        {o.week && <span className="lcd-week">{t("KW {n}", { n: calendarWeek(now, o.zone) })}</span>}
      </div>}
      <div className="lcd-main">
        <span className="lcd-flags"><span className={p.ampm === "AM" ? "on" : undefined}>{p.ampm ? "AM" : ""}</span><span className={p.ampm === "PM" ? "on" : undefined}>{p.ampm ? "PM" : ""}</span></span>
        <span className="lcd-digits">
          <Segments ch={hh[0]} kind="lcd" /><Segments ch={hh[1]} kind="lcd" /><Colon className="seg-colon lcd" />
          <Segments ch={p.mm[0]} kind="lcd" /><Segments ch={p.mm[1]} kind="lcd" />
        </span>
        {o.seconds && <span className="lcd-seconds"><Segments ch={p.ss[0]} kind="lcd" /><Segments ch={p.ss[1]} kind="lcd" /></span>}
      </div>
      {showDate && <div className="lcd-bottom">
        <span className="lcd-date"><Segments ch={dateDigits[0][0]} kind="lcd" /><Segments ch={dateDigits[0][1]} kind="lcd" /><i className="lcd-dot" />
          <Segments ch={dateDigits[1][0]} kind="lcd" /><Segments ch={dateDigits[1][1]} kind="lcd" /></span>
      </div>}
    </div>
  </>;
}

/* ---------------- dot matrix ---------------- */
function MatrixChar({ ch }: { ch: string }) {
  if (ch === ":") return <svg className="mx-char colon" viewBox="0 0 1 7" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map((row) => <circle key={row} className={row === 2 || row === 4 ? "on" : "off"} cx=".5" cy={row + .5} r=".36" />)}</svg>;
  const rows = matrixDigits[ch] ?? matrixDigits[" "];
  return <svg className="mx-char" viewBox="0 0 5 7" aria-hidden="true">
    {rows.flatMap((row, y) => [...row].map((cell, x) => <circle key={`${x}-${y}`} className={cell === "#" ? "on" : "off"} cx={x + .5} cy={y + .5} r=".36" />))}
  </svg>;
}
function Matrix({ o, now, p, date }: BodyProps) {
  const text = `${digitsOf(p.hh)}:${p.mm}`;
  return <>
    <ZoneLine o={o} now={now} />
    <div className="cf-main mx-row" data-seconds={o.seconds || undefined}>
      {[...text].map((ch, i) => <MatrixChar key={i} ch={ch} />)}
      {(o.seconds || p.ampm) && <span className="mx-side">
        {p.ampm && <span className="mx-ampm">{p.ampm}</span>}
        {o.seconds && <span className="mx-seconds">{[...p.ss].map((ch, i) => <MatrixChar key={i} ch={ch} />)}</span>}
      </span>}
    </div>
    <DateLine date={date} />
  </>;
}

/* ---------------- minimal, outline, stacked ---------------- */
function TextTime({ o, now, p, date, kind }: BodyProps & { kind: "minimal" | "outline" }) {
  const settled = useSettled();
  return <>
    <ZoneLine o={o} now={now} />
    <div className={`cf-main tx-time ${kind}`}>
      <Rolling text={p.hh} settled={settled} className="tx-h" /><span className="tx-sep">:</span><Rolling text={p.mm} settled={settled} className="tx-m" />
      {o.seconds && <Rolling text={p.ss} settled={settled} className="tx-s" />}
      {p.ampm && <span className="tx-ampm">{p.ampm}</span>}
    </div>
    <DateLine date={date} />
  </>;
}
function Stacked({ o, now, p, date }: BodyProps) {
  const settled = useSettled();
  // The layout box below the face's own container: a wide card puts the side beside the digits (designs.css).
  return <div className="stack-layout">
    <div className="cf-main stack">
      <Rolling text={p.hh} settled={settled} className="stack-h" />
      <Rolling text={p.mm} settled={settled} className="stack-m" />
    </div>
    <div className="stack-side">
      <ZoneLine o={o} now={now} />
      {(o.seconds || p.ampm) && <span className="stack-extra">{o.seconds && <Rolling text={p.ss} settled={settled} className="stack-s" />}{p.ampm && <span>{p.ampm}</span>}</span>}
      <DateLine date={date} />
    </div>
  </div>;
}

/* ---------------- rings ---------------- */
function Ring({ r, width, value, cycle, kind }: { r: number; width: number; value: number; cycle: string | number; kind: string }) {
  return <>
    <circle className={`ring-track ${kind}`} cx="100" cy="100" r={r} strokeWidth={width} />
    {/* A new round (the minutes from 59 to 0) starts without running backwards: keyed by its round. */}
    <circle key={cycle} className={`ring-fill ${kind}`} cx="100" cy="100" r={r} strokeWidth={width} pathLength={1000}
      strokeDasharray={`${Math.max(0.5, Math.round(value * 1000))} 1000`} transform="rotate(-90 100 100)" />
  </>;
}
function Rings({ o, now, p, date }: BodyProps) {
  const hours = o.hour12 ? ((p.h24 % 12) + p.m / 60) / 12 : (p.h24 + p.m / 60) / 24;
  const seconds = o.seconds;
  return <>
    <div className="cf-main rings-wrap">
      <svg className="rings-svg" viewBox="0 0 200 200" aria-hidden="true">
        {seconds && <Ring r={93} width={5} value={p.s / 60} cycle={`${p.h24}-${p.m}`} kind="sec" />}
        <Ring r={seconds ? 81 : 88} width={11} value={(p.m + p.s / 60) / 60} cycle={p.h24} kind="min" />
        <Ring r={seconds ? 66 : 72} width={11} value={hours} cycle={o.hour12 ? p.h24 < 12 ? "am" : "pm" : "day"} kind="hour" />
      </svg>
      <span className="rings-center">
        <span className="rings-time">{p.hh}:{p.mm}{p.ampm && <small>{p.ampm}</small>}</span>
        {date && <span className="rings-date">{date}</span>}
      </span>
    </div>
    <ZoneLine o={o} now={now} />
  </>;
}

/* ---------------- binary ---------------- */
function Binary({ o, now, p, date }: BodyProps) {
  const hh = o.hour12 ? String(p.h).padStart(2, "0") : p.hh;
  const columns = binaryColumns(hh, p.mm, o.seconds ? p.ss : undefined);
  const groups = [columns.slice(0, 2), columns.slice(2, 4), ...(o.seconds ? [columns.slice(4, 6)] : [])];
  return <>
    <ZoneLine o={o} now={now} />
    <div className="cf-main bin-board" data-seconds={o.seconds || undefined}>
      <span className="bin-scale" aria-hidden="true">{[8, 4, 2, 1].map((n) => <span key={n}>{n}</span>)}</span>
      {groups.map((group, g) => <span key={g} className="bin-group">
        {group.map((column, c) => <span key={c} className="bin-col">
          <span className="bin-dots" style={{ "--bits": column.bits.length } as CSSProperties}>{column.bits.map((on, b) => <i key={b} className={on ? "on" : undefined} />)}</span>
          <span className="bin-digit">{column.digit}</span>
        </span>)}
      </span>)}
      {p.ampm && <span className="bin-ampm">{p.ampm}</span>}
    </div>
    <DateLine date={date} />
  </>;
}

/* ---------------- day arc ---------------- */
/** The weather of the place, only for the day arc's sunrise and sunset (the host keeps it for 15 minutes, so a second
 * card costs no second request). Never without a weather place: no invented times. */
function useSunWeather(active: boolean) {
  const { run } = useDeckActions();
  const { enabled, name, latitude, longitude, unit } = useProfile().settings.weather;
  const args = useWidgetArgs();
  const [state, setState] = useState<{ weather?: Weather; failed: boolean }>({ failed: false });
  useEffect(() => {
    if (!active || !enabled) { setState({ failed: false }); return; }
    let live = true;
    // On a phone the host reads the saved place itself (deviceArgs sends only the widget).
    const place = { enabled, name, latitude, longitude, unit };
    const load = async () => {
      const result = await run("weather.read", args(place), { quiet: true });
      if (!live) return;
      setState((before) => usableWeather(result) ? { weather: result, failed: false } : { weather: before.weather, failed: true });
    };
    void load();
    const timer = window.setInterval(() => void load(), 30 * 60_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [active, enabled, name, latitude, longitude, unit, run, args]);
  return { enabled, ...state };
}
const hm = (minutes: number) => { const m = Math.max(0, Math.round(minutes)); return t("{h} h {m} min", { h: Math.floor(m / 60), m: m % 60 }); };
function sunLine(state: SunState): string {
  switch (state.kind) {
    case "day": return t("Noch {time} Tageslicht", { time: hm(state.left) });
    case "night": return t("Sonnenaufgang in {time}", { time: hm(state.until) });
    case "polarDay": return t("Polartag: Die Sonne geht heute nicht unter.");
    case "polarNight": return t("Polarnacht: Die Sonne geht heute nicht auf.");
    default: return "";
  }
}
/** Sunrise and sunset label in the clock's 12/24 h. */
const sunTime = (time: string | undefined, hour12: boolean) => {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return "";
  if (!hour12) return time;
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
function DayArc({ o, now, p, thumb }: BodyProps) {
  const sun = useSunWeather(!thumb);
  const reading = sun.weather ? sunFromWeather(sun.weather.data, now.getTime()) : null;
  // The picker's preview is a pictogram: the sun high on its arc, no times.
  const state: SunState = thumb ? { kind: "day", t: .4, rise: 0, set: 0, left: 0 } : reading?.state ?? { kind: "unknown" };
  const cx = 120, cy = 104, rx = 104, ry = 80, nightRy = 16;
  const sunAt = state.kind === "day" ? arcPoint(state.t, cx, cy, rx, ry) : null;
  const night = state.kind === "night" ? { x: cx + rx * Math.cos(Math.PI * state.t), y: cy + nightRy * Math.sin(Math.PI * state.t) } : null;
  const hint = thumb ? "" : !sun.enabled ? t("Für Sonnenauf- und -untergang einen Wetterstandort wählen (Einstellungen → Wetter).")
    : reading ? sunLine(reading.state) || t("Für heute liegen keine Sonnenzeiten vor.") : sun.failed ? t("Sonnenzeiten nicht erreichbar") : t("Sonnenzeiten werden geladen …");
  const ends = !thumb && reading && reading.state.kind !== "polarDay" && reading.state.kind !== "polarNight" && reading.rise && reading.set
    ? { rise: sunTime(reading.rise, o.hour12), set: sunTime(reading.set, o.hour12) } : null;
  // The sky stays free for the sun: the time stands under the horizon, between sunrise and sunset.
  return <div className="arc-layout" data-state={state.kind}>
    <ZoneLine o={o} now={now} />
    <div className="cf-main arc-wrap">
      <svg className="arc-svg" viewBox="0 0 240 124" aria-hidden="true">
        <path className="arc-sky" d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy} Z`} />
        <path className="arc-night" d={`M ${cx + rx} ${cy} A ${rx} ${nightRy} 0 0 1 ${cx - rx} ${cy}`} />
        <path className={`arc-day${state.kind === "polarDay" ? " lit" : ""}`} d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} />
        {state.kind === "day" && <path className="arc-done" d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} pathLength={1} strokeDasharray={`${state.t} 1`} />}
        <line className="arc-horizon" x1="2" y1={cy} x2="238" y2={cy} />
        <circle className="arc-end" cx={cx - rx} cy={cy} r="2.6" />
        <circle className="arc-end" cx={cx + rx} cy={cy} r="2.6" />
        {sunAt && <g className="arc-sun"><circle className="halo" cx={sunAt.x} cy={sunAt.y} r="15" /><circle className="core" cx={sunAt.x} cy={sunAt.y} r="8" /></g>}
        {night && <circle className="arc-moon" cx={night.x} cy={night.y} r="5" />}
      </svg>
    </div>
    <div className="arc-row">
      <span className="arc-rise">{ends && <><Sunrise aria-hidden="true" />{ends.rise}</>}</span>
      <span className="arc-time">{p.hh}:{p.mm}{p.ampm && <small>{p.ampm}</small>}</span>
      <span className="arc-set">{ends && <>{ends.set}<Sunset aria-hidden="true" /></>}</span>
    </div>
    {hint && <span className="arc-line">{hint}</span>}
  </div>;
}

/* ---------------- world clock ---------------- */
function World({ o, now, thumb }: BodyProps) {
  const shown = thumb && o.places.length < 2 ? [...o.places, { zone: "UTC" }] : o.places;
  const places = worldPlaces(now, shown);
  const day = (d: -1 | 0 | 1) => (d === 0 ? t("Heute") : d === 1 ? t("Morgen") : t("Gestern"));
  return <>
    <div className="cf-main world-row" data-count={places.length} data-rows={places.length >= 3 || undefined}>
      {places.map((place, i) => {
        const tp = timeParts(now, place.zone, o.hour12);
        return <span key={`${place.zone ?? "here"}-${i}`} className="world-place">
          <span className="wp-name">{place.name}</span>
          <span className="wp-time">{tp.hh}:{tp.mm}{tp.ampm && <small>{tp.ampm}</small>}</span>
          {places.length > 1 && <span className="wp-meta">{day(place.day)}{place.offset !== 0 && <> · {offsetText(place.offset)}</>}</span>}
        </span>;
      })}
    </div>
    {!thumb && places.length < 2 && <span className="cf-hint">{t("Weitere Orte wählst du in den Einstellungen dieses Widgets.")}</span>}
  </>;
}

const bodies: Record<string, (props: BodyProps) => ReactNode> = {
  flip: Flip, words: Words, led: Led, lcd: Lcd, matrix: Matrix,
  minimal: (props) => <TextTime {...props} kind="minimal" />, outline: (props) => <TextTime {...props} kind="outline" />,
  stacked: Stacked, rings: Rings, binary: Binary, dayarc: DayArc, world: World,
};

/** What a screen reader hears for the face: place, time and date (the world clock: each place with its time). */
function faceName(o: ClockOptions, now: Date, date: string): string {
  if (o.design === "world") return worldPlaces(now, o.places).map((place) => `${place.name} ${timeText(now, place.zone, o.hour12)}`).join(", ");
  return [zoneName(o.zone, o.zoneLabel), timeText(now, o.zone, o.hour12, o.seconds), date].filter(Boolean).join(", ");
}

/** One clock in a design of this module. */
export function ClockDesignFace({ o, time, thumb = false, spec }: { o: ClockOptions; time?: Date; thumb?: boolean; spec: ClockDesignSpec }) {
  const now = useClockTick(o.seconds ? "second" : "minute", time);
  const p = timeParts(now, o.zone, o.hour12);
  const date = dateText(now, o);
  const look = faceLook(o);
  const Body = bodies[o.design] ?? bodies.minimal;
  // Flip animates through its own rule, whatever data-motion says (spec.alwaysAnimates).
  return <div className={`cf cf-${o.design}`} {...look.attrs} data-motion={o.motion && !spec.alwaysAnimates ? "" : undefined} data-thumb={thumb || undefined}
    style={look.style} {...(thumb ? { "aria-hidden": true } : { role: "img", "aria-label": faceName(o, now, date) })}>
    <Body o={o} now={now} p={p} date={date} thumb={thumb} />
  </div>;
}
