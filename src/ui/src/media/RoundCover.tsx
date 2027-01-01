// The round cover of a media card with the music around it (RingMusic.tsx), on the PC, a phone and a tablet, playing and at rest. It is no
// timeline: a card has the straight one where it has room. What a tap on the picture does, its owner says.
import { useContext, useRef, type ReactNode } from "react";
import type { VisualizerStyle } from "../bars";
import { useElementSize } from "../featureHooks";
import { StillPreviewContext } from "../widgetContext";
import { FINE, RING, SAMPLE } from "./ring";
import { RingMusic } from "./RingMusic";
import "./roundCover.css";

/** `look` null: no music around it (switched off, or nothing plays), the cover takes the whole circle. */
export function RoundCover({ look, live = false, sample, className = "", children }: {
  look: VisualizerStyle | null;
  /** Music plays. */
  live?: boolean;
  /** A picture of the look that stands still, for the settings. */
  sample?: boolean;
  className?: string;
  /** One element: the picture, or a button with it. */
  children: ReactNode;
}) {
  // (The small cards in the widget library ask the PC for nothing.)
  const root = useRef<HTMLDivElement>(null), side = useElementSize(root).width, still = useContext(StillPreviewContext) && live;
  return <div ref={root} className={`round-cover ${className}`} data-look={look ?? undefined}>
    {look && <svg viewBox={`${-RING.half} ${-RING.half} ${2 * RING.half} ${2 * RING.half}`} aria-hidden="true" focusable="false"><RingMusic live={live} look={look} field={RING.card.music} fine={side >= FINE} sample={sample || still ? SAMPLE : undefined} /></svg>}
    {children}
  </div>;
}
