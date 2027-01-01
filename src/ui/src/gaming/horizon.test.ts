// The horizon of the Gaming page: which ten minutes it shows, that a short drop is a valley and the deepest one is marked, that nothing is
// invented where nothing was read, and where its words stand.
import { describe, expect, it } from "vitest";
import type { HardwareHistory } from "../widgets/hardware/hardwareTypes";
import { draw, fpsTrack, loadTrack, markPlace, SPAN } from "./horizon";

const now = 1_800_000_000_000;
/** An hour of points, one per ten seconds, the last one five seconds ago; `value` by how many minutes ago it was. */
function hour(value: (ago: number) => number | null, low: (ago: number) => number | null = value): HardwareHistory {
  const times = Array.from({ length: 360 }, (_, i) => now - 3_600_000 + (i + .5) * 10_000), at = (read: typeof value) => times.map((time) => read((now - time) / 60_000));
  const series = (values: (number | null)[]) => ({ unit: "FPS", values, min: null, avg: null, max: null });
  return { now, from: now - 3_600_000, times, series: { "fps.avg": series(at(value)), "fps.low": series(at(low)) } };
}
/** One point of ten seconds, that many minutes ago. */
const dropAt = (minutes: number, to: number, usual = 144) => (ago: number) => Math.round((ago - 1 / 12) * 6) === minutes * 6 ? to : usual * .97;

describe("the values of the line", () => {
  it("are the last ten minutes", () => {
    const track = fpsTrack(hour((ago) => (ago > 10 ? 30 : 144)))!;
    expect(track.points).toHaveLength(60);
    expect(track.points.every(({ value }) => value === 144)).toBe(true);
    expect(track.lowest).toBeNull();
  });

  it("show a short drop that the average hides, and mark the deepest with its own value and time", () => {
    const track = fpsTrack(hour(() => 144, (ago) => Math.min(dropAt(8, 110)(ago), dropAt(4, 87)(ago))))!;
    expect(track.lowest!.value).toBe(87);
    expect((now - track.lowest!.at) / 60_000).toBeCloseTo(4, 0);
    expect(track.points.filter(({ value }) => value! < 140).map(({ value }) => value)).toEqual([110, 87]);
  });

  it("mark nothing while the lowest value is an ordinary one", () => {
    expect(fpsTrack(hour(() => 144, (ago) => 144 - 6 * Math.abs(Math.sin(ago))))!.lowest).toBeNull();
  });

  it("keep their scale through a loading screen with thousands of frames, and through very few", () => {
    const loading = fpsTrack(hour((ago) => (ago > 3 && ago < 3.5 ? 3200 : 144)))!;
    expect(loading.top).toBeLessThan(160);
    expect(fpsTrack(hour(() => 12))!.top).toBe(30);
    expect(fpsTrack(hour(() => 1240))!.top).toBeCloseTo(1290, -1);
  });

  it("are none without a game, never 0", () => {
    expect(fpsTrack(null)).toBeNull();
    expect(fpsTrack(hour(() => null))).toBeNull();
    expect(fpsTrack({ ...hour(() => 144), series: {} })).toBeNull();
    // Another game ended twenty minutes ago.
    expect(fpsTrack(hour((ago) => (ago > 20 ? 144 : null)))).toBeNull();
  });

  it("can be a load, from 0 to 100", () => {
    const history = hour(() => 95);
    history.series["/gpu-demo/0|load"] = history.series["fps.avg"];
    expect(loadTrack(history, "/gpu-demo/0|load")).toMatchObject({ top: 104, lowest: null });
    expect(loadTrack(history, "/gpu-other/0|load")).toBeNull();
  });
});

describe("the drawing", () => {
  const numbers = (path: string) => [...path.matchAll(/([ML])([\d.-]+) ([\d.-]+)/g)].map(([, , x, y]) => [Number(x), Number(y)]);

  it("fills the ground over the whole width and lays the line on it", () => {
    const { ground, line, quiet } = draw(fpsTrack(hour(() => 144)), now, 1000, 176, { floor: 34 });
    expect(quiet).toBe("");
    expect(numbers(ground)[0][0]).toBe(0);
    expect(Math.max(...numbers(ground).map(([x]) => x))).toBe(1000);
    expect(ground.endsWith("L1000.0 177.0L0.0 177.0Z")).toBe(true);
    expect([numbers(line)[0][0], numbers(line).at(-1)![0]]).toEqual([0, 1000]);
  });

  it("goes down as far as the value does, 0 right above the labels", () => {
    const { mark } = draw(fpsTrack(hour(() => 144, dropAt(4, 72))), now, 1000, 176, { floor: 34 });
    // Four minutes ago: six tenths from the left.
    expect(Math.abs(mark!.x - 600)).toBeLessThan(10);
    // Half the frames: about half the way down.
    expect(mark!.y).toBeGreaterThan(70);
    expect(mark!.y).toBeLessThan(80);
  });

  it("grows from the right: what was not measured is only joined, never drawn as a value", () => {
    const { line, quiet } = draw(fpsTrack(hour((ago) => (ago < 3 ? 144 : null))), now, 1000, 176);
    expect(numbers(line)[0][0]).toBeCloseTo(700, -2);
    expect(numbers(quiet)).toHaveLength(2);
    expect(numbers(quiet)[0][0]).toBe(0);
  });

  it("is broken where nothing was read for a while", () => {
    const { line, quiet } = draw(fpsTrack(hour((ago) => (ago > 4 && ago < 6 ? null : 144))), now, 1000, 176);
    expect(line.match(/M/g)).toHaveLength(2);
    expect(quiet.match(/M/g)).toHaveLength(1);
  });

  it("is a straight horizon without any value", () => {
    const { line, quiet, mark, level } = draw(null, now, 1000, 176);
    expect(new Set(numbers(line).map(([, y]) => y)).size).toBe(1);
    expect([quiet, mark]).toEqual(["", null]);
    expect(level(700, 950)).toBeCloseTo(numbers(line)[0][1], 1);
  });

  it("says how high it runs where the people stand: its highest place there", () => {
    const track = fpsTrack(hour((ago) => (ago < 1 ? 72 : 144))), { level } = draw(track, now, 1000, 176);
    expect(level(700, 960)).toBeCloseTo(level(100, 600), 0);
    expect(level(930, 1000)).toBeGreaterThan(level(700, 960) + 40);
    // One single point, or a place between two of them.
    expect(Number.isFinite(level(503, 504))).toBe(true);
  });
  it("covers exactly the span it is made for", () => { expect(SPAN).toBe(600_000); });
});

describe("the words about the valley", () => {
  it("stand below it, and beside „vor 10 min“ and „jetzt“ without touching them", () => {
    expect(markPlace(600, 1000, 150, 80, 40, 30)).toEqual({ left: 525, hides: null });
    expect(markPlace(170, 1000, 150, 80, 40, 30)).toEqual({ left: 124, hides: null });
    expect(markPlace(860, 1000, 150, 80, 40, 30)).toEqual({ left: 766, hides: null });
    expect(markPlace(20, 1000, 150, 80, 40, 30)).toEqual({ left: 30, hides: "since" });
    expect(markPlace(990, 1000, 150, 80, 40, 30)).toEqual({ left: 820, hides: "now" });
  });
  it("never leave the picture on a narrow phone", () => {
    for (let x = 0; x <= 345; x += 5) {
      const { left, hides } = markPlace(x, 345, 118, 74, 34, 16);
      expect(left).toBeGreaterThanOrEqual(16);
      expect(left + 118).toBeLessThanOrEqual(329);
      if (hides !== "since") expect(left).toBeGreaterThanOrEqual(16 + 74);
      if (hides !== "now") expect(left + 118).toBeLessThanOrEqual(345 - 16 - 34);
    }
  });
});
