// The remote access on a phone or tablet in a browser (handover.ts, THREAT_MODEL T38). While the PC's session names the
// way on the road and this page is still the one at home, a calm row in the strip above the cards offers
// "Auch unterwegs nutzen": one tap asks the PC for a nonce and opens the VPN address, where the page signs in by itself
// (no new pairing). After that handover the page on the VPN address suggests the home screen: on Android the browser's
// home screen shortcut shares this page's storage; on iPhone and iPad a home-screen app keeps its own, so while that
// note shows the address carries a fresh one-time handover (renewed before it expires) for the app to sign in with when
// it is opened within the minute. The Android app never shows any of this: it keeps one key and switches by itself.
// Same row as AppUpdateNotice (appNotice.css): it measures itself for --app-notice-h, dismissable for this page load.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { t } from "../i18n";
import { appBridge } from "./appBridge";
import type { DeviceInfo } from "./device";
import { offersHandover } from "./handover";
import type { RemoteLink } from "./remoteLink";
import { onVpnRoute } from "./route";
import { useLinkState } from "./useLink";
import "./appNotice.css";

/** How often the iPhone's home-screen note renews the one-time handover in the address (it lives 60 s on the PC). */
export const HOME_RENEW_MS = 45_000;
/** The note stops renewing after this long (the address then loses its fragment). */
const HOME_WINDOW_MS = 5 * 60_000;

let dismissed = false;
/** Test hook: a new page load. */
export const forgetHandoverDismissal = () => { dismissed = false; };

/** The row's height for the strip (as AppUpdateNotice). */
function useRowHeight(shown: boolean) {
  const row = useRef<HTMLDivElement>(null);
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
  return row;
}

export function HandoverNotice({ link, device }: { link: RemoteLink; device: DeviceInfo }) {
  const state = useLinkState();
  const [, again] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const inApp = appBridge() !== null;
  const onVpn = onVpnRoute();
  const open = state?.role === "remote" && state.state === "open" && state.paired;
  const offer = !dismissed && open && offersHandover(state?.vpn, inApp, onVpn) && !!link.handover;
  // After the handover, on the VPN address in a browser tab: the home screen.
  const home = !dismissed && open && !inApp && onVpn && !!state?.handedOver && !device.standalone && device.platform !== "other";
  const ios = device.platform === "iphone" || device.platform === "ipad";
  const row = useRowHeight(offer || home);

  // iPhone and iPad: a fresh one-time handover in the address while the note shows, for the home-screen app's own storage.
  useEffect(() => {
    if (!home || !ios || !link.handover) return;
    const started = Date.now();
    let live = true;
    const renew = async () => {
      if (!live) return;
      if (Date.now() - started > HOME_WINDOW_MS) { clean(); return; }
      const url = await link.handover!(location.origin);
      if (live && url) { try { history.replaceState(null, "", url.slice(location.origin.length)); } catch { /* history unavailable */ } }
    };
    const clean = () => { try { history.replaceState(null, "", location.pathname + location.search); } catch { /* history unavailable */ } };
    void renew();
    const timer = window.setInterval(() => void renew(), HOME_RENEW_MS);
    return () => { live = false; window.clearInterval(timer); clean(); };
  }, [home, ios, link]);

  if (!offer && !home) return null;
  const close = <button type="button" aria-label={t("Hinweis schließen")} onClick={() => { dismissed = true; again((n) => n + 1); }}><X size={16} aria-hidden="true" /></button>;
  if (home) return <div ref={row} className="remote-app-notice" data-place="strip" role="status">
    <p>{ios ? t("Unterwegs bereit. Für ein Symbol: in Safari „Teilen“ → „Zum Home-Bildschirm“ und es innerhalb einer Minute öffnen.")
      : t("Unterwegs bereit. Für ein Symbol: im Browsermenü „Zum Startbildschirm hinzufügen“ wählen.")}</p>
    {close}
  </div>;
  const go = async () => {
    setBusy(true);
    setFailed(false);
    const url = await link.handover!();
    if (url) { location.assign(url); return; }
    setBusy(false);
    setFailed(true);
  };
  return <div ref={row} className="remote-app-notice" data-place="strip" role="status">
    <p>{failed ? t("Das ging gerade nicht. Ist „Auch unterwegs erreichbar“ am PC noch an?")
      : t("Auch unterwegs nutzen? Diese Seite öffnet sich dann über dein VPN – ohne neues Koppeln.")}</p>
    <button type="button" className="remote-notice-action" disabled={busy} onClick={() => void go()}>{t("Auch unterwegs nutzen")}</button>
    {close}
  </div>;
}
