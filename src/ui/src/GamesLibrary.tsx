// The person's games with their corrections (own names, hidden ones, games added by hand) and starting one, for the game card, the Gaming page and
// the library's window. The window itself (gaming/LibraryDialog.tsx) loads when it opens, on the PC only.
import { useEffect, useMemo, useState } from "react";
import { clearArtworkCaches } from "./artworkCache";
import { useDeckActions, useProfile } from "./DeckContext";
import { applyCorrections, recordLaunch, type LibraryEntry } from "./gameLibrary";
import { t } from "./i18n";
import { lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";

/** The library with the person's corrections, loaded once per open dialog/page and after changes. `active` false: not asked for (a device that
 * may not see it). */
export function useLibrary(stamp = 0, force = false, active = true) {
  const { run } = useDeckActions();
  const profile = useProfile();
  const [raw, setRaw] = useState<LibraryEntry[] | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const refresh = Boolean(stamp && force);
    void run(refresh ? "games.refresh" : "games.library").then((list) => {
      // "Neu einlesen": covers that were missing (or failed to load) are asked for again.
      if (refresh) clearArtworkCaches();
      if (live) setRaw(Array.isArray(list) ? list : []);
    });
    return () => { live = false; };
  }, [run, stamp, force, active]);
  const settings = profile.settings.games;
  const games = useMemo(() => raw ? applyCorrections(raw, settings) : null, [raw, settings]);
  return { raw, games, settings };
}

/** Starts a game and remembers the start (for "zuletzt gespielt" of launchers that do not report it). */
export function useLaunch() {
  const { run, update, worked } = useDeckActions();
  return async (game: { id: string; title: string }) => {
    if (await run("games.launch", { id: game.id }) === undefined) return false;
    worked(t("{title} wird gestartet …", { title: game.title }));
    update((p) => { p.settings.games = recordLaunch(p.settings.games ?? {}, game.id, Date.now()); });
    return true;
  };
}

export type Owned = { ready: boolean; games: { id: string; title: string; playtime: number; lastPlayed?: number | null }[]; error?: string };
export type Suggestion = { title: string; path: string };

export const GamesLibraryDialog = lazyPart<{ onClose: () => void }>(notOnPhone("gaming/LibraryDialog.tsx", () => import("./gaming/LibraryDialog").then((m) => m.GamesLibraryDialog)));
