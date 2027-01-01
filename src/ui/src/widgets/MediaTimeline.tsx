// Position line and times of the media players: the card and the dialog on the PC, the player of a phone or tablet.
import { t } from "../i18n";
import { PlaybackTimes, usePlaybackPosition } from "../playbackTime";
import type { Media } from "../types";
import { Slider } from "./Basics";

/** The times change once a second, the line runs in between (Basics.tsx `track`). */
export function MediaTimeline({ media, onSeek }: { media: Media; onSeek: (position: number) => void }) {
  const position = usePlaybackPosition(media);
  const duration = media.duration ?? 0;
  return <div className="media-timeline"><Slider label={t("Wiedergabeposition")} of={`${media.source}\n${media.title}\n${!duration}`}
    track={media} value={duration ? position / duration : 0} disabled={!media.controls?.seek}
    onCommit={(value) => onSeek(value * duration)} />
    <div><PlaybackTimes position={position} duration={duration} /></div></div>;
}
