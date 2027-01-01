// "hardware.history" as the demo PC of a phone answers it: the same hour shim.ts draws inside the page (there the function has to stay
// in one piece with the rest). The last hour from each series' base value and swing, one point per 10 s; the frame rate only while
// a demo game ran, with its short drops.
import type { DemoBundle } from "./demo-data";
import type { HardwareHistory } from "../src/widgets/hardware/hardwareTypes";

export function demoHour({ history, played, drops }: DemoBundle["hardware"], group: string): HardwareHistory {
  const spec = history[group] ?? {}, now = Date.now(), from = now - 3_600_000, keys = Object.keys(spec), times = Array.from({ length: 360 }, (_, i) => from + (i + .5) * 10_000);
  const series = Object.fromEntries(keys.map((key, j) => {
    const [unit, base, swing] = spec[key], values = times.map((time, i): number | null => {
      const ago = (now - time) / 60_000, drop = drops.find(([at]) => at - ago >= 0 && at - ago < 1 / 6);
      if (group === "fps" && !played.some(([start, end]) => ago <= start && ago >= end)) return null;
      if (key === "fps.low" && drop) return drop[1];
      const value = base + swing * (.55 * Math.sin(i / 23 + j) + .3 * Math.sin(i / 7.3 + j * 2) + .15 * Math.sin(i / 2.1 + j));
      return Math.round(Math.min(unit === "%" ? 100 : Infinity, Math.max(0, value)) * 100) / 100;
    }), read = values.filter((value) => value !== null);
    return [key, { unit, values, min: read.length ? Math.min(...read) : null, max: read.length ? Math.max(...read) : null, avg: read.length ? Math.round(read.reduce((a, b) => a + b, 0) / read.length * 100) / 100 : null }];
  }));
  return { now, from, times, series };
}
