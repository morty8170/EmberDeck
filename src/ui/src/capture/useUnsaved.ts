// A capture that could not be saved is still there for a while (CaptureState.waiting): why, for how long, and the two ways out. The quiet
// layer of the card and the settings show the same.
import { useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import type { CaptureState } from "./captureTypes";
import { unsavedCause } from "./captureCause";

/** `left`: how long it is still there, after a word when the last try did not work either. `retry`, `elsewhere`: the same folder once
 * more, another one. */
export function useUnsaved({ waiting }: CaptureState): { cause: string; left: string; working: boolean; retry: () => void; elsewhere: () => void } {
  const { run } = useDeckActions(), [working, setWorking] = useState(false), [again, setAgain] = useState(false), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 10_000); return () => window.clearInterval(timer); }, []);
  const minutes = waiting ? Math.max(1, Math.ceil((waiting.until - now) / 60_000)) : 0;
  const doing = async (what: Promise<unknown>) => { setWorking(true); setAgain(false); const well = await what; setWorking(false); if (well === false) setAgain(true); };
  const clip = waiting?.kind === "clip";
  return {
    cause: waiting ? unsavedCause(waiting.error) : "", working,
    left: `${again ? `${t("Es hat wieder nicht geklappt.")} ` : ""}${clip ? minutes > 1 ? t("Dein Clip ist noch da, {n} Minuten lang.", { n: minutes }) : t("Dein Clip ist noch da, eine Minute lang.")
      : minutes > 1 ? t("Dein Bild ist noch da, {n} Minuten lang.", { n: minutes }) : t("Dein Bild ist noch da, eine Minute lang.")}`,
    retry: () => void doing(Promise.resolve(run("capture.retry"))),
    elsewhere: () => void doing(Promise.resolve(run("capture.folder", { kind: waiting?.kind ?? "shot" }))),
  };
}
