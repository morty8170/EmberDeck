// The PC's music apps ("media.apps") for everything that offers to open one: the media cards of the PC and of a device while
// nothing plays, the windows and sheets behind "⋯", the media page and the choice which of them are offered.
import { useEffect, useState } from "react";
import { useDeckActions } from "./DeckContext";
import type { MusicApp } from "./NowPlaying";
import type { Media } from "./types";

/** The apps as found last, so that a card shows them at once the next time nothing plays. */
let found: MusicApp[] | null = null;

/** The installed apps; null until the PC has answered the first time. `ask` false: nobody asks (a still picture of a card, a
 * device that may not start anything). */
export function useMusicApps(ask = true): MusicApp[] | null {
  const { run } = useDeckActions();
  const [apps, setApps] = useState(ask ? found : null);
  useEffect(() => {
    if (!ask) return;
    let live = true;
    void run("media.apps", {}, { quiet: true }).then((list) => { found = Array.isArray(list) ? list : found ?? []; if (live) setApps(found); });
    return () => { live = false; };
  }, [ask, run]);
  return ask ? apps : null;
}
/** For tests: as after a start. */
export const forgetMusicApps = () => { found = null; };

/** Whether a player (the id Windows gives it) is this app. */
export function isApp({ id, name }: Pick<MusicApp, "id" | "name">, source: string | null | undefined): boolean {
  const key = (source ?? "").toLowerCase().replace(/\s+/g, "");
  return !!key && (key.includes(id) || key.includes(name.toLowerCase().replace(/\s+/g, "")));
}

/** The apps to offer: without those the person took off (`hidden`) and, while something plays, those already among the players,
 * which stand in the choice of the player (MediaSources.tsx) or are the one that plays. */
export const offered = (apps: readonly MusicApp[] | null, hidden?: readonly string[], media?: Media) =>
  (apps ?? []).filter((app) => !hidden?.includes(app.id) && !media?.sessionNames?.includes(app.name) && !(media?.sessions ?? [media?.source]).some((source) => isApp(app, source)));
