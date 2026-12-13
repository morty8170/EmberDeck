// The phone's link to the PC, said calmly: a small dot at the top (and the "Unverschlüsselt (WLAN)" chip over plain
// HTTP); "Verbinde …" as a small banner as soon as a link that was there is being checked or rebuilt (back from the lock
// screen, a dropped link; the dashboard marks its data as old meanwhile, RemoteApp.tsx); "PC schläft oder ist aus ·
// zuletzt verbunden HH:MM" only after an attempt failed (the transport keeps trying, 5 s up to every 30 s, and at once
// when the phone comes back to the front); after an EmberDeck update on the PC "EmberDeck wurde aktualisiert – lädt neu
// in 5 s" (E23, at most two reloads a minute). A removed device is handled by the pairing screen.
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { CloudOff, LoaderCircle, RefreshCw } from "lucide-react";
import { locale, t } from "../i18n";
import { mayReload } from "./reloadGuard";
import { useLinkState } from "./useLink";

export const RELOAD_SECONDS = 5;

export const timeOf = (ms: number) => {
  const time = new Date(ms);
  const clock = time.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return time.toDateString() === new Date().toDateString() ? clock : `${time.toLocaleDateString(locale(), { day: "numeric", month: "short" })} ${clock}`;
};
function sessionStore(): Storage | undefined { try { return globalThis.sessionStorage; } catch { return undefined; } }
const reloadPage = () => location.reload();

export function ConnectionState({ reload = reloadPage }: { reload?: () => void }) {
  const link = useLinkState();
  if (!link || link.role !== "remote") return null;
  const { state, everOpen, attemptsFailed, lastConnected } = link;
  const label = state === "open" ? t("Mit dem PC verbunden") : state === "outdated" ? t("EmberDeck wurde aktualisiert") : t("Nicht mit dem PC verbunden");
  const away = state === "connecting" || state === "closed";
  let notice: ReactNode = null;
  if (state === "outdated") notice = <Outdated reload={reload} />;
  else if (away && attemptsFailed > 0) notice = <Card icon={<CloudOff size={34} strokeWidth={1.4} />} dim={everOpen}
    title={lastConnected ? t("PC schläft oder ist aus · zuletzt verbunden {time}", { time: timeOf(lastConnected) }) : t("PC schläft oder ist aus")}
    detail={t("EmberDeck verbindet sich wieder, sobald der PC erreichbar ist.")} />;
  else if (away && everOpen) notice = <p className="remote-banner" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
    {lastConnected ? t("Verbinde … · Daten von {time}", { time: timeOf(lastConnected) }) : t("Verbinde …")}</p>;
  else if (away) notice = <Card icon={<LoaderCircle size={30} className="spin" />} title={t("Verbinde …")} />;
  return <>
    <div className="remote-status" data-state={state}>
      <span className="remote-dot" role="img" aria-label={label} title={label} />
      {link.secure === false && <span className="remote-chip">{t("Unverschlüsselt (WLAN)")}</span>}
    </div>
    {notice}
  </>;
}

function Card({ icon, title, detail, dim = false, children }: { icon: ReactNode; title: string; detail?: string; dim?: boolean; children?: ReactNode }) {
  return <div className={`remote-overlay ${dim ? "over-dashboard" : ""}`} role="status" aria-live="polite">
    <div className="remote-card">{icon}<strong>{title}</strong>{detail && <p>{detail}</p>}{children}</div>
  </div>;
}

/** E23: the PC runs another version than this page; reload to get the matching one, but never in a loop. */
function Outdated({ reload }: { reload: () => void }) {
  const [left, setLeft] = useState(RELOAD_SECONDS);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  // Counted once when the countdown ends, whatever renders after it.
  const due = useEffectEvent(() => { if (mayReload(sessionStore(), Date.now())) reload(); else setHeld(true); });
  useEffect(() => { if (left === 0) due(); }, [left]);
  return <Card icon={<RefreshCw size={30} strokeWidth={1.5} />} dim
    title={held ? t("EmberDeck wurde aktualisiert") : t("EmberDeck wurde aktualisiert – lädt neu in {s} s", { s: Math.max(0, left) })}
    detail={held ? t("Die Seite hat gerade schon neu geladen. Bitte noch einmal von Hand neu laden.") : undefined}>
    {held && <button className="primary-button" onClick={reload}><RefreshCw size={17} />{t("Neu laden")}</button>}
  </Card>;
}
