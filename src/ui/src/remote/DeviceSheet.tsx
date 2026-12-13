// The device sheet: a long press on the rim of the screen (or the "Dieses Gerät" button that keyboard and screen reader
// users reach first) opens it. The page and the view to show, help to keep the screen on and "Gerät vergessen" –
// deliberately nothing more, everything else is set up on the PC (decision A6). A modal dialog: focus moves into it
// (onto the sheet itself, so no focus ring flashes up after a touch), stays inside while it is open and returns to where
// it was when it closes (RemoteApp.tsx).
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { TriangleAlert, X } from "lucide-react";
import type { DeviceNav } from "../App";
import { t } from "../i18n";
import { modeLabels } from "../types";
import { browserSupported, type Platform } from "./device";
import { KeepAwakeHelp, type WakeLock } from "./KeepAwakeHelp";

export function OldBrowserNotice() {
  if (browserSupported()) return null;
  return <p className="remote-old-browser" role="alert"><TriangleAlert size={17} aria-hidden="true" />
    {t("Dieser Browser ist zu alt für EmberDeck. Nötig ist iOS oder iPadOS 17 bzw. Chrome 122 (ab Android 10) oder neuer.")}</p>;
}

const focusable = "button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function DeviceSheet({ nav, onClose, onForget, platform, wake }: {
  nav: DeviceNav;
  onClose: () => void;
  /** Phone or tablet only (the preview never forgets a pairing). */
  onForget?: () => void;
  platform: Platform;
  wake: WakeLock;
}) {
  const sheet = useRef<HTMLElement>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => { sheet.current?.focus({ preventScroll: true }); }, []);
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
  return <div className="remote-sheet-backdrop" onClick={onClose}>
    <section ref={sheet} className="remote-sheet" role="dialog" aria-modal="true" aria-labelledby="remote-sheet-title" tabIndex={-1}
      onClick={(event) => event.stopPropagation()} onKeyDown={onKeyDown}>
      <header>
        <h2 id="remote-sheet-title">{t("Dieses Gerät")}</h2>
        <button className="icon-button" aria-label={t("Schließen")} onClick={onClose}><X size={20} /></button>
      </header>
      <OldBrowserNotice />
      {nav.pages.length > 1 && <section>
        <h3>{t("Seite")}</h3>
        <div className="remote-sheet-choices">
          {nav.pages.map((page, index) => <button key={page.id} className="secondary-button" aria-pressed={nav.mode === "standard" && index === nav.pageIndex}
            onClick={() => showPage(index)}>{page.name || t("Seite {v}", { v: index + 1 })}</button>)}
        </div>
      </section>}
      {nav.views.length > 1 && <section>
        <h3>{t("Ansicht")}</h3>
        <div className="remote-sheet-choices">
          {nav.views.map((mode) => <button key={mode} className="secondary-button" aria-pressed={mode === nav.mode}
            onClick={() => { nav.selectMode(mode); onClose(); }}>{modeLabels[mode]}</button>)}
        </div>
      </section>}
      {onForget && <KeepAwakeHelp platform={platform} wake={wake} />}
      {onForget && <section className="remote-forget">
        {asking ? <>
          <p>{t("Die Kopplung wird auf diesem Gerät gelöscht. Am PC bleibt es in der Geräteliste, bis du es dort entfernst.")}</p>
          <div className="remote-sheet-choices">
            <button className="danger-button" onClick={onForget}>{t("Gerät vergessen")}</button>
            <button className="secondary-button" onClick={() => setAsking(false)}>{t("Abbrechen")}</button>
          </div>
        </> : <button className="secondary-button" onClick={() => setAsking(true)}>{t("Gerät vergessen")}</button>}
      </section>}
      <p className="muted remote-sheet-note">{t("Alles Weitere richtest du am PC ein.")}</p>
    </section>
  </div>;
}
