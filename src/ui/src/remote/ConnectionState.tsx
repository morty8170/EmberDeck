// The phone's link to the PC, said calmly: a small dot at the top right of the strip above the cards (and the
// "Unverschlüsselt (Heimnetz)" chip over plain HTTP, "Über VPN – verschlüsselt durch das VPN" over the remote access's VPN;
// remote.css keeps both off the cards and the audio island); "Verbinde …"
// as a small banner as soon as a link that was there is being checked or rebuilt (back from the lock
// screen, a dropped link; the dashboard marks its data as old meanwhile, RemoteApp.tsx); "PC schläft oder ist aus ·
// zuletzt verbunden HH:MM" only after two failed attempts or ASLEEP_AFTER_MS without a link (the transport keeps trying,
// 5 s up to every 30 s, and at once when the phone comes back to the front; one failed try that the HTTP fallback or the
// way on the road mends at once says nothing), with "Erneut versuchen"; still away after NEW_ADDRESS_ATTEMPTS attempts or
// NEW_ADDRESS_AFTER_MS, the card asks for the likely reasons (the PC off, another Wi-Fi, a new address) and keeps the device sheet in reach; after an EmberDeck update on the PC "EmberDeck wurde
// aktualisiert – lädt neu in 5 s" (E23, at most two reloads a minute; at once when this page showed nothing yet, as after a
// start from the browser's own store; on the road the PC's VPN address opens instead, road.ts renewal). A removed device is handled by the pairing screen.
// Open, but the PC's first data (init) still missing INIT_TIMEOUT_MS after the PC opened the session (its `ready`; also
// after a switch to the HTTP fallback, whose session opens only once its stream is attached): the card "PC antwortet
// nicht" with the reason, the code E-INIT-TIMEOUT and "Neu verbinden" (a reload, which builds the link anew) instead of
// the splash for good. Away long enough for "PC schläft", the page asks the PC for one of its small files: when that
// answers, the PC is awake and only EmberDeck's link hangs, so the card says "PC antwortet nicht" with "Neu verbinden"
// instead (a PC that sleeps or is off answers nothing at all). Every card that needs the PC's side names the next step
// there ("Es klappt nicht?") and the way to the diagnosis view (PcHelp.tsx); E-INIT-TIMEOUT is kept for the PC (bootLog.ts).
import "../locales/en-webapp";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { CloudOff, LoaderCircle, Lock, LockOpen, MonitorOff, RefreshCw } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { locale, t } from "../i18n";
import { appBridge } from "./appBridge";
import { BOOT_CODES, INIT_TIMEOUT_MS } from "./bootCodes";
import { currentDevice } from "./device";
import { noteBootFailure } from "./bootLog";
import { PcHelp } from "./PcHelp";
import { mayReload } from "./reloadGuard";
import { onVpnRoute } from "./route";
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
/** What there is to do while the PC installs an update (also UpdateCard.tsx). */
export const updatingText = (windowsAsks?: boolean) => (windowsAsks ? t("Windows fragt am PC einmal nach. Bitte dort bestätigen.") : t("Diese Seite verbindet sich danach von selbst."));
function sessionStore(): Storage | undefined { try { return globalThis.sessionStorage; } catch { return undefined; } }
const reloadPage = () => location.reload();
/** Neither home nor the VPN address answers for the page that fits the PC: asked again after this long. */
export const RENEW_AGAIN_MS = 10_000;
/** The fitting page was opened, but this one is still there after this long (an iPhone opens the VPN address over it, and
 * closing that comes back here): "Neu laden" instead of a countdown that has ended. */
export const STILL_HERE_MS = 8_000;
/** How the page gets the one that fits the PC (road.ts renewal); null: not right now. */
type Renew = () => Promise<(() => void) | null>;

/** True once the link has been open for INIT_TIMEOUT_MS without the PC's first data (`waiting`), counted from the
 * session's start (`since`: a new session, as after the switch to the HTTP fallback, starts the count again). */
function useInitOverdue(waiting: boolean, since: number | null | undefined): boolean {
  const [overdue, setOverdue] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setOverdue(true), INIT_TIMEOUT_MS);
    // A new wait (the link back after a drop, a new session) counts from its own start.
    return () => { window.clearTimeout(timer); setOverdue(false); };
  }, [waiting, since]);
  return waiting && overdue;
}

/** How long the check of the PC's small file may take. */
export const PROBE_WAIT_MS = 5_000;
/** The file the check asks for: small, without data of the PC, served by EmberDeck as long as it runs. */
const PROBE_PATH = "/manifest.webmanifest";

/** Asks this page's own origin for a small file (no cache): true when EmberDeck on the PC answers at all. */
export async function pageAnswers(fetchImpl: typeof fetch | undefined = globalThis.fetch, waitMs = PROBE_WAIT_MS): Promise<boolean> {
  if (typeof fetchImpl !== "function") return false;
  const abort = typeof AbortController === "function" ? new AbortController() : null;
  const timer = window.setTimeout(() => abort?.abort(), waitMs);
  try {
    const response = await fetchImpl(PROBE_PATH, { cache: "no-store", credentials: "omit", signal: abort?.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/** While the link counts as away (`asleep`): whether the PC still answers (EmberDeck's link hangs, the PC is awake). Asked
 * again after every failed attempt. */
function usePcAnswers(asleep: boolean, attempts: number, probe: () => Promise<boolean>): boolean {
  const [answers, setAnswers] = useState(false);
  useEffect(() => {
    if (!asleep) { setAnswers(false); return; }
    let live = true;
    void probe().then((ok) => { if (live) setAnswers(ok); }, () => { if (live) setAnswers(false); });
    return () => { live = false; };
  }, [asleep, attempts, probe]);
  return asleep && answers;
}

/** How long "Erneut versuchen" says that it does. */
export const RETRY_SHOWN_MS = 2_000;
function RetryButton({ onRetry }: { onRetry: () => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => setBusy(false), RETRY_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [busy]);
  return <button className="primary-button" aria-busy={busy} onClick={() => { if (busy) return; setBusy(true); onRetry(); }}>
    <RefreshCw size={17} className={busy ? "spin" : undefined} aria-hidden="true" />{t("Erneut versuchen")}</button>;
}

/** What to do about a new address of the PC: the app gets it over the cable; an icon keeps the one it was made with. */
const newAddressText = () => (appBridge() ? t("Hat der PC eine neue Adresse? Stecke das Handy einmal per USB-Kabel am PC an, dann bekommt die App sie.")
  : currentDevice().standalone ? t("Hat der PC eine neue Adresse? Dann lösche dieses EmberDeck-Symbol und kopple am PC neu (Einstellungen → Handy & Tablet → Gerät koppeln).")
    : t("Hat der PC eine neue Adresse? Dann am PC neu koppeln (Einstellungen → Handy & Tablet → Gerät koppeln)."));

/** `onRetry`: tries the link anew at once; `onSheet`: opens the device sheet (kept in reach under a long-away card); `sheetOpen`: the sheet is open, so no card
 * covers it; `onCover`: told whether a card covers the dashboard now (RemoteApp makes the dashboard inert meanwhile);
 * `ready`: the PC's first data is there (DeckContext; undefined: not watched); `probe`: asks whether EmberDeck on the PC
 * answers at all (default: one of its small files); `renew`: after an update on the PC (default: a reload). */
export function ConnectionState({ reload = reloadPage, onRetry, onSheet, sheetOpen = false, onCover, ready, probe = pageAnswers, renew }: {
  reload?: () => void; onRetry?: () => void; onSheet?: () => void; sheetOpen?: boolean; onCover?: (covered: boolean) => void; ready?: boolean; probe?: () => Promise<boolean>; renew?: Renew;
}) {
  const link = useLinkState();
  const initOverdue = useInitOverdue(!!link && link.role === "remote" && link.state === "open" && ready === false, link?.sessionAt);
  const away = link?.state === "connecting" || link?.state === "closed";
  const now = useAwayClock(away ? link?.awaySince ?? null : null);
  const remote = !!link && link.role === "remote";
  const awaySince = link?.awaySince ?? null;
  const attemptsFailed = link?.attemptsFailed ?? 0;
  const awayFor = away && awaySince != null ? Math.max(0, now - awaySince) : 0;
  const asleep = away && (attemptsFailed >= 2 || awayFor >= ASLEEP_AFTER_MS);
  const newAddress = away && (attemptsFailed >= NEW_ADDRESS_ATTEMPTS || awayFor >= NEW_ADDRESS_AFTER_MS);
  const stalled = usePcAnswers(remote && asleep && link?.state !== "outdated", attemptsFailed, probe);
  // The PC ended the link to install an update: not asleep. Still away after three minutes, the usual cards say the rest.
  const updating = away && !!link?.updating && awayFor < NEW_ADDRESS_AFTER_MS;
  const windowsAsks = useSnapshot((s) => s.updateOffer?.confirm);
  // A card (not the small banner) covers the dashboard: outdated, the PC away, or never connected yet.
  const covers = remote && (link?.state === "outdated" || (!sheetOpen && (updating || asleep || initOverdue || (away && !link?.everOpen))));
  useEffect(() => { onCover?.(covers); }, [covers, onCover]);
  // Kept on this device and sent to the PC after the next sign-in (bootLog.ts, the PC's check phone-boot).
  useEffect(() => { if (initOverdue) noteBootFailure(BOOT_CODES.initTimeout, Date.now()); }, [initOverdue]);
  if (!link || !remote) return null;
  const { state, everOpen, lastConnected } = link;
  // This page has the PC's VPN address, or only its link goes there (road.ts).
  const onRoad = onVpnRoute() || !!link.road;
  const label = state === "open" ? t("Mit dem PC verbunden") : state === "outdated" ? t("EmberDeck wurde aktualisiert") : t("Nicht mit dem PC verbunden");
  let notice: ReactNode = null;
  if (state === "outdated") notice = <Outdated renew={renew ?? (async () => reload)} seconds={everOpen ? RELOAD_SECONDS : 0} />;
  else if (sheetOpen) notice = null;
  else if (initOverdue) notice = <Card icon={<MonitorOff size={34} strokeWidth={1.4} />} title={t("PC antwortet nicht")}
    detail={t("Die Verbindung zum PC steht, aber EmberDeck am PC schickt keine Daten. Läuft EmberDeck am PC noch? Sonst dort neu starten.")}>
    <p className="remote-card-code">{t("Code: {code}", { code: BOOT_CODES.initTimeout })}</p>
    <button className="primary-button" onClick={reload}><RefreshCw size={17} aria-hidden="true" />{t("Neu verbinden")}</button>
    <PcHelp />
  </Card>;
  else if (updating) notice = <Card icon={<LoaderCircle size={30} className="spin" />} dim updating title={t("EmberDeck wird aktualisiert …")} detail={updatingText(windowsAsks)} />;
  else if (stalled) notice = <Card icon={<MonitorOff size={34} strokeWidth={1.4} />} title={t("PC antwortet nicht")}
    detail={t("Der PC ist erreichbar, aber EmberDeck nimmt die Verbindung nicht an. Neu verbinden; hilft das nicht, EmberDeck am PC neu starten.")}>
    <button className="primary-button" onClick={reload}><RefreshCw size={17} aria-hidden="true" />{t("Neu verbinden")}</button>
    <PcHelp />
  </Card>;
  else if (asleep) notice = <Card icon={<CloudOff size={34} strokeWidth={1.4} />} dim={everOpen}
    title={lastConnected ? t("PC schläft oder ist aus · zuletzt verbunden {time}", { time: timeOf(lastConnected) }) : t("PC schläft oder ist aus")}
    detail={t("EmberDeck verbindet sich wieder, sobald der PC erreichbar ist.")}>
    {(link.vpn || onRoad) && <p className="remote-card-hint">{t("Unterwegs? Dann muss das VPN auf diesem Gerät verbunden sein.")}</p>}
    {newAddress && <ul className="remote-card-reasons">
      <li>{t("Ist der PC an und wach?")}</li>
      {!link.secure && <li>{t("Ist dieses Gerät im selben WLAN wie der PC?")}</li>}
      <li>{newAddressText()}</li>
    </ul>}
    <div className="remote-card-buttons">
      {onRetry && <RetryButton onRetry={onRetry} />}
      {newAddress && onSheet && <button className="secondary-button" onClick={onSheet}>{t("Dieses Gerät")}</button>}
    </div>
    {newAddress && <PcHelp />}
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
      {/* Over the PC's VPN address the VPN encrypts the link, so the chip says so instead; the cable (secure) shows no chip.
          The address of home says only that the PC is reached in the home network, not how the phone gets there: on the
          road it may come through a VPN that leads into it. So the chip names the home network, never the phone's Wi-Fi. */}
      {link.secure === false && (onRoad ? <span className="remote-chip" data-route="vpn">
        <span className="remote-chip-full">{t("Über VPN – verschlüsselt durch das VPN")}</span>
        <span className="remote-chip-short" aria-hidden="true"><Lock size={10} strokeWidth={2.4} />{t("VPN")}</span>
      </span> : <span className="remote-chip">
        <span className="remote-chip-full">{t("Unverschlüsselt (Heimnetz)")}</span>
        <span className="remote-chip-short" aria-hidden="true"><LockOpen size={10} strokeWidth={2.4} />{t("Heimnetz")}</span>
      </span>)}
    </div>
    {notice}
  </>;
}

/** `updating`: on the ground of the update card, if that was there before (updateCard.css). */
function Card({ icon, title, detail, dim = false, updating, children }: { icon: ReactNode; title: string; detail?: string; dim?: boolean; updating?: boolean; children?: ReactNode }) {
  return <div className={`remote-overlay ${dim ? "over-dashboard" : ""}`} data-updating={updating || undefined} role="status" aria-live="polite">
    <div className="remote-card">{icon}<strong>{title}</strong>{detail && <p>{detail}</p>}{children}</div>
  </div>;
}

/** E23: the PC runs another version than this page; the matching one opens, but never in a loop. */
function Outdated({ renew, seconds }: { renew: Renew; seconds: number }) {
  const [left, setLeft] = useState(seconds);
  // "loop": it opened twice already and is still another version; "away": the PC gives it neither at home nor on the road.
  const [held, setHeld] = useState<"loop" | "away" | null>(null);
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  // Counted once when the countdown ends, whatever renders after it; one try at a time.
  const asking = useRef(false), still = useRef(0);
  const openFitting = async (byHand: boolean) => {
    if (asking.current) return;
    asking.current = true;
    const open = await renew().finally(() => { asking.current = false; });
    if (!open) { setHeld("away"); return; }
    if (!byHand && !mayReload(sessionStore(), Date.now())) { setHeld("loop"); return; }
    if (!byHand) setHeld(null);
    window.clearTimeout(still.current);
    still.current = window.setTimeout(() => setHeld("loop"), STILL_HERE_MS);
    open();
  };
  useEffect(() => () => window.clearTimeout(still.current), []);
  const due = useEffectEvent(() => { void openFitting(false); });
  useEffect(() => { if (left === 0) due(); }, [left]);
  useEffect(() => {
    if (held !== "away") return;
    const timer = window.setInterval(() => due(), RENEW_AGAIN_MS);
    return () => window.clearInterval(timer);
  }, [held]);
  return <Card icon={<RefreshCw size={30} strokeWidth={1.5} />} dim
    title={held ? t("EmberDeck wurde aktualisiert") : t("EmberDeck wurde aktualisiert – lädt neu in {s} s", { s: Math.max(0, left) })}
    detail={held === "loop" ? t("Die Seite hat gerade schon neu geladen. Bitte noch einmal von Hand neu laden.")
      : held ? t("Die neue Seite kommt, sobald der PC wieder erreichbar ist.") : undefined}>
    {held === "loop" && <button className="primary-button" onClick={() => void openFitting(true)}><RefreshCw size={17} aria-hidden="true" />{t("Neu laden")}</button>}
  </Card>;
}
