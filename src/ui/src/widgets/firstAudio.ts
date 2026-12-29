// What the cards of the sound say before the PC has said anything about it (after a start, a reload, on a slow connection): at
// first only their quiet frame, never "no device", which nobody knows yet; after a few seconds one calm sentence.
import { useEffect, useState } from "react";
import { useSnapshot } from "../DeckContext";
import { t } from "../i18n";

/** The first state mostly comes within a second. */
const LATE_MS = 5000;
export type AudioWait = "quiet" | "late" | null;
/** null: the PC has said something, if only that its sound cannot be read. */
export function useFirstAudio(): AudioWait {
  const waits = useSnapshot((s) => !s.audio && !s.audioError), [late, setLate] = useState(false);
  useEffect(() => {
    if (!waits) return;
    const timer = window.setTimeout(() => setLate(true), LATE_MS);
    return () => { window.clearTimeout(timer); setLate(false); };
  }, [waits]);
  return !waits ? null : late ? "late" : "quiet";
}
export const noAudioYet = () => t("Dein PC meldet seinen Ton noch nicht.");
/** The same for the line under a tile's title, and its shorter wording for a narrow one. */
export const noAudioState = (wait: AudioWait) => wait === "late" ? [t("Noch nicht gemeldet"), t("Wartet")] : ["…"];
/** A frame of something that is not there yet. */
export const faint = { opacity: .45 };
