// The release notes (whatsNew.ts, about 80 kB of text, the largest part of the interface most starts never show) load
// the first time they are needed (lazyPart.tsx, lazyModule; the start budget, bundleBudget.ts): what's new once after an
// update (shell/useTour.ts, shell/HintCards.tsx) and "Hilfe & Info" (HelpPanel.tsx). A phone or tablet never loads them
// (notOnPhone.ts): it shows no tour, no hint cards and no settings.
import { useEffect, useState } from "react";
import { lazyModule } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

export const releaseNotes = lazyModule(notOnPhone("onboarding/whatsNew.ts", () => import("./whatsNew")));

/** The release notes, null for the first moment while they load (a few milliseconds from disk) or when the file is
 * missing (reported, lazyModule). */
export function useReleaseNotes() {
  const [notes, setNotes] = useState(releaseNotes.now);
  useEffect(() => {
    if (notes) return;
    let live = true;
    void releaseNotes().then((loaded) => { if (live) setNotes(loaded); }, () => undefined);
    return () => { live = false; };
  }, [notes]);
  return notes;
}
