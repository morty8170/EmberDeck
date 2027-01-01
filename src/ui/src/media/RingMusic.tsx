// The music around a cover, in the four looks of the visualizers (ring.ts): strokes that grow outwards, whole segments, one thin line,
// a soft wave. Around the record it stands inside the timeline (Disc.tsx), on a card it has all of the rim (RoundCover.tsx).
//
// React draws it once; then one or two paths get a new shape, as often as the screen shows a picture while music plays, and not at all
// in silence, paused or hidden. Beside a game it takes ten steps a second without a glide (NowPlaying.tsx useGlide).
import { memo, useId, useLayoutEffect, useRef } from "react";
import type { VisualizerStyle } from "../bars";
import { useGlide } from "../NowPlaying";
import { allBlocks, bodyOf, musicPath, strokeOf, type Field } from "./ring";
import "./ringMusic.css";

export const RingMusic = memo(function RingMusic({ live, look, field, fine, sample }: {
  /** The music is asked for only while this is true; else the look stands at rest. */
  live: boolean; look: VisualizerStyle; field: Field;
  /** Large enough for twice as many parts (ring.ts FINE). */
  fine: boolean;
  /** Levels to stand still at, for a picture in the settings. */
  sample?: readonly number[];
}) {
  const edge = useRef<SVGPathElement>(null), body = useRef<SVGPathElement>(null), shown = useRef(""), id = useId(), { width, dash } = strokeOf(look, field, fine);
  const paint = (levels: readonly number[]) => {
    const d = musicPath(look, levels, field, fine);
    if (d === shown.current && edge.current?.hasAttribute("d")) return;
    shown.current = d;
    edge.current?.setAttribute("d", d);
    body.current?.setAttribute("d", bodyOf(d, field));
  };
  useGlide(live && !sample, (levels) => paint(sample ?? levels), [look, field, fine, sample]);
  // (Before the first picture, so a cover never stands there without its ring.)
  useLayoutEffect(() => { if (!edge.current?.hasAttribute("d")) paint(sample ?? []); });
  return <g className="ring-music" data-look={look} data-live={(live && !sample) || undefined} strokeWidth={width} strokeDasharray={dash}>
    {look === "wave" && <><radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={field.to}><stop offset={field.from / field.to} stopOpacity=".08" /><stop offset="1" stopOpacity=".55" /></radialGradient>
      <path ref={body} className="ring-body" fill={`url(#${id})`} fillRule="evenodd" /></>}
    {look === "blocks" && <path className="ring-unlit" d={allBlocks(field, fine)} />}
    <path ref={edge} className="ring-edge" />
  </g>;
});
