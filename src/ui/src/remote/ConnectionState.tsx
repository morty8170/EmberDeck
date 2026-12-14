// The phone's link to the PC, said calmly: a small dot at the top right of the strip above the cards (and the
// "Unverschlüsselt (WLAN)" chip over plain HTTP; remote.css keeps both off the cards and the audio island); "Verbinde …"
// as a small banner as soon as a link that was there is being checked or rebuilt (back from the lock
// screen, a dropped link; the dashboard marks its data as old meanwhile, RemoteApp.tsx); "PC schläft oder ist aus ·
// zuletzt verbunden HH:MM" only after two failed attempts or ASLEEP_AFTER_MS without a link (the transport keeps trying,
// 5 s up to every 30 s, and at once when the phone comes back to the front; one failed try that the HTTP fallback mends
// at once says nothing); still away after NEW_ADDRESS_ATTEMPTS attempts or NEW_ADDRESS_AFTER_MS, the card asks whether
// the PC has a new address and keeps the device sheet in reach; after an EmberDeck update on the PC "EmberDeck wurde
// aktualisiert – lädt neu in 5 s" (E23, at most two reloads a minute). A removed device is handled by the pairing screen.
// Open, but the PC's first data (init) still missing after INIT_TIMEOUT_MS: the card "PC antwortet nicht" with the reason,
// the code E-INIT-TIMEOUT and "Neu verbinden" (a reload, which builds the link anew) instead of the splash for good.
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { CloudOff, LoaderCircle, LockOpen, MonitorOff, RefreshCw } from "lucide-react";
import { locale, t } from "../i18n";
import { BOOT_CODES, INIT_TIMEOUT_MS } from "./bootCodes";
import { mayReload } from "./reloadGuard";
import { useLinkState } from "./useLink";

export const RELOAD_SECONDS = 5;
/** Without a link for this long (or after two failed attempts), the PC counts as asleep or off. */
export const ASLEEP_AFTER_MS = 10_000;
/** Still away after this many failed attempts or this long: maybe the PC has a new address (pair again at the PC). */
export const NEW_ADDRESS_ATTEMPTS = 4;
export const NEW_ADDRESS_AFTER_MS = 180_000;
const MARKS = [ASLEEP_AFTER_MS, NEW_ADDRESS_AFTER_MS];

/** The time, renewed when the link has been away for each mark (so the cards appear without another change). */
function useAwayClock(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since == null) return;
    const timers = MARKS.map((mark) => since + mark - Date.now()).filter((ms) => ms > 0).map((ms) => window.setTimeout(() => setNow(Date.now()), ms + 20));
    return () => { for (const timer of timers) window.clearTimeout(timer); };
  }, [since]);
  return now;
}

export const timeOf = (ms: number) => {
  const time = new Date(ms);
  const clock = time.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return time.toDateString() === new Date().toDateString() ? clock : `${time.toLocaleDateString(locale(), { day: "numeric", month: "short" })} ${clock}`;
};
function sessionStore(): Storage | undefined { try { return globalThis.sessionStorage; } catch { return undefined; } }
const reloadPage = () => location.reload();

/** True once the link has been open for INIT_TIMEOUT_MS without the PC's first data (`waiting`). */
function useInitOverdue(waiting: boolean): boolean {
  const [overdue, setOverdue] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setOverdue(true), INIT_TIMEOUT_MS);
    // A new wait (the link back after a drop) counts from its own start.
    return () => { window.clearTimeout(timer); setOverdue(false); };
  }, [waiting]);
  return waiting && overdue;
}

/** `onSheet`: opens the device sheet (kept in reach under a long-away card); `sheetOpen`: the sheet is open, so no card
 * covers it; `onCover`: told whether a card covers the dashboard now (RemoteApp makes the dashboard inert meanwhile);
 * `ready`: the PC's first data is there (DeckContext; undefined: not watched). */
export function ConnectionState({ reload = reloadPage, onSheet, sheetOpen = false, onCover, ready }: {
  reload?: () => void; onSheet?: () => void; sheetOpen?: boolean; onCover?: (covered: boolean) => void; ready?: boolean;
}) {
  const link = useLinkState();
  const initOverdue = useInitOverdue(!!link && link.role === "remote" && link.state === "open" && ready === false);
  const away = link?.state === "connecting" || link?.state === "closed";
  const now = useAwayClock(away ? link?.awaySince ?? null : null);
  const remote = !!link && link.role === "remote";
  const awaySince = link?.awaySince ?? null;
  const attemptsFailed = link?.attemptsFailed ?? 0;
  const awayFor = away && awaySince != null ? Math.max(0, now - awaySince) : 0;
  const asleep = away && (attemptsFailed >= 2 || awayFor >= ASLEEP_AFTER_MS);
  const newAddress = away && (attemptsFailed >= NEW_ADDRESS_ATTEMPTS || awayFor >= NEW_ADDRESS_AFTER_MS);
  // A card (not the small banner) covers the dashboard: outdated, the PC away, or never connected yet.
  const covers = remote && (link?.state === "outdated" || (!sheetOpen && (asleep || initOverdue || (away && !link?.everOpen))));
  useEffect(() => { onCover?.(covers); }, [covers, onCover]);
  if (!link || !remote) return null;
  const { state, everOpen, lastConnected } = link;
  const label = state === "open" ? t("Mit dem PC verbunden") : state === "outdated" ? t("EmberDeck wurde aktualisiert") : t("Nicht mit dem PC verbunden");
  let notice: ReactNode = null;
  if (state === "outdated") notice = <Outdated reload={reload} />;
  else if (sheetOpen) notice = null;
  else if (initOverdue) notice = <Card icon={<MonitorOff size={34} strokeWidth={1.4} />} title={t("PC antwortet nicht")}
    detail={t("Die Verbindung zum PC steht, aber EmberDeck am PC schickt keine Daten. Läuft EmberDeck am PC noch? Sonst dort neu starten.")}>
    <p className="remote-card-code">{t("Code: {code}", { code: BOOT_CODES.initTimeout })}</p>
    <button className="primary-button" onClick={reload}><RefreshCw size={17} aria-hidden="true" />{t("Neu verbinden")}</button>
  </Card>;
  else if (asleep) notice = <Card icon={<CloudOff size={34} strokeWidth={1.4} />} dim={everOpen}
    title={lastConnected ? t("PC schläft oder ist aus · zuletzt verbunden {time}", { time: timeOf(lastConnected) }) : t("PC schläft oder ist aus")}
    detail={t("EmberDeck verbindet sich wieder, sobald der PC erreichbar ist.")}>
    {newAddress && <p className="remote-card-hint">{t("Hat der PC eine neue Adresse? Dann am PC neu koppeln (Einstellungen → Handy & Tablet → Gerät koppeln).")}</p>}
    {newAddress && onSheet && <button className="secondary-button" onClick={onSheet}>{t("Dieses Gerät")}</button>}
  </Card>;
  else if (away && everOpen) notice = <p className="remote-banner" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
    {lastConnected ? t("Verbinde … · Daten von {time}", { time: timeOf(lastConnected) }) : t("Verbinde …")}</p>;
  else if (away) notice = <Card icon={<LoaderCircle size={30} className="spin" />} title={t("Verbinde …")} />;
  return <>
    {/* Its own class: "remote-status" belongs to the PC's settings area (styles/remote-settings.css). */}
    <div className="remote-link-state" data-state={state}>
      <span className="remote-dot" role="img" aria-label={label} title={label} />
      {/* Beside the audio island on a narrow screen the short form (an open lock and "WLAN", remote.css); the full text
          stays what screen readers get. */}
      {link.secure === false && <span className="remote-chip">
        <span className="remote-chip-full">{t("Unverschlüsselt (WLAN)")}</span>
        <span className="remote-chip-short" aria-hidden="true"><LockOpen size={10} strokeWidth={2.4} />{t("WLAN")}</span>
      </span>}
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
