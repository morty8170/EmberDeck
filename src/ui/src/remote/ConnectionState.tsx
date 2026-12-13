// The phone's link to the PC, said calmly: a small dot at the top (and the "Unverschlüsselt (WLAN)" chip over plain
// HTTP), "Verbinde …" before the first connection, "PC schläft oder ist aus · zuletzt verbunden HH:MM" while the PC is
// away (the transport keeps trying, 5 s up to every 30 s, and at once when the phone comes back to the front), and after
// an EmberDeck update on the PC "EmberDeck wurde aktualisiert – lädt neu in 5 s" (E23, at most two reloads a minute).
// A removed device is handled by the pairing screen.
import { useEffect, useState, type ReactNode } from "react";
import { CloudOff, LoaderCircle, RefreshCw } from "lucide-react";
import { locale, t } from "../i18n";
import { mayReload } from "./reloadGuard";
import { useLinkState } from "./useLink";

/** A short drop (a ping lost, the phone waking) does not cover the dashboard at once. */
export const DOWN_GRACE_MS = 2500;
export const RELOAD_SECONDS = 5;

const timeOf = (ms: number) => {
  const time = new Date(ms);
  const clock = time.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return time.toDateString() === new Date().toDateString() ? clock : `${time.toLocaleDateString(locale(), { day: "numeric", month: "short" })} ${clock}`;
};
function sessionStore(): Storage | undefined { try { return globalThis.sessionStorage; } catch { return undefined; } }

export function ConnectionState({ reload = () => location.reload() }: { reload?: () => void }) {
  const link = useLinkState();
  const state = link?.state;
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (state === "open") { setDown(false); return; }
    const timer = window.setTimeout(() => setDown(true), DOWN_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [state]);
  if (!link || link.role !== "remote" || !state) return null;
  const label = state === "open" ? t("Mit dem PC verbunden") : state === "outdated" ? t("EmberDeck wurde aktualisiert") : t("Nicht mit dem PC verbunden");
  let overlay = null;
  if (state === "outdated") overlay = <Outdated reload={reload} />;
  else if (state === "connecting" || state === "closed") {
    if (down && (link.everOpen || state === "closed")) overlay = <Card icon={<CloudOff size={34} strokeWidth={1.4} />} dim={link.everOpen}
      title={link.lastConnected ? t("PC schläft oder ist aus · zuletzt verbunden {time}", { time: timeOf(link.lastConnected) }) : t("PC schläft oder ist aus")}
      detail={t("EmberDeck verbindet sich wieder, sobald der PC erreichbar ist.")} />;
    else if (!link.everOpen) overlay = <Card icon={<LoaderCircle size={30} className="spin" />} title={t("Verbinde …")} />;
  }
  return <>
    <div className="remote-status" data-state={state}>
      <span className="remote-dot" role="img" aria-label={label} title={label} />
      {link.secure === false && <span className="remote-chip">{t("Unverschlüsselt (WLAN)")}</span>}
    </div>
    {overlay}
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
  useEffect(() => {
    if (left > 0) return;
    if (mayReload(sessionStore(), Date.now())) reload(); else setHeld(true);
  }, [left, reload]);
  return <Card icon={<RefreshCw size={30} strokeWidth={1.5} />} dim
    title={held ? t("EmberDeck wurde aktualisiert") : t("EmberDeck wurde aktualisiert – lädt neu in {s} s", { s: Math.max(0, left) })}
    detail={held ? t("Die Seite hat gerade schon neu geladen. Bitte noch einmal von Hand neu laden.") : undefined}>
    {held && <button className="primary-button" onClick={reload}><RefreshCw size={17} />{t("Neu laden")}</button>}
  </Card>;
}
