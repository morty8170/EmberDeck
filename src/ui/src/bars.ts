// Shapes of the live music visualizers (NowPlaying.tsx), kept free of React so the tests can use them.
import { labels, msg } from "./i18n";

/** The styles a visualizer can have: bars (the classic), a line, LED blocks and a mirrored wave. */
export const visualizerStyles = ["bars", "line", "blocks", "wave"] as const;
export type VisualizerStyle = (typeof visualizerStyles)[number];
export const visualizerLabels = labels({ bars: msg("Säulen"), line: msg("Linie"), blocks: msg("Blöcke"), wave: msg("Welle") });

/** Levels 0..1 for `count` places from the host's 24 bands: the loudest band of each group, at least `floor`. */
export function bandLevels(bands: number[], count: number, floor: number): number[] {
  const per = 24 / count;
  return Array.from({ length: count }, (_, i) => {
    const group = bands.slice(Math.floor(i * per), Math.floor((i + 1) * per));
    return Math.min(1, Math.max(floor, group.length ? Math.max(...group) : 0));
  });
}

/** Bar heights for `count` bars (at least .08), as CSS values. With `steps`, each height is rounded up to whole
 *  steps (the LED blocks light whole segments, never half of one). */
export function barLevels(bands: number[], count: number, steps?: number): string[] {
  return bandLevels(bands, count, .08).map((level) => (steps ? Math.ceil(level * steps) / steps : level).toFixed(3));
}

/** Size of the drawing the line and the wave are made in (the SVG stretches it to the space it gets). */
export const curveBox = { width: 240, height: 100 } as const;

const round = (n: number) => Math.round(n * 10) / 10;

/** A smooth path through the points (Catmull-Rom as cubic Béziers), control points kept inside the box. */
function smooth(points: [number, number][], move = true): string {
  const clamp = (y: number) => Math.min(curveBox.height, Math.max(0, y));
  let d = move ? `M${round(points[0][0])} ${round(points[0][1])}` : `L${round(points[0][0])} ${round(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) / 6, clamp(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) / 6, clamp(p2[1] - (p3[1] - p1[1]) / 6)];
    d += `C${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(c2[1])} ${round(p2[0])} ${round(p2[1])}`;
  }
  return d;
}

/** The SVG path of the line or the wave for these bands (silence: a flat line at the bottom, a thin wave in the
 *  middle). The line runs along the bottom like the bars; the wave is mirrored around the middle and closed. */
export function spectrumPath(bands: number[], kind: "line" | "wave", count = 24): string {
  const { width, height } = curveBox;
  const levels = bandLevels(bands, count, .03);
  const x = (i: number) => (i / (count - 1)) * width;
  if (kind === "line") return smooth(levels.map((level, i) => [x(i), height - 4 - level * (height - 8)]));
  const middle = height / 2;
  const top = levels.map((level, i): [number, number] => [x(i), middle - level * (middle - 2)]);
  const bottom = levels.map((level, i): [number, number] => [x(i), middle + level * (middle - 2)]).reverse();
  return `${smooth(top)}${smooth(bottom, false)}Z`;
}
