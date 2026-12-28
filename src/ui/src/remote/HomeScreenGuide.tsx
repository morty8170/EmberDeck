// An iPhone or iPad in its browser: first EmberDeck goes to the Home Screen, because the app there keeps a storage of its own
// and a pairing made in the browser would not reach it. All steps stand there at once, as high up as they can: Safari's own
// sheets cover the lower half of the page while the person follows them, so nobody could turn a page here in between. An
// arrow points at the edge where the first button is.
import "../locales/en-webapp";
import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Marked } from "../dialogs/Marked";
import { t } from "../i18n";
import { BrandMark } from "../Splash";
import type { Platform } from "./device";
import { homeBrowser, homeSteps } from "./homeSteps";
import { useScreenShape } from "./orientation";

const seenKey = "emberdeck.remote.guideSeen";
/** The guide coming up again this soon is the same visit (the page loaded anew). */
const SAME_VISIT_MS = 60_000;

/** Whether this browser showed the guide on an earlier visit; notes this one. */
function seenBefore(now: number): boolean {
  try {
    const first = Number(localStorage.getItem(seenKey));
    if (!(first > 0)) localStorage.setItem(seenKey, String(now));
    return first > 0 && now - first > SAME_VISIT_MS;
  } catch { return false; }
}

/** `fromIcon`: the address is the icon's own (manifest start_url), yet this is a browser: it was added without
 * "Open as Web App". */
export function HomeScreenGuide({ platform, onContinue, fromIcon = false, userAgent = navigator.userAgent }: {
  platform: Platform; onContinue: () => void; fromIcon?: boolean; userAgent?: string;
}) {
  const browser = homeBrowser(userAgent, platform, useScreenShape() === "landscape");
  const [again] = useState(() => seenBefore(Date.now()));
  const note = fromIcon ? t("EmberDeck ging im Browser auf. Lösche das Symbol und füge es noch einmal hinzu. Lass dabei **Als Web-App öffnen** an.")
    : again ? t("Schon hinzugefügt? Dann öffne **EmberDeck** auf dem Home-Bildschirm.")
      : browser.way === "other" ? t("Am einfachsten geht es in **Safari**.") : null;
  return <main className="remote-pair remote-guide" data-way={browser.way}>
    {browser.way === "top" && <span className="remote-guide-arrow" aria-hidden="true"><ArrowUp size={30} /></span>}
    <div className="remote-guide-steps">
      <h1><BrandMark size={30} />{t("Erst zum Home-Bildschirm")}</h1>
      {note ? <p className="remote-guide-note" role={fromIcon ? "alert" : undefined}><Marked text={note} /></p> : <p>{t("So startet EmberDeck wie eine App.")}</p>}
      <ol>{homeSteps(browser).map((step) => <li key={step.text}>
        <span aria-hidden="true">{step.icon}</span>
        <span><Marked text={step.text} />{step.note && <small><Marked text={step.note} /></small>}</span>
      </li>)}</ol>
      <button className="secondary-button" onClick={onContinue}>{t("Im Browser fortfahren")}</button>
    </div>
    {(browser.way === "menu" && !browser.turned || browser.way === "bar") && <span className="remote-guide-arrow" aria-hidden="true"><ArrowDown size={30} /></span>}
  </main>;
}
