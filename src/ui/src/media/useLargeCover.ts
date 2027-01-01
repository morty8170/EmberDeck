// Windows gives a cover of 300 × 300 px, which looks soft on a large page. While Spotify plays with a connected account, the PC gets
// the same cover once per title in the size Spotify has it (SpotifyService "art"); it takes the small one's place when it is there.
// Quiet: without an answer, or while Spotify still names the title before, the small one stays.
import { useContext, useEffect, useState } from "react";
import { call } from "../bridge";
import { StillPreviewContext, useWidgetArgs } from "../widgetContext";
import type { Player } from "./usePlayer";

/** Spotify names a new title a moment after Windows does, and the PC keeps an answer for 10 s. */
const ASK_AFTER = [1_200, 11_500];

export function useLargeCover({ media, plays, connected }: Pick<Player, "media" | "plays" | "connected">): string | null {
  const args = useWidgetArgs(), still = useContext(StillPreviewContext), title = plays && connected && !still ? media?.title : undefined;
  const [found, setFound] = useState<{ title: string; cover: string } | null>(null);
  useEffect(() => {
    if (!title) return;
    let live = true, timer = 0;
    const ask = (turn: number) => {
      // (Without an answer the small cover stays; the library names what Spotify refuses.)
      timer = window.setTimeout(() => void call("spotify.read", args({ part: "art" }, ["part"])).then((art) => {
        if (!live) return;
        if (art?.name?.toLowerCase() === title.toLowerCase()) { if (art.cover) setFound({ title, cover: art.cover }); }
        else if (turn + 1 < ASK_AFTER.length) ask(turn + 1);
      }).catch(() => undefined /* the small cover stays */), ASK_AFTER[turn]);
    };
    ask(0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [title, args]);
  return found && found.title === title ? found.cover : null;
}
