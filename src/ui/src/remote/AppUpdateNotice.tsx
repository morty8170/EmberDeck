// The Android app is older than the one in this EmberDeck (the PC's `ready`: appShipped; or its bridge is older than this
// page needs): a calm note in the strip above the cards, never a blocker – the old app still works as far as its methods
// go. The app is updated only over the cable (decision E4), so over Wi-Fi and on the road the note asks to plug the phone
// in; what happens then follows the PC's switch "App automatisch aktualisieren" (`auto`: by itself, else with the button on
// the PC). It can be dismissed for this session and goes by itself once the app reports the new version code (after the
// cable update the app starts again). Never shown in a browser, on an iPhone or iPad, when the app is current, or when the
// PC does not say its version. A row of the strip (appNotice.css, noticeRow.ts).
import { useState } from "react";
import { X } from "lucide-react";
import { t } from "../i18n";
import { appNeedsUpdate, appVia } from "./appBridge";
import { useNoticeRow } from "./noticeRow";
import "./appNotice.css";

let dismissed = false;
/** Test hook: a new session. */
export const forgetAppNoticeDismissal = () => { dismissed = false; };

export function AppUpdateNotice({ shipped, auto }: { shipped?: number | null; auto?: boolean | null }) {
  const [, again] = useState(0);
  const shown = !dismissed && appNeedsUpdate(shipped);
  const row = useNoticeRow(shown);
  if (!shown) return null;
  return <div ref={row} className="remote-app-notice" data-place="strip" role="status">
    <p>{t("Eine neue App-Version ist da.")}{" "}{appVia() === "cable" ? t("Kommt sie nicht gleich von selbst, tippe am PC unter „Handy & Tablet“ auf „App aktualisieren“.")
      : auto === false ? t("Stecke das Handy bitte per USB-Kabel am PC an (USB-Debugging an) und tippe dort auf „App aktualisieren“.")
      : t("Stecke das Handy bitte per USB-Kabel am PC an (USB-Debugging an), dann aktualisiert sich die App von selbst.")}</p>
    <button type="button" aria-label={t("Hinweis schließen")} onClick={() => { dismissed = true; again((n) => n + 1); }}><X size={16} aria-hidden="true" /></button>
  </div>;
}
