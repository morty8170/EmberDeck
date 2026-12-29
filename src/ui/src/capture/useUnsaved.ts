// Captures that could not be saved are still there for a while (CaptureState.waiting): why, for how long, and the three ways out. The quiet
// layer of the card and the settings show the same.
import { useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-capture-pc";
import { confirmWindowMs } from "../twoStep";
import type { CaptureState } from "./captureTypes";
import { unsavedCause } from "./captureCause";

/** `left`: how long it is still there, after a word when the last try did not work either. `retry`, `elsewhere`: the same folder once
 * more, another one. `discard`: throws it away with a second tap, "Wirklich?" (`sure`). */
export function useUnsaved({ waiting }: CaptureState): { cause: string; left: string; working: boolean; sure: boolean; retry: () => void; elsewhere: () => void; discard: () => void } {
  const { run } = useDeckActions(), [working, setWorking] = useState(false), [again, setAgain] = useState(false), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 10_000); return () => window.clearInterval(timer); }, []);
  const [sure, ask] = useState(false);
  useEffect(() => { if (!sure) return; const timer = window.setTimeout(() => ask(false), confirmWindowMs); return () => window.clearTimeout(timer); }, [sure]);
  const minutes = waiting ? Math.max(1, Math.ceil((waiting.until - now) / 60_000)) : 0;
  const doing = async (what: Promise<unknown>) => { setWorking(true); setAgain(false); const well = await what; setWorking(false); if (well === false) setAgain(true); };
  const clip = waiting?.kind === "clip", more = waiting?.more ?? 0, one = minutes < 2;
  const stays = more ? one ? t("{count} Aufnahmen bleiben noch eine Minute da.", { count: more + 1 }) : t("{count} Aufnahmen bleiben noch {n} Minuten da.", { count: more + 1, n: minutes })
    : clip ? one ? t("Dein Clip bleibt noch eine Minute da.") : t("Dein Clip bleibt noch {n} Minuten da.", { n: minutes })
      : one ? t("Dein Bild bleibt noch eine Minute da.") : t("Dein Bild bleibt noch {n} Minuten da.", { n: minutes });
  return {
    cause: waiting ? unsavedCause(waiting.error) : "", working, sure,
    left: again ? `${t("Es hat wieder nicht geklappt.")} ${stays}` : stays,
    discard: () => { if (sure) void run("capture.discard"); ask(!sure); },
    retry: () => void doing(Promise.resolve(run("capture.retry"))),
    elsewhere: () => void doing(Promise.resolve(run("capture.folder", { kind: waiting?.kind ?? "shot" }))),
  };
}
