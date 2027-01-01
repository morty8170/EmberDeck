// The record: the cover plays and pauses, the ring around it is the timeline, and between them stands the music (RingMusic.tsx). The
// page, the window and the sheet show the same one; a card has its cover with the music alone (RoundCover.tsx).
//
// React draws it once a second, for the time a screen reader hears. The way that is gone and its dot move in between, in steps of
// half a pixel straight on their elements (playbackTime.tsx usePlaybackSteps). Hidden, paused or silent nothing runs.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Music2, Pause, Play } from "lucide-react";
import { defaultLook, type VisualizerStyle } from "../bars";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { timelineKeySteps } from "../NowPlaying";
import { formatClock, usePlaybackPosition, usePlaybackSteps } from "../playbackTime";
import type { Media } from "../types";
import "./disc.css";
import { FINE, follow, reach, RING, turnOf, wayAround } from "./ring";
import { RingMusic } from "./RingMusic";

export interface DiscProps {
  /** The state the timeline is drawn from (useSeek.ts); missing: nothing plays, and the ring is only a groove. */
  media: Media | undefined;
  cover?: string | null;
  playing: boolean;
  /** A tap on the cover; its name for screen readers and the tooltip, and whether it is drawn calm (no right, or no such thing). */
  onTap?: () => void; tap: string; calm?: boolean;
  /** Why a tap does nothing but say so (the player offers no play and pause). */
  reason?: string;
  /** Without it the ring only shows. `begin`: asked before a pull or a key; false: nothing moves (it has said why). */
  onSeek?: (position: number) => void; begin?: () => boolean;
  /** The music is asked for only while this is true. */
  live?: boolean; look?: VisualizerStyle;
}

export function Disc({ media, cover, playing, onTap, tap, calm, reason, onSeek, begin = () => true, live = false, look = defaultLook }: DiscProps) {
  const position = usePlaybackPosition(media), duration = media?.duration ?? 0, root = useRef<HTMLDivElement>(null), ring = useRef<SVGSVGElement>(null), side = useElementSize(root).width || 320;
  /** The place the finger holds, as a share of the title. */
  const [pull, setPull] = useState<number | null>(null), pulled = useRef(0), finger = useRef<number | null>(null), view = useRef(0);
  const at = pull ?? (duration ? Math.min(1, position / duration) : 0), seconds = at * duration, wide = reach(side), can = !!onSeek && duration > 0;
  /** The way that is gone (a share of its length) and the dot at its end; at the very beginning there is none. */
  const gone = useRef<SVGPathElement>(null), knob = useRef<SVGCircleElement>(null);
  const draw = (share: number) => {
    gone.current?.setAttribute("stroke-dasharray", `${share.toFixed(5)} 2`);
    gone.current?.setAttribute("visibility", share > .0005 ? "visible" : "hidden");
    knob.current?.setAttribute("transform", `rotate(${(share * 360).toFixed(3)})`);
  };
  usePlaybackSteps(media, () => Math.PI * RING.line / RING.half * side, (place) => draw(Math.min(1, place / duration)), pull !== null);
  useLayoutEffect(() => { if (pull !== null) draw(pull); });
  const turn = (event: PointerEvent) => { const box = ring.current!.getBoundingClientRect(); return turnOf(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2); };
  const hold = (to: number) => { pulled.current = to; setPull(to); };
  const letGo = (send: boolean) => {
    finger.current = null;
    setPull(null);
    // (The very end would only skip to the next title.)
    if (send) onSeek?.(Math.min(Math.max(0, duration - 1), pulled.current * duration));
  };
  /** The device was turned under the finger (widgets/direct/useDirectGesture.ts has the same rule): the last place counts, nothing
   * follows the finger on the turned page. The page may tell it before or after the finger's next move. */
  const turned = () => finger.current !== null && view.current !== window.innerWidth && (letGo(true), true);
  const onTurn = useEffectEvent(() => { turned(); });
  useEffect(() => { const told = () => onTurn(); window.addEventListener("resize", told); return () => window.removeEventListener("resize", told); }, []);
  // The pull was for this title of this player: with another one, or when it has no length any more (an advert), it ends unsent. The
  // ring under the finger may be gone by then, so no event would end it.
  const drop = useEffectEvent(() => letGo(false));
  useLayoutEffect(() => { drop(); }, [can, media?.title, media?.source]);
  const end = (event: PointerEvent, send: boolean) => {
    if (event.pointerId !== finger.current) return;
    event.stopPropagation();
    if (!turned()) letGo(send);
  };
  const key = (event: KeyboardEvent) => {
    const by = timelineKeySteps[event.key], to = by !== undefined ? position + by : event.key === "Home" ? 0 : event.key === "End" ? duration : null;
    if (!can || to === null) return;
    event.preventDefault();
    if (!begin()) return;
    onSeek(Math.min(Math.max(0, duration - 1), Math.max(0, to)));
  };
  return <div ref={root} className="disc" data-pulled={pull !== null || undefined} data-empty={!media || undefined}>
    <svg ref={ring} className="disc-ring" viewBox={`${-RING.half} ${-RING.half} ${2 * RING.half} ${2 * RING.half}`} aria-hidden="true">
      <circle className="disc-groove" r={RING.line} />
      {media && <RingMusic live={live} look={look} field={RING.record.music} fine={side >= FINE} />}
      {duration > 0 && <><path ref={gone} className="disc-gone" d={wayAround()} pathLength={1} />{can && <circle ref={knob} className="disc-knob" cy={-RING.line} r="13" />}</>}
    </svg>
    <button type="button" className="disc-cover" aria-label={tap} title={reason ?? tap} aria-description={reason} aria-disabled={reason ? true : undefined} data-calm={calm || !!reason || undefined} data-playing={playing || undefined} disabled={!onTap} onClick={onTap}>
      {cover ? <img src={cover} alt="" draggable={false} /> : <Music2 aria-hidden="true" />}
      {/* The state at a glance: a paused record says how it goes on. */}
      {media && !playing && <span className="disc-state" aria-hidden="true"><Play fill="currentColor" /></span>}
      {media && playing && <span className="disc-state" data-press aria-hidden="true"><Pause fill="currentColor" /></span>}
    </button>
    {duration > 0 && <svg className="disc-hold" viewBox={`${-RING.half} ${-RING.half} ${2 * RING.half} ${2 * RING.half}`} role="slider" aria-label={t("Position im Titel")} aria-valuemin={0} aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(seconds)} aria-valuetext={`${formatClock(seconds)} / ${formatClock(duration)}`} aria-disabled={!can || undefined} tabIndex={can ? 0 : -1} data-calm={calm || undefined} onKeyDown={key}>
      <circle className="disc-focus" r={RING.line} />
      {can && <circle className="disc-reach" r={(wide.from + wide.to) / 2} strokeWidth={wide.to - wide.from}
        // A touch here turns the ring: no page swipe begins with it, and none of the page's scrolling. The first finger has it; a
        // second one changes nothing.
        onTouchStart={(event) => event.stopPropagation()}
        onPointerDown={(event) => { if (event.button > 0) return; event.stopPropagation(); if (finger.current !== null || !begin()) return; finger.current = event.pointerId; view.current = window.innerWidth; event.currentTarget.setPointerCapture?.(event.pointerId); hold(turn(event)); }}
        onPointerMove={(event) => { if (event.pointerId === finger.current && !turned()) hold(follow(pulled.current, turn(event))); }}
        onPointerUp={(event) => end(event, true)} onPointerCancel={(event) => end(event, false)} onLostPointerCapture={(event) => end(event, false)} />}
    </svg>}
    {/* While it is pulled the time stands in the middle, where no finger is. */}
    {pull !== null && <output className="disc-time" aria-hidden="true">{formatClock(seconds)}</output>}
  </div>;
}
