// How the last capture ended, as a screen reader hears it on the PC.
import { t } from "../i18n";
import "../locales/en-capture-pc";
import type { CaptureState } from "./captureTypes";
import { captureWords } from "./captureWords";

/** Something on this PC can ask for the last seconds, or they are switched on: only then the switch for them is no riddle. */
export const canKeep = ({ clips, replay }: CaptureState) => (clips === "ok" || clips === "unchecked") && (replay.holds > 0 || replay.mode !== "off");

/** Why there are no seconds a clip could be made of; "" while they are kept or just about to be. */
export function clipsRest({ clips, replay }: Pick<CaptureState, "clips" | "replay">): string {
  const because = (words: string[]) => `${t("Clips")}: ${words[0]}`;
  if (clips !== "ok" && clips !== "unchecked") return because(captureWords.impossible());
  if (replay.mode === "off") return t("Clips sind aus");
  if (replay.state === "waiting") return t("Clips warten auf ein Spiel");
  if (replay.state === "paused") return because(replay.reason === "battery" ? captureWords.battery() : replay.reason === "noScreen" ? captureWords.noScreen() : captureWords.pause());
  if (replay.state === "failed" && replay.reason !== "driver") return because(replay.reason === "busy" ? captureWords.busy() : replay.reason === "noPicture" ? captureWords.noPicture() : captureWords.failed());
  return "";
}
/** The answer to the keyboard shortcut for clips while nothing is kept; "" for everything else. */
export const shortcutRests = (state: CaptureState) => state.result?.error === "notReady" && state.result.key.startsWith("clip:") ? clipsRest(state) : "";

/** What is on a clip and for how long "in games" is, before the yes and beside the choice. */
export const onEveryClip = () => t("Im Clip ist der ganze Bildschirm, auch private Fenster und Nachrichten. „Nur in Spielen“ gilt, solange das Spiel läuft, auch wenn es minimiert ist.");
export const staysInMemory = (n: number) => t("Bis du tippst, bleibt alles im Arbeitsspeicher, etwa {n} MB. EmberDeck lädt nichts hoch.", { n });

/** "30 Sekunden", "eine Minute", "2 Minuten". */
export const spokenLength = (seconds: number) => seconds === 60 ? t("eine Minute") : seconds > 60 && seconds % 60 === 0 ? t("{n} Minuten", { n: seconds / 60 }) : t("{n} Sekunden", { n: Math.round(seconds) });

/** How the last capture ended, said once ("" while there is nothing to say). */
export function said(state: CaptureState): string {
  const { result, last, waiting } = state;
  if (result?.key.startsWith("clip:")) {
    if (result.error === "notReady") return shortcutRests(state) ? "" : t("Einen Moment …"); // the message says it (captureAnswer.ts)
    if (result.error) return waiting ? t("Der Clip ist noch nicht gespeichert") : t("Der Clip hat nicht geklappt");
    return last?.id === result.id && last?.black ? t("Clip gespeichert, das Bild ist schwarz") : t("Clip gespeichert, {length}", { length: spokenLength(result.seconds ?? 0) });
  }
  if (result?.id) return last?.id === result.id && last.black ? t("Screenshot gespeichert, das Bild ist schwarz") : result.copied ? t("Screenshot gespeichert und kopiert")
    : result.copied === false ? t("Screenshot gespeichert, nicht kopiert") : t("Screenshot gespeichert");
  return !result?.error ? "" : waiting ? t("Der Screenshot ist noch nicht gespeichert") : t("Der Screenshot hat nicht geklappt");
}
