// The time beside a record, whose ring is the timeline: "0:31 von 2:18". A tap on the length shows what is left, as in every player.
import "../locales/en-media";
import { t } from "../i18n";
import { formatClock, setShowRemaining, usePlaybackPosition, useShowRemaining } from "../playbackTime";
import type { Media } from "../types";

export function Clock({ media }: { media: Media }) {
  const position = usePlaybackPosition(media), left = useShowRemaining(), duration = media.duration ?? 0;
  if (!duration) return null;
  return <p className="mp-clock"><b>{formatClock(position)}</b> <button type="button" className="time-toggle" aria-label={t("Restzeit anzeigen")} aria-pressed={left} onClick={() => setShowRemaining(!left)}>
    {left ? t("noch {time}", { time: formatClock(Math.max(0, duration - position)) }) : t("von {time}", { time: formatClock(duration) })}</button></p>;
}
