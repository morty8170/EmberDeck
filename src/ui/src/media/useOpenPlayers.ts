// What the other open players play, for the choice of the player on the PC. Each question goes to those programs, so it is asked only
// while several of them stand on the screen: when the players or the shown title change, and every 5 seconds. A phone or tablet has
// their names only (Media.sessionNames), and a still picture asks for nothing.
import { useContext, useEffect, useState } from "react";
import { call } from "../bridge";
import { usePageVisible } from "../featureHooks";
import { hostRole } from "../transport";
import type { Media, OpenPlayer } from "../types";
import { StillPreviewContext } from "../widgetContext";

export const PLAYERS_EVERY = 5_000;
const none: readonly OpenPlayer[] = [];

export function useOpenPlayers(media: Media | undefined): readonly OpenPlayer[] {
  const visible = usePageVisible(), still = useContext(StillPreviewContext), several = new Set(media?.sessions ?? []).size > 1;
  const ask = hostRole() === "panel" && !still && visible && several, sessions = media?.sessions?.join("\n"), title = media?.title;
  const [players, setPlayers] = useState(none);
  useEffect(() => {
    if (!ask) { setPlayers(none); return; }
    let live = true, waits = false;
    const read = () => {
      // (A program that takes its time is not asked a second time meanwhile.)
      if (waits) return;
      waits = true;
      // (No answer: the names stay, without a title. The host logs a failed command itself.)
      call("media.players").then((answer) => { if (live) setPlayers(answer?.players ?? none); }).catch(() => undefined).finally(() => { waits = false; });
    };
    read();
    const timer = window.setInterval(read, PLAYERS_EVERY);
    return () => { live = false; window.clearInterval(timer); };
  }, [ask, sessions, title]);
  return players;
}
/** "Second Ember · Demo Radio"; null: the player does not say. */
export const playsNow = (player: OpenPlayer | undefined) => player?.title ? [player.title, player.artist].filter(Boolean).join(" · ") : null;
