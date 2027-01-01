// The line of the last ten minutes that is the horizon of the game's picture: which values it has, where its deepest valley lies, and its
// drawing. One point stands for ten seconds and is their average – unless the lowest reading in them lies clearly below it, then it is
// that one, so a short drop stays a valley. (The PC reads the frame rate every two seconds: what falls between two readings nobody sees,
// so nothing here speaks of "every" drop.) Pure: horizon.test.ts.
import type { HardwareHistory } from "../widgets/hardware/hardwareTypes";

export const SPAN = 600_000;
/** A lowest reading below this share of the average is a drop. */
const DROP = .85;
/** The deepest point is marked when it lies below this share of what is usual. */
const VALLEY = .85;
/** Two points further apart than this belong to two times: the line is broken between them. */
const APART = 45_000;
/** The scale of frame rates never ends below this, so few frames also look like few. */
const LEAST_TOP = 30;

/** `value` null: nothing was read there. */
export interface Point { at: number; value: number | null }
export interface Track { points: Point[]; /** What the upper edge stands for. */ top: number; /** The deepest valley. */ lowest: { at: number; value: number } | null }

/** The value a share of all lies below. */
const share = (sorted: number[], part: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))];
const recent = ({ times, now }: HardwareHistory, value: (i: number) => number | null | undefined): Point[] =>
  times.flatMap((at, i) => at >= now - SPAN && at <= now ? [{ at, value: value(i) ?? null }] : []);

/** The frame rate. null: no game was measured in this time. */
export function fpsTrack(history: HardwareHistory | null): Track | null {
  const average = history?.series["fps.avg"]?.values, low = history?.series["fps.low"]?.values;
  if (!history || !average) return null;
  const points = recent(history, (i) => { const usual = average[i], least = low?.[i]; return usual != null && least != null && least < usual * DROP ? least : usual; });
  const read = points.flatMap(({ value }) => value ?? []).sort((a, b) => a - b);
  if (!read.length) return null;
  // Nine tenths lie below the upper edge: a loading screen with thousands of frames does not press the game flat.
  const usual = share(read, .5), lowest = points.reduce<Track["lowest"]>((least, { at, value }) => value !== null && (!least || value < least.value) ? { at, value } : least, null)!;
  return { points, top: Math.max(LEAST_TOP, share(read, .9) * 1.04), lowest: lowest.value < usual * VALLEY ? lowest : null };
}
/** A load in percent (`key` of the history), for as long as the frame rate may not be measured. */
export function loadTrack(history: HardwareHistory | null, key: string): Track | null {
  const values = history?.series[key]?.values, points = history && values ? recent(history, (i) => values[i]) : [];
  return points.some(({ value }) => value !== null) ? { points, top: 104, lowest: null } : null;
}

export interface Drawing {
  /** The ground below the line: a closed shape over the whole width, down to the bottom. */
  ground: string;
  /** The line itself, and where nothing was read what joins it to the edges and over gaps. */
  line: string; quiet: string;
  /** Where the marked valley lies. */
  mark: { x: number; y: number } | null;
  /** The highest place of the line between two places across. */
  level: (from: number, to: number) => number;
}
const spot = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** Draws a track into a box, `floor` px of it below the lowest value (the labels stand there). Without one it is a straight horizon. */
export function draw(track: Track | null, now: number, width: number, height: number, { floor = 0, edge = 3 }: { floor?: number; edge?: number } = {}): Drawing {
  const across = (at: number) => Math.min(width, Math.max(0, (1 - (now - at) / SPAN) * width));
  const down = (value: number) => edge + (1 - Math.min(value, track!.top) / track!.top) * Math.max(1, height - edge - floor);
  // The pieces in which something was read, each point with its place.
  const pieces: [number, number][][] = [];
  let before = -Infinity;
  for (const { at, value } of track?.points ?? []) {
    if (value === null) { before = -Infinity; continue; }
    if (at - before > APART) pieces.push([]);
    pieces.at(-1)!.push([across(at), down(value)]);
    before = at;
  }
  // A point stands for the ten seconds around it, so the line reaches the edge it is that near to.
  const near = width * 15_000 / SPAN, first = pieces[0]?.[0], last = pieces.at(-1)?.at(-1);
  if (first && first[0] <= near) pieces[0].unshift([0, first[1]]);
  if (last && last[0] >= width - near) pieces.at(-1)!.push([width, last[1]]);
  const all = pieces.flat(), level = edge + height * .03;
  const whole: [number, number][] = all.length ? [[0, all[0][1]], ...all, [width, all.at(-1)![1]]] : [[0, level], [width, level]];
  const path = (points: [number, number][]) => points.map(([x, y], i) => (i ? "L" : "M") + spot(x, y)).join("");
  const joins: [number, number][][] = !all.length ? [] : [...(all[0][0] > 0 ? [[whole[0], all[0]]] : []), ...pieces.slice(1).map((piece, i) => [pieces[i].at(-1)!, piece[0]]), ...(all.at(-1)![0] < width ? [[all.at(-1)!, whole.at(-1)!]] : [])];
  return {
    ground: `${path(whole)}L${spot(width, height + 1)}L${spot(0, height + 1)}Z`,
    line: all.length ? pieces.map((piece) => path(piece.length > 1 ? piece : [piece[0], [piece[0][0] + 1, piece[0][1]]])).join("") : path(whole), quiet: joins.map(path).join(""),
    mark: track?.lowest ? { x: across(track.lowest.at), y: down(track.lowest.value) } : null,
    level: (from, to) => {
      const inside = whole.filter(([x]) => x >= from && x <= to).map(([, y]) => y);
      for (const x of [from, to]) { const i = whole.findIndex(([at]) => at >= x), [bx, by] = whole[i] ?? whole.at(-1)!, [ax, ay] = whole[Math.max(0, i - 1)]; inside.push(bx > ax ? ay + (by - ay) * (x - ax) / (bx - ax) : by); }
      return Math.min(...inside);
    },
  };
}

/** Where the words about the valley stand below it: their left edge, never over "vor 10 min" and "jetzt" – where there is no room beside
 * one of them, that one steps back. */
export function markPlace(x: number, width: number, own: number, left: number, right: number, pad: number, gap = 14): { left: number; hides: "since" | "now" | null } {
  const wanted = Math.min(width - pad - own, Math.max(pad, x - own / 2));
  if (wanted < pad + left + gap) return x < pad + left + gap + own * .25 ? { left: wanted, hides: "since" } : { left: pad + left + gap, hides: null };
  const end = width - pad - right - gap;
  if (wanted + own > end) return x > end - own * .25 ? { left: wanted, hides: "now" } : { left: end - own, hides: null };
  return { left: wanted, hides: null };
}
