// The horizon as it is drawn: the game's picture ends at the line of the last ten minutes, below it lies the calm ground. Drawn again only with
// a new point (values.ts useLine) or another size. `children` stand on the line, `at`: how many px above the lower edge that is.
import { memo, useMemo, useRef, type ReactNode } from "react";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import { draw, markPlace } from "./horizon";
import type { Line } from "./values";
import "../locales/en-gaming";
import "./land.css";
import { saidAt } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";

/** "20:27", as the person wants to read the time. The line's times are the PC's, so it is the time that stands on its clock. */
export function useClockText() {
  const hour12 = useHour12();
  return (at: number) => saidAt(at, hour12);
}
/** People are not moved by every small step of the line. */
const STILL = 7;

export interface HorizonProps {
  line: Line; width: number; height: number; side: number;
  /** Letter size of the words below the line, and the room they have there. */
  font: number; floor: number;
  /** What the line shows when it is not the frame rate. */
  note?: string;
  /** Without "FPS" behind the marked value; without any words. */
  short?: boolean; plain?: boolean;
  /** Where the people stand (from, to), and them. */
  stand?: [number, number]; children?: ReactNode;
}
export const Horizon = memo(function Horizon({ line: { track, now }, width, height, side, font, floor, note, short, plain, stand, children }: HorizonProps) {
  const clock = useClockText(), level = useRef<number | null>(null), drawing = useMemo(() => draw(track, now, width, height, { floor }), [track, now, width, height, floor]);
  const em = emWidth(620, 16), since = t("vor 10 min"), end = t("jetzt"), lowest = track?.lowest, value = lowest && String(Math.round(lowest.value)), time = lowest ? clock(lowest.at) : "";
  const said = lowest ? short ? t("{time} Uhr: {value}", { time, value }) : t("{time} Uhr: {value} FPS", { time, value }) : "";
  const place = drawing.mark && markPlace(drawing.mark.x, width, em(said) * font * 1.03, em(since) * font * .95, em(end) * font * .95, side);
  if (stand) { const y = drawing.level(...stand); if (level.current === null || Math.abs(y - level.current) > STILL || y < level.current - 2) level.current = y; } else level.current = null;
  return <div className="gm-land" data-measured={track ? "" : undefined}>
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
      <path className="gm-soil" d={drawing.ground} />
      {drawing.quiet && <path className="gm-quiet" d={drawing.quiet} />}
      <path className="gm-line" d={drawing.line} />
      {!plain && drawing.mark && height - floor - drawing.mark.y > 12 && <path className="gm-drop" d={`M${drawing.mark.x.toFixed(1)} ${(drawing.mark.y + 8).toFixed(1)}V${(height - floor + 2).toFixed(1)}`} />}
    </svg>
    {children && <div className="gm-stand" style={{ bottom: height - (level.current ?? 0) }}>{children}</div>}
    {track && !plain && <p className="gm-axis" role="img" aria-label={[note ?? t("Bildrate der letzten zehn Minuten"), lowest && t("am niedrigsten um {time} Uhr: {value} FPS", { time, value })].filter(Boolean).join(", ")}>
      {place?.hides !== "since" && <span className="gm-since">{since}</span>}
      {note && !place && <span className="gm-note">{note}</span>}
      {place && <strong style={{ left: place.left }}>{said}</strong>}
      {place?.hides !== "now" && <span className="gm-now">{end}</span>}
    </p>}
  </div>;
});
