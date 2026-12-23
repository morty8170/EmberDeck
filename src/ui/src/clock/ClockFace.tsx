// ClockFace: one clock in any design, for the clock widget, the editor's design picker and (next) the big standby
// clocks and the phone's screen saver.
//
//   <ClockFace config={widget.config} />                  live, ticking at the next minute (second with seconds)
//   <ClockFace config={draft} time={sampleTime} thumb />   a still preview (design picker)
//
// - config: the clock fields of a WidgetConfig (clock/clockConfig.ts names them; all optional, `{}` is today's digital
//   clock). The settings it follows itself: 12/24 h (settings.clock24), "Bewegung reduzieren", the interface language
//   (the word clock's default) and the weather place (the day arc).
// - time: a fixed time; without it the face ticks with useClockTick (one render per minute or second, CSS transitions
//   in between, no animation-frame loop).
// - thumb: a small, still preview: no texts beside the time, hidden from screen readers (the picker's button names it).
// - fit: the face plans itself for its card (facePlan.ts): the cards of a phone or tablet, whose sizes the person draws.
// Size: the face fills its parent (give the parent a definite width and height). Digital and analog keep the card's
// rules of 0.33 (container `deck-widget`, styles/glass.css, spacing.css, features.css); every other design is its own
// size container `clock-face` and scales with it (clock/designs.css), from the fine raster's smallest card up.
// Screen readers: digital reads its text; every other design is one image with the whole time and date as its name,
// its grids, rings and segments are decoration. No live region: a clock that speaks every minute would be noise.
import { useRef } from "react";
import { CalendarDays } from "lucide-react";
import { useProfile } from "../DeckContext";
import { language } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { zoneOffset } from "../featureConfig";
import type { WidgetConfig } from "../types";
import { AnalogClock } from "../AnalogClock";
import { clockOptions, designSpec, type ClockOptions } from "./clockConfig";
import { dateText, timeParts, timeText, zoneName, type TimeParts } from "./clockTime";
import { behind } from "./facePlan";
import { PlannedDigits, towerOf, useFaceBox } from "./useFacePlan";
import { faceLook } from "./faceLook";
import { useClockTick } from "./useClockTick";
import "./clock.css";

export { faceLook } from "./faceLook";
export { useClockTick } from "./useClockTick";

export interface ClockFaceProps {
  config: WidgetConfig;
  /** A fixed time (previews); missing = live. */
  time?: Date;
  /** A small still preview without side texts, hidden from screen readers. */
  thumb?: boolean;
  /** Fills a card of any size by plan (facePlan.ts). */
  fit?: boolean;
}

/** The designs that load when first shown (designs.tsx with its stylesheet); nothing shows during the few
 * milliseconds of a load from disk. Without its design a clock still tells the time: the digital one stands in for it. */
const Designs = lazyPart(() => import("./designs").then((m) => m.ClockDesignFace),
  { ...inCard, instead: ({ o, time, fit = false }) => <DigitalFace o={o} time={time} fit={fit} /> });
export const preloadClockDesigns = () => Designs.preload();

const systemReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The resolved options of a clock with the current settings. */
export function useClockOptions(config: WidgetConfig, thumb = false): ClockOptions {
  const settings = useProfile().settings;
  const o = clockOptions(config, { clock24: settings.clock24, reducedMotion: settings.reducedMotion || systemReducedMotion(), language: language() });
  // A preview in the picker shows the design itself: no seconds ticking, no date line, no place name, no animation.
  return thumb ? { ...o, seconds: false, date: "off", zoneLabel: undefined, zone: o.design === "world" ? o.zone : undefined, motion: false } : o;
}

export function ClockFace({ config, time, thumb = false, fit = false }: ClockFaceProps) {
  const o = useClockOptions(config, thumb);
  if (o.design === "digital") return <DigitalFace o={o} time={time} fit={fit} />;
  if (o.design === "analog") return <AnalogClock o={o} time={time} fit={fit} />;
  return <Designs o={o} time={time} thumb={thumb} fit={fit} spec={designSpec(o.design)} />;
}

/** The digital clock of 0.33, unchanged by default: zone line, digits, date line. */
function DigitalFace({ o, time, fit }: { o: ClockOptions; time?: Date; fit: boolean }) {
  const root = useRef<HTMLDivElement>(null), box = useFaceBox(root, fit);
  const now = useClockTick(o.seconds ? "second" : "minute", time);
  const label = zoneName(o.zone, o.zoneLabel);
  const offset = zoneOffset(o.zone, now);
  const date = dateText(now, o);
  const look = faceLook(o);
  if (box) return <div ref={root} className="clock-content" {...look.attrs} style={{ ...look.style, padding: 0 }}>
    <PlannedDigits o={o} now={now} box={box} fonts={{ weight: 580, spacing: -.043 }} fallback={null}
      digits={(em) => ({ row: { w: em("00:00", "digits"), h: .9 }, tower: { w: em("00", "digits"), h: 1.72 }, tall: .72, bleed: .24, seconds: behind(em, "00", .4), ampm: behind(em, "AM", .4), side: behind(em, "AM", .24, .3), extra: .5 })}
      draw={(plan) => <FaceDigits name={plan.name} size={plan.unit} p={timeParts(now, o.zone, o.hour12)} text={timeText(now, o.zone, o.hour12, o.seconds)} />} />
  </div>;
  return (
    <div ref={root} className="clock-content" data-clock-length={o.seconds && o.hour12 ? "long" : o.seconds || o.hour12 ? "medium" : "short"} {...look.attrs} style={look.style}>
      {label && <span className="clock-zone">{label}{offset && <small>{offset}</small>}</span>}
      <div className="clock-digits">{timeText(now, o.zone, o.hour12, o.seconds)}</div>
      {date && <p>
        <CalendarDays size={25} strokeWidth={1.7} />
        {date}
      </p>}
    </div>
  );
}

/** The digital clock's planned digits: one line, or in a tall card the hours above the minutes; seconds and AM/PM small behind them. */
function FaceDigits({ name, size, p, text }: { name: string; size: number; p: TimeParts; text: string }) {
  const extras = <>{name.includes("seconds") && <small>{p.ss}</small>}{name.includes("ampm") && <small>{p.ampm}</small>}</>;
  // Two lines, or seconds without their colon, read as one time to a screen reader.
  const whole = { role: "img", "aria-label": text, style: { fontSize: size } }, tower = towerOf(name);
  return tower === undefined ? <div className="face-digits" {...whole}>{p.hh}:{p.mm}{extras}</div>
    : <div className="face-digits face-tower" data-tower={tower} {...whole}><span>{p.hh}</span><span className="face-mm">{p.mm}</span>{name !== "tower" && <span className="face-extra">{extras}</span>}</div>;
}
