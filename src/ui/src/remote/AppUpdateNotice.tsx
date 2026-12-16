// The Android app is older than the one in this EmberDeck (the PC's `ready`: appShipped; or its bridge is older than this
// page needs): a calm note in the strip above the cards, never a blocker – the old app still works as far as its methods
// go. The app is updated only over the cable (decision E4), so the note says to plug the phone in. It can be dismissed
// for this session and goes by itself once the app reports the new version code (after the cable update the app
// restarts). Never shown in a browser, on an iPhone or iPad, when the app is current, or when the PC does not say its
// version. It is a row of the strip (appNotice.css): while shown the strip is as tall as the row, which this component
// measures and hands to CSS (--app-notice-h), so the text may grow with the device's text size without covering a card.
import { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { t } from "../i18n";
import { appNeedsUpdate } from "./appBridge";
import "./appNotice.css";

let dismissed = false;
/** Test hook: a new session. */
export const forgetAppNoticeDismissal = () => { dismissed = false; };

export function AppUpdateNotice({ shipped }: { shipped?: number | null }) {
  const [, again] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const shown = !dismissed && appNeedsUpdate(shipped);
  useLayoutEffect(() => {
    const element = row.current;
    if (!shown || !element) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--app-notice-h", `${Math.ceil(element.getBoundingClientRect().height) + 2}px`);
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => { observer?.disconnect(); root.style.removeProperty("--app-notice-h"); };
  }, [shown]);
  if (!shown) return null;
  return <div ref={row} className="remote-app-notice" data-place="strip" role="status">
    <p>{t("Neue Version der EmberDeck-App – verbinde das Handy per USB-Kabel mit dem PC, dann aktualisiert EmberDeck sie automatisch.")}</p>
    <button type="button" aria-label={t("Hinweis schließen")} onClick={() => { dismissed = true; again((n) => n + 1); }}><X size={16} aria-hidden="true" /></button>
  </div>;
}
