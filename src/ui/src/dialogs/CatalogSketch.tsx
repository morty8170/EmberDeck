// The library list's picture of a widget that would have to ask first (weather, covers, news, Discord …): its shape, drawn
// without any values, so the list asks neither the host nor an online service for widgets the person does not have. The
// other widgets show themselves (WidgetLibrary.tsx); the chosen one is real beside the list either way.
import type { ReactNode } from "react";
import "./catalogSketch.css";
import type { Snapshot, WidgetKind } from "../types";
import { WidgetIcon } from "../widgets";

/** Drawn on 160 × 78; `a`: in the accent. */
const box = (x: number, y: number, w: number, h: number, { a = false, o = a ? .9 : .3, r = Math.min(h / 2, 6) }: { a?: boolean; o?: number; r?: number } = {}) =>
  <rect key={`${x} ${y} ${w}`} x={x} y={y} width={w} height={h} rx={r} fill={a ? "var(--accent)" : "currentColor"} opacity={o} />;
const dot = (cx: number, cy: number, r: number, a = false, o = a ? .9 : .3) =>
  <circle key={`${cx} ${cy} ${r}`} cx={cx} cy={cy} r={r} fill={a ? "var(--accent)" : "currentColor"} opacity={o} />;
const line = (points: string, a = true) => <polyline key={points} points={points} fill="none" stroke={a ? "var(--accent)" : "currentColor"}
  strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" opacity={a ? .9 : .4} />;
const rows = (draw: (y: number, index: number) => ReactNode) => [8, 33, 58].map(draw);
/** Two lines of text, the first one stronger. */
const text = (x: number, y: number, first: number, second: number) => [box(x, y, first, 6, { o: .5 }), box(x, y + 10, second, 4)];

const sketches: Partial<Record<WidgetKind, () => ReactNode>> = {
  weather: () => [dot(33, 23, 13, true), <path key="cloud" d="M34 40h30a9 9 0 0 0 0-18 13 13 0 0 0-25-2 10 10 0 0 0-5 20z" fill="currentColor" opacity=".55" />,
    box(86, 13, 34, 15, { o: .6 }), box(86, 34, 58, 5), ...[12, 51, 90, 129].flatMap((x) => [box(x, 54, 14, 4), box(x - 2, 63, 19, 8, { o: .45 })])],
  game: () => [6, 45, 84, 123].map((x, i) => box(x, 6, 32, 48, { a: !i, o: i ? .42 - i * .07 : .85, r: 6 })).concat([6, 45, 84, 123].map((x) => box(x, 61, 24, 5))),
  discord: () => [20, 60, 100, 140].flatMap((x, i) => [dot(x, 28, 15, !i, i ? .34 : .85), box(x - 12, 52, 24, 5)]),
  news: () => rows((y) => [box(6, y - 2, 24, 18, { r: 5, a: y === 8 }), ...text(39, y, 100, 74)]),
  markets: () => rows((y, i) => [...text(6, y, 34, 22), line([0, 1, 2, 3, 4, 5].map((n) => `${58 + n * 11},${y + 8 + [[4, 1, 3, -3, -2, -6], [-3, 0, -4, 2, 1, 5], [5, 2, 3, -1, -4, -5]][i][n]}`).join(" "), i !== 1), box(126, y + 3, 28, 7, { o: .5 })]),
  github: () => [line("14,14 14,64", false), dot(14, 14, 6, true), dot(14, 39, 6), dot(14, 64, 6), ...rows((y) => text(32, y, 76, 104))],
  friends: () => rows((y, i) => [dot(16, y + 7, 9), dot(23, y + 13, 4, i < 2, i < 2 ? 1 : .5), ...text(36, y, 66 - i * 9, 46)]),
  calendar: () => rows((y, i) => [box(6, y - 2, 22, 18, { r: 5, a: !i }), ...text(38, y, 88 - i * 14, 50)]),
  photos: () => [box(6, 4, 148, 70, { o: .16, r: 8 }), dot(120, 24, 8, true), <path key="hills" d="M6 66l38-36 30 27 18-15 62 32H14a8 8 0 0 1-8-8z" fill="currentColor" opacity=".45" />],
  windows: () => [box(8, 6, 92, 50, { o: .2, r: 7 }), box(16, 13, 40, 5, { o: .5 }), box(52, 24, 100, 48, { a: true, o: .75, r: 7 }), box(61, 31, 44, 5, { o: .75 })],
  storage: () => rows((y, i) => [box(6, y, 40, 6, { o: .5 }), box(6, y + 10, 148, 6), box(6, y + 10, [104, 66, 38][i], 6, { a: true })]),
  batteries: () => rows((y, i) => [dot(14, y + 7, 7), box(30, y + 4, 56 - i * 8, 6, { o: .5 }), box(112, y, 38, 14, { r: 4 }), box(114, y + 2, [30, 20, 11][i], 10, { a: true, r: 3 }), box(151, y + 4, 3, 6, { r: 1 })]),
  network: () => [box(6, 6, 34, 6, { o: .5 }), box(6, 18, 24, 9, { o: .6 }), line("52,24 66,16 80,20 94,8 108,14 122,9 136,17 152,7"),
    box(6, 44, 34, 6, { o: .5 }), box(6, 56, 24, 9, { o: .6 }), line("52,62 66,58 80,64 94,56 108,60 122,52 136,59 152,55", false)],
  powerplan: () => [6, 58, 110].flatMap((x, i) => [box(x, 14, 44, 50, { a: i === 1, o: i === 1 ? .85 : .2, r: 8 }), dot(x + 22, 33, 7, false, .7), box(x + 10, 49, 24, 5, { o: .6 })]),
  hdr: () => [8, 86].flatMap((x, i) => [box(x, 6, 66, 40, { a: !i, o: i ? .2 : .75, r: 6 }), box(x + 26, 49, 14, 4), box(x + 16, 61, 34, 13, { a: !i, o: i ? .3 : .9, r: 6.5 })]),
  capture: () => [box(6, 4, 46, 33, { a: true, o: .75, r: 7 }), box(6, 41, 46, 33, { o: .2, r: 7 }), box(60, 4, 94, 70, { o: .16, r: 8 }), dot(130, 22, 7, true),
    <path key="hills" d="M60 66l26-26 20 18 13-11 35 22v-3a8 8 0 0 1-8 8H68a8 8 0 0 1-8-8z" fill="currentColor" opacity=".45" />],
  phone: () => [box(8, 3, 36, 72, { o: .2, r: 8 }), box(20, 67, 12, 3, { o: .6 }), ...rows((y, i) => [dot(62, y + 7, 7, !i), ...text(78, y, 60 - i * 8, 74)])],
};
/** Widgets that can show themselves in the list once the live data has their part (a page shows them already). */
const parts: Partial<Record<WidgetKind, (snapshot: Snapshot) => unknown>> = {
  storage: (s) => s.storage, batteries: (s) => s.batteries, network: (s) => s.network, powerplan: (s) => s.powerPlan,
};
export const drawsSketch = (kind: WidgetKind, snapshot: Snapshot) => kind in sketches && !parts[kind]?.(snapshot);

export function CatalogSketch({ kind, label }: { kind: WidgetKind; label: string }) {
  return <div className="library-preview-box">
    <div className="library-sketch">
      <span className="library-sketch-title"><WidgetIcon kind={kind} />{label}</span>
      <svg viewBox="0 0 160 78" aria-hidden="true">{sketches[kind]?.()}</svg>
    </div>
  </div>;
}
