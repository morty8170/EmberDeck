// Android uses EmberDeck through its app, which the PC installs over the USB cable (never as a download here): what the
// phone page says about it in a browser on Android. AndroidAppPage stands where the pairing form is on other devices: a
// new Android device is not paired in the browser. AndroidAppNote is a calm row in the strip above the cards for a device
// that was paired in the browser before the app was the way: it works on as it is, and the note stays away once closed.
// Loaded only there (PairScreen.tsx, RemoteApp.tsx: appBridge.ts androidBrowser), with its English.
import "../locales/en-app-browser";
import { useState } from "react";
import { MonitorSmartphone, TriangleAlert, Usb, X } from "lucide-react";
import { BrandMark } from "../Splash";
import { t } from "../i18n";
import { useNoticeRow } from "./noticeRow";
import { onVpnRoute } from "./route";
import "./appNotice.css";

/** `why`: the page is here although the device was paired: removed on the PC, or its link for the road no longer counts.
 * `onOther`: only for a device that is perhaps no Android at all (a Linux computer with a touch screen): on to the code. */
export function AndroidAppPage({ why, onOther }: { why?: "unpaired" | "handover"; onOther?: () => void }) {
  const problem = why === "handover" ? t("Der Link für unterwegs war abgelaufen oder schon benutzt. Öffne die Seite im WLAN und tippe noch einmal auf „Auch unterwegs nutzen“.")
    : why ? t("Dieses Gerät ist nicht mehr mit dem PC gekoppelt.") : null;
  return <main className="remote-pair remote-guide">
    <BrandMark size={44} />
    <h1>{t("EmberDeck-App für Android")}</h1>
    {problem && <p className="remote-pair-problem" role="alert"><TriangleAlert size={17} aria-hidden="true" />{problem}</p>}
    <p>{t("Auf Android läuft EmberDeck als App. Der PC installiert sie einmal per USB-Kabel, danach läuft sie kabellos im WLAN.")}</p>
    <ol>
      <li><MonitorSmartphone size={20} aria-hidden="true" /><span>{t("Am PC: Einstellungen → Handy & Tablet → „Gerät koppeln“ → „Android“.")}</span></li>
      <li><Usb size={20} aria-hidden="true" /><span>{t("Das Handy mit einem USB-Datenkabel anstecken. Der PC führt dich durch den Rest.")}</span></li>
      <li><BrandMark size={20} /><span>{t("Die App öffnet sich und koppelt sich mit dem PC.")}</span></li>
    </ol>
    {onOther ? <button className="secondary-button" onClick={onOther}>{t("Kein Android-Gerät? Mit Code koppeln")}</button>
      : <p className="muted">{t("Diese Seite kannst du schließen.")}</p>}
  </main>;
}

const closedKey = "emberdeck.remote.appNoteClosed";
const wasClosed = () => { try { return localStorage.getItem(closedKey) === "1"; } catch { return false; } };

/** At home only, where the cable is. */
export function AndroidAppNote() {
  const [closed, setClosed] = useState(wasClosed);
  const shown = !closed && !onVpnRoute();
  const row = useNoticeRow(shown);
  if (!shown) return null;
  return <div ref={row} className="remote-app-notice" data-place="strip" role="note">
    <p>{t("Für Android gibt es die EmberDeck-App: Vollbild, und der Bildschirm bleibt an. Einrichten am PC: „Gerät koppeln“ → „Android“.")}</p>
    <button type="button" aria-label={t("Hinweis schließen")} onClick={() => {
      try { localStorage.setItem(closedKey, "1"); } catch { /* storage unavailable: closed for this visit */ }
      setClosed(true);
    }}><X size={16} aria-hidden="true" /></button>
  </div>;
}
