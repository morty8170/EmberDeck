// The device sheet: a long press on the rim of the screen (or the "Dieses Gerät" button that keyboard and screen reader
// users reach first) opens it. The page and the view to show, what the PC granted this device (read only, with where on
// the PC it is changed, R43), whether it says that a tap worked (workedNotice.ts), help to keep the screen on and "Gerät
// vergessen" – deliberately nothing more, everything else is set up on the PC (decision A6). A modal dialog: focus moves into it (onto the sheet itself, so no focus ring
// flashes up after a touch), stays inside while it is open and returns to where it was when it closes (RemoteApp.tsx).
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Lock, LockOpen, TriangleAlert, X, Smartphone, Tablet } from "lucide-react";
import type { DeviceNav } from "../App";
import { evenRow } from "../evenRow";
import { t } from "../i18n";
import "../locales/en-direct-l9i1-sheet";
import "../locales/en-webapp";
import { registerOverlay } from "../overlayStack";
import { modeLabels } from "../types";
import { browserSupported, currentDevice, type Platform } from "./device";
import { canControl, changeText, deviceLabel, grantLabels, scopeLabels, tierLabels } from "./grants";
import "./grants.css";
import { KeepAwakeHelp, type WakeLock } from "./KeepAwakeHelp";
import { NoticeRow } from "./NoticeEntry";
import { scopeNames } from "./scopes";
import { onVpnRoute } from "./route";
import { SendRow } from "./SendEntry";
import { useLinkState } from "./useLink";
import { WorkedRow } from "./WorkedRow";

/** The way to the PC, and whether anybody else could read along. Only here and not over the cards all the time (the user's word,
 * 30 December 2026); the PC says it under "Handy & Tablet" as well. Over the PC's VPN address the VPN encrypts the link; the
 * cable is the only link that is safe by itself. The address of home says only that the PC is reached in the home network, not how the phone gets there: on the
 * road it may come through a VPN that leads into it. So it names the home network, never the phone's Wi-Fi. */
function LinkWay() {
  const link = useLinkState();
  if (link?.role !== "remote" || typeof link.secure !== "boolean") return null;
  const [Icon, text] = link.secure ? [Lock, t("Über das USB-Kabel")] as const
    : onVpnRoute() || link.road ? [Lock, t("Über VPN – verschlüsselt durch das VPN")] as const : [LockOpen, t("Unverschlüsselt (Heimnetz)")] as const;
  return <section className="remote-sheet-link" aria-labelledby="remote-sheet-link">
    <h3 id="remote-sheet-link">{t("Verbindung")}</h3>
    <p><Icon size={17} aria-hidden="true" />{text}</p>
  </section>;
}

/** What the PC granted this device, as it said when the device signed in; read only. Nothing while it is not known. */
function DeviceRights() {
  const link = useLinkState();
  if (!link?.tier || !link.scopes) return null;
  const on = (value: boolean | null) => (value === true ? t("an") : t("aus"));
  const shared = scopeNames.filter((scope) => link.scopes!.includes(scope)).map((scope) => t(scopeLabels[scope]));
  const notShared = scopeNames.filter((scope) => !link.scopes!.includes(scope)).map((scope) => t(scopeLabels[scope]));
  const control = link.tier !== "view";
  return <section className="remote-sheet-rights" aria-labelledby="remote-sheet-rights">
    <h3 id="remote-sheet-rights">{t("Was das Gerät darf")}</h3>
    <dl>
      <div><dt>{t("Rechte")}</dt><dd>{t(tierLabels[link.tier])}</dd></div>
      <div><dt>{t(grantLabels.pcActions)}</dt><dd>{on(control && link.pcActions)}</dd></div>
      <div><dt>{t(grantLabels.haScripts)}</dt><dd>{on(control && link.haScripts)}</dd></div>
      <div data-list=""><dt>{t("Datenbereiche")}</dt><dd>{shared.length ? shared.join(", ") : t("Keine")}</dd></div>
      {notShared.length > 0 && <div data-list=""><dt>{t("Nicht freigegeben")}</dt><dd>{notShared.join(", ")}</dd></div>}
    </dl>
    <p className="muted">{changeText(link)}</p>
  </section>;
}

export function OldBrowserNotice() {
  if (browserSupported()) return null;
  return <p className="remote-old-browser" role="alert"><TriangleAlert size={17} aria-hidden="true" />
    {t("Dieser Browser ist zu alt für EmberDeck. Nötig ist iOS oder iPadOS 17 bzw. Chrome 122 (ab Android 10) oder neuer.")}</p>;
}

const focusable = "button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function DeviceSheet({ nav, onClose, onForget, onSend, platform, wake }: {
  nav: DeviceNav;
  onClose: () => void;
  /** Phone or tablet only (the preview never forgets a pairing). */
  onForget?: () => void;
  /** Phone or tablet only: photos and files for the PC (SendEntry.tsx). */
  onSend?: () => void;
  platform: Platform;
  wake: WakeLock;
}) {
  const sheet = useRef<HTMLElement>(null);
  const [asking, setAsking] = useState(false), link = useLinkState();
  // A modal layer of the overlay stack: a dialog opened from it lies above it, and the Android app's back closes the top
  // one (appBack.ts).
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    return sheet.current ? registerOverlay(sheet.current) : undefined;
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); return; }
    if (event.key !== "Tab" || !sheet.current) return;
    // Focus stays inside the sheet while it is open.
    const items = [...sheet.current.querySelectorAll<HTMLElement>(focusable)];
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === sheet.current)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
  };
  const showPage = (index: number) => {
    if (nav.mode !== "standard") { nav.selectMode("standard"); window.setTimeout(() => nav.goToPage(index), 0); }
    else nav.goToPage(index);
    onClose();
  };
  const pageName = (page: { name: string }, index: number) => page.name || t("Seite {v}", { v: index + 1 });
  return <div className="remote-sheet-backdrop" onClick={onClose}>
    <section ref={sheet} className="remote-sheet" role="dialog" aria-modal="true" aria-labelledby="remote-sheet-title" tabIndex={-1}
      onClick={(event) => event.stopPropagation()} onKeyDown={onKeyDown}>
      <header>
        <span className="remote-sheet-icon" aria-hidden="true">{currentDevice().form === "phone" ? <Smartphone size={22} /> : <Tablet size={22} />}</span>
        <h2 id="remote-sheet-title">{t("Dieses Gerät")}</h2>
        <button className="icon-button" aria-label={t("Schließen")} onClick={onClose}><X size={20} /></button>
      </header>
      <OldBrowserNotice />
      {onSend && <SendRow onOpen={onSend} />}
      {onForget && <NoticeRow form={currentDevice().form} />}
      {nav.pages.length > 1 && <section>
        <h3>{t("Seite")}</h3>
        <div className="remote-sheet-choices even-row" style={evenRow(nav.pages.map(pageName))}>
          {nav.pages.map((page, index) => <button key={page.id} className="secondary-button" aria-pressed={nav.mode === "standard" && index === nav.pageIndex}
            onClick={() => showPage(index)}>{pageName(page, index)}</button>)}
        </div>
      </section>}
      {nav.views.length > 1 && <section>
        <h3>{t("Ansicht")}</h3>
        <div className="remote-sheet-choices even-row" style={evenRow(nav.views.map((mode) => modeLabels[mode]))}>
          {nav.views.map((mode) => <button key={mode} className="secondary-button" aria-pressed={mode === nav.mode}
            onClick={() => { nav.selectMode(mode); onClose(); }}>{modeLabels[mode]}</button>)}
        </div>
      </section>}
      {/* Everything a device can confirm needs „Bedienen“ at least (RemoteCommands.cs). */}
      {onForget && canControl(link) && <WorkedRow />}
      <LinkWay />
      <DeviceRights />
      {onForget && <KeepAwakeHelp platform={platform} wake={wake} />}
      {onForget && <section className="remote-forget">
        {asking ? <>
          <p>{t("Die Kopplung wird auf diesem Gerät gelöscht. Am PC bleibt es in der Geräteliste, bis du es dort entfernst.")}</p>
          <div className="remote-sheet-choices even-row" style={evenRow([t("Gerät vergessen"), t("Abbrechen")])}>
            <button className="danger-button" onClick={onForget}>{t("Gerät vergessen")}</button>
            <button className="secondary-button" onClick={() => setAsking(false)}>{t("Abbrechen")}</button>
          </div>
        </> : <button className="secondary-button" onClick={() => setAsking(true)}>{t("Gerät vergessen")}</button>}
      </section>}
      {/* No card is set up on the device itself, so the menu names the way (devices/studio/CardTools.tsx). */}
      <p className="muted remote-sheet-note">{t("Karten änderst du am PC unter Handy & Tablet → {device}: Tippe auf eine Karte und dann auf „Einstellen“.", { device: deviceLabel(link?.name) })}</p>
    </section>
  </div>;
}
