// With several players at once (for example Spotify and a video in the browser) Windows decides which one the deck
// shows. This small row lets the person pick one instead; the host keeps the choice while that player is open.
import { useDeckActions } from "./DeckContext";
import { appLabel } from "./NowPlaying";
import { sourceChoices } from "./sourceChoices";
import type { Media } from "./types";
import { t } from "./i18n";

export function MediaSources({ media }: { media: Media | undefined }) {
  const { run } = useDeckActions();
  const choices = sourceChoices(media?.available ? media.sessions : undefined, appLabel);
  if (!choices.length) return null;
  return <div className="np-sources" role="group" aria-label={t("Wiedergabequelle")}>
    {choices.map(({ source, label }) => <button key={source} className={`sleep-tiny ${source === media?.source ? "on" : ""}`}
      aria-pressed={source === media?.source} onClick={() => void run("media.source", { source })}>{label}</button>)}
    {media?.chosen && <button className="sleep-tiny" onClick={() => void run("media.source", { source: null })}>{t("Automatisch")}</button>}
  </div>;
}
