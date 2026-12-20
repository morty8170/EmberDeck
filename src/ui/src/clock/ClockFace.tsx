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
// Size: the face fills its parent (give the parent a definite width and height). Digital and analog keep the card's
// rules of 0.33 (container `deck-widget`, styles/glass.css, spacing.css, features.css); every other design is its own
// size container `clock-face` and scales with it (clock/designs.css), from the fine raster's smallest card up.
// Screen readers: digital reads its text; every other design is one image with the whole time and date as its name,
// its grids, rings and segments are decoration. No live region: a clock that speaks every minute would be noise.
import { CalendarDays } from "lucide-react";
import { useProfile } from "../DeckContext";
import { language } from "../i18n";
import { lazyPart } from "../lazyPart";
import { zoneOffset } from "../featureConfig";
import type { WidgetConfig } from "../types";
import { AnalogClock } from "../AnalogClock";
import { clockOptions, designSpec, type ClockOptions } from "./clockConfig";
import { dateText, timeText, zoneName } from "./clockTime";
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
}

/** The designs that load when first shown (designs.tsx with its stylesheet); nothing shows during the few
 * milliseconds of a load from disk. */
const Designs = lazyPart(() => import("./designs").then((m) => m.ClockDesignFace), { frame: () => null });
export const preloadClockDesigns = () => Designs.preload();

const systemReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The resolved options of a clock with the current settings. */
export function useClockOptions(config: WidgetConfig, thumb = false): ClockOptions {
  const settings = useProfile().settings;
  const o = clockOptions(config, { clock24: settings.clock24, reducedMotion: settings.reducedMotion || systemReducedMotion(), language: language() });
  // A preview in the picker shows the design itself: no seconds ticking, no date line, no place name, no animation.
  return thumb ? { ...o, seconds: false, date: "off", zoneLabel: undefined, zone: o.design === "world" ? o.zone : undefined, motion: false } : o;
}

export function ClockFace({ config, time, thumb = false }: ClockFaceProps) {
  const o = useClockOptions(config, thumb);
  if (o.design === "digital") return <DigitalFace o={o} time={time} />;
  if (o.design === "analog") return <AnalogClock o={o} time={time} />;
  return <Designs o={o} time={time} thumb={thumb} spec={designSpec(o.design)} />;
}

/** The digital clock of 0.33, unchanged by default: zone line, digits, date line. */
function DigitalFace({ o, time }: { o: ClockOptions; time?: Date }) {
  const now = useClockTick(o.seconds ? "second" : "minute", time);
  const label = zoneName(o.zone, o.zoneLabel);
  const offset = zoneOffset(o.zone, now);
  const date = dateText(now, o);
  const look = faceLook(o);
  return (
    <div className="clock-content" {...look.attrs} style={look.style}>
      {label && <span className="clock-zone">{label}{offset && <small>{offset}</small>}</span>}
      <div className="clock-digits">{timeText(now, o.zone, o.hour12, o.seconds)}</div>
      {date && <p>
        <CalendarDays size={25} strokeWidth={1.7} />
        {date}
      </p>}
    </div>
  );
}
