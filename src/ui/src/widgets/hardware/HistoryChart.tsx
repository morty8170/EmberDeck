// A series of the hardware history as a light SVG chart in the theme's accent: the last hour from left ("vor 60 min") to
// right ("jetzt"), the line broken where nothing was read (a gap the host marked, or a value missing), and below it the
// lowest, average and highest reading of the hour (the host's, from every reading, not from the thinned points).
import { useId } from "react";
import { t } from "../../i18n";
import type { HistorySeries } from "./hardwareTypes";

const W = 300, H = 90;

/** The line's segments as SVG paths (x over the hour, y between `low` and `high`), and their areas down to the bottom. */
export function chartPaths(times: readonly number[], values: readonly (number | null)[], from: number, now: number, low: number, high: number) {
  const span = Math.max(1, now - from), range = high - low || 1;
  const lines: string[] = [], areas: string[] = [];
  let points: [number, number][] = [];
  const close = () => {
    if (points.length === 1) points.push([points[0][0] + 0.8, points[0][1]]);
    if (points.length >= 2) {
      const d = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
      lines.push(d);
      areas.push(`${d} L${points[points.length - 1][0].toFixed(1)} ${H} L${points[0][0].toFixed(1)} ${H} Z`);
    }
    points = [];
  };
  times.forEach((time, i) => {
    const value = values[i];
    if (value == null || !Number.isFinite(value) || time < from) { close(); return; }
    const x = Math.min(W, Math.max(0, ((time - from) / span) * W));
    const y = H - 4 - ((Math.min(high, Math.max(low, value)) - low) / range) * (H - 10);
    points.push([x, y]);
  });
  close();
  return { lines, areas };
}

export function HistoryChart({ title, series, times, from, now, format, range }: {
  title: string;
  series: HistorySeries | undefined;
  times: readonly number[];
  from: number;
  now: number;
  /** A value with its unit ("42 %", "3,8 GHz"). */
  format: (value: number) => string;
  /** Fixed bounds (a percentage 0–100; a rate from 0 with `null` above); else the hour's own lowest and highest value. */
  range?: [number | null, number | null];
}) {
  const id = useId();
  const values = series?.values ?? [];
  const shown = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (!series || shown.length === 0) return <figure className="hw-chart empty">
    <figcaption><strong>{title}</strong></figcaption>
    <p className="muted">{t("Noch kein Verlauf – er füllt sich mit jeder Messung.")}</p>
  </figure>;
  const lowest = Math.min(...shown), highest = Math.max(...shown);
  // Own bounds get some room above and below (a calm line, not every swing at full height); never below 0 for values
  // that are never negative.
  const room = Math.max((highest - lowest) * 0.25, Math.abs(highest) * 0.05, 1e-6);
  const low = range?.[0] ?? (lowest >= 0 ? Math.max(0, lowest - room) : lowest - room);
  const high = Math.max(range?.[1] ?? highest + room, highest);
  const { lines, areas } = chartPaths(times, values, from, now, low, high);
  const stats = { min: series.min == null ? "—" : format(series.min), avg: series.avg == null ? "—" : format(series.avg), max: series.max == null ? "—" : format(series.max) };
  return <figure className="hw-chart" aria-labelledby={id}>
    <figcaption id={id}><strong>{title}</strong>
      <span className="sr-only">{t("Letzte Stunde: Tiefstwert {min}, Durchschnitt {avg}, Höchstwert {max}", stats)}</span></figcaption>
    <div className="hw-chart-plot" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <line className="hw-chart-rule" x1="0" x2={W} y1={H / 2} y2={H / 2} vectorEffect="non-scaling-stroke" />
        {areas.map((d, i) => <path key={`a${i}`} className="hw-chart-area" d={d} />)}
        {lines.map((d, i) => <path key={`l${i}`} className="hw-chart-line" d={d} vectorEffect="non-scaling-stroke" />)}
      </svg>
      <span className="hw-chart-top">{format(high)}</span>
      <span className="hw-chart-bottom">{format(low)}</span>
    </div>
    <div className="hw-chart-axis" aria-hidden="true"><span>{t("vor 60 min")}</span><span>{t("jetzt")}</span></div>
    <dl className="hw-chart-stats" aria-hidden="true">
      <div><dt>{t("Tiefstwert")}</dt><dd>{stats.min}</dd></div>
      <div><dt>{t("Durchschnitt")}</dt><dd>{stats.avg}</dd></div>
      <div><dt>{t("Höchstwert")}</dt><dd>{stats.max}</dd></div>
    </dl>
  </figure>;
}
