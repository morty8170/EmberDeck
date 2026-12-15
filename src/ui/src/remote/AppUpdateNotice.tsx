// The Android app is older than this page needs (appBridge.ts requiredBridgeApi) or older than the one in this EmberDeck
// (the PC's `ready`: appShipped): a calm note, never a blocker – the old app still works as far as its methods go. The
// app is updated only over the cable (decision E4), so the note says to plug the phone in. It can be dismissed for this
// session and goes by itself once the app reports the new version code (after the cable update the app restarts).
// Never shown in a browser, on an iPhone or iPad, when the app is current, or when the PC does not say its version.
import { useState } from "react";
import { X } from "lucide-react";
import { t } from "../i18n";
import { appNeedsUpdate } from "./appBridge";
import "./appNotice.css";

let dismissed = false;
/** Test hook: a new session. */
export const forgetAppNoticeDismissal = () => { dismissed = false; };

export function AppUpdateNotice({ shipped }: { shipped?: number | null }) {
  const [, again] = useState(0);
  if (dismissed || !appNeedsUpdate(shipped)) return null;
  return <div className="remote-app-notice" role="status">
    <p>{t("Neue Version der EmberDeck-App – verbinde das Handy per USB-Kabel mit dem PC, dann aktualisiert EmberDeck sie automatisch.")}</p>
    <button type="button" aria-label={t("Hinweis schließen")} onClick={() => { dismissed = true; again((n) => n + 1); }}><X size={14} aria-hidden="true" /></button>
  </div>;
}
